#!/usr/bin/env node
// Re-prints already built spreads (the build writes PDFs itself):
//   node tools/print-pdf.mjs [out/Name.html ...]   (default: all of out/*.html)

import fs from 'node:fs';
import path from 'node:path';

import { printToPdf, findChrome } from './lib/pdf.mjs';

if (!findChrome()) {
  console.error('No Chrome/Chromium found (set CHROME=/path/to/chrome).');
  process.exit(1);
}

const args = process.argv.slice(2);
const files = args.length
  ? args
  : fs.readdirSync('out').filter((f) => f.endsWith('.html')).map((f) => path.join('out', f)).sort();

for (const file of files) {
  const out = path.join('out', 'pdf', `${path.basename(file).replace(/\.html$/, '')}.pdf`);
  const info = await printToPdf(file, out);
  console.log(`${info.file}: ${info.pages} page(s) — ${info.sizes.join(', ')} (${(info.bytes / 1024).toFixed(0)} kB)`);
}
