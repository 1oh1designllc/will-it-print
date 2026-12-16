/**
 * present.js — the seam between engine output and the Result screen.
 * Pure (no React): maps { verdict, findings } → { job, verdict, headline,
 * sub, primary, rows }. Display copy lives here (presentation layer); the
 * numbers come from each finding's structured `detail`.
 */
import { METHOD_LABEL } from './presets.js';

const LABEL = { dimensions: 'Size', bleed: 'Bleed', resolution: 'Resolution', color: 'Color', fonts: 'Fonts' };
// What the results card calls each check (plain words for newcomers).
const TITLE = { dimensions: 'Size', bleed: 'Bleed', resolution: 'Image sharpness', color: 'Color', fonts: 'Fonts' };
const FIX_LABEL = { 'add-bleed': 'Add bleed', 'convert-color': 'Convert to CMYK', resize: 'Resize to fit', rotate: 'Rotate to fit', 'resize-fit': 'Choose a fit' };
const VKEY = { ready: 'ready', fixable: 'fixable', unverified: 'unverified', 'needs-attention': 'needs' };

const mm = (pt) => (pt / 72 * 25.4).toFixed(1);
const inch = (pt) => String(+(pt / 72).toFixed(3));
const up = (s) => (s || '').toUpperCase();

// Per-check presenters: engine finding → { short, msg, why, data, guidance }.
// `short` is the few-word note beside each check; `data` is the pro numbers line.
const P = {
  dimensions(f) {
    const d = f.detail || {};
    const size = d.actual && d.target
      ? `File ${inch(d.actual.w)} × ${inch(d.actual.h)} in · ordered ${inch(d.target.w)} × ${inch(d.target.h)} in` : '';
    const got = d.actual ? `${inch(d.actual.w)} × ${inch(d.actual.h)} in` : '';
    if (f.status === 'pass') return { short: got ? `${got}, matches` : 'Matches your order', msg: 'The finished size matches what you ordered.', why: 'Trim and ordered size line up.', data: size };
    const t = f.fixAction?.type;
    if (t === 'rotate') return { short: 'Turned sideways, we rotate it', msg: 'This file is rotated for the size you ordered.', why: 'Right size, just turned 90° — we can rotate it.', data: size };
    if (t === 'resize') return { short: 'Right shape, we scale it', msg: 'The right proportions, but not the final size.', why: 'Same shape, different scale — we can scale it to fit.', data: size };
    // resize-fit: wrong shape, resolved by the fit choice below.
    return {
      short: 'Different shape, pick a fit',
      msg: 'This file is a different shape than the size you ordered.',
      why: 'Pick how it should fit the ordered size — the download uses your choice.',
      data: size,
      chooseFit: true,
    };
  },
  bleed(f) {
    const d = f.detail || {};
    const worst = d.margins ? Math.min(d.margins.left, d.margins.right, d.margins.top, d.margins.bottom) : null;
    const line = worst != null ? `Bleed found ${inch(Math.max(0, worst))} in on the tightest side · needs ${inch(d.required)} in (${mm(d.required)} mm)` : '';
    if (f.status === 'pass' && d.noBleedNeeded) return { short: 'Not needed', msg: 'No bleed needed — your design doesn’t run to the edge.', why: 'The artwork sits inside the trim with a clear margin, so nothing can show a white sliver at the cut.', data: 'Artwork stays inside the trim' };
    if (f.status === 'pass') return { short: 'Runs past the cut', msg: 'The design runs past the cut on every side.', why: 'Enough overrun to survive trimming.', data: line };
    if (f.status === 'unverified') return { short: 'Couldn’t check', msg: 'We couldn’t check bleed on this file.', why: 'It doesn’t declare trim/bleed the way a print PDF does.', data: 'No bleed data in the file', guidance: 'Add bleed in your design app, or tell us the trim size.' };
    if (f.status === 'warn') return { short: f.fixAction ? 'Looks short, we add it' : 'Looks short', msg: 'Looks short on bleed — but the trim was inferred.', why: 'We guessed where the cut is, so treat this as a heads-up.', data: line };
    return { short: f.fixAction ? 'Missing, we add it' : 'Missing', msg: 'The design needs to run a little past the cut edge.', why: 'Without bleed, a thin white sliver can show at the trim.', data: line };
  },
  resolution(f) {
    const d = f.detail || {};
    if (f.status === 'pass') {
      const has = d.lowest != null;
      return { short: has ? 'Sharp at print size' : 'No photos to check', msg: has ? 'Sharp enough to print crisp.' : 'No raster images to check.', why: has ? 'Clears the minimum at print size.' : 'Vector and text stay sharp at any size.', data: has ? `${d.lowest} dpi at print size  (${d.target} dpi ideal)` : null };
    }
    if (f.status === 'warn') return { short: 'A little soft', msg: 'Usable, but under the ideal resolution.', why: 'Fine for less detailed work; sharper needs a higher-res source.', data: `${d.dpi} dpi at print size  (${d.target} dpi ideal)` };
    if (f.status === 'unverified') return { short: 'Not checked yet', msg: 'Image resolution hasn’t been checked in this file yet.', why: 'Size, bleed and colour above are checked for real; reading image detail from PDFs is coming next.', data: null };
    return { short: 'Will print blurry', msg: 'This image will look pixelated at print size.', why: 'There’s no honest way to add detail that isn’t in the file.', data: `${d.dpi} dpi at print size  (${d.floor} dpi minimum)`, guidance: 'Use a higher-resolution source, or place it smaller.' };
  },
  color(f) {
    const d = f.detail || {};
    const cs = up(d.colorSpace); const proc = up(d.process || 'cmyk');
    if (f.status === 'pass') return { short: `${cs}, ready for press`, msg: 'Print-ready colors.', why: 'Already in the press color space.', data: `${cs} — correct for this method` };
    if (f.status === 'unverified') return { short: 'Not checked yet', msg: 'Color mode hasn’t been checked in this file yet.', why: 'Reading colour from PDFs is coming next; for images it’s checked already.', data: null };
    if (f.status === 'warn') {
      if (d.colorSpace === 'spot') {
        const names = (d.spots || []).join(', ');
        const one = (d.spots || []).length === 1;
        return { short: 'Spot color, extra plate', msg: names ? `Uses a spot color (${names}).` : 'Uses a spot color.', why: `Each spot prints as its own plate — an extra cost unless you meant a Pantone.`, data: names ? `Spot: ${names}` : `Spot → ${proc}`, guidance: `If the Pantone is intentional, tell your printer; otherwise convert ${one ? 'it' : 'them'} to ${proc} in your design app.` };
      }
      if (d.soft) {
        // RGB on a method that accepts it (digital / large-format): a heads-up,
        // not a problem — usually fine, but colors can still shift a little.
        return { short: `${cs}, fine for this press`, msg: `This is ${cs}. Usually fine on digital & large-format.`, why: `These presses handle ${cs}, but colors can still shift slightly versus ${proc} — brights move most.`, data: `${cs} — accepted, prints close`, guidance: `Want exact control? Convert to ${proc} in your design app, then re-check.` };
      }
      return { short: `${cs}, will shift on press`, msg: `Built in ${cs} — colors will shift toward ${proc} on press.`, why: `Screen ${cs} can’t print exactly; bright blues and greens move most. An in-browser convert can’t match a real profile.`, data: `${cs} → ${proc}`, guidance: `Convert to ${proc} in your design app before printing, then re-check.` };
    }
    // Fallback (no longer emitted — RGB is a warning now): keep for safety.
    return { short: 'Will shift when printed', msg: 'Some screen colors will shift when printed.', why: `This method needs ${proc}; ${cs} gets converted and bright colors move.`, data: `${cs} → needs ${proc}` };
  },
  fonts(f) {
    const d = f.detail || {};
    if (f.status === 'pass') {
      if (d.known === false) return { short: 'No fonts to check', msg: 'No fonts to check.', why: 'An image file has no live text to embed.', data: null };
      if (d.count === 0) return { short: 'No fonts to embed', msg: 'No text fonts to embed.', why: 'Nothing here can go missing on the press.', data: null };
      if (d.standardMissing) {
        const names = d.standardMissing.join(', ');
        const one = d.standardMissing.length === 1;
        return { short: 'All text prints right', msg: 'Fonts are safe (standard fonts not embedded).', why: `${names} ${one ? 'is a standard font' : 'are standard fonts'} every press carries, so ${one ? 'it' : 'they'} won’t go missing — embedding removes all doubt, but it’s not required.`, data: `Relies on the press: ${names}` };
      }
      return { short: 'All text prints right', msg: 'All fonts are embedded.', why: 'The press has every font the file needs — text prints exactly as drawn.', data: `${d.count} font${d.count === 1 ? '' : 's'} embedded` };
    }
    // fail — a custom font isn't embedded (a hard stop)
    const names = (d.missing || []).join(', ');
    const one = (d.missing || []).length === 1;
    return {
      short: one ? 'A font is missing' : 'Fonts are missing',
      msg: one ? 'A custom font isn’t embedded — this needs fixing.' : 'Custom fonts aren’t embedded — this needs fixing.',
      why: `${names} ${one ? 'isn’t' : 'aren’t'} carried in the file and the press won’t have ${one ? 'it' : 'them'}, so your text can reflow or print in a different typeface. We can’t embed a font we don’t have.`,
      data: `Not embedded: ${names}`,
      guidance: 'Re-export with “embed all fonts” turned on (or outline the text), then re-check.',
    };
  },
};

