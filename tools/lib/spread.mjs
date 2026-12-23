// Renders one opened double page (14 x 10 in = two 7 x 10 in pages) as a
// self-contained, printable HTML document.

import {
  escapeHtml, num, PAGE, COLUMN_PT, CHARSET_PT, LABEL_W, SAMPLE_LINES, DIAGRAM,
  CHARSET_LABEL_PT, CHARSET_LABEL_LEADING, CHARSET_GRID_GAP, CHARSET_REFERENCE_GAP,
} from './design.mjs';
import { metricsDiagram } from './diagram.mjs';
import { SAMPLE_TEXT } from './analysis.mjs';

const WEIGHT_NAMES = {
  100: 'Thin', 200: 'ExtraLight', 300: 'Light', 400: 'Regular', 500: 'Medium',
  600: 'SemiBold', 700: 'Bold', 800: 'ExtraBold', 900: 'Black',
};

const css = (model) => {
  // "spread": one 14 x 10 in sheet per specimen (the opened double page).
  // "split":  the same two pages as separate 7 x 10 in book pages.
  const split = model.sheet === 'split';
  const a = model.analysis;
  const charsetPt = a.charsetPt;
  const charsetLeading = +(charsetPt + 0.4).toFixed(2);
  const { glyphPt, demoPt, sample } = a;
  return `
  @page { size: ${split ? '7in 10in' : '14in 10in'}; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body { background: #8f8f8f; }
  .spread {
    --bg: ${model.climate.bg};
    --ink: ${model.climate.ink};
    --accent: ${model.climate.accent};
    --tint: ${model.climate.tint};
    position: relative;
    ${split ? 'width: 7in;' : 'width: 14in; height: 10in;'}
    display: ${split ? 'block' : 'flex'};
    background: var(--bg);
    color: var(--ink);
    overflow: hidden;
    -webkit-print-color-adjust: exact; print-color-adjust: exact;
  }
${model.fonts
  .map(
    (f) => `  @font-face {
    font-family: 'Specimen';
    src: url(data:font/woff2;base64,${f.woff2}) format('woff2');
    font-weight: ${f.variable ? `${f.min} ${f.max}` : f.weight}; font-style: normal; font-display: block;
  }`
  )
  .join('\n')}
  @font-face {
    font-family: 'Meta';
    src: url(data:font/woff2;base64,${model.metaWoff2}) format('woff2');
    font-weight: 400 600; font-style: normal; font-display: block;
  }
  .page { position: relative; width: 7in; height: 10in; display: flex; flex-direction: column; }
  .folio { position: absolute; bottom: .3in; right: ${PAGE.outer}in; font-family: 'Meta', sans-serif;
    font-size: 5.6pt; letter-spacing: .1em; text-transform: uppercase;
    color: color-mix(in srgb, var(--ink) 52%, var(--bg)); }
  .page.left { padding: ${PAGE.top}in ${PAGE.gutter}in ${PAGE.bottom}in ${PAGE.outer}in; }
  .page.right { padding: ${PAGE.top}in ${PAGE.outer}in ${PAGE.bottom}in ${PAGE.gutter}in; }
  .fold { position: absolute; left: 7in; top: 0; bottom: 0; width: 1px; background: rgba(0,0,0,.14); }
  .rule { height: 1.2pt; background: var(--accent); }

  /* ---- left page ---- */
  .eyebrow, .label { font-family: 'Meta', sans-serif; font-size: 6.4pt; letter-spacing: .16em;
    text-transform: uppercase; color: var(--accent); }
  .eyebrow { display: flex; gap: 6pt; align-items: baseline; }
  .eyebrow .sep { color: color-mix(in srgb, var(--ink) 35%, var(--bg)); letter-spacing: 0; }
  h1.name { font-family: 'Specimen', serif; font-weight: ${a.nameWeight}; font-size: 25pt; line-height: .96;
    margin: 6pt 0 0; letter-spacing: -.005em; }
  .family-meta { display: flex; flex-wrap: wrap; column-gap: 5pt; row-gap: 1pt;
    font-family: 'Meta', sans-serif; font-size: 6.7pt; line-height: 1.4;
    color: color-mix(in srgb, var(--ink) 78%, var(--bg)); margin-top: 5pt; }
  .family-meta .part { white-space: nowrap; }
  .character { font-family: 'Specimen', serif; font-weight: ${a.textWeight}; font-size: 9.6pt; line-height: 1.3; margin-top: 7pt; }
  .quote { margin: 10pt 0 0; font-family: 'Specimen', serif; font-weight: ${a.textWeight}; font-size: 13pt; line-height: 1.32;
    text-indent: -5pt; padding-left: 5pt; }
  .quote cite { display: block; margin-top: 3pt; font-family: 'Meta', sans-serif; font-style: normal;
    font-size: 6.2pt; letter-spacing: .04em; color: var(--accent); }
  .description { margin-top: 8pt; column-count: 2; column-gap: 15pt;
    font-family: 'Specimen', serif; font-weight: ${a.textWeight};
    font-size: ${model.descriptionPt}pt; line-height: ${model.descriptionLeading}pt;
    hyphens: auto; overflow-wrap: anywhere; }
  .description p { margin: 0 0 5pt; }
  section { margin-top: 14pt; }
  .section-head { display: flex; align-items: baseline; gap: 8pt; margin-bottom: 6pt; }
  .section-head .rule { flex: 1; height: .8pt; background: color-mix(in srgb, var(--accent) 55%, var(--bg)); }
  .metrics-panel { background: color-mix(in srgb, var(--tint) 62%, var(--bg));
    padding: ${DIAGRAM.panelPaddingTop}pt 7pt ${DIAGRAM.panelPaddingBottom}pt; }
  .diagram { display: block; width: 100%; height: auto; }
  .dim-label { font-family: 'Meta', sans-serif; font-size: ${DIAGRAM.labelSize}pt; fill: var(--accent); }
  .diagram-caption { font-family: 'Meta', sans-serif; font-size: ${DIAGRAM.captionPt}pt; line-height: 1.35; margin-top: 4pt;
    color: color-mix(in srgb, var(--ink) 62%, var(--bg)); }
  .glyphrows { display: flex; flex-direction: column; gap: 3pt; margin-bottom: 5pt; }
  .glyphrow { display: flex; align-items: baseline; gap: 9pt; }
  .glyphrow .gl { font-family: 'Meta', sans-serif; font-size: 6.1pt; color: var(--accent);
    letter-spacing: .06em; text-transform: uppercase; width: ${LABEL_W}pt; flex: none; }
  .glyphrow .gt { font-family: 'Specimen', serif; font-weight: ${a.textWeight}; font-size: ${glyphPt}pt; line-height: 1.05; white-space: nowrap; }
  .demos { display: grid; grid-template-columns: 1fr 1fr; column-gap: 14pt; row-gap: 3.5pt; }
  .demos.one { grid-template-columns: 1fr; }
  .demo { display: flex; align-items: baseline; gap: 9pt; }
  .demo .dl { font-family: 'Meta', sans-serif; font-size: 6.1pt; color: var(--accent);
    width: ${LABEL_W}pt; flex: none; white-space: nowrap; }
  .demo .dl b { font-weight: 600; letter-spacing: .04em; }
  .demo .dt { font-family: 'Specimen', serif; font-weight: ${a.textWeight}; font-size: ${demoPt}pt; line-height: 1.15; white-space: nowrap; }
  .footnote { font-family: 'Meta', sans-serif; font-size: 6pt; line-height: 1.45; margin-top: 6pt;
    color: color-mix(in srgb, var(--ink) 66%, var(--bg)); }
  .colophon { margin-top: auto; padding-top: 5pt; border-top: .6pt solid color-mix(in srgb, var(--ink) 20%, var(--bg));
    font-family: 'Meta', sans-serif; font-size: 5.8pt; line-height: 1.45;
    color: color-mix(in srgb, var(--ink) 66%, var(--bg)); display: flex; justify-content: space-between; gap: 12pt; }

  /* ---- right page ---- */
  .charset-head { display: flex; align-items: baseline; gap: 8pt; margin-bottom: 9pt; }
  .charset-head .label { flex: none; }
  .charset-head .hint { font-family: 'Meta', sans-serif; font-size: 6.2pt;
    color: color-mix(in srgb, var(--ink) 70%, var(--bg)); }
  .weights { flex: none; display: flex; flex-direction: column; }
  .weights.cols2 { display: grid; grid-template-columns: 1fr 1fr; column-gap: ${CHARSET_GRID_GAP}pt;
    grid-auto-flow: column; }
  .weights.reference { margin-bottom: ${CHARSET_REFERENCE_GAP}pt; }
  .weights.reference .charset { font-size: ${CHARSET_PT}pt; line-height: ${(CHARSET_PT + 0.2).toFixed(2)}pt; }
  .charset { font-family: 'Specimen', serif; font-size: ${charsetPt}pt; line-height: ${charsetLeading}pt;
    white-space: nowrap; font-feature-settings: 'kern' 1, 'liga' 1; }
  .wlabel { display: block; font-family: 'Specimen', serif;
    font-size: ${CHARSET_LABEL_PT}pt; line-height: ${CHARSET_LABEL_LEADING}pt;
    height: ${CHARSET_LABEL_LEADING}pt; /* fixed: font metrics must not change the grid */
    color: var(--accent); white-space: nowrap; }
  .wlabel .num { font-family: 'Meta', sans-serif; font-size: 6.4pt; letter-spacing: .08em; }
  .weights-note { font-family: 'Meta', sans-serif; font-size: 5.6pt; line-height: 1.4; margin-top: 5pt;
    color: color-mix(in srgb, var(--ink) 62%, var(--bg)); }
  .sample { margin-top: 10pt; }
  .sample .label { display: block; margin-bottom: 5pt; }
  .sample-cols { display: flex; gap: 16pt; }
  .sample-col { flex: 1 1 0; min-width: 0; }
  .sample-col .size { display: block; font-family: 'Meta', sans-serif; font-size: 5.8pt;
    letter-spacing: .1em; color: var(--accent); margin-bottom: 3pt; }
  .sample-text { font-family: 'Specimen', serif; font-weight: ${a.textWeight}; height: ${SAMPLE_LINES}lh; overflow: hidden; margin: 0; }

  @media screen {
    body { padding: 24px 0; }
    .spread { margin: 0 auto; box-shadow: 0 6px 28px rgba(0,0,0,.35); }
    ${split ? '.page.right { margin-top: 24px; }' : ''}
  }
  @media print {
    body { background: none; padding: 0; }
    .spread { margin: 0; box-shadow: none; }
    .fold { display: none; }
    ${split ? '.page.right { break-before: page; margin-top: 0; }' : ''}
  }
`;
};

