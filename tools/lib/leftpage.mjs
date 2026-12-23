// How much of an article still fits on the left page. The description is the
// only elastic block there, so it is measured with real advances and trimmed
// by sentence until it fits the two columns above the colophon.

import { COLUMN_PT, PAGE_CONTENT_PT, LEFT_PAGE, DIAGRAM } from './design.mjs';
import { makeAdvance, instance } from './hb.mjs';

const DESC = LEFT_PAGE.description;
const DESCRIPTION_SIZES = [DESC.pt, 8.5, 8, 7.5];

/** Lines a text takes in a column of the given width. */
function rowsOf(measureAt, text, pt, width) {
  if (!text) return 0;
  return Math.max(1, Math.ceil(measureAt(text, pt) / width));
}

/**
 * Fit the description into the left page. Returns the paragraphs to set, the
 * size they are set in, and the budget they had.
 */
export function fitLeftPage(analysis, { description, curated = false, metaMeasure, metaParts, character, quote, caption, footnote, colophon, spreadNumber }) {
  const measure = analysis.measure;
  const panelWidth = COLUMN_PT - 14; // the metrics panel has 7 pt padding each side

  const rows = {
    meta: rowsOf(metaMeasure, metaParts.join(' \u00b7 '), 6.7, COLUMN_PT),
    character: rowsOf(measure, character, 9.6, COLUMN_PT),
    quote: rowsOf(measure, quote.text, 13, COLUMN_PT),
    caption: rowsOf(metaMeasure, caption, DIAGRAM.captionPt, panelWidth),
    footnote: rowsOf(metaMeasure, footnote, 6, COLUMN_PT),
    colophon: rowsOf(metaMeasure, `${colophon} ${spreadNumber}`, 5.8, COLUMN_PT),
  };

  const demoRows = analysis.demoColumns === 2 ? Math.ceil(analysis.demos.length / 2) : analysis.demos.length;
  const metricsSection =
    LEFT_PAGE.sectionHead +
    analysis.diagramHeightPt +
    DIAGRAM.panelPaddingTop +
    DIAGRAM.panelPaddingBottom +
    rows.caption * LEFT_PAGE.captionRow +
    4;
  const glyphSection =
    LEFT_PAGE.sectionHead +
    analysis.glyphRows.length * analysis.glyphPt * 1.05 +
    (analysis.glyphRows.length - 1) * 3;
  const featuresSection =
    LEFT_PAGE.sectionHead +
    demoRows * analysis.demoPt * 1.15 +
    (demoRows - 1) * 3.5 +
    (rows.footnote ? rows.footnote * LEFT_PAGE.footnoteRow + 6 : 0);

  const fixedPt =
    LEFT_PAGE.eyebrow +
    LEFT_PAGE.nameGap +
    LEFT_PAGE.name +
    rows.meta * LEFT_PAGE.metaRow +
    LEFT_PAGE.metaGap +
    LEFT_PAGE.ruleGap +
    rows.character * LEFT_PAGE.characterRow +
    LEFT_PAGE.characterGap +
    rows.quote * LEFT_PAGE.quoteRow +
    LEFT_PAGE.citeRow +
    LEFT_PAGE.quoteGap +
    3 * LEFT_PAGE.sectionGap +
    metricsSection +
    glyphSection +
    featuresSection +
    LEFT_PAGE.colophonPad +
    rows.colophon * LEFT_PAGE.colophonRow;

  const budgetPt = PAGE_CONTENT_PT - fixedPt - LEFT_PAGE.descriptionGap - LEFT_PAGE.safety;

  const attempt = (pt) => {
    const leading = pt * DESC.leadingRatio;
    const trimmed = trimToFit(description, { measure, pt, leading, budgetPt });
    const kept = trimmed.join('').length / Math.max(1, description.join('').length);
    return { paragraphs: trimmed, pt, leading: +leading.toFixed(2), kept, budgetPt, rows };
  };

  let best;
  if (curated) {
    // A written text is not cut: shrink the type instead, as little as possible.
    for (const pt of DESCRIPTION_SIZES) {
      best = attempt(pt);
      if (best.kept >= 0.999) break;
    }
  } else {
    // Article text is only a summary: keep the standard size and cut it back,
    // so that the description sits at the same size on every spread.
    best = attempt(DESC.pt);
  }
  return { ...best, trimmed: best.kept < 0.999 };
}

/** Drop sentences from the end until the two columns fit the budget. */
function trimToFit(paragraphs, { measure, pt, leading, budgetPt }) {
  const columnWidth = (COLUMN_PT - DESC.columnGap) / DESC.columns;
  const kept = paragraphs.map((p) => p.trim()).filter(Boolean);
  const height = (list) => {
    const lines = list.reduce((sum, p) => sum + rowsOf((t) => measure(t, pt), p, pt, columnWidth), 0);
    return Math.ceil(lines / DESC.columns) * leading + Math.max(0, list.length - 1) * DESC.paragraphGap;
  };
  while (kept.length && height(kept) > budgetPt) {
    const last = kept[kept.length - 1];
    const sentences = last.split(/(?<=[.!?])\s+/);
    if (sentences.length > 1) kept[kept.length - 1] = sentences.slice(0, -1).join(' ');
    else kept.pop();
  }
  return kept;
}

/** Measure helper for the meta font (Inter): used for every caption, label
 *  and the meta line, which are not set in the specimen font. */
export function metaMeasurer({ face, upem }) {
  const advance = makeAdvance(instance(face, upem));
  return (text, pt) => (advance(text) * pt) / upem;
}