function toRow(f) {
  const p = (P[f.checkId] || (() => ({ msg: f.message, why: '', data: null })))(f);
  const page = f.scope?.page ?? 0;
  return {
    id: `${f.checkId}-${page}-${f.detail?.imageId ?? ''}`,
    page,
    check: f.checkId,
    label: LABEL[f.checkId] || f.checkId,
    title: TITLE[f.checkId] || LABEL[f.checkId] || f.checkId,
    status: f.status,
    short: p.short || p.msg,
    msg: p.msg, why: p.why, data: p.data || null,
    // Where on the file this applies (an image's box, in PDF points), so the
    // preview can number it. Bleed is drawn on the edge; others aren't placed.
    marks: f.detail?.bbox ? [{ page, box: f.detail.bbox }] : [],
    req: f.checkId === 'bleed' && f.detail?.required ? f.detail.required : null,
    fix: f.fixAction ? { label: FIX_LABEL[f.fixAction.type] || 'Fix', caveat: f.fixAction.caveat || '' } : null,
    guidance: p.guidance || null,
    chooseFit: !!p.chooseFit, // wrong-shape: resolved by the fit-option panel
  };
}

// Collapse per-page findings into what the user sees. A check can emit several
// findings per page (resolution: one per image), so notes count DISTINCT PAGES,
// never findings. Identical results across pages merge to one row ("Both sides");
// genuinely different sides split and are labelled by the pages they cover.
function collapse(rawRows) {
  const docPages = [...new Set(rawRows.map((r) => r.page))].sort((a, b) => a - b);
  const nPages = docPages.length;
  const sig = (r) => `${r.status}|${r.msg}|${r.fix?.label || ''}|${r.guidance || ''}`;
  const sideName = (p) => (nPages === 2 ? (p === 0 ? 'Front' : 'Back') : `Page ${p + 1}`);
  const noteFor = (pageSet) => {
    if (nPages <= 1) return null;
    if (pageSet.size >= nPages) return nPages === 2 ? 'Both sides' : 'All pages';
    return [...pageSet].sort((a, b) => a - b).map(sideName).join(' · ');
  };

  const order = []; const groups = new Map();
  for (const r of rawRows) {
    if (!groups.has(r.label)) { groups.set(r.label, []); order.push(r.label); }
    groups.get(r.label).push(r);
  }
  const out = [];
  for (const label of order) {
    // sub-group by signature, preserving first-seen order
    const bySig = new Map();
    for (const r of groups.get(label)) {
      if (!bySig.has(sig(r))) bySig.set(sig(r), { row: r, pages: new Set(), marks: [] });
      const g = bySig.get(sig(r));
      g.pages.add(r.page);
      g.marks.push(...r.marks);
    }
    for (const { row, pages, marks } of bySig.values()) out.push({ ...row, marks, pages: [...pages].sort((a, b) => a - b), note: noteFor(pages) });
  }
  return out;
}

