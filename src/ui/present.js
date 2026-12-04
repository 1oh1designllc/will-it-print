/**
 * present.js — the seam between engine output and the Result screen.
 * Pure (no React): maps { verdict, findings } → { job, verdict, headline,
 * sub, primary, rows }. Display copy lives here (presentation layer); the
 * numbers come from each finding's structured `detail`.
 */
import { METHOD_LABEL } from './presets.js';

const LABEL = { dimensions: 'Size', bleed: 'Bleed', resolution: 'Resolution', color: 'Color', fonts: 'Fonts' };
const FIX_LABEL = { 'add-bleed': 'Add bleed', 'convert-color': 'Convert to CMYK', resize: 'Resize to fit', rotate: 'Rotate to fit', 'resize-fit': 'Choose a fit' };
const VKEY = { ready: 'ready', fixable: 'fixable', unverified: 'unverified', 'needs-attention': 'needs' };

const mm = (pt) => (pt / 72 * 25.4).toFixed(1);
const up = (s) => (s || '').toUpperCase();

// Per-check presenters: engine finding → { msg, why, data, guidance }.
const P = {
  dimensions(f) {
    const d = f.detail || {};
    const size = d.actual && d.target
      ? `${mm(d.actual.w)}×${mm(d.actual.h)} mm  vs ordered ${mm(d.target.w)}×${mm(d.target.h)} mm` : '';
    if (f.status === 'pass') return { msg: 'The finished size matches what you ordered.', why: 'Trim and ordered size line up.', data: size };
    const t = f.fixAction?.type;
    if (t === 'rotate') return { msg: 'This file is rotated for the size you ordered.', why: 'Right size, just turned 90° — we can rotate it.', data: size };
    if (t === 'resize') return { msg: 'The right proportions, but not the final size.', why: 'Same shape, different scale — we can scale it to fit.', data: size };
    // resize-fit: wrong shape, resolved by the fit choice below.
    return {
      msg: 'This file is a different shape than the size you ordered.',
      why: 'Pick how it should fit the ordered size below — the export uses your choice.',
      data: size,
      chooseFit: true,
    };
  },
  bleed(f) {
    const d = f.detail || {};
    const worst = d.margins ? Math.min(d.margins.left, d.margins.right, d.margins.top, d.margins.bottom) : null;
    const line = worst != null ? `${mm(worst)} mm on the tightest side  (${mm(d.required)} mm required)` : '';
    if (f.status === 'pass' && d.noBleedNeeded) return { msg: 'No bleed needed — your design doesn’t run to the edge.', why: 'The artwork sits inside the trim with a clear margin, so nothing can show a white sliver at the cut.', data: 'Artwork stays inside the trim' };
    if (f.status === 'pass') return { msg: 'The design runs past the cut on every side.', why: 'Enough overrun to survive trimming.', data: line };
    if (f.status === 'unverified') return { msg: 'We couldn’t check bleed on this file.', why: 'It doesn’t declare trim/bleed the way a print PDF does.', data: 'No bleed data in the file', guidance: 'Add bleed in your design app, or tell us the trim size.' };
    if (f.status === 'warn') return { msg: 'Looks short on bleed — but the trim was inferred.', why: 'We guessed the trim, so treat this as a heads-up.', data: line };
    return { msg: 'The design needs to run a little past the cut edge.', why: 'Without bleed, a thin white sliver can show at the trim.', data: line };
  },
  resolution(f) {
    const d = f.detail || {};
    if (f.status === 'pass') {
      const has = d.lowest != null;
      return { msg: has ? 'Sharp enough to print crisp.' : 'No raster images to check.', why: has ? 'Clears the minimum at print size.' : 'Vector and text stay sharp at any size.', data: has ? `${d.lowest} dpi at print size  (${d.target} dpi ideal)` : null };
    }
    if (f.status === 'warn') return { msg: 'Usable, but under the ideal resolution.', why: 'Fine for less detailed work; sharper needs a higher-res source.', data: `${d.dpi} dpi at print size  (${d.target} dpi ideal)` };
    if (f.status === 'unverified') return { msg: 'Image resolution hasn’t been checked in this file yet.', why: 'Size, bleed and colour above are checked for real; reading image detail from PDFs is coming next.', data: null };
    return { msg: 'This image will look pixelated at print size.', why: 'There’s no honest way to add detail that isn’t in the file.', data: `${d.dpi} dpi at print size  (${d.floor} dpi minimum)`, guidance: 'Use a higher-resolution source, or place it smaller.' };
  },
  color(f) {
    const d = f.detail || {};
    const cs = up(d.colorSpace); const proc = up(d.process || 'cmyk');
    if (f.status === 'pass') return { msg: 'Print-ready colors.', why: 'Already in the press color space.', data: `${cs} — correct for this method` };
    if (f.status === 'unverified') return { msg: 'Color mode hasn’t been checked in this file yet.', why: 'Reading colour from PDFs is coming next; for images it’s checked already.', data: null };
    if (f.status === 'warn') {
      if (d.colorSpace === 'spot') {
        const names = (d.spots || []).join(', ');
        const one = (d.spots || []).length === 1;
        return { msg: names ? `Uses a spot color (${names}).` : 'Uses a spot color.', why: `Each spot prints as its own plate — an extra cost unless you meant a Pantone.`, data: names ? `Spot: ${names}` : `Spot → ${proc}`, guidance: `If the Pantone is intentional, tell your printer; otherwise convert ${one ? 'it' : 'them'} to ${proc} in your design app.` };
      }
      if (d.soft) {
        // RGB on a method that accepts it (digital / large-format): a heads-up,
        // not a problem — usually fine, but colors can still shift a little.
        return { msg: `This is ${cs}. Usually fine on digital & large-format.`, why: `These presses handle ${cs}, but colors can still shift slightly versus ${proc} — brights move most.`, data: `${cs} — accepted, prints close`, guidance: `Want exact control? Convert to ${proc} in your design app, then re-check.` };
      }
      return { msg: `Built in ${cs} — colors will shift toward ${proc} on press.`, why: `Screen ${cs} can’t print exactly; bright blues and greens move most. An in-browser convert can’t match a real profile.`, data: `${cs} → ${proc}`, guidance: `Convert to ${proc} in your design app before printing, then re-check.` };
    }
    // Fallback (no longer emitted — RGB is a warning now): keep for safety.
    return { msg: 'Some screen colors will shift when printed.', why: `This method needs ${proc}; ${cs} gets converted and bright colors move.`, data: `${cs} → needs ${proc}` };
  },
  fonts(f) {
    const d = f.detail || {};
    if (f.status === 'pass') {
      if (d.known === false) return { msg: 'No fonts to check.', why: 'An image file has no live text to embed.', data: null };
      if (d.count === 0) return { msg: 'No text fonts to embed.', why: 'Nothing here can go missing on the press.', data: null };
      if (d.standardMissing) {
        const names = d.standardMissing.join(', ');
        const one = d.standardMissing.length === 1;
        return { msg: 'Fonts are safe (standard fonts not embedded).', why: `${names} ${one ? 'is a standard font' : 'are standard fonts'} every press carries, so ${one ? 'it' : 'they'} won’t go missing — embedding removes all doubt, but it’s not required.`, data: `Relies on the press: ${names}` };
      }
      return { msg: 'All fonts are embedded.', why: 'The press has every font the file needs — text prints exactly as drawn.', data: `${d.count} font${d.count === 1 ? '' : 's'} embedded` };
    }
    // fail — a custom font isn't embedded (a hard stop)
    const names = (d.missing || []).join(', ');
    const one = (d.missing || []).length === 1;
    return {
      msg: one ? 'A custom font isn’t embedded — this needs fixing.' : 'Custom fonts aren’t embedded — this needs fixing.',
      why: `${names} ${one ? 'isn’t' : 'aren’t'} carried in the file and the press won’t have ${one ? 'it' : 'them'}, so your text can reflow or print in a different typeface. We can’t embed a font we don’t have.`,
      data: `Not embedded: ${names}`,
      guidance: 'Re-export with “embed all fonts” turned on (or outline the text), then re-check.',
    };
  },
};

