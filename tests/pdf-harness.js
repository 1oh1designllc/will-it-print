/**
 * pdf-harness.js — run with: node tests/pdf-harness.js
 * Builds PDFs with pdf-lib (boxes set or absent), parses them back through the
 * real adapter, and asserts the box-based checks. Self-contained — no private
 * sample files committed. Validated separately against real Canva exports.
 */
import { PDFDocument } from 'pdf-lib';
import { parsePdf } from '../src/parsers/pdf.js';
import { resolveRuleset } from '../src/core/ruleset.js';
import { runChecks, Verdict } from '../src/core/checker.js';
import { dimensionsChecker } from '../src/core/checks/dimensions.js';
import { bleedChecker } from '../src/core/checks/bleed.js';
import { resolutionChecker } from '../src/core/checks/resolution.js';
import { colorChecker } from '../src/core/checks/color.js';
import { fontChecker } from '../src/core/checks/fonts.js';
import { toView } from '../src/ui/present.js';

const ALL = [dimensionsChecker, bleedChecker, resolutionChecker, colorChecker, fontChecker];
const IN = 72;
const intent = { trimSize: { width: 3.5 * IN, height: 2 * IN }, product: 'business-card', printMethod: 'offset', sides: 2, quantity: 100, requestedBleed: null };
const ruleset = resolveRuleset(intent);

async function makePdf(mediaW, mediaH, boxes, { rgbImage = false, fill = null, cmykFill = null, spot = null, insetFill = null } = {}) {
  const doc = await PDFDocument.create();
  const { rgb, cmyk, PDFName } = await import('pdf-lib');
  const page = doc.addPage([mediaW, mediaH]);
  if (boxes.trim) page.setTrimBox(...boxes.trim);
  if (boxes.bleed) page.setBleedBox(...boxes.bleed);
  if (fill) page.drawRectangle({ x: 0, y: 0, width: mediaW, height: mediaH, color: rgb(...fill) });
  if (cmykFill) page.drawRectangle({ x: 0, y: 0, width: mediaW, height: mediaH, color: cmyk(...cmykFill) });
  if (insetFill) { // a chromatic block that stops short of the edge (a design with a margin)
    const m = insetFill.margin ?? 24;
    page.drawRectangle({ x: m, y: m, width: mediaW - 2 * m, height: mediaH - 2 * m, color: cmyk(0.8, 0.2, 0.1, 0) });
  }
  if (spot) {
    // Declare a Separation (spot) colour space in the page resources. The parser
    // detects spot plates by scanning ColorSpace resources, so declaring it is
    // enough to exercise the path — no need to paint with it.
    const ctx = doc.context;
    const tint = ctx.obj({ FunctionType: 2, Domain: [0, 1], C0: [0, 0, 0, 0], C1: [0, 0, 0, 1], N: 1 });
    const sep = ctx.obj([PDFName.of('Separation'), PDFName.of(spot), PDFName.of('DeviceCMYK'), tint]);
    const resources = page.node.get(PDFName.of('Resources'));
    const csDict = ctx.obj({ Spot0: sep });
    resources.set(PDFName.of('ColorSpace'), csDict);
  }
  if (rgbImage) {
    // a 1x1 RGB PNG, drawn on the page -> DeviceRGB image XObject
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
    const img = await doc.embedPng(png);
    page.drawImage(img, { x: 0, y: 0, width: mediaW, height: mediaH });
  }
  return doc.save();
}

