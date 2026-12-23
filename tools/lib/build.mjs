// The build pipeline for one specimen double page, shared by the single
// spread CLI (tools/build-spread.mjs) and the book CLI (tools/build-book.mjs).

import fs from 'node:fs';
import path from 'node:path';
import subsetFont from 'subset-font';

import { loadFamily, loadMetaFont, articleParagraphs, slug } from './googlefonts.mjs';
import { openFont, faceFromBuffer } from './hb.mjs';
import { fitLeftPage, metaMeasurer } from './leftpage.mjs';
import { printToPdf } from './pdf.mjs';
import { analyseFamily, DIAGRAM_WORD } from './analysis.mjs';
import { climateFor, num, CHARSET_PT, CHARSET_MIN_PT, COLUMN_PT, SAMPLE_COLUMNS } from './design.mjs';
import { renderSpread } from './spread.mjs';

export const WEIGHT_NAMES = {
  100: 'Thin', 200: 'ExtraLight', 300: 'Light', 400: 'Regular', 500: 'Medium',
  600: 'SemiBold', 700: 'Bold', 800: 'ExtraBold', 900: 'Black',
};

const CATEGORY_LABELS = {
  SERIF: 'Serif', SANS_SERIF: 'Sans Serif', DISPLAY: 'Display', HANDWRITING: 'Handwriting',
  MONOSPACE: 'Monospace', SERIF_DISPLAY: 'Display Serif',
};

/** Families that are not settable specimens (icon fonts, no Latin coverage).
 *  Includes the letters of the measuring word "Imperial". */
const REQUIRED_GLYPHS = [...new Set(['H', 'n', 'p', '0', ...DIAGRAM_WORD])];

/**
 * Build one spread. Returns a result object instead of throwing for content
 * problems, so a whole book can be built unattended.
 */