function charsetBlock(entry) {
  const lines = entry.lines.map((l) => `<div>${escapeHtml(l.text)}</div>`).join('');
  return `<div class="wblock" style="font-weight:${entry.weight}">
  ${weightLabel(entry.weight)}
  <div class="charset">${lines}</div>
</div>`;
}

/** The legend above every example: the cut's name in its own weight. */
function weightLabel(weight) {
  return `<div class="wlabel">${escapeHtml(WEIGHT_NAMES[weight] ?? weight)} <span class="num">${weight}</span></div>`;
}

export function renderSpread(model) {
  const { analysis: a, climate } = model;
  const m = a.metrics;
  const upem = a.upem;
  const ptLabel = (pt) => num(pt, pt % 1 ? 1 : 0);

  const demoMarkup = a.demos
    .map(
      (d) => `<div class="demo">
  <span class="dl">${d.tag ? `<b>${escapeHtml(d.tag)}</b> ` : ''}${escapeHtml(d.label)}</span>
  <span class="dt"${d.tag ? ` style="font-feature-settings:'${d.tag}' 1"` : ''}>${escapeHtml(d.text)}</span>
</div>`
    )
    .join('\n');

  const glyphRowMarkup = a.glyphRows
    .map(
      (r) => `<div class="glyphrow"><span class="gl">${escapeHtml(r.label)}</span><span class="gt">${escapeHtml(r.text)}</span></div>`
    )
    .join('\n');

  const diagram = metricsDiagram({
    metrics: m,
    word: a.word,
    upem,
    widthPt: COLUMN_PT - 14, // panel width minus its 7 pt padding on both sides
    colors: { ink: climate.ink, accent: climate.accent },
  });

  const description = model.description.map((p) => `<p>${escapeHtml(p)}</p>`).join('\n');

  const charsetNote = a.charsetReduced
    ? `<div class="weights-note">* A ${CHARSET_PT}\u2009pt character set ${
        a.charsetReason === 'width'
          ? `is wider than the ${num(COLUMN_PT, 0)}\u2009pt column (longest line ${num(a.widestLinePt, 0)}\u2009pt at ${a.widestWeight})`
          : `does not fit the page height at ${a.weights.length} weights`
      } — set at ${ptLabel(a.charsetPt)}\u2009pt${a.charsetColumns === 2 ? ', two columns' : ''}${
        a.referenceBlock ? ', with the Regular cut repeated above at 20\u2009pt' : ''
      }.</div>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${escapeHtml(model.family)} — type specimen</title>
<style>${css(model)}</style>
</head>
<body>
<div class="spread">

  <div class="page left">
    <div class="eyebrow">
      <span>Google Fonts Specimen</span><span class="sep">/</span>
      <span>${escapeHtml(a.meta.category)}</span><span class="sep">/</span>
      <span>${escapeHtml(model.axisLabel)}</span>
    </div>

    <h1 class="name">${escapeHtml(model.family)}</h1>

    <div class="family-meta">${model.familyMetaParts
      .map((part, i) => `<span class="part">${escapeHtml(part)}${i < model.familyMetaParts.length - 1 ? ' \u00b7' : ''}</span>`)
      .join('')}</div>

    <div class="rule" style="margin-top:7pt"></div>

    <div class="character">${escapeHtml(model.character)}</div>

    <blockquote class="quote">${escapeHtml(model.quote.text)}<cite>${escapeHtml(model.quote.source)}</cite></blockquote>

    <div class="description">${description}</div>

    <section>
      <div class="section-head"><span class="label">Metrics</span><span class="rule"></span></div>
      <div class="metrics-panel">${diagram}<div class="diagram-caption">${escapeHtml(model.captionText)}</div></div>
    </section>

    <section>
      <div class="section-head"><span class="label">Glyphs</span><span class="rule"></span></div>
      <div class="glyphrows">${glyphRowMarkup}</div>
    </section>

    <section>
      <div class="section-head"><span class="label">Features</span><span class="rule"></span></div>
      <div class="demos${a.demoColumns === 1 ? ' one' : ''}">${demoMarkup}</div>
      ${model.footnoteText ? `<div class="footnote">${escapeHtml(model.footnoteText)}</div>` : ''}
    </section>

    <div class="colophon">
      <span>${escapeHtml(model.colophon)}</span>
      <span>${escapeHtml(model.spreadNumber)}</span>
    </div>
  </div>

  <div class="page right">
    <div class="charset-head">
      <span class="label">Character set</span>
      <span class="hint">${ptLabel(a.charsetPt)}${a.charsetReduced ? '*' : ''}\u2009pt${a.charsetColumns === 2 ? ' · two columns' : ''} · ${escapeHtml(a.weights.join(' / '))}${model.hasItalic ? ' · italics on a separate spread' : ''}</span>
    </div>
    ${a.referenceBlock ? `<div class="weights reference">${charsetBlock(a.referenceBlock)}</div>` : ''}
    <div class="weights${a.charsetColumns === 2 ? ' cols2' : ''}"${a.charsetColumns === 2 ? ` style="grid-template-rows: repeat(${Math.ceil(a.weights.length / 2)}, auto); row-gap: ${a.charsetRowGap}pt"` : ''}>
      ${a.perWeight.map(charsetBlock).join('\n')}
    </div>
    ${charsetNote}
    <div class="sample">
      <span class="label">Sample text</span>
      <div class="sample-cols">
        ${a.sample
          .map(
            (c) => `<div class="sample-col">
          <span class="size">${c.pt}\u2009pt</span>
          <p class="sample-text" style="font-size:${c.pt}pt; line-height:${c.leading}pt">${escapeHtml(SAMPLE_TEXT)}</p>
        </div>`
          )
          .join('\n        ')}
      </div>
    </div>
    <div class="folio">${escapeHtml(model.family)} · ${escapeHtml(model.folioRight)}</div>
  </div>

  <div class="fold"></div>
</div>
</body>
</html>
`;
}
