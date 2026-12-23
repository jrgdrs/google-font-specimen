#!/usr/bin/env node
// Builds one specimen spread per family of a Google Fonts popularity export:
//   node tools/build-book.mjs analytics/index.txt [--out out/] [--jobs 4] [--pages split]
//
// Writes out/<Family>.html per family plus out/manifest.json (page order,
// failures, fitted type sizes) for the imposition step.

import fs from 'node:fs';
import path from 'node:path';

import { buildSpread } from './lib/build.mjs';
import { slug } from './lib/googlefonts.mjs';
import { parseAnalytics, pool } from './lib/analytics.mjs';
import { parseFlags } from './lib/cli.mjs';

const { positional, flags } = parseFlags(process.argv.slice(2));
const listFile = positional[0] ?? 'analytics/index.txt';
const outDir = flags.get('out') ?? 'out';
const cacheDir = flags.get('cache') ?? 'build';
const sheet = flags.get('pages') === 'split' ? 'split' : 'spread';
const jobs = Number(flags.get('jobs') ?? 4);
// Book builds are incremental: families whose HTML and PDF already exist are
// kept unless --force is given (use --force after changing the template).
const force = Boolean(flags.get('force'));

const records = parseAnalytics(fs.readFileSync(listFile, 'utf8'));
if (!records.length) {
  console.error(`No families found in ${listFile}`);
  process.exit(1);
}
console.log(`${records.length} families from ${listFile} · ${jobs} parallel job(s) · ${sheet} sheet`);

const started = Date.now();
const results = await pool(records, jobs, async (record, index) => {
  const name = record.family.replace(/[^\w]+/g, '-');
  const htmlPath = path.join(outDir, `${name}.html`);
  const pdfPath = path.join(outDir, 'pdf', `${name}.pdf`);
  const tag = `[${String(index + 1).padStart(3)}/${records.length}]`;
  if (!force && fs.existsSync(htmlPath) && fs.existsSync(pdfPath)) {
    console.log(`${tag} ${record.family.padEnd(22)} kept (already built)`);
    return { family: record.family, ok: true, skipped: true, rank: index + 1, outFile: htmlPath, pdf: { file: pdfPath, pages: null, sizes: [], bytes: fs.statSync(pdfPath).size } };
  }
  const result = await buildSpread(record.family, { outDir, cacheDir, sheet, pdf: !flags.get('no-pdf') });
  // The spread embeds its own subsets, so the downloaded font files are only
  // needed until the page exists; dropping them keeps a whole book within a
  // few hundred megabytes.
  if (result.ok && !flags.get('keep-fonts')) {
    fs.rmSync(path.join(cacheDir, slug(record.family)), { recursive: true, force: true });
  }
  const detail = result.ok
    ? `${String(result.weights.count).padStart(2)} weights · charset ${result.charset.pt} pt${result.charset.columns === 2 ? ' × 2 col' : ''}${result.charset.reference ? ' + 20 pt reference' : ''} · ${result.weights.unicodes} chars`
    : `FAILED — ${result.error}`;
  console.log(`${tag} ${record.family.padEnd(22)} ${detail}`);
  return { ...result, rank: index + 1, views: record.totalViews, weekViews: record.weekViews, change: record.change };
});

// ------------------------------------------------------------------ summary
const kept = results.filter((r) => r.skipped);
const built = results.filter((r) => r.ok && !r.skipped);
const failed = results.filter((r) => !r.ok);
const sizes = {};
for (const r of built) sizes[r.charset.pt] = (sizes[r.charset.pt] ?? 0) + 1;
const seconds = ((Date.now() - started) / 1000).toFixed(1);

const pdfs = built.filter((r) => r.pdf);
console.log(`\n${built.length} built, ${kept.length} kept, ${failed.length} failed in ${seconds} s`);
if (pdfs.length) {
  console.log(`PDFs: ${pdfs.length} written · ${pdfs.reduce((sum, r) => sum + (r.pdf.pages ?? 0), 0)} pages · ${[...new Set(pdfs.flatMap((r) => r.pdf.sizes))].join(' / ')}`);
}
console.log(`Character set sizes (of those built now): ${Object.entries(sizes).sort((a, b) => b[0] - a[0]).map(([pt, n]) => `${pt} pt × ${n}`).join(' · ')}`);
const reduced = built.filter((r) => r.charset.reduced);
if (reduced.length) {
  console.log(`Reduced below 20 pt: ${reduced.map((r) => `${r.family} (${r.charset.reason}, ${r.charset.pt} pt)`).join(' · ')}`);
}
const overhang = built.filter((r) => r.charset.overhangPt > 0.5);
if (overhang.length) {
  console.log(`Into the outer margin: ${overhang.map((r) => `${r.family} ${r.charset.overhangPt.toFixed(1)} pt`).join(' · ')}`);
}
for (const r of failed) console.log(`FAILED ${r.family}: ${r.error}`);

fs.writeFileSync(
  path.join(outDir, 'manifest.json'),
  JSON.stringify(
    {
      generated: new Date().toISOString(),
      source: listFile,
      sheet,
      families: results.map((r) => {
        const fresh = r.ok && !r.skipped;
        return {
          rank: r.rank,
          family: r.family,
          views: r.views,
          change: r.change,
          file: r.ok ? r.outFile : null,
          pdf: r.ok && r.pdf ? r.pdf.file : null,
          pages: r.ok && r.pdf ? r.pdf.pages : null,
          weights: fresh ? r.weights.list : null,
          charsetPt: fresh ? r.charset.pt : null,
          charsetColumns: fresh ? r.charset.columns : null,
          charsetReduced: fresh ? r.charset.reduced : null,
          kept: Boolean(r.skipped),
          error: r.ok ? null : r.error,
        };
      }),
    },
    null,
    2
  )
);
console.log(`→ ${path.join(outDir, 'manifest.json')}`);
if (failed.length) process.exitCode = 1;