const BANNER = {
  // READY splits on whether there are advisory heads-ups (warnings). With none,
  // it's a clean all-clear; with some, we stay positive but name the count so the
  // amber rows below aren't a surprise, and the sub renders as an amber note.
  ready: (n) => n.warn > 0
    ? { headline: n.warn === 1 ? 'Yes — it’ll print, with one heads-up.' : `Yes — it’ll print, with ${n.warn} heads-ups.`,
        sub: `Nothing’s blocking — just look over the ${n.warn === 1 ? 'note' : 'notes'} below before you send.`,
        primary: { label: 'Download print-ready file', kind: 'solid' } }
    : { headline: 'Yes — this’ll print.', sub: 'Everything checks out. Your file is good to go.', primary: { label: 'Download print-ready file', kind: 'solid' } },
  fixable: (n) => ({ headline: `Almost — ${n.fix} ${n.fix === 1 ? 'fix' : 'fixes'} to go.`, sub: `The download makes ${n.fix === 1 ? 'that fix' : 'those fixes'} for you.`, primary: { label: 'Fix it and download', kind: 'solid', count: `${n.fix} ${n.fix === 1 ? 'fix' : 'fixes'}` } }),
  unverified: (n) => ({ headline: 'Maybe. Something we couldn’t check.', sub: `Nothing failed, but ${n.unv} ${n.unv === 1 ? 'check' : 'checks'} couldn’t run.`, primary: { label: 'See what we couldn’t check', kind: 'ghost', action: 'review' } }),
  needs: (n) => ({ headline: needsHeadline(n.blockers), sub: needsSub(n), primary: { label: 'Have 1Oh1 fix it · $49', kind: 'solid', action: 'fix' } }),
};

