// Google Fonts data access: family metadata (Google Fonts API + google/fonts
// repository METADATA.pb), font binaries and the article/description text.
// Everything is cached under build/ so repeated runs stay offline.

import fs from 'node:fs';
import path from 'node:path';

const REPO = 'https://raw.githubusercontent.com/google/fonts/main';
/** google/fonts keeps families under the directory of their licence. */
const LICENSE_DIRS = ['ofl', 'apache', 'ufl', 'cc0'];
const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

export const slug = (family) => family.toLowerCase().replace(/[^a-z0-9]+/g, '');

/** Retry transient network errors; HTTP errors (404 …) are final. */
async function withRetry(fn, attempts = 3) {
  let last;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (error) {
      last = error;
      if (/-> \d{3}/.test(error.message)) throw error;
      await new Promise((resolve) => setTimeout(resolve, 500 * (i + 1)));
    }
  }
  throw last;
}

export async function fetchText(url, { optional = false } = {}) {
  return withRetry(async () => {
    const res = await fetch(url, { headers: { 'User-Agent': UA } });
    if (!res.ok) {
      if (optional) return null;
      throw new Error(`GET ${url} -> ${res.status} ${res.statusText}`);
    }
    return res.text();
  });
}

const FONT_SIGNATURES = [0x00010000, 0x4f54544f, 0x74727565, 0x74746366, 0x774f4632]; // ttf, OTTO, true, ttcf, wOF2

/** A cached font file may be a truncated download (interrupted run), which
 *  would poison every later attempt — so check the signature. */
function cachedFileOk(file) {
  if (!fs.existsSync(file)) return false;
  if (!/\.(ttf|otf|woff2?)$/i.test(file)) return true;
  const size = fs.statSync(file).size;
  if (size < 1024) return false;
  const fd = fs.openSync(file, 'r');
  const head = Buffer.alloc(4);
  fs.readSync(fd, head, 0, 4, 0);
  fs.closeSync(fd);
  return FONT_SIGNATURES.includes(head.readUInt32BE(0));
}

export async function fetchBuffer(url, dest) {
  if (cachedFileOk(dest)) return fs.readFileSync(dest);
  const buf = await withRetry(async () => {
    const res = await fetch(url, { headers: { 'User-Agent': UA } });
    if (!res.ok) throw new Error(`GET ${url} -> ${res.status} ${res.statusText}`);
    return Buffer.from(await res.arrayBuffer());
  });
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, buf);
  return buf;
}

/** Parse the text-format METADATA.pb of a google/fonts family directory. */
export function parseMetadataPb(text) {
  const field = (key) => {
    const m = text.match(new RegExp(`^${key}:\\s*"(.*)"\\s*$`, 'm'));
    return m ? m[1] : null;
  };
  const blocks = (key) => {
    const out = [];
    const re = new RegExp(`${key}\\s*\\{([^}]*)\\}`, 'g');
    for (const m of text.matchAll(re)) out.push(m[1]);
    return out;
  };
  const str = (block, key) => {
    const m = block.match(new RegExp(`${key}:\\s*"(.*?)"`));
    return m ? m[1] : null;
  };
  const num = (block, key) => {
    const m = block.match(new RegExp(`${key}:\\s*(-?[\\d.]+)`));
    return m ? Number(m[1]) : null;
  };
  return {
    family: field('name'),
    designer: field('designer'),
    license: field('license'),
    category: field('category'),
    dateAdded: field('date_added'),
    subsets: [...text.matchAll(/^subsets:\s*"(.*?)"$/gm)].map((m) => m[1]),
    axes: blocks('axes').map((b) => ({ tag: str(b, 'tag'), min: num(b, 'min_value'), max: num(b, 'max_value') })),
    files: blocks('fonts').map((b) => ({
      style: str(b, 'style'),
      weight: num(b, 'weight'),
      filename: str(b, 'filename'),
      postScriptName: str(b, 'post_script_name'),
      copyright: str(b, 'copyright'),
    })),
    repository: str(blocks('source')[0] || '', 'repository_url'),
    commit: str(blocks('source')[0] || '', 'commit'),
  };
}

/** All metadata needed to set one family, with the binaries on disk. */
export async function loadFamily(family, { cacheDir = 'build' } = {}) {
  const dir = path.join(cacheDir, slug(family));

  const gfMetaUrl = `https://fonts.google.com/metadata/fonts/${encodeURIComponent(family)}`;
  const gfRaw = await fetchText(gfMetaUrl);
  const gfMeta = JSON.parse(gfRaw.replace(/^\)\]\}'\s*/, ''));

  const { dir: dirName, text: metaPbText } = await findFamilyDir(family, cacheDir);
  const metaPb = parseMetadataPb(metaPbText);

  const article =
    (await fetchText(`${REPO}/${dirName}/article/ARTICLE.en_us.html`, { optional: true })) ??
    (await fetchText(`${REPO}/${dirName}/DESCRIPTION.en_us.html`, { optional: true }));

  // Only the upright files are needed for the spread; the italic files are
  // downloaded on demand (and CJK families are large).
  const fonts = [];
  for (const file of metaPb.files) {
    const local = path.join(dir, file.filename);
    const wanted = file.style === 'normal' || fs.existsSync(local);
    if (wanted) await fetchBuffer(`${REPO}/${dirName}/${encodeURIComponent(file.filename)}`, local);
    fonts.push({ ...file, path: wanted ? local : null });
  }

  // Variable families report every file as weight 400 in METADATA.pb, so the
  // real cuts come from the Google Fonts API (keys like "400", "500i") or,
  // failing that, from the wght axis.
  const apiWeights = [...new Set(Object.keys(gfMeta.fonts ?? {}).filter((k) => !k.endsWith('i')).map(Number))]
    .filter((n) => Number.isFinite(n))
    .sort((a, b) => a - b);
  const axis = metaPb.axes.find((a) => a.tag === 'wght');
  const axisWeights = axis ? range(axis.min, axis.max, 100) : [];
  const fileWeights = [...new Set(metaPb.files.filter((f) => f.style === 'normal').map((f) => f.weight))].sort((a, b) => a - b);
  const variable = metaPb.axes.length > 0;
  const weights = variable
    ? apiWeights.length > 1 ? apiWeights : axisWeights.length > 1 ? axisWeights : fileWeights
    : apiWeights.length ? apiWeights : fileWeights;

  return {
    family,
    dirName,
    slug: slug(family),
    gf: {
      weights: Object.keys(gfMeta.fonts || {}),
      coverage: gfMeta.coverage || {},
      lineHeight: gfMeta.fonts?.['400']?.lineHeight ?? null,
    },
    meta: metaPb,
    fonts,
    variable,
    axis,
    weights,
    article,
    sourceUrl: `https://fonts.google.com/specimen/${encodeURIComponent(family)}`,
  };
}

