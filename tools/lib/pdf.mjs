// Printing the spreads through headless Chrome, so the print CSS (sheet size,
// no margins, full colour) is what the printer gets.
//
// Every call gets its own throwaway profile: several Chrome instances sharing
// the default profile block each other on the profile lock, which makes a
// whole book take hours instead of minutes.

import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

const CHROME_CANDIDATES = [
  process.env.CHROME,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].filter(Boolean);

const MAX_CONCURRENT = 8;
let active = 0;
const waiting = [];

export const findChrome = () => CHROME_CANDIDATES.find((p) => fs.existsSync(p)) ?? null;

function acquire() {
  if (active < MAX_CONCURRENT) {
    active += 1;
    return Promise.resolve();
  }
  return new Promise((resolve) => waiting.push(resolve));
}

function release() {
  const next = waiting.shift();
  if (next) next();
  else active -= 1;
}

/** Print one HTML spread to PDF; returns the page count and page sizes. */
export async function printToPdf(htmlPath, pdfPath) {
  const chrome = findChrome();
  if (!chrome) throw new Error('no Chrome/Chromium found (set CHROME=/path/to/chrome)');

  await acquire();
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'spread-pdf-'));
  try {
    fs.mkdirSync(path.dirname(pdfPath), { recursive: true });
    fs.rmSync(pdfPath, { force: true });
    try {
      await run(
        chrome,
        ['--headless', '--disable-gpu', '--no-first-run', '--no-pdf-header-footer',
          `--user-data-dir=${profile}`, '--virtual-time-budget=800',
          `--print-to-pdf=${path.resolve(pdfPath)}`, `file://${path.resolve(htmlPath)}`],
        { maxBuffer: 64 * 1024 * 1024, timeout: 30000, killSignal: 'SIGKILL' }
      );
    } catch (error) {
      // Chrome sometimes writes the PDF but never exits; keep a written file,
      // and only fail when there is nothing to keep.
      if (!fs.existsSync(pdfPath) || fs.statSync(pdfPath).size === 0) throw error;
    }
    const pdf = fs.readFileSync(pdfPath, 'latin1');
    const boxes = [...pdf.matchAll(/\/MediaBox\s*\[([^\]]+)\]/g)].map((m) =>
      m[1].trim().split(/\s+/).map(Number).map((v) => (v / 72).toFixed(2))
    );
    return {
      file: pdfPath,
      pages: boxes.length,
      sizes: boxes.map((b) => `${b[2]} × ${b[3]} in`),
      bytes: fs.statSync(pdfPath).size,
    };
  } finally {
    release();
    fs.rmSync(profile, { recursive: true, force: true });
  }
}
