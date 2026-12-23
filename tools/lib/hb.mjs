// Thin, typed-ish wrapper around harfbuzzjs: font loading, instancing,
// shaping, metrics and glyph outlines. All coordinates stay in font units
// (upem) unless stated otherwise; the HTML layer scales them.

import fs from 'node:fs';
import * as hb from 'harfbuzzjs';

export const MetricsTag = hb.MetricsTag;

export function openFont(path) {
  const data = fs.readFileSync(path);
  const face = new hb.Face(new hb.Blob(data));
  return { data, face, upem: face.upem || 1000 };
}

export function faceFromBuffer(buffer) {
  const face = new hb.Face(new hb.Blob(new Uint8Array(buffer)));
  return { face, upem: face.upem || 1000 };
}

/** Advance widths per character in font units. Kerning is ignored, which
 *  makes every fit check a little conservative. */
export function makeAdvance(font) {
  const cache = new Map();
  return (text) => {
    let units = 0;
    for (const ch of text) {
      if (!cache.has(ch)) cache.set(ch, advance(font, ch));
      units += cache.get(ch);
    }
    return units;
  };
}

/** Instantiate a face at the given variation coordinates (e.g. {wght: 700}). */
export function instance(face, upem, variations = {}) {
  const font = new hb.Font(face);
  font.setScale(upem, upem);
  const vars = Object.entries(variations).map(([tag, value]) => new hb.Variation(tag, value));
  if (vars.length) font.setVariations(vars);
  return font;
}

export const feat = (tag, value = 1) =>
  new hb.Feature(tag, value, hb.Feature.GLOBAL_START, hb.Feature.GLOBAL_END);

export function shape(font, text, features = []) {
  const buffer = new hb.Buffer();
  buffer.addText(text);
  buffer.guessSegmentProperties();
  hb.shape(font, buffer, features);
  return buffer.getGlyphInfosAndPositions();
}

export const advance = (font, text, features = []) =>
  shape(font, text, features).reduce((sum, g) => sum + g.xAdvance, 0);

export const glyphIds = (font, text, features = []) =>
  shape(font, text, features).map((g) => g.codepoint).join(',');

export const gid = (font, ch) => font.glyph(ch.codePointAt(0));

/** Vertical + horizontal ink extents of a character, in font units (y up).
 *  harfbuzzjs reports yBearing as the top and a negative height going down. */
export function inkExtents(font, ch) {
  const id = gid(font, ch);
  if (id == null) return null;
  const e = font.glyphExtents(id);
  if (!e) return null;
  const top = Math.max(e.yBearing, e.yBearing + e.height);
  const bottom = Math.min(e.yBearing, e.yBearing + e.height);
  return {
    bottom,
    top,
    left: e.xBearing,
    right: e.xBearing + e.width,
    advance: font.glyphHAdvance(id),
  };
}

/** Outline of a character as SVG path data in font units (y up). */
export function outline(font, ch) {
  const id = gid(font, ch);
  return id == null ? null : font.glyphToPath(id);
}

export const metric = (font, tag) => font.getMetricPosition(tag);
export const hExtents = (font) => font.hExtents();
export const hasGlyph = (font, ch) => gid(font, ch) != null;
export const featureTags = (face, table = 'GSUB') => [...new Set(face.getTableFeatureTags(table))].sort();