function range(min, max, step) {
  const out = [];
  for (let v = min; v <= max + 0.001; v += step) out.push(Math.round(v));
  return out;
}

/** The licence directory is only known from METADATA.pb itself, so probe the
 *  four licence directories first, then fall back to the repository index for
 *  families whose directory name differs from their slug. */
export async function findFamilyDir(family, cacheDir = 'build') {
  const name = slug(family);
  for (const dir of LICENSE_DIRS) {
    const path = `${dir}/${name}`;
    const text = await fetchText(`${REPO}/${path}/METADATA.pb`, { optional: true });
    if (text) return { dir: path, text };
  }
  for (const dir of await repoIndex(cacheDir)) {
    if (!isSubsequence(name, dir.split('/').pop())) continue;
    const text = await fetchText(`${REPO}/${dir}/METADATA.pb`, { optional: true });
    // The repository name may carry extra words ("Edu AU VIC WA NT Hand" for
    // the Google Fonts family "Edu VIC WA NT Hand"), so accept a name that
    // contains the family name as a subsequence, in either direction.
    const metaName = slug(parseMetadataPb(text ?? '').family ?? '');
    if (text && metaName && (isSubsequence(name, metaName) || isSubsequence(metaName, name))) {
      return { dir, text };
    }
  }
  throw new Error(`${family}: no METADATA.pb in google/fonts (${LICENSE_DIRS.join('/')})`);
}

/** Every directory of google/fonts that carries a METADATA.pb, cached. */
async function repoIndex(cacheDir) {
  const cache = path.join(cacheDir, 'repo-index.json');
  if (fs.existsSync(cache)) return JSON.parse(fs.readFileSync(cache, 'utf8'));
  const res = await fetch('https://api.github.com/repos/google/fonts/git/trees/main?recursive=1', {
    headers: { 'User-Agent': UA },
  });
  if (!res.ok) throw new Error(`GET repository tree -> ${res.status}`);
  const json = await res.json();
  const dirs = json.tree
    .map((entry) => entry.path)
    .filter((p) => p.endsWith('/METADATA.pb'))
    .map((p) => p.replace(/\/METADATA\.pb$/, ''));
  fs.mkdirSync(cacheDir, { recursive: true });
  fs.writeFileSync(cache, JSON.stringify(dirs));
  return dirs;
}

/** "abc" in "axbxc" — enough to shortlist candidate directories. */
function isSubsequence(needle, haystack) {
  let i = 0;
  for (const ch of haystack) if (ch === needle[i]) i += 1;
  return i === needle.length;
}

/** A neutral grotesk for labels, captions and tables (Inter, OFL). */
export async function loadMetaFont({ cacheDir = 'build' } = {}) {
  const cache = path.join(cacheDir, 'meta-font');
  const cssPath = path.join(cache, 'inter.css');
  const css = fs.existsSync(cssPath)
    ? fs.readFileSync(cssPath, 'utf8')
    : await fetchText('https://fonts.googleapis.com/css2?family=Inter:wght@400..600&display=swap');
  fs.mkdirSync(cache, { recursive: true });
  fs.writeFileSync(cssPath, css);

  const block = css.split('@font-face').find((b) => /\/\* latin \*\//.test(b) || b.includes('unicode-range'));
  const latin = css
    .split('/*')
    .find((chunk) => chunk.startsWith(' latin */'));
  const url = (latin ?? block ?? css).match(/url\((https:[^)]+)\)/)?.[1];
  if (!url) throw new Error('no woff2 URL in Inter CSS');
  const data = await fetchBuffer(url, path.join(cache, 'inter-latin.woff2'));
  return { family: 'Inter', data, license: 'OFL 1.1', url };
}

/** Extract plain text paragraphs from a Google Fonts article/description. */
export function articleParagraphs(html) {
  if (!html) return [];
  const body = html.replace(/<img[^>]*>/g, '').replace(/<hr\s*\/?>/g, '\n');
  return body
    .split(/\n\s*\n|<h4>|<\/h4>/)
    .map((chunk) =>
      chunk
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/\s+/g, ' ')
        .trim()
    )
    // Drop short lines, then cut sentences that only point at the repository.
    .filter((p) => p.length > 60)
    .map((p) =>
      p
        .split(/(?<=[.!?])\s+/)
        .filter((sentence) => !/https?:\/\/|github\.com|www\./i.test(sentence))
        .join(' ')
        .trim()
    )
    .filter((p) => p.length > 60);
}