// "Not yet." plus the real problem, so the headline says what's wrong. Counts
// what the user sees: one collapsed row can stand for several images.
function needsHeadline(blockers) {
  const kinds = new Set(blockers.map((r) => r.check));
  if (blockers.length === 1 || kinds.size === 1) {
    const r = blockers[0];
    if (r.check === 'resolution') return r.marks.length > 1 ? 'Not yet. Your images need a fix.' : 'Not yet. Your image needs a fix.';
    if (r.check === 'fonts') return blockers.length > 1 || /Fonts/.test(r.short) ? 'Not yet. Your fonts need a fix.' : 'Not yet. A font needs a fix.';
    return `Not yet. The ${r.title.toLowerCase()} needs a fix.`;
  }
  return `Not yet. ${blockers.length} things need a fix.`;
}

function needsSub(n) {
  const others = n.problems.filter((r) => !n.blockers.includes(r));
  if (!n.canDownload) return others.length ? 'Fix that first, then check again. The rest is below.' : 'Fix that first, then check again.';
  if (!others.length) return 'Everything else checks out.';
  const handled = others.some((r) => r.fix), heads = others.some((r) => !r.fix);
  if (handled && heads) return 'Everything else is fine, handled by the download, or a heads-up.';
  if (handled) return 'Everything else is fine or handled by the download.';
  return 'Everything else is fine, with a heads-up below.';
}

/**
 * @param {{verdict:string, findings:Array}} result  raw runChecks output
 * @param {{filename?:string, intent?:object, job?:object}} meta
 */
export function toView({ verdict, findings }, meta = {}) {
  const vkey = VKEY[verdict] || verdict;
  const rows = collapse(findings.map(toRow));
  // Count what the user actually sees (collapsed rows), not per-page findings.
  const blockers = rows.filter((r) => r.status === 'fail' && !r.fix);
  // Low-resolution blocker: the file can still be downloaded behind a warning.
  const lowRes = findings.some((f) => f.checkId === 'resolution' && f.status === 'fail');
  const n = {
    fix: rows.filter((r) => !!r.fix).length,
    block: blockers.length,
    blockers,
    problems: rows.filter((r) => r.status !== 'pass'),
    canDownload: lowRes && blockers.every((r) => r.check === 'resolution'),
    unv: rows.filter((r) => r.status === 'unverified').length,
    warn: rows.filter((r) => r.status === 'warn').length, // advisory heads-ups
  };
  const b = BANNER[vkey](n);
  const primary = b.primary;
  // Second button. A low-res blocker can still be downloaded (behind a
  // warning); name what the download does so nobody expects it to sharpen.
  const bleedFix = rows.some((r) => r.check === 'bleed' && r.fix);
  let secondary = null;
  if (vkey === 'needs' && n.canDownload) {
    secondary = { label: bleedFix ? 'Download with bleed added' : 'Download anyway', kind: 'ghost', lowRes: true };
  } else if (vkey === 'unverified') {
    secondary = { label: 'Have 1Oh1 fix it · $49', kind: 'ghost', action: 'fix' };
  }
  const it = meta.intent;
  const job = it
    ? { file: meta.filename || 'artwork', size: `${(it.trimSize.width / 72).toFixed(2)} × ${(it.trimSize.height / 72).toFixed(2)} in`, method: METHOD_LABEL[it.printMethod] || it.printMethod, qty: `× ${it.quantity}` }
    : (meta.job || { file: 'artwork', size: '', method: '', qty: '' });
  const headsUp = vkey === 'ready' ? n.warn : 0; // amber-note count for the ready state
  // The original results page (?ui=legacy) keeps its own single button.
  const legacyPrimary = vkey === 'needs'
    ? (lowRes ? { label: 'Download anyway', kind: 'solid', lowRes: true } : { label: 'See what needs changing', kind: 'ghost' })
    : vkey === 'fixable' ? { label: 'Fix everything I can', kind: 'solid', count: primary.count }
    : vkey === 'unverified' ? { label: 'Review what we couldn’t check', kind: 'ghost' }
    : primary;
  return { job, verdict: vkey, headline: b.headline, sub: b.sub, primary, secondary, legacyPrimary, rows, lowRes, headsUp };
}
