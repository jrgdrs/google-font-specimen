// Everything measured from the font binary: metrics, glyph outlines, the
// measuring word "Imperial", OpenType feature samples and fitted type sizes.

import * as hb from './hb.mjs';
import { makeAdvance } from './hb.mjs';
import {
  CHARSET_PT, CHARSET_MIN_PT, CHARSET_MAX_PT, CHARSET_LEADING, CHARSET_OVERHANG, COLUMN_PT,
  CHARSET_LABEL_LEADING, CHARSET_ROW_GAP_MAX, CHARSET_GRID_GAP, CHARSET_REFERENCE_GAP, CHARSET_NOTE_PT,
  DEMO_PT, GLYPH_PT, SAMPLE_SPACE, SAMPLE_COLUMNS, WEIGHTS_BUDGET_PT, DIAGRAM,
} from './design.mjs';

/** Character set lines in the form of Lino.html. */
export const CHARSET_LINES = [
  'abcdefghijklmnopqrstuvwxyz',
  'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  '0123456789 .,:;&\u2018\u2019\u00ab\u00bb\u00df&!?',
  'OHamburgefonstiv \u00e5\u00f6\u00fb',
];

/** The word set in the measuring diagram, with its natural spacing, plus the
 *  letters whose contours carry the measurements. */
export const DIAGRAM_WORD = 'Imperial';
const WORD_LETTERS = { cap: 'I', x: 'm', ascender: 'l', descender: 'p' };

/** Three lines of running text under the character sets (as in Lino.html). */
export const SAMPLE_TEXT =
  'Lorem ipsum dolor sit amet, consectetuer adipiscing elit. Aenean commodo ligula eget dolor. ' +
  'Aenean massa. Cum sociis natoque penatibus et magnis dis parturient montes, nascetur ridiculus mus. ' +
  'Donec quam felis, ultricies nec, pellentesque eu, pretium quis, sem. Nulla consequat massa quis enim. ' +
  'Donec pede justo, fringilla vel, aliquet nec, vulputate eget, arcu.';

/** Candidate OpenType features; lower priority = shown first. */
const FEATURE_DEMOS = [
  { tag: 'liga', label: 'Ligatures', text: 'fi fl ff ffi ffl', priority: 10 },
  { tag: 'onum', label: 'Oldstyle figures', text: '0123456789', priority: 20 },
  { tag: 'lnum', label: 'Lining figures', text: '0123456789', priority: 25 },
  { tag: 'tnum', label: 'Tabular figures', text: '1111 0000', priority: 30 },
  { tag: 'pnum', label: 'Proportional figures', text: '1111 0000', priority: 32 },
  { tag: 'zero', label: 'Slashed zero', text: '0 10 100', priority: 40 },
  { tag: 'frac', label: 'Fractions', text: '1/2 3/4 5/8', priority: 50 },
  { tag: 'sups', label: 'Superiors', text: 'x2 H2O 1st', priority: 60 },
  { tag: 'subs', label: 'Inferiors', text: 'H2O x2', priority: 62 },
  { tag: 'sinf', label: 'Scientific figures', text: 'H2O x2', priority: 64 },
  { tag: 'numr', label: 'Numerators', text: '1/2 3/4', priority: 66 },
  { tag: 'dnom', label: 'Denominators', text: '1/2 3/4', priority: 68 },
  { tag: 'smcp', label: 'Small caps', text: 'Hamburg Wien', priority: 70 },
  { tag: 'c2sc', label: 'Small caps (caps)', text: 'HAMBURG WIEN', priority: 72 },
  { tag: 'case', label: 'Case forms', text: 'H–H (H) 10/20', priority: 80 },
  { tag: 'ordn', label: 'Ordinals', text: '1o 2o 3a', priority: 85 },
  { tag: 'salt', label: 'Alternates', text: 'a g y', priority: 90 },
  { tag: 'ss01', label: 'Stylistic set 01', text: 'a g y', priority: 91 },
  { tag: 'ss02', label: 'Stylistic set 02', text: 'a g y', priority: 92 },
  { tag: 'ss03', label: 'Stylistic set 03', text: 'a g y', priority: 93 },
  { tag: 'dlig', label: 'Discretionary ligatures', text: 'ct st', priority: 95 },
];

/** How many feature rows the spread can hold (incl. the default figures row). */
const MAX_DEMOS = 8;

const GLYPH_ROW_LETTERS = ['A', 'a', 'R', 'Q', 'g', 'k', 'y', '&', '\u00df', '\u1e9e', '@', '\u20ac', '\u00e6', '\u0153'];
const GLYPH_ROW_FIGURES = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '.', ',', ':', ';', '!', '?'];

