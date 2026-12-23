// The measuring diagram: the word "Imperial" in the font's own spacing, with
// x-height, cap height, ascender and descender rules drawn across it.
// All coordinates are pt (1/72 in); the SVG is placed at its natural size.

import { num, DIAGRAM } from './design.mjs';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

export function metricsDiagram({ metrics, word, upem, widthPt, colors }) {
  const { emPtMax, padTop, padBottom, labelW, labelSize } = DIAGRAM;
  const { ink, accent } = colors;
  const lineX0 = labelW + 6;
  const lineX1 = widthPt;
  const lettersX = lineX0 + 4;

  // The word is set as large as the remaining width allows, in its own spacing.
  const wordAdvanceEm = word.advance / upem;
  const emPt = Math.min(emPtMax, (lineX1 - lettersX - 6) / wordAdvanceEm);

  // The frame hugs the drawn word: a little air above the tallest and below
  // the lowest contour.
  const topValue = Math.max(metrics.ascenderInk, metrics.capInk, metrics.xInk, metrics.wordInk.top, 0) / upem;
  const bottomValue = Math.min(metrics.descenderInk, metrics.wordInk.bottom, 0) / upem;
  const emTop = topValue + padTop;
  const emBottom = bottomValue - padBottom;
  const heightPt = (emTop - emBottom) * emPt;
  const baseline = emTop * emPt;
  const scale = emPt / upem;
  const y = (value) => baseline - value * emPt;

  const letters = word.glyphs
    .map(
      (g) =>
        `<g transform="translate(${(lettersX + g.x * scale).toFixed(2)} ${(baseline - g.y * scale).toFixed(2)})` +
        ` scale(${scale.toFixed(6)} ${(-scale).toFixed(6)})"><path d="${g.path}" fill="${ink}"/></g>`
    )
    .join('\n');
  // Measurements in thousandths of the em (units per 1000), as in font tools.
  const perMille = (units) => Math.round((units / upem) * 1000);
  const rules = [
    { value: metrics.ascenderInk / upem, label: `asc ${perMille(metrics.ascenderInk)}`, kind: 'dashed' },
    { value: metrics.capInk / upem, label: `caps ${perMille(metrics.capInk)}`, kind: 'solid' },
    { value: metrics.xInk / upem, label: `x ${perMille(metrics.xInk)}`, kind: 'solid' },
    { value: 0, label: 'base 0', kind: 'baseline' },
    { value: metrics.descenderInk / upem, label: `desc ${num(perMille(metrics.descenderInk), 0)}`, kind: 'solid' },
  ];

  const strokeFor = (kind) =>
    kind === 'baseline' ? `stroke="${ink}" stroke-width="0.9"`
      : kind === 'dashed' ? `stroke="${accent}" stroke-width="0.7" stroke-dasharray="3 2"`
        : `stroke="${accent}" stroke-width="0.7"`;

  // Labels sit on their rule; where rules run too close together (ascender and
  // cap height often do) the label moves up and a tick keeps the link visible.
  const gap = labelSize * 1.4;
  const placed = [];
  let previous = Infinity;
  for (let i = rules.length - 1; i >= 0; i--) {
    placed[i] = Math.min(y(rules[i].value), previous - gap);
    previous = placed[i];
  }

  const ruleMarkup = rules
    .map((r, i) => {
      const ruleY = y(r.value);
      const labelY = placed[i];
      const tick =
        Math.abs(labelY - ruleY) > 0.8
          ? `<line x1="${labelW + 3}" y1="${labelY.toFixed(2)}" x2="${labelW + 3}" y2="${ruleY.toFixed(2)}" stroke="${accent}" stroke-width="0.4" stroke-opacity="0.75"/>`
          : '';
      const label = `<text x="${labelW}" y="${(labelY + labelSize * 0.35).toFixed(2)}" text-anchor="end" class="dim-label">${esc(r.label)}</text>`;
      return (
        `<line x1="${lineX0}" y1="${ruleY.toFixed(2)}" x2="${lineX1}" y2="${ruleY.toFixed(2)}" ${strokeFor(r.kind)}/>` +
        `${label}${tick}`
      );
    })
    .join('\n');

  return `<svg class="diagram" viewBox="0 0 ${widthPt.toFixed(1)} ${heightPt.toFixed(1)}" width="${widthPt.toFixed(1)}" height="${heightPt.toFixed(1)}" role="img" aria-label="Metrics: cap height, x-height, ascender and descender">
${ruleMarkup}
${letters}
</svg>`;
}