export async function buildSpread(family, { outDir = 'out', cacheDir = 'build', sheet = 'spread', pdf: withPdf = true } = {}) {
  try {
    const data = await loadFamily(family, { cacheDir });
    const romanFiles = data.fonts.filter((f) => f.style === 'normal');
    if (!romanFiles.length) throw new Error('no upright font file');
    const hasItalic = data.fonts.some((f) => f.style === 'italic');
    const opened = romanFiles.map((f) => ({ weight: f.weight, ...openFont(f.path) }));
    const byWeight = new Map(opened.map((o) => [o.weight, o]));
    // Variable families ship one file for every cut; static families one per cut.
    // Some variable families have no weight axis at all (rotation, width …);
    // they are shown in their default instance.
    const faceFor = (weight) => {
      if (data.variable) {
        return {
          face: opened[0].face,
          upem: opened[0].upem,
          variations: data.axis ? { wght: weight } : {},
        };
      }
      const hit = byWeight.get(weight) ?? opened[0];
      return { face: hit.face, upem: hit.upem, variations: {} };
    };

    // Icon and emoji families have no Latin letters to set a specimen from;
    // check before measuring, so the analysis never meets a missing glyph.
    const cmap = opened[0].face.collectUnicodes();
    const missing = REQUIRED_GLYPHS.filter((ch) => !cmap.includes(ch.codePointAt(0)));
    if (missing.length) throw new Error(`no Latin coverage (missing ${missing.join(' ')})`);

    const overridesPath = path.join('data', 'families', `${slug(family)}.json`);
    const overrides = fs.existsSync(overridesPath) ? JSON.parse(fs.readFileSync(overridesPath, 'utf8')) : {};

    const weights = data.weights;
    const axis = data.axis;
    const year = (data.meta.dateAdded ?? '').slice(0, 4);

    const analysis = analyseFamily({
      family,
      faceFor,
      weights,
      diagramWeight: overrides.diagramWeight,
      gf: data.gf,
      meta: data.meta,
    });

    const diagramWeightName = WEIGHT_NAMES[analysis.diagramWeight] ?? String(analysis.diagramWeight);
    const weightList = `${weights[0]}–${weights[weights.length - 1]}`;
    const category = CATEGORY_LABELS[data.meta.category] ?? data.meta.category;

    const model = {
      family,
      sheet,
      climate: climateFor(family, overrides.climate),
      analysis,
      diagramWeightName,
      axisLabel: axis ? `Variable ${axis.tag} ${weightList}` : 'Static weights',
      hasItalic,
      character: overrides.character ?? `${category} · ${weights.length} weights ${weightList}`,
      quote: overrides.quote ?? {
        text: '\u201cThe quick brown fox jumps over the lazy dog.\u201d',
        source: 'Specimen line',
      },
      description: overrides.description ?? pickDescription(articleParagraphs(data.article)),
      // One row, if it fits: the axis is already named in the eyebrow, and the
      // "menu" subset is a Google Fonts detail, not a typographic one.
      familyMetaParts: [
        data.meta.designer,
        year,
        category,
        `${weights.length} weights ${weightList}${hasItalic ? ' + italics' : ''}`,
        coverageLabel(data.meta.subsets),
        `License ${licenseLabel(data.meta.license)}`,
      ].filter(Boolean),
      colophon: `Source: ${data.sourceUrl} · Typeface: ${data.meta.license} (${data.meta.designer}, ${year}) · Metrics diagram at ${diagramWeightName}`,
      spreadNumber: overrides.spreadNumber ?? 'Sample spread 1',
      folioRight: `${weights[0]}–${weights[weights.length - 1]} · ${num(analysis.charsetPt, analysis.charsetPt % 1 ? 1 : 0)} pt`,
      fonts: [],
      metaWoff2: '',
    };

    if (!model.description.length) {
      model.description = [
        `${family} is a typeface from the Google Fonts catalogue (${category}), designed by ${data.meta.designer}.`,
      ];
    }

    // ------------------------------------------------------- left page fit
    const otherFeatures = analysis.gsub.filter((t) => !analysis.demos.some((d) => d.tag === t));
    model.captionText =
      `Contours at ${diagramWeightName} · declared sx ${Math.round((analysis.metrics.xHeight / analysis.upem) * 1000)}` +
      ` · cap ${Math.round((analysis.metrics.capHeight / analysis.upem) * 1000)} (per 1000 em) · UPM ${analysis.upem}`;
    model.footnoteText = otherFeatures.length ? `Further OpenType features: ${otherFeatures.join(' · ')}` : null;

    const metaFont = await loadMetaFont({ cacheDir });
    const fit = fitLeftPage(analysis, {
      description: model.description,
      curated: Boolean(overrides.description),
      metaMeasure: metaMeasurer(faceFromBuffer(metaFont.data)),
      metaParts: model.familyMetaParts,
      character: model.character,
      quote: model.quote,
      caption: model.captionText,
      footnote: model.footnoteText,
      colophon: model.colophon,
      spreadNumber: model.spreadNumber,
    });
    model.description = fit.paragraphs;
    model.descriptionPt = fit.pt;
    model.descriptionLeading = fit.leading;

    // -------------------------------------------------------------- webfonts
    const pageText = extractText(renderSpread(model));
    const toWoff2 = async (buf) =>
      (await subsetFont(buf, pageText, { targetFormat: 'woff2', noHinting: true })).toString('base64');

    model.fonts = data.variable
      ? [{
          variable: true,
          min: axis?.min ?? weights[0],
          max: axis?.max ?? weights[weights.length - 1],
          woff2: await toWoff2(opened[0].data),
        }]
      : await Promise.all(
          opened.map(async (o) => ({ weight: o.weight, variable: false, woff2: await toWoff2(o.data) }))
        );
    model.metaWoff2 = await toWoff2(metaFont.data);

    const html = renderSpread(model);
    fs.mkdirSync(outDir, { recursive: true });
    const name = `${family.replace(/[^\w]+/g, '-')}${sheet === 'split' ? '-7x10' : ''}`;
    const outFile = path.join(outDir, `${name}.html`);
    fs.writeFileSync(outFile, html);

    let pdf = null;
    let pdfError = null;
    if (withPdf) {
      try {
        pdf = await printToPdf(outFile, path.join(outDir, 'pdf', `${name}.pdf`));
      } catch (error) {
        pdfError = error.message;
      }
    }

    const widest = analysis.perWeight.reduce((a, b) => (a.maxLinePt >= b.maxLinePt ? a : b));
    const specimenBytes = model.fonts.reduce((a, f) => a + f.woff2.length, 0);
    const smallestLinePt = (widest.maxLinePt * CHARSET_MIN_PT) / CHARSET_PT;

    return {
      family,
      ok: true,
      outFile,
      bytes: html.length,
      weights: {
        count: weights.length,
        list: weightList,
        hasItalic,
        variable: data.variable,
        upem: analysis.upem,
        unicodes: analysis.unicodes,
      },
      diagramWeightName,
      metrics: analysis.metrics,
      charset: {
        pt: analysis.charsetPt,
        columns: analysis.charsetColumns,
        reference: analysis.charsetReference,
        reduced: analysis.charsetReduced,
        reason: analysis.charsetReason,
        overhangPt: analysis.charsetOverhangPt,
        lines: analysis.perWeight.reduce((a, p) => a + p.lines.length, 0),
        widestPt: widest.maxLinePt,
        widestWeight: widest.weight,
      },
      samples: {
        columns: SAMPLE_COLUMNS,
        glyphPt: analysis.glyphPt,
        demoPt: analysis.demoPt,
        demoColumns: analysis.demoColumns,
      },
      features: {
        shown: analysis.demos.map((d) => d.tag ?? 'default'),
        further: analysis.gsub.filter((t) => !analysis.demos.some((d) => d.tag === t)),
      },
      description: { pt: fit.pt, leading: fit.leading, budgetPt: fit.budgetPt, trimmed: fit.trimmed },
      woff2: { cuts: model.fonts.length, bytes: specimenBytes, metaBytes: model.metaWoff2.length },
      pdf: pdf ? { file: pdf.file, pages: pdf.pages, sizes: pdf.sizes, bytes: pdf.bytes } : null,
      warnings: [
        ...(smallestLinePt > COLUMN_PT
          ? [`even ${CHARSET_MIN_PT} pt overflows the ${COLUMN_PT.toFixed(1)} pt column (${smallestLinePt.toFixed(1)} pt)`]
          : []),
        ...(pdfError ? [`PDF: ${pdfError}`] : []),
      ],
    };
  } catch (error) {
    return { family, ok: false, error: error.message };
  }
}