/** Round down to a quarter point, the smallest step the layout tolerates. */
const floor4 = (v) => Math.floor(v * 4) / 4;

/**
 * Measure one family: per-weight metrics and charset widths, the outlines of
 * "Imperial" for the measuring diagram, the OpenType features worth showing,
 * and the type sizes that make all of it fit the 7 x 10 in page.
 */
export function analyseFamily({ family, faceFor, weights, diagramWeight, gf, meta }) {
  const measured = weights.map((w) => {
    const { face, upem, variations } = faceFor(w);
    const font = hb.instance(face, upem, variations);
    return {
      weight: w,
      upem,
      advance: makeAdvance(font),
      hhea: hb.hExtents(font),
      capHeight: hb.metric(font, hb.MetricsTag.CAP_HEIGHT),
      xHeight: hb.metric(font, hb.MetricsTag.X_HEIGHT),
    };
  });

  // ---------------------------------------------------------------- charset
  // Standard size is 20 pt. A layout has to fit the column and the page; when
  // it does not, the size halves (10, then 5 pt) and the examples go into two
  // columns, with the Regular cut repeated above them at 20 pt. Sizes above
  // 20 pt may break the long alphabet lines so that a wider family can grow.
  const textWeight = closestWeight(weights, 400);
  const nameWeight = closestWeight(weights, 700);

  const widthLimit = COLUMN_PT * (1 + CHARSET_OVERHANG);
  const widthAt = (m, text, pt) => (m.advance(text) * pt) / m.upem;
  const cellWidth = (columns) => (columns === 2 ? (COLUMN_PT - CHARSET_GRID_GAP) / 2 : widthLimit);
  const layoutAt = (m, pt) =>
    CHARSET_LINES.flatMap((text) =>
      pt > CHARSET_PT ? wrapText((s) => widthAt(m, s, pt), text, widthLimit) : [text]
    );
  const blockHeight = (m, pt) => CHARSET_LABEL_LEADING + layoutAt(m, pt).length * (pt + CHARSET_LEADING);
  const widthOk = (pt, columns) =>
    measured.every((m) => layoutAt(m, pt).every((s) => widthAt(m, s, pt) <= cellWidth(columns)));
  const gridHeight = (pt, columns) => {
    const rows = columns === 2 ? chunk(measured, 2) : measured.map((m) => [m]);
    return rows.reduce((sum, row) => sum + Math.max(...row.map((m) => blockHeight(m, pt))), 0);
  };
  const referenceHeight =
    CHARSET_LABEL_LEADING + CHARSET_LINES.length * (CHARSET_PT + CHARSET_LEADING) + CHARSET_REFERENCE_GAP;

  const layoutFor = (pt) => {
    const single =
      widthOk(pt, 1) && gridHeight(pt, 1) <= WEIGHTS_BUDGET_PT ? { pt, columns: 1, reference: false } : null;
    let two = null;
    if (widthOk(pt, 2)) {
      const reference = pt < CHARSET_PT && widthOk(CHARSET_PT, 1);
      if (gridHeight(pt, 2) + (reference ? referenceHeight : 0) <= WEIGHTS_BUDGET_PT) {
        two = { pt, columns: 2, reference };
      }
    }
    // Below the standard size the two-column form, with the Regular cut
    // repeated above it at 20 pt, wins over a single narrow column.
    return pt < CHARSET_PT ? two ?? single : single ?? two;
  };

  let charsetLayout = layoutFor(CHARSET_PT);
  if (charsetLayout) {
    const doubled = layoutFor(CHARSET_PT * 2);
    if (doubled && doubled.columns === 1) charsetLayout = doubled;
  } else {
    charsetLayout =
      layoutFor(CHARSET_PT / 2) ?? layoutFor(CHARSET_PT / 4) ?? { pt: CHARSET_MIN_PT, columns: 1, reference: false };
  }

  const charsetPt = charsetLayout.pt;
  const charsetColumns = charsetLayout.columns;
  const charsetReference = charsetLayout.reference;
  const gridRows = charsetColumns === 2 ? Math.ceil(measured.length / 2) : measured.length;
  const usedHeight = gridHeight(charsetPt, charsetColumns) + (charsetReference ? referenceHeight : 0);
  const noteRoom = charsetPt < CHARSET_PT ? CHARSET_NOTE_PT : 0;
  const charsetRowGap = Math.max(
    0,
    Math.min(
      CHARSET_ROW_GAP_MAX,
      Math.floor((WEIGHTS_BUDGET_PT - usedHeight - noteRoom) / Math.max(1, gridRows - 1))
    )
  );

  const perWeight = measured.map((m) => {
    const lines = layoutAt(m, charsetPt).map((text) => ({ text, pt: widthAt(m, text, charsetPt) }));
    return {
      weight: m.weight,
      upem: m.upem,
      lines,
      maxLinePt: Math.max(...lines.map((l) => l.pt)),
      hhea: m.hhea,
      capHeight: m.capHeight,
      xHeight: m.xHeight,
    };
  });

  const referenceEntry = measured.find((m) => m.weight === textWeight) ?? measured[0];
  const referenceBlock = charsetReference
    ? {
        weight: referenceEntry.weight,
        lines: layoutAt(referenceEntry, CHARSET_PT).map((text) => ({
          text,
          pt: widthAt(referenceEntry, text, CHARSET_PT),
        })),
      }
    : null;

  const widest = perWeight.reduce((a, b) => (a.maxLinePt >= b.maxLinePt ? a : b));
  const charsetReason = charsetPt === CHARSET_PT ? null : widthOk(CHARSET_PT, 1) ? 'height' : 'width';
  const charsetOverhangPt = Math.max(0, widest.maxLinePt - COLUMN_PT);

  // ------------------------------------------------------------ other sizes
  // Everything that is measured by advance width (the measuring word, the
  // glyph rows, the feature samples) is rendered in the text weight, so it
  // must be measured in that cut, not in the lightest one.
  const diagram = perWeight.find((p) => p.weight === (diagramWeight ?? textWeight)) ?? perWeight[0];
  const diagramFace = faceFor(diagram.weight);
  const { upem } = diagramFace;
  const dFont = hb.instance(diagramFace.face, upem, diagramFace.variations);
  const ink = (ch) => hb.inkExtents(dFont, ch);
  const word = shapeWord(dFont, DIAGRAM_WORD);

  // Advances in the text weight, for text that has to be measured before it is
  // set: the description paragraphs and the meta line.
  const textEntry = measured.find((m) => m.weight === textWeight) ?? measured[0];
  const measure = (text, pt) => (textEntry.advance(text) * pt) / textEntry.upem;

  const metrics = {
    upem,
    weight: diagram.weight,
    capHeight: diagram.capHeight, // declared sCapHeight
    xHeight: diagram.xHeight, // declared sxHeight
    capInk: ink(WORD_LETTERS.cap).top,
    xInk: ink(WORD_LETTERS.x).top,
    ascenderInk: ink(WORD_LETTERS.ascender).top,
    descenderInk: ink(WORD_LETTERS.descender).bottom,
    wordInk: wordInk(ink),
    hheaAscender: diagram.hhea.ascender,
    hheaDescender: diagram.hhea.descender,
    hheaLineGap: diagram.hhea.lineGap,
    lineHeight: gf?.lineHeight ?? null,
  };

  // Same layout arithmetic as the diagram, so the left page can be planned.
  const diagramWidthPt = COLUMN_PT - 14;
  const diagramLettersX = DIAGRAM.labelW + 10;
  const diagramEmPt = Math.min(DIAGRAM.emPtMax, (diagramWidthPt - diagramLettersX - 6) / (word.advance / upem));
  const diagramTop = Math.max(metrics.ascenderInk, metrics.capInk, metrics.xInk, metrics.wordInk.top, 0) / upem;
  const diagramBottom = Math.min(metrics.descenderInk, metrics.wordInk.bottom, 0) / upem;
  const diagramHeightPt = (diagramTop + DIAGRAM.padTop - diagramBottom + DIAGRAM.padBottom) * diagramEmPt;

  const gsub = hb.featureTags(diagramFace.face, 'GSUB');
  const gpos = hb.featureTags(diagramFace.face, 'GPOS');
  const demos = detectFeatureDemos(dFont, gsub).map((d) => ({
    ...d,
    widthPt: (hb.advance(dFont, d.text, d.tag ? [hb.feat(d.tag, 1)] : []) * DEMO_PT) / upem,
  }));
  // Two sample columns fit when every sample stays inside half the text
  // column; otherwise one column, and the samples shrink if even that fails.
  const widestDemo = Math.max(...demos.map((d) => d.widthPt), 1);
  const demoColumns = widestDemo <= SAMPLE_SPACE.demo2 ? 2 : 1;
  const demoPt = Math.min(
    DEMO_PT,
    floor4((DEMO_PT * (demoColumns === 2 ? SAMPLE_SPACE.demo2 : SAMPLE_SPACE.demo1)) / widestDemo)
  );

  const glyphRows = [
    { label: 'Letters', text: GLYPH_ROW_LETTERS.filter((c) => hb.hasGlyph(dFont, c)).join(' ') },
    { label: 'Figures & punctuation', text: GLYPH_ROW_FIGURES.filter((c) => hb.hasGlyph(dFont, c)).join(' ') },
  ];
  const widestGlyphRow = Math.max(...glyphRows.map((r) => (hb.advance(dFont, r.text) * GLYPH_PT) / upem));
  const glyphPt = Math.min(GLYPH_PT, floor4((GLYPH_PT * SAMPLE_SPACE.glyph) / widestGlyphRow));

  return {
    family,
    upem,
    charsetPt,
    charsetColumns,
    charsetReference,
    charsetRowGap,
    referenceBlock,
    charsetReduced: charsetPt < CHARSET_PT,
    charsetReason,
    charsetOverhangPt,
    widestWeight: widest.weight,
    widestLinePt: widest.maxLinePt,
    unicodes: diagramFace.face.collectUnicodes().length,
    weights,
    perWeight,
    diagramWeight: diagram.weight,
    textWeight,
    nameWeight,
    metrics,
    measure,
    diagramHeightPt,
    word,
    demos,
    demoColumns,
    demoPt,
    glyphRows,
    glyphPt,
    sample: SAMPLE_COLUMNS,
    gsub,
    gpos,
    meta,
    maxLinePt: widest.maxLinePt,
  };
}

