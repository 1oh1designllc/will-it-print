import { useState } from 'react';
import s from './ResultV2.module.css';
import { ONE_OH_ONE_CONTACT, DONATE_URL, EMAIL_ENDPOINT, SEND_FIX_ENDPOINT, PRINT_PARTNER_NAME, PRINT_PARTNER_URL,
  PRINT_PARTNER_REF, PRINT_PARTNER_CODE, PRINT_PARTNER_OFFER, PRINT_PARTNER_BEACON } from '../config.js';
import { orderLink, countOrderClick } from '../shops.js';

/* Opt-in results view (?ui=v2): a report panel that slides in from the right,
   WeTransfer-style. Same props as Result.jsx, so App can swap it in cleanly. */

const TONE = { ready: '#1E7A4D', fixable: '#B9791C', unverified: '#6B6C74', needs: '#C33C33' };
const ST = { pass: '#1E7A4D', warn: '#B9791C', unverified: '#6B6C74', fail: '#C33C33' };
const TAG = { pass: 'OK', warn: 'Fixable', unverified: 'Unchecked', fail: 'Blocker' };
const ICON = { pass: '✓', warn: '!', unverified: '?', fail: '✕' };
const VERDICT_PILL = { ready: 'Ready to print', fixable: 'Almost — fixes to go', unverified: 'Couldn’t fully check', needs: 'Needs a change' };

const FIT_META = [
  ['proportional', 'Scaled to fit', 'White space added, nothing cropped.'],
  ['stretch', 'Stretched', 'Fills exactly — distorts.'],
  ['zoom', 'Zoomed to fill', 'Edges get cropped.'],
];

// A fixable "fail" presents as amber, like Result.jsx.
const keyFor = (row) => (row.status === 'fail' && row.fix ? 'warn' : row.status);

function CheckRow({ row, onFix }) {
  const [open, setOpen] = useState(false);
  const k = keyFor(row);
  return (
    <div className={`${s.card} ${open ? s.open : ''}`} style={{ '--st': ST[k] }}>
      <button className={s.head} aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className={s.sdot}>{ICON[k]}</span>
        <span className={s.hlabel}>{row.label}</span>
        <span className={s.hmsg}>{row.msg}</span>
        <span className={s.htag}>{TAG[k]}</span>
      </button>
      <div className={s.body}>
        {row.why && <p className={s.why}>{row.why}</p>}
        {row.data && <div className={s.data}>{row.data}</div>}
        {row.fix && !row.chooseFit && (
          <div>
            <button className={s.fixBtn} onClick={onFix}>{row.fix.label}</button>
            {row.fix.caveat && <span className={s.caveat}>{row.fix.caveat}</span>}
          </div>
        )}
        {row.guidance && <p className={s.guide}><b>Your move</b>{row.guidance}</p>}
      </div>
    </div>
  );
}

function EmailCapture({ job, verdict }) {
  const [email, setEmail] = useState('');
  const [state, setState] = useState('idle');
  if (!EMAIL_ENDPOINT) return null;
  const submit = async (e) => {
    e.preventDefault();
    if (!email || state === 'sending') return;
    setState('sending');
    try {
      const res = await fetch(EMAIL_ENDPOINT, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ email, file: job.file, size: job.size, verdict, source: 'Will It Print?' }),
      });
      setState(res.ok ? 'done' : 'error');
    } catch { setState('error'); }
  };
  if (state === 'done') return <p className={s.td}>Thanks — we’ll send your report to {email}.</p>;
  return (
    <form className={s.mail} onSubmit={submit}>
      <input className={s.mailIn} type="email" required placeholder="Email me this report"
        value={email} onChange={(e) => setEmail(e.target.value)} aria-label="Email me this report" />
      <button className={s.mailBtn} type="submit" disabled={state === 'sending'}>{state === 'sending' ? 'Sending…' : 'Send it'}</button>
    </form>
  );
}