/** Human readable report lines for one built spread. */
export function reportLines(r) {
  if (!r.ok) return [`${r.family}: FEHLER — ${r.error}`];
  const upem = r.weights.upem;
  const m = r.metrics;
  const fmt = (v) => num(v, v % 1 ? 1 : 0);
  return [
    `${r.family}: ${r.weights.count} weights ${r.weights.list}${r.weights.hasItalic ? ' + italics' : ''}, ${r.weights.variable ? 'variable' : 'static'}, UPM ${upem}, ${r.weights.unicodes} characters`,
    `Metrics (${r.diagramWeightName}): cap ${num(m.capInk / upem)} em (declared ${num(m.capHeight / upem)}) · x-height ${num(m.xInk / upem)} em (declared ${num(m.xHeight / upem)}) · ascender l ${num(m.ascenderInk / upem)} em · descender p ${num(m.descenderInk / upem)} em`,
    `Character set: ${r.charset.lines} lines, longest ${r.charset.widestPt.toFixed(1)} pt (${r.charset.widestWeight}) — column ${COLUMN_PT.toFixed(1)} pt · set at ${fmt(r.charset.pt)} pt` +
      (r.charset.reduced ? ` (${CHARSET_PT} pt does not fit: ${r.charset.reason})` : ' ✓') +
      (r.charset.overhangPt > 0.5 ? `, ${r.charset.overhangPt.toFixed(1)} pt into the outer margin` : ''),
    `Sample text: ${r.samples.columns.map((c) => `${c.pt} pt/${c.leading} pt`).join(' + ')} · glyph rows ${num(r.samples.glyphPt, 2)} pt · feature samples ${num(r.samples.demoPt, 2)} pt in ${r.samples.demoColumns} column(s)`,
    `Features shown: ${r.features.shown.join(', ')} | further: ${r.features.further.join(', ')}`,
    `Description: ${num(r.description.pt, 1)} pt / ${num(r.description.leading, 2)} pt · budget ${r.description.budgetPt.toFixed(0)} pt` +
      (r.description.trimmed ? ' · article trimmed to fit' : ' · complete'),
    `Woff2: ${r.woff2.cuts} cut file(s) ${(r.woff2.bytes / 1024).toFixed(1)} kB, meta ${(r.woff2.metaBytes / 1024).toFixed(1)} kB → ${r.outFile} (${(r.bytes / 1024).toFixed(0)} kB)`,
    r.pdf
      ? `PDF: ${r.pdf.pages} page(s) ${r.pdf.sizes.join(', ')} → ${r.pdf.file} (${(r.pdf.bytes / 1024).toFixed(0)} kB)`
      : 'PDF: skipped',
    ...r.warnings.map((w) => `WARNING: ${w}`),
  ];
}

/** OFL and UFL are versioned, Apache and CC0 are not. */
function licenseLabel(license) {
  return license === 'OFL' || license === 'UFL' ? `${license} 1.1` : license;
}

/** "Coverage: latin, latin-ext", or just a count when the list is long. */
export function coverageLabel(subsets) {
  const list = (subsets ?? []).filter((s) => s !== 'menu');
  if (!list.length) return null;
  return `Coverage: ${list.length > 3 ? `${list.length} subsets` : list.join(', ')}`;
}

/** Take article paragraphs until the text block on the left page is full. */
export function pickDescription(paragraphs, budget = 950) {
  const picked = [];
  let length = 0;
  for (const p of paragraphs) {
    if (picked.length >= 3 || (picked.length && length + p.length > budget)) break;
    picked.push(p.trim());
    length += p.length;
  }
  return picked;
}

/** Plain text of a rendered page: the woff2 subsets are cut to exactly this. */
export function extractText(document) {
  return document
    .replace(/<style[\s\S]*?<\/style>/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/\s+/g, ' ');
}