/** Split a list into rows of at most `size` items. */
function chunk(list, size) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/** Nearest available weight to a target (400 for text, 700 for the name). */
function closestWeight(weights, target) {
  return weights.reduce((a, b) => (Math.abs(b - target) < Math.abs(a - target) ? b : a));
}

/** Tallest and lowest contour of the measuring word. */
function wordInk(ink) {
  const drawn = [...new Set(DIAGRAM_WORD)].filter((c) => c !== ' ').map(ink).filter(Boolean);
  return {
    top: Math.max(...drawn.map((e) => e.top)),
    bottom: Math.min(...drawn.map((e) => e.bottom)),
  };
}

/** Break a line that is wider than the column, at spaces when it has them. */
function wrapText(widthOf, text, limitPt, maxSegments = 3) {
  let segments = [text];
  while (segments.length < maxSegments) {
    const index = segments.findIndex((s) => widthOf(s) > limitPt);
    if (index < 0) break;
    const segment = segments[index];
    const breaks = breakPoints(segment);
    if (!breaks.length) break;
    const middle = segment.length / 2;
    const at = breaks.reduce((a, b) => (Math.abs(b - middle) < Math.abs(a - middle) ? b : a));
    segments = [
      ...segments.slice(0, index),
      segment.slice(0, at).trim(),
      segment.slice(at).trim(),
      ...segments.slice(index + 1),
    ];
  }
  return segments;
}