// Opt-in "send this file to 1Oh1 for a fix" — closes the gap where the customer
// had to re-host or email the file themselves. The check runs entirely in the
// browser; the file is uploaded ONLY when they fill this in and hit send, with
// the check results attached so nothing has to be re-typed.
function SendFix({ source, rows, verdict, job }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [note, setNote] = useState('');
  const [state, setState] = useState('idle'); // idle | sending | done | error
  const [err, setErr] = useState('');
  if (!SEND_FIX_ENDPOINT || !source || !source.bytes) return null;

  const mime = source.kind === 'pdf' ? 'application/pdf'
    : source.imageType === 'png' ? 'image/png'
    : source.imageType === 'tiff' ? 'image/tiff' : 'image/jpeg';

  const summary = (() => {
    const lines = rows.map((r) => `- ${r.label}: ${r.msg}`);
    return [
      `Verdict: ${VERDICT_PILL[verdict] || verdict}`,
      `File: ${job.file}`,
      [job.size, job.method].filter(Boolean).join(' · '),
      '', 'Checks:', ...lines,
    ].filter((x) => x !== undefined).join('\n');
  })();

  const submit = async (e) => {
    e.preventDefault();
    if (!name || !email || state === 'sending') return;
    setState('sending'); setErr('');
    try {
      const fd = new FormData();
      fd.append('file', new Blob([source.bytes], { type: mime }), source.name);
      fd.append('name', name);
      fd.append('email', email);
      fd.append('_subject', `Will It Print? — fix request: ${source.name}`);
      fd.append('filename', source.name);
      fd.append('verdict', VERDICT_PILL[verdict] || verdict);
      fd.append('check results', summary);
      if (note) fd.append('note', note);
      const res = await fetch(SEND_FIX_ENDPOINT, { method: 'POST', body: fd, headers: { Accept: 'application/json' } });
      if (!res.ok) {
        let m = `${res.status}`;
        try { const j = await res.json(); if (j?.errors?.length) m = j.errors.map((x) => x.message).join(', '); } catch { /* ignore */ }
        throw new Error(m);
      }
      setState('done');
    } catch (e2) { setErr((e2 && e2.message) || 'upload failed'); setState('error'); }
  };

  if (state === 'done') return (
    <div className={s.sendDone}>
      <b>Got it — your file’s on its way to 1Oh1.</b>
      <span>We’ll reach out at {email}. Your file stayed in your browser until you hit send.</span>
    </div>
  );

  if (!open) return (
    <button type="button" className={s.sendOpen} onClick={() => setOpen(true)}>
      Send this file to 1Oh1 to fix — no re-upload →
    </button>
  );

  return (
    <form className={s.sendBox} onSubmit={submit}>
      <p className={s.sendLead}><b>Send it straight to 1Oh1 to fix.</b> The file you just checked uploads directly — no hosting it somewhere or digging up an email.</p>
      <div className={s.sendRow}>
        <input className={s.sendIn} placeholder="Your name" value={name} onChange={(e) => setName(e.target.value)} required aria-label="Your name" />
        <input className={s.sendIn} type="email" placeholder="Your email" value={email} onChange={(e) => setEmail(e.target.value)} required aria-label="Your email" />
      </div>
      <textarea className={s.sendNote} placeholder="Anything 1Oh1 should know? (optional)" value={note} onChange={(e) => setNote(e.target.value)} rows={2} aria-label="Note (optional)" />
      <div className={s.sendActions}>
        <button type="submit" className={s.sendBtn} disabled={state === 'sending'}>{state === 'sending' ? 'Sending…' : `Send ${source.name}`}</button>
        <button type="button" className={s.sendCancel} onClick={() => setOpen(false)}>Cancel</button>
      </div>
      {state === 'error' && (
        <p className={s.sendErr}>Couldn’t upload{err ? ` (${err})` : ''}. You can email it to <a href="mailto:info@1oh1designllc.com?subject=Will%20It%20Print%3F%20fix%20request">info@1oh1designllc.com</a> instead.</p>
      )}
      <p className={s.sendPriv}>Checking stays in your browser. Sending uploads your file to 1Oh1 Design — only when you click send.</p>
    </form>
  );
}

