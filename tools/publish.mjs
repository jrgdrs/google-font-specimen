#!/usr/bin/env node
// Concatenates the specimen PDFs into one book file, in alphabetical order of
// the file names:
//   node tools/publish.mjs                 → publish/<year>.pdf, Latin scripts only
//   node tools/publish.mjs --year 2026     → fonts added to Google Fonts in 2026
//   node tools/publish.mjs --all           → every built spread, not just the year
//   node tools/publish.mjs --scripts all   → keep every script, not only Latin
//
// A family counts as Latin when Google Fonts reports no primary script for it
// or reports "Latn" (a Latin face may still carry Greek or Cyrillic coverage).

import fs from 'node:fs';
import path from 'node:path';
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, PDFString } from 'pdf-lib';

import { parseAnalytics } from './lib/analytics.mjs';
import { parseFlags } from './lib/cli.mjs';

const { positional, flags } = parseFlags(process.argv.slice(2));
const listFile = positional[0] ?? 'analytics/index.txt';
const year = String(flags.get('year') ?? new Date().getFullYear());
const all = Boolean(flags.get('all'));
const latinOnly = (flags.get('scripts') ?? 'latin') !== 'all';
const outDir = flags.get('out') ?? 'out';
const dest = flags.get('dest') ?? path.join('publish', `${year}.pdf`);

const fileName = (family) => `${family.replace(/[^\w]+/g, '-')}.pdf`;

// ------------------------------------------------------------------ metadata
const metaFile = path.join('build', 'gf-metadata.json');
let catalog;
if (fs.existsSync(metaFile)) {
  catalog = JSON.parse(fs.readFileSync(metaFile, 'utf8'));
} else {
  const res = await fetch('https://fonts.google.com/metadata/fonts');
  catalog = JSON.parse((await res.text()).replace(/^\)\]\}'\s*/, ''));
  fs.mkdirSync('build', { recursive: true });
  fs.writeFileSync(metaFile, JSON.stringify(catalog));
}
const byFamily = new Map(catalog.familyMetadataList.map((f) => [f.family, f]));

// ------------------------------------------------------------------ selection
const records = parseAnalytics(fs.readFileSync(listFile, 'utf8'));
const chosen = [];
const skipped = { year: [], script: [], missing: [] };

for (const record of records) {
  const meta = byFamily.get(record.family);
  const added = (meta?.dateAdded ?? '').slice(0, 4);
  if (!all && added !== year) {
    skipped.year.push(record.family);
    continue;
  }
  const script = meta?.primaryScript ?? null;
  if (latinOnly && script && script !== 'Latn') {
    skipped.script.push(`${record.family} (${script})`);
    continue;
  }
  const pdf = path.join(outDir, 'pdf', fileName(record.family));
  if (!fs.existsSync(pdf)) {
    skipped.missing.push(record.family);
    continue;
  }
  chosen.push({ family: record.family, pdf, added });
}

// Alphabetical by file name, numbers read as numbers (Redaction 10 before
// Redaction 20 before Redaction 100); the extension is not part of the order.
const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
const stem = (file) => path.basename(file, '.pdf');
chosen.sort((a, b) => collator.compare(stem(a.pdf), stem(b.pdf)));

if (!chosen.length) {
  console.error(`Nothing to publish (year ${year}, latinOnly ${latinOnly})`);
  process.exit(1);
}

// --------------------------------------------------------------------- merge
const book = await PDFDocument.create();
book.setTitle(`Google Fonts Specimen ${all ? 'Complete' : year}`);
book.setProducer('tools/publish.mjs');
book.setCreator('Google Fonts Specimen');

const entries = [];
for (const item of chosen) {
  const src = await PDFDocument.load(await fs.promises.readFile(item.pdf));
  const start = book.getPageCount();
  for (const page of await book.copyPages(src, src.getPageIndices())) book.addPage(page);
  entries.push({ title: `${item.family}${item.added ? ` (${item.added})` : ''}`, pageIndex: start });
}

addOutline(book, entries);
fs.mkdirSync(path.dirname(dest), { recursive: true });
await fs.promises.writeFile(dest, await book.save({ useObjectStreams: false }));

// ------------------------------------------------------------------- report
const size = fs.statSync(dest).size;
console.log(`${chosen.length} spreads → ${dest} · ${book.getPageCount()} page(s) · ${(size / 1024 / 1024).toFixed(1)} MB`);
console.log(`order: ${chosen.map((c) => c.family).join(', ')}`);
if (skipped.script.length) console.log(`excluded, non-Latin script (${skipped.script.length}): ${skipped.script.join(', ')}`);
if (skipped.missing.length) console.log(`excluded, no PDF (${skipped.missing.length}): ${skipped.missing.join(', ')}`);
if (!all) console.log(`not added in ${year}: ${skipped.year.length} families`);

/** Bookmarks: one entry per family, so the book is navigable. */
function addOutline(doc, items) {
  const context = doc.context;
  const outlinesRef = context.nextRef();
  const refs = items.map(() => context.nextRef());

  items.forEach((item, index) => {
    const dict = new Map();
    dict.set(PDFName.of('Title'), PDFString.of(item.title));
    dict.set(PDFName.of('Parent'), outlinesRef);
    const destArray = PDFArray.withContext(context);
    destArray.push(doc.getPage(item.pageIndex).ref);
    destArray.push(PDFName.of('Fit'));
    dict.set(PDFName.of('Dest'), destArray);
    if (index > 0) dict.set(PDFName.of('Prev'), refs[index - 1]);
    if (index < items.length - 1) dict.set(PDFName.of('Next'), refs[index + 1]);
    context.assign(refs[index], PDFDict.fromMapWithContext(dict, context));
  });

  const outlines = new Map();
  outlines.set(PDFName.of('Type'), PDFName.of('Outlines'));
  outlines.set(PDFName.of('First'), refs[0]);
  outlines.set(PDFName.of('Last'), refs[refs.length - 1]);
  outlines.set(PDFName.of('Count'), PDFNumber.of(items.length));
  context.assign(outlinesRef, PDFDict.fromMapWithContext(outlines, context));
  doc.catalog.set(PDFName.of('Outlines'), outlinesRef);
}
