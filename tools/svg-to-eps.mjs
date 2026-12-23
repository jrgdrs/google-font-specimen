#!/usr/bin/env node
// Converts an SVG outline into an Encapsulated PostScript file:
//   node tools/svg-to-eps.mjs glyph.svg -o glyph.eps [--scale 1] [--color 0]
//   node tools/svg-to-eps.mjs --path "M290,532l154-71…" --size 444x532 -o a.eps
//
// The path is filled (non-zero winding, like SVG's default fill-rule), the
// coordinate system is flipped to PostScript's y-up, and one SVG unit becomes
// one PostScript point unless --scale says otherwise. Arcs (A/a) are not
// supported — glyph outlines never contain them.

import fs from 'node:fs';

import { parseFlags } from './lib/cli.mjs';

const { positional, flags } = parseFlags(process.argv.slice(2).map((a) => (a === '-o' ? '--out' : a)));
const input = positional[0];
let pathData = flags.get('path');
let size = null;

if (input) {
  const svg = fs.readFileSync(input, 'utf8');
  const viewBox = svg.match(/viewBox\s*=\s*"([^"]+)"/);
  if (viewBox) {
    const [, , w, h] = viewBox[1].trim().split(/[\s,]+/).map(Number);
    size = { width: w, height: h };
  }
  const d = svg.match(/\sd\s*=\s*"([^"]+)"/);
  if (!d) throw new Error(`${input}: no path data found`);
  pathData = d[1];
} else if (flags.get('size')) {
  const [w, h] = String(flags.get('size')).split(/[x×]/).map(Number);
  size = { width: w, height: h };
}

if (!pathData) {
  console.error('usage: svg-to-eps.mjs <file.svg> [-o out.eps] | --path "<d>" --size 444x532 -o out.eps');
  process.exit(1);
}

const scale = Number(flags.get('scale') ?? 1);
const gray = Number(flags.get('color') ?? 0);
const outFile = flags.get('out') ?? (input ? input.replace(/\.svg$/i, '.eps') : 'out.eps');

const ops = parsePath(pathData);
const ink = bounds(ops);
if (!size) size = { width: ink.maxX, height: ink.maxY };

// PostScript: y up, origin bottom left.
const toPs = (x, y) => `${num(x * scale)} ${num((size.height - y) * scale)}`;
const body = ops.map((op) => render(op)).filter(Boolean).join('\n');

const box = {
  x0: Math.floor(ink.minX * scale),
  y0: Math.floor((size.height - ink.maxY) * scale),
  x1: Math.ceil(ink.maxX * scale),
  y1: Math.ceil((size.height - ink.minY) * scale),
};

const eps = `%!PS-Adobe-3.0 EPSF-3.0
%%Creator: tools/svg-to-eps.mjs
%%Title: ${outFile}
%%CreationDate: ${new Date().toISOString().slice(0, 10)}
%%BoundingBox: ${box.x0} ${box.y0} ${box.x1} ${box.y1}
%%HiResBoundingBox: ${(ink.minX * scale).toFixed(3)} ${((size.height - ink.maxY) * scale).toFixed(3)} ${(ink.maxX * scale).toFixed(3)} ${((size.height - ink.minY) * scale).toFixed(3)}
%%LanguageLevel: 2
%%EndComments
${num(gray)} setgray
newpath
${body}
fill
%%EOF
`;

fs.writeFileSync(outFile, eps);
console.log(`${outFile}: ${ops.length} path operators · ${size.width} × ${size.height} units × ${scale} → BoundingBox ${box.x0} ${box.y0} ${box.x1} ${box.y1} (${((box.x1 - box.x0) / 72).toFixed(2)} × ${((box.y1 - box.y0) / 72).toFixed(2)} in) · ${(eps.length / 1024).toFixed(1)} kB`);

// --------------------------------------------------------------------------

/** PostScript has no exponent notation; keep numbers short and exact. */
function num(value) {
  const rounded = Math.round(value * 1000) / 1000;
  return Object.is(rounded, -0) ? '0' : String(rounded);
}

function render(op) {
  const p = (x, y) => toPs(x, y);
  switch (op.cmd) {
    case 'M': return `${p(op.x, op.y)} moveto`;
    case 'L': return `${p(op.x, op.y)} lineto`;
    case 'C': return `${p(op.x1, op.y1)} ${p(op.x2, op.y2)} ${p(op.x, op.y)} curveto`;
    case 'Z': return 'closepath';
    default: return '';
  }
}

