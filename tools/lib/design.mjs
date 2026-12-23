// Colour climates (one per spread), page geometry and small HTML helpers.

/** Book format: 7 x 10 in pages; a specimen is one opened double page.
 *  Outer margins are generous, the gutter leaves 2.8 cm of spine at the fold. */
export const PAGE = { w: 7, h: 10, outer: 0.56, gutter: 0.55, top: 0.59, bottom: 0.59 };

/** Text column of one page, and the full height available inside a page. */
export const COLUMN_PT = (PAGE.w - PAGE.outer - PAGE.gutter) * 72;
export const PAGE_CONTENT_PT = (PAGE.h - PAGE.top - PAGE.bottom) * 72;

/** Character set size: start at 20 pt, halve while it does not fit, double
 *  while the doubled size still fits (5 / 10 / 20 / 40 / 80 pt). */
export const CHARSET_PT = 20;
export const CHARSET_MIN_PT = 5;
export const CHARSET_MAX_PT = 80;
export const CHARSET_LEADING = 0.2; // pt added to the size for line spacing
/** Legend above every example (pt): line height and the gap between rows.
 *  The line height is a round px value, so Chrome keeps it exactly. */
export const CHARSET_LABEL_PT = 9;
export const CHARSET_LABEL_LEADING = 12;
export const CHARSET_ROW_GAP_MAX = 22;
export const CHARSET_GRID_GAP = 16; // gap between the two example columns
export const CHARSET_REFERENCE_GAP = 12; // above the two-column block
/** The longest character set line may run this far (as a fraction of the
 *  column) into the outer margin, so a hair too wide does not force a halving. */
export const CHARSET_OVERHANG = 0.02;

/** Budget of the right page, in pt. */
export const RIGHT_HEADER_PT = 16.5; // section label plus its 9 pt gap
export const FOLIO_PT = 0; // the folio sits below the text area, in the margin

/** The sample text: three lines in each of two columns, at two sizes,
 *  set solid-ish with 110 % leading. */
export const SAMPLE_LINES = 3;
export const SAMPLE_LEADING_RATIO = 1.1;
export const SAMPLE_COLUMNS = [12, 16].map((pt) => ({
  pt,
  leading: +(pt * SAMPLE_LEADING_RATIO).toFixed(2),
}));
/** Whole sample block as it renders: margin, label, per-column size, lines. */
export const SAMPLE_BLOCK_PT =
  10 + 12.5 + 10.5 + Math.max(...SAMPLE_COLUMNS.map((c) => c.leading)) * SAMPLE_LINES;
/** Room for the footnote below the examples, when one is printed. */
export const CHARSET_NOTE_PT = 18;

/** Height the weight blocks may take before the sample text gets its room. */
export const WEIGHTS_BUDGET_PT = PAGE_CONTENT_PT - RIGHT_HEADER_PT - SAMPLE_BLOCK_PT - 8;

/** Measuring diagram: label column, em size cap and the air around the word
 *  (fractions of the em), plus the panel around it (pt). */
export const DIAGRAM = {
  labelW: 46,
  labelSize: 6.2,
  emPtMax: 95,
  padTop: 0.07,
  padBottom: 0.07,
  panelPaddingTop: 12,
  panelPaddingBottom: 11,
  captionPt: 5.8,
  captionLines: 2,
};

/** Left page model (pt): everything around the description text. Used to
 *  decide how much of an article still fits above the fold. */
export const LEFT_PAGE = {
  eyebrow: 8,
  nameGap: 5,
  name: 31,
  metaRow: 9.4,
  metaGap: 5,
  ruleGap: 9,
  characterRow: 12.5,
  characterGap: 7,
  quoteRow: 17.2,
  citeRow: 9,
  quoteGap: 10,
  sectionGap: 14,
  sectionHead: 15,
  captionRow: 7.8,
  footnoteRow: 8.7,
  colophonPad: 6,
  colophonRow: 8.4,
  descriptionGap: 8,
  safety: 6,
  description: { pt: 9, leadingRatio: 1.42, paragraphGap: 5, columns: 2, columnGap: 15 },
};

/** Type size of the feature samples and of the large glyph rows (pt). */
export const DEMO_PT = 13;
export const GLYPH_PT = 26;

/** Width of the label column in the glyph rows and in the sample rows (pt). */
export const LABEL_W = 88;

/** Space left for a sample, minus the label column (keep in sync with the
 *  .glyphrows / .demos rules in spread.mjs). */
export const SAMPLE_SPACE = {
  glyph: COLUMN_PT - LABEL_W - 9,
  demo1: COLUMN_PT - LABEL_W - 8,
  demo2: (COLUMN_PT - 14) / 2 - LABEL_W - 9,
};

/** bg = sheet background, ink = text, accent = rules/labels/measuring, tint = panels. */
export const CLIMATES = [
  { name: 'Papier & Zinnober', bg: '#EFE9DE', ink: '#1A1917', accent: '#A83C1E', tint: '#FFFFFF' },
  { name: 'Kalk & Indigo', bg: '#E9EAE6', ink: '#14161A', accent: '#23477F', tint: '#FFFFFF' },
  { name: 'Sand & Ocker', bg: '#F0E7D6', ink: '#211D16', accent: '#8A5B12', tint: '#FFFFFF' },
  { name: 'Nebel & Petrol', bg: '#E6EBEA', ink: '#101A19', accent: '#0F5A55', tint: '#FFFFFF' },
  { name: 'Rosé & Wein', bg: '#F1E7E4', ink: '#1D1517', accent: '#7A2E3F', tint: '#FFFFFF' },
  { name: 'Taubengrau & Orange', bg: '#EBEAE7', ink: '#17181A', accent: '#C0551B', tint: '#FFFFFF' },
  { name: 'Mint & Tannengrün', bg: '#E7EDE7', ink: '#121A13', accent: '#1F5C33', tint: '#FFFFFF' },
  { name: 'Kreide & Ultramarin', bg: '#EDEDF1', ink: '#15151C', accent: '#33308C', tint: '#FFFFFF' },
  { name: 'Ockerpapier & Schwarz', bg: '#EDE4D3', ink: '#16130E', accent: '#2A2A2A', tint: '#FFFFFF' },
  { name: 'Blassblau & Karmin', bg: '#E6EAEF', ink: '#131820', accent: '#A3243C', tint: '#FFFFFF' },
  { name: 'Elfenbein & Bronze', bg: '#F0EAD9', ink: '#1B1710', accent: '#7A5C2E', tint: '#FFFFFF' },
  { name: 'Zartgrau & Cyan', bg: '#E9ECEE', ink: '#12171B', accent: '#10637F', tint: '#FFFFFF' },
];

export function climateFor(name, explicit) {
  if (explicit) {
    const hit = CLIMATES.find((c) => c.name.toLowerCase().startsWith(String(explicit).toLowerCase()));
    if (!hit) throw new Error(`unknown climate "${explicit}"`);
    return hit;
  }
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.codePointAt(0)) >>> 0;
  return CLIMATES[hash % CLIMATES.length];
}

export const escapeHtml = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Number formatting: fixed decimals, typographic minus. */
export const num = (value, digits = 3) => {
  const n = Number(value);
  const s = Math.abs(n).toFixed(digits);
  return n < 0 ? `\u2212${s}` : s;
};

/** Latin units -> pt. */

