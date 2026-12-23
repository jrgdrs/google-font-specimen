#!/usr/bin/env node
// Replicates the Google Fonts metadata into a durable folder, so the book can
// be documented and rebuilt without the transient build cache:
//   node tools/metadata.mjs [analytics/index.txt] [--out metadata/] [--jobs 8]
//
// Writes
//   metadata/google-fonts.json        the catalogue export as Google returns it
//   metadata/metadata-pb/<dir>.pb     the google/fonts METADATA.pb per family
//   metadata/families.json            one record per family: catalogue fields,
//                                     repository provenance, our spread result
//   metadata/analytics.json           the parsed popularity list

import fs from 'node:fs';
import path from 'node:path';

import { findFamilyDir, parseMetadataPb } from './lib/googlefonts.mjs';
import { parseAnalytics, pool } from './lib/analytics.mjs';
import { parseFlags } from './lib/cli.mjs';

const { positional, flags } = parseFlags(process.argv.slice(2));
const listFile = positional[0] ?? 'analytics/index.txt';
const outDir = flags.get('out') ?? 'metadata';
const cacheDir = flags.get('cache') ?? 'build';
const jobs = Number(flags.get('jobs') ?? 8);

fs.mkdirSync(path.join(outDir, 'metadata-pb'), { recursive: true });

// ------------------------------------------------------------------ catalogue
const catalogPath = path.join(outDir, 'google-fonts.json');
let catalog;
if (fs.existsSync(catalogPath)) {
  catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
  console.log(`catalogue: kept ${catalogPath}`);
} else {
  const res = await fetch('https://fonts.google.com/metadata/fonts');
  if (!res.ok) throw new Error(`GET catalogue -> ${res.status} ${res.statusText}`);
  catalog = JSON.parse((await res.text()).replace(/^\)\]\}'\s*/, ''));
  fs.writeFileSync(catalogPath, JSON.stringify(catalog));
  console.log(`catalogue: ${catalog.familyMetadataList.length} families → ${catalogPath}`);
}
const byFamily = new Map(catalog.familyMetadataList.map((f) => [f.family, f]));

// ----------------------------------------------------------------- analytics
const records = parseAnalytics(fs.readFileSync(listFile, 'utf8'));
fs.writeFileSync(
  path.join(outDir, 'analytics.json'),
  JSON.stringify({ source: listFile, generated: new Date().toISOString(), families: records }, null, 1)
);
console.log(`analytics: ${records.length} records → ${path.join(outDir, 'analytics.json')}`);

// ------------------------------------------------------- repository metadata
const manifest = fs.existsSync('out/manifest.json') ? JSON.parse(fs.readFileSync('out/manifest.json', 'utf8')) : null;
const manifestByFamily = new Map((manifest?.families ?? []).map((f) => [f.family, f]));

let fetched = 0;
const families = await pool(records, jobs, async (record, index) => {
  const meta = byFamily.get(record.family) ?? null;
  const spread = manifestByFamily.get(record.family) ?? null;
  let repo = null;
  let repoError = null;
  try {
    const found = await findFamilyDir(record.family, cacheDir);
    const pbPath = path.join(outDir, 'metadata-pb', `${found.dir.replace(/\//g, '-')}.pb`);
    if (!fs.existsSync(pbPath)) fs.writeFileSync(pbPath, found.text);
    fetched += 1;
    const pb = parseMetadataPb(found.text);
    repo = {
      dir: found.dir,
      license: pb.license,
      copyright: pb.files.find((f) => f.copyright)?.copyright ?? null,
      repository: pb.repository,
      commit: pb.commit,
      dateAdded: pb.dateAdded,
      file: path.relative(outDir, pbPath),
    };
  } catch (error) {
    repoError = error.message;
  }
  return {
    rank: index + 1,
    family: record.family,
    designers: meta?.designers ?? [],
    dateAdded: meta?.dateAdded ?? repo?.dateAdded ?? null,
    lastModified: meta?.lastModified ?? null,
    category: meta?.category ?? null,
    primaryScript: meta?.primaryScript ?? null,
    subsets: (meta?.subsets ?? []).filter((s) => s !== 'menu'),
    axes: meta?.axes ?? [],
    isNoto: meta?.isNoto ?? null,
    isOpenSource: meta?.isOpenSource ?? null,
    popularity: meta?.popularity ?? null,
    popularityRank: meta?.defaultSort ?? null,
    catalogueSize: meta?.size ?? null,
    views: record.totalViews,
    weekViews: record.weekViews,
    weekChange: record.change,
    repository: repo,
    repositoryError: repoError,
    spread: spreadFacts(record.family, spread),
  };
});

/** What the built spread says about itself — read from the files, so it is
 *  complete even for pages that an earlier run produced. */
function spreadFacts(family, manifestEntry) {
  const name = family.replace(/[^\w]+/g, '-');
  const htmlPath = path.join('out', `${name}.html`);
  const pdfPath = path.join('out', 'pdf', `${name}.pdf`);
  if (!fs.existsSync(htmlPath)) {
    return { file: null, pdf: null, error: manifestEntry?.error ?? 'not built' };
  }
  const html = fs.readFileSync(htmlPath, 'utf8');
  const hint = (html.match(/class="hint">([^<]*)</) ?? [])[1] ?? '';
  const labels = [...html.matchAll(/class="wlabel">([^<]*)</g)].map((m) => m[1].replace(/\s+/g, ' ').trim());
  const pdf = fs.existsSync(pdfPath) ? fs.readFileSync(pdfPath, 'latin1') : null;
  return {
    file: htmlPath,
    pdf: pdf ? pdfPath : null,
    bytes: fs.statSync(htmlPath).size,
    pdfBytes: pdf ? pdf.length : null,
    pages: pdf ? (pdf.match(/\/MediaBox/g) ?? []).length : null,
    charsetPt: Number.parseFloat(hint) || null,
    charsetColumns: /two columns/.test(hint) ? 2 : 1,
    charsetReference: html.includes('class="weights reference"'),
    weightLabels: labels.length ? labels : null,
    error: null,
  };
}

const familiesPath = path.join(outDir, 'families.json');
fs.writeFileSync(
  familiesPath,
  JSON.stringify(
    {
      generated: new Date().toISOString(),
      sources: {
        catalogue: 'https://fonts.google.com/metadata/fonts',
        repository: 'https://github.com/google/fonts',
        popularity: listFile,
      },
      counts: {
        families: families.length,
        withCatalogueMetadata: families.filter((f) => f.category).length,
        withRepositoryMetadata: families.filter((f) => f.repository).length,
        withSpread: families.filter((f) => f.spread?.file).length,
        withoutRepositoryMetadata: families.filter((f) => f.repositoryError).length,
      },
      families,
    },
    null,
    1
  )
);

// ------------------------------------------------------------------- report
const withRepo = families.filter((f) => f.repository).length;
const withoutRepo = families.filter((f) => f.repositoryError);
const bytes = fs
  .readdirSync(path.join(outDir, 'metadata-pb'))
  .reduce((sum, f) => sum + fs.statSync(path.join(outDir, 'metadata-pb', f)).size, 0);
console.log(`metadata.pb: ${withRepo} of ${families.length} families → ${path.join(outDir, 'metadata-pb')} (${(bytes / 1024 / 1024).toFixed(1)} MB, ${fetched} fetched now)`);
if (withoutRepo.length) {
  console.log(`without repository metadata (${withoutRepo.length}): ${withoutRepo.map((f) => f.family).join(', ')}`);
}
console.log(`families: ${familiesPath}`);