function bounds(ops) {
  const xs = [];
  const ys = [];
  const add = (x, y) => { xs.push(x); ys.push(y); };
  for (const op of ops) {
    if (op.x === undefined) continue; // closepath carries no coordinates
    add(op.x, op.y);
    if (op.cmd === 'C') { add(op.x1, op.y1); add(op.x2, op.y2); }
  }
  return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
}

/**
 * Minimal SVG path reader for outline data: absolute and relative M/L/H/V/C/S
 * /Q/T/Z, converted to moveto/lineto/curveto/closepath.
 */
function parsePath(d) {
  const tokens = d.match(/[MmLlHhVvCcSsQqTtAaZz]|-?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g) ?? [];
  const out = [];
  let i = 0;
  let x = 0;
  let y = 0;
  let startX = 0;
  let startY = 0;
  let lastCubic = null; // control point for S/s
  let lastQuad = null; // control point for T/t
  let cmd = null;

  const args = (count) => {
    const values = [];
    for (let k = 0; k < count; k++) {
      const token = tokens[i++];
      if (token === undefined || /[MmLlHhVvCcSsQqTtAaZz]/.test(token)) throw new Error(`path data ends inside "${cmd}"`);
      values.push(Number(token));
    }
    return values;
  };

  while (i < tokens.length) {
    if (/[A-Za-z]/.test(tokens[i])) cmd = tokens[i++];
    const relative = cmd === cmd.toLowerCase();
    const up = cmd.toUpperCase();
    if (up === 'A') throw new Error('arc commands (A/a) are not supported');
    if (up === 'Z') {
      out.push({ cmd: 'Z' });
      x = startX;
      y = startY;
      lastCubic = lastQuad = null;
      continue;
    }
    if (up === 'M') {
      const [dx, dy] = args(2);
      x = relative ? x + dx : dx;
      y = relative ? y + dy : dy;
      startX = x;
      startY = y;
      out.push({ cmd: 'M', x, y });
      lastCubic = lastQuad = null;
      cmd = relative ? 'l' : 'L'; // implicit lineto after moveto
      continue;
    }
    if (up === 'L') {
      const [dx, dy] = args(2);
      x = relative ? x + dx : dx;
      y = relative ? y + dy : dy;
      out.push({ cmd: 'L', x, y });
      lastCubic = lastQuad = null;
      continue;
    }
    if (up === 'H' || up === 'V') {
      const [v] = args(1);
      if (up === 'H') x = relative ? x + v : v;
      else y = relative ? y + v : v;
      out.push({ cmd: 'L', x, y });
      lastCubic = lastQuad = null;
      continue;
    }
    if (up === 'C' || up === 'S') {
      let x1;
      let y1;
      let x2;
      let y2;
      if (up === 'C') {
        const [a, b, c, d, e, f] = args(6);
        x1 = relative ? x + a : a;
        y1 = relative ? y + b : b;
        x2 = relative ? x + c : c;
        y2 = relative ? y + d : d;
        x = relative ? x + e : e;
        y = relative ? y + f : f;
      } else {
        const [c, d, e, f] = args(4);
        x1 = lastCubic ? 2 * x - lastCubic.x : x;
        y1 = lastCubic ? 2 * y - lastCubic.y : y;
        x2 = relative ? x + c : c;
        y2 = relative ? y + d : d;
        x = relative ? x + e : e;
        y = relative ? y + f : f;
      }
      out.push({ cmd: 'C', x1, y1, x2, y2, x, y });
      lastCubic = { x: x2, y: y2 };
      lastQuad = null;
      continue;
    }
    if (up === 'Q' || up === 'T') {
      const px = x;
      const py = y;
      let qx;
      let qy;
      if (up === 'Q') {
        const [a, b, c, d] = args(4);
        qx = relative ? x + a : a;
        qy = relative ? y + b : b;
        x = relative ? x + c : c;
        y = relative ? y + d : d;
      } else {
        const [c, d] = args(2);
        qx = lastQuad ? 2 * x - lastQuad.x : x;
        qy = lastQuad ? 2 * y - lastQuad.y : y;
        x = relative ? x + c : c;
        y = relative ? y + d : d;
      }
      // quadratic → cubic
      out.push({
        cmd: 'C',
        x1: px + (2 / 3) * (qx - px),
        y1: py + (2 / 3) * (qy - py),
        x2: x + (2 / 3) * (qx - x),
        y2: y + (2 / 3) * (qy - y),
        x,
        y,
      });
      lastQuad = { x: qx, y: qy };
      lastCubic = null;
      continue;
    }
    throw new Error(`unsupported path command "${cmd}"`);
  }
  return out;
}