function breakPoints(text) {
  const points = [];
  const spaced = text.includes(' ');
  for (let i = 1; i < text.length; i++) {
    if (text[i - 1] === ' ') points.push(i);
    else if (!spaced && i >= text.length * 0.25 && i <= text.length * 0.75) points.push(i);
  }
  return points;
}

/** Lay out a word with the font's own advances and kerning (no tracking). */
function shapeWord(font, text) {
  let cursor = 0;
  const glyphs = hb.shape(font, text).map((g) => {
    const glyph = { path: font.glyphToPath(g.codepoint), x: cursor + g.xOffset, y: g.yOffset };
    cursor += g.xAdvance;
    return glyph;
  });
  return { glyphs, advance: cursor };
}

function detectFeatureDemos(font, gsub) {
  const present = new Set(gsub);
  const rows = [];
  for (const candidate of FEATURE_DEMOS) {
    if (!present.has(candidate.tag)) continue;
    const on = hb.glyphIds(font, candidate.text, [hb.feat(candidate.tag, 1)]);
    const off = hb.glyphIds(font, candidate.text, [hb.feat(candidate.tag, 0)]);
    if (on === off) continue; // feature is inert for this sample text
    rows.push({ ...candidate, standard: on === hb.glyphIds(font, candidate.text) });
  }
  rows.sort((a, b) => a.priority - b.priority);
  const hasFigureFeature = rows.some((r) =>
    ['onum', 'lnum', 'tnum', 'pnum', 'zero', 'frac', 'sups', 'subs', 'sinf', 'numr', 'dnom'].includes(r.tag)
  );
  const kept = rows.slice(0, MAX_DEMOS - (hasFigureFeature ? 1 : 0));
  if (hasFigureFeature) kept.unshift({ tag: null, label: 'Figures · default', text: '0123456789' });
  return kept;
}