const cases = [
  // Vector-only (no images): size/bleed pass, resolution reads vector-sharp,
  // colour can't be sampled -> UNVERIFIED overall.
  { label: 'declared trim+bleed, vector only', verdict: Verdict.UNVERIFIED,
    make: () => makePdf(294, 186, { trim: [21, 21, 252, 144], bleed: [12, 12, 270, 162] }),
    check: (v) => v.rows.some((r) => r.label === 'Bleed' && r.status === 'pass')
      && v.rows.some((r) => r.label === 'Size' && r.status === 'pass')
      && v.rows.some((r) => r.label === 'Resolution' && r.status === 'pass')
      && v.rows.some((r) => r.label === 'Color' && r.status === 'unverified') },
  { label: 'declared boxes, no bleed', verdict: Verdict.FIXABLE,
    make: () => makePdf(252, 144, { trim: [0, 0, 252, 144], bleed: [0, 0, 252, 144] }),
    check: (v) => v.rows.some((r) => r.label === 'Bleed' && r.status === 'fail' && r.fix) },
  { label: 'no boxes (inferred)', verdict: Verdict.UNVERIFIED,
    make: () => makePdf(252, 144, {}),
    check: (v) => v.rows.some((r) => r.label === 'Bleed' && r.status === 'warn') },
  // A 1x1 image stretched to full page is genuinely low-res: the pdf.js DPI
  // pass must catch it (unfixable) -> needs attention. RGB is now an advisory
  // warning (not a blocker). (toView maps 'needs-attention' to the UI key 'needs'.)
  { label: 'low-res RGB image', verdict: 'needs',
    make: () => makePdf(294, 186, { trim: [21, 21, 252, 144], bleed: [12, 12, 270, 162] }, { rgbImage: true }),
    check: (v) => v.rows.some((r) => r.label === 'Color' && r.status === 'warn')
      && v.rows.some((r) => r.label === 'Resolution' && r.status === 'fail') },
  // Chromatic RGB VECTOR (no image): colour is flagged as an advisory WARNING,
  // so with good size/bleed/res the file still reads READY.
  { label: 'chromatic RGB vector', verdict: Verdict.READY,
    make: () => makePdf(294, 186, { trim: [21, 21, 252, 144], bleed: [12, 12, 270, 162] }, { fill: [0.1, 0.3, 0.7] }),
    check: (v) => v.rows.some((r) => r.label === 'Color' && r.status === 'warn')
      && v.rows.some((r) => r.label === 'Resolution' && r.status === 'pass') },
  // Black-only vector (RGB 0,0,0) is neutral -> must NOT flag colour, and with
  // proper bleed the whole card is print-ready -> READY.
  { label: 'black-only vector = ready', verdict: 'ready',
    make: () => makePdf(294, 186, { trim: [21, 21, 252, 144], bleed: [12, 12, 270, 162] }, { fill: [0, 0, 0] }),
    check: (v) => v.rows.some((r) => r.label === 'Color' && r.status === 'pass') },
  // Chromatic CMYK VECTOR must read as CMYK and PASS. Guards the regression
  // where pdf.js flattened CMYK fills to RGB, falsely warning on real CMYK art.
  { label: 'chromatic CMYK vector = ready (not false RGB)', verdict: 'ready',
    make: () => makePdf(294, 186, { trim: [21, 21, 252, 144], bleed: [12, 12, 270, 162] }, { cmykFill: [0.8, 0.2, 0.1, 0] }),
    check: (v) => v.rows.some((r) => r.label === 'Color' && r.status === 'pass')
      && !v.rows.some((r) => r.label === 'Color' && /RGB/.test(r.msg)) },
  // A declared Separation (spot) plate must surface as a Color warning naming
  // the ink — a real extra-plate cost. Spot is advisory, so verdict stays READY.
  { label: 'spot plate flagged (named)', verdict: 'ready',
    make: () => makePdf(294, 186, { trim: [21, 21, 252, 144], bleed: [12, 12, 270, 162] }, { cmykFill: [0.8, 0.2, 0.1, 0], spot: 'PANTONE 1945 U' }),
    check: (v) => v.rows.some((r) => r.label === 'Color' && r.status === 'warn' && /PANTONE 1945 U/.test(r.msg)) },
  // Separations named for a process ink are NOT spot plates -> no spot warning.
  { label: 'process-named separation is not a spot', verdict: 'ready',
    make: () => makePdf(294, 186, { trim: [21, 21, 252, 144], bleed: [12, 12, 270, 162] }, { cmykFill: [0.8, 0.2, 0.1, 0], spot: 'Cyan' }),
    check: (v) => !v.rows.some((r) => r.label === 'Color' && /spot color/i.test(r.msg)) },
  // Bleed is only needed where art runs to the cut. A design inset from the trim
  // (white margin all round) with NO bleed must PASS — not be told to add bleed.
  { label: 'inset design needs no bleed', verdict: 'ready',
    make: () => makePdf(252, 144, { trim: [0, 0, 252, 144], bleed: [0, 0, 252, 144] }, { insetFill: { margin: 24 } }),
    check: (v) => v.rows.some((r) => r.label === 'Bleed' && r.status === 'pass' && /no bleed needed/i.test(r.msg)) },
  // The safety guard: a FULL-BLEED fill with no bleed must still FAIL — ink runs
  // to the edge, so the inset suppression must not fire.
  { label: 'full-bleed fill, no bleed = still fixable', verdict: 'fixable',
    make: () => makePdf(252, 144, { trim: [0, 0, 252, 144], bleed: [0, 0, 252, 144] }, { cmykFill: [0.8, 0.2, 0.1, 0] }),
    check: (v) => v.rows.some((r) => r.label === 'Bleed' && r.status === 'fail' && r.fix) },
  // Never silent on color: RGB on a DIGITAL method (which accepts RGB) must
  // still raise a soft heads-up — a Color warn — while the verdict stays READY.
  { label: 'RGB on digital = soft color heads-up, verdict ready', verdict: Verdict.READY,
    intent: { trimSize: { width: 4 * IN, height: 6 * IN }, product: 'postcard', printMethod: 'digital', sides: 1, quantity: 1, requestedBleed: null },
    make: () => makePdf(306, 450, { trim: [9, 9, 288, 432], bleed: [0, 0, 306, 450] }, { fill: [0.1, 0.3, 0.7] }),
    check: (v) => v.rows.some((r) => r.label === 'Color' && r.status === 'warn' && /This is RGB|Usually fine/i.test(r.msg)) },
];

let fail = 0;
for (const c of cases) {
  const bytes = await c.make();
  const useIntent = c.intent ?? intent;
  const useRuleset = c.intent ? resolveRuleset(c.intent) : ruleset;
  const doc = await parsePdf(bytes, 'test.pdf', useIntent);
  const v = toView(runChecks(doc, useRuleset, ALL), { filename: 'test.pdf', intent: useIntent });
  const ok = v.verdict === c.verdict && c.check(v);
  if (!ok) fail++;
  console.log(`[${c.label}]  ${ok ? 'OK' : 'MISMATCH'}  -> ${v.verdict}`);
  if (!ok) v.rows.forEach((r) => console.log(`   ${r.label} ${r.status}`));
}
console.log(`\n${fail === 0 ? 'ALL GREEN' : fail + ' MISMATCH(ES)'}  (${cases.length} cases)`);
process.exit(fail === 0 ? 0 : 1);