export default function ResultV2({ job, verdict, headline, sub, primary, rows, onFix, onReset,
  previews, fits, fitMode, onFitMode, rotation = 0, onRotate, shop = null, headsUp = 0, source = null }) {
  const tone = TONE[verdict] || TONE.ready;
  const needsFit = !!fits && rows.some((r) => r.chooseFit);
  const hasPreview = !!previews && previews.length > 0;
  const canRotate = !!onRotate && (hasPreview || !!fits);
  const orderCfg = shop
    ? { url: shop.website, email: shop.orderEmail, ref: shop.ref, code: shop.code, offer: shop.codeOffer, beacon: shop.clickBeacon, label: shop.orderLabel, name: shop.name }
    : { url: PRINT_PARTNER_URL, email: '', ref: PRINT_PARTNER_REF, code: PRINT_PARTNER_CODE, offer: PRINT_PARTNER_OFFER, beacon: PRINT_PARTNER_BEACON, label: 'Get it printed', name: PRINT_PARTNER_NAME };
  const order = orderLink(orderCfg);
  const orderLabel = orderCfg.label;
  const orderNewTab = order.newTab;
  const onOrderClick = () => countOrderClick(orderCfg.beacon, shop ? shop.id : 'public');
  const showPrint = (orderCfg.url || orderCfg.email) && (verdict === 'ready' || verdict === 'fixable');
  // Carry the verdict context to the fix page so its hand-off email can be
  // pre-filled. The file itself stays in the browser (client-side by design) —
  // the customer attaches it — but the filename, size, method and the list of
  // issues all travel across so nothing has to be re-typed.
  const fixHref = (() => {
    try {
      const issues = rows.filter((r) => r.status === 'fail' || r.status === 'warn').map((r) => r.label);
      const p = new URLSearchParams();
      if (job.file) p.set('file', job.file);
      if (job.size) p.set('size', job.size);
      if (job.method) p.set('method', job.method);
      if (job.qty) p.set('qty', job.qty);
      if (issues.length) p.set('issues', issues.join(', '));
      const q = p.toString();
      return q ? `${ONE_OH_ONE_CONTACT}?${q}` : ONE_OH_ONE_CONTACT;
    } catch { return ONE_OH_ONE_CONTACT; }
  })();

  // When color is flagged (RGB/mixed), set expectations: the print-ready
  // download fixes geometry, not color — we don't recolor the file.
  const colorFlagged = rows.some((r) => r.label === 'Color' && r.status === 'warn');

  return (
    <main className={s.v2} style={{ '--tone': tone }}>
      {/* LEFT — verdict + primary action, on a frosted panel over the background */}
      <section className={s.left}>
        <div className={s.leftIn}>
          <p className={s.eyebrow}>Proof · <b>{shop ? shop.name : 'will it print?'}</b></p>
          <h1 className={s.headline}>{headline}</h1>
          {verdict === 'ready' && headsUp > 0
            ? <p className={s.subHeads}><span className={s.subHeadsDot}>!</span>{sub}</p>
            : <p className={s.subline}>{sub}</p>}
          <button className={`${s.primary} ${primary.kind === 'ghost' ? s.ghost : ''}`} onClick={onFix}>{primary.label}</button>
          {primary.count && <span className={s.count}>{primary.count}</span>}
          {colorFlagged && (
            <p style={{ fontSize: 12.5, lineHeight: 1.5, color: '#5c5c62', margin: '12px 0 0', maxWidth: 340 }}>
              The download adds bleed, crop marks &amp; sizing — it <b>doesn’t change your colors</b>. To fix RGB, convert to CMYK in your design app, or{' '}
              <a href={fixHref} style={{ color: 'inherit', textDecoration: 'underline' }}>get the $49 fix</a>.
            </p>
          )}
          {onReset && <button className={s.reset} onClick={onReset}>← Check another file</button>}
        </div>
      </section>

      {/* RIGHT — the report panel that slides in */}
      <section className={s.right}>
        <div className={s.panel} style={{ '--tone': tone }}>
          <div className={s.pHead}>
            <div style={{ minWidth: 0 }}>
              <h2 className={s.pTitle}>{job.file}</h2>
              <p className={s.pSub}>{[job.size, job.method].filter(Boolean).join(' · ')} · checked just now</p>
            </div>
            <span className={s.verdict}><b>{ICON[verdict === 'needs' ? 'fail' : verdict === 'ready' ? 'pass' : verdict === 'fixable' ? 'warn' : 'unverified']}</b> {VERDICT_PILL[verdict]}</span>
          </div>

          {/* Primary action lives only in the sticky left panel now — no duplicate here. */}
          {showPrint && (
            <div className={s.orderBlock}>
              <div className={s.actions}>
                <a className={`${s.btn} ${s.print}`} href={order.href} onClick={onOrderClick}
                  {...(orderNewTab ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{orderLabel} →</a>
              </div>
              {orderCfg.code && (
                <p className={s.codeNote}>Ordering by phone or email? Mention code <b>{orderCfg.code}</b>{orderCfg.offer ? ` for ${orderCfg.offer}` : ''}.</p>
              )}
            </div>
          )}

          <div className={s.previewWrap}>
            <p className={s.pvLabel}>Preview</p>
            {/* Wrong-shape file: the main preview mirrors the selected fit mode so
                you can see what each one actually does to the artwork. */}
            {needsFit && fits[fitMode] ? (
              <div className={s.preview}>
                <img src={fits[fitMode]} alt={`Fit: ${FIT_META.find(([k]) => k === fitMode)?.[1] || fitMode}`} />
                <div className={s.pvFoot}><span className={s.n}>{FIT_META.find(([k]) => k === fitMode)?.[1] || 'Preview'}</span><span className={s.s}>+ crop marks</span></div>
              </div>
            ) : hasPreview ? previews.slice(0, 2).map((src, i) => (
              <div key={i} className={s.preview}>
                <img src={src} alt={`Page ${i + 1}`} />
                <div className={s.pvFoot}><span className={s.n}>Page {i + 1}{previews.length > 1 ? ` of ${previews.length}` : ''}</span><span className={s.s}>+ crop marks</span></div>
              </div>
            )) : <div className={s.noPrev}>Preview not available for this file.</div>}
            {canRotate && (
              <div className={s.rotBar}>
                <span>Rotate</span>
                <button className={s.rotBtn} onClick={() => onRotate(-90)} aria-label="Rotate left">↺</button>
                <button className={s.rotBtn} onClick={() => onRotate(90)} aria-label="Rotate right">↻</button>
                <span style={{ letterSpacing: 0 }}>{rotation}°</span>
              </div>
            )}
          </div>

          {needsFit && (
            <div className={s.fit}>
              <p className={s.fitLbl}>Choose how your file fits the ordered size</p>
              <div className={s.fitRow} role="radiogroup" aria-label="Fit option">
                {FIT_META.map(([k, title, note]) => (
                  <label key={k} className={`${s.fitOpt} ${fitMode === k ? s.sel : ''}`}>
                    <input type="radio" name="fitv2" style={{ position: 'absolute', opacity: 0 }}
                      checked={fitMode === k} onChange={() => onFitMode(k)} />
                    {fits[k] ? <img src={fits[k]} alt={title} /> : <div style={{ height: 72 }} />}
                    <span className={s.fitCap}>{title}<span>{note}</span></span>
                  </label>
                ))}
              </div>
            </div>
          )}

          <div className={s.section}>
            <p className={s.sTitle}>The checks</p>
            {rows.map((r) => <CheckRow key={r.id} row={r} onFix={onFix} />)}
          </div>

          {shop ? (
            <div className={s.extras}>
              <div className={s.lead}>
                <span><b>Questions about your order?</b><br />
                  <span>{shop.name} is here to help — send your file over and we’ll take it from here.</span></span>
                <a className={s.leadBtn} href={order.href} onClick={onOrderClick} {...(orderNewTab ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{shop.orderLabel}</a>
              </div>
              <p className={s.powered}>Preflight by <a href="https://willitprint.io" target="_blank" rel="noopener noreferrer">Will It Print?</a></p>
            </div>
          ) : (
            <div className={s.extras}>
              <div className={s.lead}>
                <span><b>{verdict === 'ready' ? 'Looks print-ready.' : 'Want a pro set of eyes?'}</b><br />
                  <span>{verdict === 'ready' ? 'Need your next piece designed right the first time?' : '1Oh1 Design can fix the file and hand it back press-ready.'}</span></span>
                <a className={s.leadBtn} href={fixHref}>{verdict === 'ready' ? 'Work with 1Oh1' : 'Have 1Oh1 fix it'}</a>
              </div>
              {verdict !== 'ready' && <SendFix source={source} rows={rows} verdict={verdict} job={job} />}
              <EmailCapture job={job} verdict={verdict} />
              <div className={s.supportRow}>
                {DONATE_URL && <a className={s.donate} href={DONATE_URL} target="_blank" rel="noopener noreferrer">☕ Support the tool</a>}
                <a className={s.donate} href="mailto:info@1oh1designllc.com?subject=Will%20It%20Print%3F%20feedback">✍ Send feedback</a>
              </div>
            </div>
          )}

          <p className={s.disc}><b>Before you print:</b> Will It Print? prepares your file to the best of its ability
            but can’t guarantee how it reproduces on a given press. Always confirm against a printer’s proof.</p>
        </div>
      </section>
    </main>
  );
}