function toRow(f) {
  const p = (P[f.checkId] || (() => ({ msg: f.message, why: '', data: null })))(f);
  return {
    id: `${f.checkId}-${f.scope?.page ?? 0}-${f.detail?.imageId ?? ''}`,
    page: f.scope?.page ?? 0,
    label: LABEL[f.checkId] || f.checkId,
    status: f.status,
    msg: p.msg, why: p.why, data: p.data || null,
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
      if (!bySig.has(sig(r))) bySig.set(sig(r), { row: r, pages: new Set() });
      bySig.get(sig(r)).pages.add(r.page);
    }
    for (const { row, pages } of bySig.values()) out.push({ ...row, note: noteFor(pages) });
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
  fixable: (n) => ({ headline: `Almost — ${n.fix} ${n.fix === 1 ? 'fix' : 'fixes'} to go.`, sub: `We can fix ${n.fix === 1 ? 'it' : 'them'} for you in one tap.`, primary: { label: 'Fix everything I can', kind: 'solid', count: `${n.fix} ${n.fix === 1 ? 'fix' : 'fixes'}` } }),
  unverified: (n) => ({ headline: 'Maybe. Something we couldn’t check.', sub: `Nothing failed, but ${n.unv} ${n.unv === 1 ? 'check' : 'checks'} couldn’t run.`, primary: { label: 'Review what we couldn’t check', kind: 'ghost' } }),
  needs: (n) => ({ headline: 'Not yet. This needs a change.', sub: `${n.block} thing${n.block === 1 ? '' : 's'} need a change to your file first.`, primary: { label: 'See what needs changing', kind: 'ghost' } }),
};

/**
 * @param {{verdict:string, findings:Array}} result  raw runChecks output
 * @param {{filename?:string, intent?:object, job?:object}} meta
 */
export function toView({ verdict, findings }, meta = {}) {
  const vkey = VKEY[verdict] || verdict;
  const rows = collapse(findings.map(toRow));
  // Count what the user actually sees (collapsed rows), not per-page findings.
  const n = {
    fix: rows.filter((r) => !!r.fix).length,
    block: rows.filter((r) => r.status === 'fail' && !r.fix).length,
    unv: rows.filter((r) => r.status === 'unverified').length,
    warn: rows.filter((r) => r.status === 'warn').length, // advisory heads-ups
  };
  const b = BANNER[vkey](n);
  // Low-resolution blocker: let the user download anyway behind a warning modal.
  const lowRes = findings.some((f) => f.checkId === 'resolution' && f.status === 'fail');
  const primary = (vkey === 'needs' && lowRes)
    ? { label: 'Download anyway', kind: 'solid', lowRes: true }
    : b.primary;
  const it = meta.intent;
  const job = it
    ? { file: meta.filename || 'artwork', size: `${(it.trimSize.width / 72).toFixed(2)} × ${(it.trimSize.height / 72).toFixed(2)} in`, method: METHOD_LABEL[it.printMethod] || it.printMethod, qty: `× ${it.quantity}` }
    : (meta.job || { file: 'artwork', size: '', method: '', qty: '' });
  const headsUp = vkey === 'ready' ? n.warn : 0; // amber-note count for the ready state
  return { job, verdict: vkey, headline: b.headline, sub: b.sub, primary, rows, lowRes, headsUp };
}
