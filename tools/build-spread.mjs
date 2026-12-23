#!/usr/bin/env node
// Builds one printable specimen double page (14 x 10 in) for a Google Fonts
// family:
//   node tools/build-spread.mjs Wittgenstein [--out out/] [--pages split]

import { buildSpread, reportLines } from './lib/build.mjs';
import { parseFlags } from './lib/cli.mjs';

const { positional, flags } = parseFlags(process.argv.slice(2));
const family = positional[0] ?? 'Wittgenstein';

const result = await buildSpread(family, {
  outDir: flags.get('out') ?? 'out',
  cacheDir: flags.get('cache') ?? 'build',
  sheet: flags.get('pages') === 'split' ? 'split' : 'spread',
  pdf: !flags.get('no-pdf'),
});

for (const line of reportLines(result)) console.log(line);
if (!result.ok || result.warnings.length) process.exitCode = 1;
