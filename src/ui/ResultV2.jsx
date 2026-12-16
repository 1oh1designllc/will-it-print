import { useEffect, useMemo, useState } from 'react';
import Shell, { Meter, shell as sh } from './Shell.jsx';
import s from './ResultV2.module.css';
import { ONE_OH_ONE_CONTACT, EMAIL_ENDPOINT, SEND_FIX_ENDPOINT, PRINT_PARTNER_NAME, PRINT_PARTNER_URL,
  PRINT_PARTNER_REF, PRINT_PARTNER_CODE, PRINT_PARTNER_OFFER, PRINT_PARTNER_BEACON } from '../config.js';
import { orderLink, countOrderClick } from '../shops.js';

/* Results: the verdict and every check on one white card, your file on the
   black panel with each problem numbered where it sits. "What you'll
   download" renders the real export (bleed and crop marks added). */

const OK = '#1E7A4D', WARN = '#945600', BAD = '#C8102E', GREY = '#666666';
const VERDICT = {
  ready: ['Ready to print', OK],
  fixable: ['Almost ready', WARN],
  unverified: ['Couldn’t fully check', GREY],
  needs: ['Not ready to print', BAD],
};
const FIT_META = [
  ['proportional', 'Scaled to fit', 'White space added, nothing cropped.'],
  ['stretch', 'Stretched', 'Fills exactly, but distorts.'],
  ['zoom', 'Zoomed to fill', 'Edges get cropped.'],
];
const FIX_MOVE = {
  'Add bleed': 'Nothing. The download stretches your edges past the cut for you.',
  'Convert to CMYK': 'Nothing. The download converts it.',
  'Resize to fit': 'Nothing. The download scales it to your size.',
  'Rotate to fit': 'Nothing. The download turns it the right way.',
};

// Problems first, worst first; they get numbers. Passing checks go last.
const rank = (r) => (r.status === 'fail' && !r.fix ? 0 : r.fix ? 1 : r.status === 'warn' ? 2 : r.status === 'unverified' ? 3 : 4);
function word(r) {
  if (r.status === 'pass') return ['OK', OK];
  if (r.status === 'fail' && !r.fix) return ['Must fix', BAD];
  if (r.fix) return ['Handled', WARN];
  if (r.status === 'warn') return ['Heads-up', WARN];
  return ['Unchecked', GREY];
}
function move(r) {
  if (r.guidance) return r.guidance;
  if (r.chooseFit) return 'Pick how it fits next to your preview. The download uses your choice.';
  if (r.fix) return FIX_MOVE[r.fix.label] || 'Nothing. The download handles it.';
  if (r.status === 'pass') return 'Nothing to do.';
  return 'Nothing needed. Just know it before you send.';
}

const pct = (v) => `${Math.min(97, Math.max(3, v * 100))}%`;

function CheckRow({ row, n, open, nums, onToggle }) {
  const [w, color] = word(row);
  return (
    <div className={s.row}>
      <button type="button" className={s.rowHead} aria-expanded={open} onClick={onToggle}>
        {n ? <span aria-hidden="true" className={`${s.num} ${open ? s.numOn : ''}`}>{n}</span>
          : <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24"><rect x="1" y="1" width="22" height="22" fill={OK} /><path d="M6 12.5l4 4 8-9" fill="none" stroke="#ffffff" strokeWidth="2.6" /></svg>}
        <span className={s.rowText}>
          <span className={s.rowTitle}>{row.title}</span>
          <span className={s.rowShort}>{row.short}{row.note ? ` · ${row.note}` : ''}</span>
        </span>
        <span className={s.rowWord} style={{ color }}>{w}</span>
      </button>
      {open && (
        <div className={s.rowBody}>
          <span>{row.msg}{row.why ? ` ${row.why}` : ''}</span>
          <span><b className={s.kick}>YOUR MOVE</b>{move(row)}</span>
          {nums && row.data && <span className={s.numbers}>{row.data}</span>}
        </div>
      )}
    </div>
  );
}

function EmailCapture({ job, verdict }) {
  const [email, setEmail] = useState('');
  const [state, setState] = useState('idle');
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
  if (state === 'done') return <p className={sh.status} role="status">Thanks. We’ll send your report to {email}.</p>;
  return (
    <form className={s.inline} onSubmit={submit}>
      <input className={s.in} type="email" required placeholder="Your email" value={email}
        onChange={(e) => setEmail(e.target.value)} aria-label="Email me this report" />
      <button className={s.inBtn} type="submit" disabled={state === 'sending'}>{state === 'sending' ? 'Sending…' : 'Send it'}</button>
      {state === 'error' && <p className={`${sh.status} ${sh.bad} ${s.full}`}>Couldn’t send that. Try again in a moment.</p>}
    </form>
  );
}

// Opt-in "send this file to 1Oh1 to fix". The check runs in the browser; the
// file uploads ONLY when they fill this in and press send, with the results
// attached so nothing has to be typed twice.
function SendFix({ source, rows, verdict, job, onCancel }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [note, setNote] = useState('');
  const [state, setState] = useState('idle'); // idle | sending | done | error
  const [err, setErr] = useState('');

  const mime = source.kind === 'pdf' ? 'application/pdf'
    : source.imageType === 'png' ? 'image/png'
    : source.imageType === 'tiff' ? 'image/tiff' : 'image/jpeg';
  const summary = [
    `Verdict: ${VERDICT[verdict]?.[0] || verdict}`,
    `File: ${job.file}`,
    [job.size, job.method].filter(Boolean).join(' · '),
    '', 'Checks:', ...rows.map((r) => `- ${r.label}: ${r.msg}`),
  ].join('\n');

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
      fd.append('verdict', VERDICT[verdict]?.[0] || verdict);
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
    <p className={sh.status} role="status"><b>Got it. Your file is on its way to 1Oh1.</b> We’ll reach out at {email}.
      Your file stayed in your browser until you pressed send.</p>
  );
  return (
    <form className={s.sendBox} onSubmit={submit}>
      <p className={s.sendLead}><b>Send it straight to 1Oh1 to fix.</b> The file you just checked uploads with
        your results, so there’s nothing to attach.</p>
      <input className={s.in} placeholder="Your name" value={name} onChange={(e) => setName(e.target.value)} required aria-label="Your name" />
      <input className={s.in} type="email" placeholder="Your email" value={email} onChange={(e) => setEmail(e.target.value)} required aria-label="Your email" />
      <textarea className={s.in} placeholder="Anything 1Oh1 should know? (optional)" value={note} onChange={(e) => setNote(e.target.value)} rows={2} aria-label="Note (optional)" />
      <button type="submit" className={sh.btn} disabled={state === 'sending'}>{state === 'sending' ? 'Sending…' : `Send ${source.name}`}</button>
      <button type="button" className={sh.textBtn} onClick={onCancel}>Cancel</button>
      {state === 'error' && (
        <p className={`${sh.status} ${sh.bad}`}>Couldn’t upload{err ? ` (${err})` : ''}. You can email it to{' '}
          <a href="mailto:info@1oh1designllc.com?subject=Will%20It%20Print%3F%20fix%20request">info@1oh1designllc.com</a> instead.</p>
      )}
      <p className={sh.small}>Checking stays in your browser. Sending uploads your file to 1Oh1 Design, only when you press send.</p>
    </form>
  );
}

export default function ResultV2({ job, verdict, headline, sub, primary, secondary, rows, onFix, onReset,
  previews, fits, fitMode, onFitMode, rotation = 0, onRotate, shop = null, source = null,
  pages = [], status = '', canDownload = false, getDownloadPreview = null }) {
  const sorted = useMemo(() => [...rows].sort((a, b) => rank(a) - rank(b)), [rows]);
  const numbered = sorted.filter((r) => r.status !== 'pass');
  const numOf = (r) => numbered.indexOf(r) + 1;
  const firstOpen = numbered[0]?.id ?? null;
  const [openId, setOpenId] = useState(firstOpen);
  const [nums, setNums] = useState(false);
  const [view, setView] = useState('file'); // file | download
  const [page, setPage] = useState(0);
  const [mailOpen, setMailOpen] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);
  const [dl, setDl] = useState({ key: null, src: null, state: 'idle' });

  // A new result (new file, or the same file turned) starts fresh.
  useEffect(() => { setOpenId(firstOpen); setView('file'); setPage(0); setSendOpen(false); }, [rows]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setDl({ key: null, src: null, state: 'idle' }); }, [getDownloadPreview]);

  const needsFit = !!fits && rows.some((r) => r.chooseFit);
  const dlKey = needsFit ? fitMode : 'fill';
  useEffect(() => {
    if (view !== 'download' || !getDownloadPreview || dl.key === dlKey) return undefined;
    let live = true;
    setDl({ key: dlKey, src: null, state: 'loading' });
    getDownloadPreview().then((src) => { if (live) setDl({ key: dlKey, src, state: src ? 'ready' : 'error' }); })
      .catch(() => { if (live) setDl({ key: dlKey, src: null, state: 'error' }); });
    return () => { live = false; };
  }, [view, dlKey, getDownloadPreview]); // eslint-disable-line react-hooks/exhaustive-deps

  const [vWord, vColor] = VERDICT[verdict] || VERDICT.ready;

  const orderCfg = shop
    ? { url: shop.website, email: shop.orderEmail, ref: shop.ref, code: shop.code, offer: shop.codeOffer, beacon: shop.clickBeacon, label: shop.orderLabel, name: shop.name }
    : { url: PRINT_PARTNER_URL, email: '', ref: PRINT_PARTNER_REF, code: PRINT_PARTNER_CODE, offer: PRINT_PARTNER_OFFER, beacon: PRINT_PARTNER_BEACON, label: 'Get it printed', name: PRINT_PARTNER_NAME };
  const order = orderLink(orderCfg);
  const newTab = order.newTab ? { target: '_blank', rel: 'noopener noreferrer' } : {};
  const onOrderClick = () => countOrderClick(orderCfg.beacon, shop ? shop.id : 'public');
  const hasOrder = !!(orderCfg.url || orderCfg.email);
  const showPrint = hasOrder && (verdict === 'ready' || verdict === 'fixable');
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
  const canSend = !!SEND_FIX_ENDPOINT && !!source?.bytes;

  // One button per action. 'fix' hands the file to 1Oh1 (for a shop, to the
  // shop); 'review' opens the first check we couldn't run; the rest download.
  const actionBtn = (a, ghost) => {
    if (!a) return null;
    const cls = `${sh.btn} ${ghost ? sh.btnGhost : ''}`;
    if (a.action === 'fix') {
      if (shop) return hasOrder ? <a className={cls} href={order.href} onClick={onOrderClick} {...newTab}>{shop.orderLabel}</a> : null;
      return canSend
        ? <button type="button" className={cls} onClick={() => setSendOpen(true)}>{a.label}</button>
        : <a className={cls} href={fixHref}>{a.label}</a>;
    }
    if (a.action === 'review') {
      const u = sorted.find((r) => r.status === 'unverified');
      return <button type="button" className={cls} onClick={() => u && setOpenId(u.id)}>{a.label}</button>;
    }
    return <button type="button" className={cls} onClick={onFix}>{a.label}</button>;
  };

  // --- marks on the preview ---
  const pg = pages[page] || pages[0];
  const pins = [];
  if (pg?.media) {
    const M = pg.media;
    for (const r of numbered) {
      const n = numOf(r);
      for (const m of r.marks || []) {
        if (m.page !== page || !m.box) continue;
        const cx = (m.box.x + m.box.width / 2 - M.x) / M.width;
        const cy = 1 - (m.box.y + m.box.height / 2 - M.y) / M.height;
        if (Number.isFinite(cx) && Number.isFinite(cy)) pins.push({ id: `${r.id}-${pins.length}`, row: r, n, left: pct(cx), top: pct(cy) });
      }
      if (r.check === 'bleed' && (!r.pages || r.pages.includes(page))) pins.push({ id: `${r.id}-edge`, row: r, n, left: '100%', top: '50%' });
    }
  }
  const pinned = numbered.filter((r) => pins.some((p) => p.row === r));
  // Where the art should reach (trim grown by the required bleed), and the
  // trim line itself when it sits inside the page.
  const bleedRow = rows.find((r) => r.check === 'bleed' && r.req);
  let bleedBox = null, trimBox = null;
  if (pg?.media && pg?.trim) {
    const M = pg.media, T = pg.trim;
    const box = (x, y, w, h) => ({ left: `${((x - M.x) / M.width) * 100}%`, top: `${((M.y + M.height - (y + h)) / M.height) * 100}%`,
      width: `${(w / M.width) * 100}%`, height: `${(h / M.height) * 100}%` });
    if (bleedRow) { const b = bleedRow.req; bleedBox = box(T.x - b, T.y - b, T.width + 2 * b, T.height + 2 * b); }
    const inset = Math.abs(T.x - M.x) + Math.abs(T.y - M.y) + Math.abs(T.width - M.width) + Math.abs(T.height - M.height);
    if (inset > 2) trimBox = box(T.x, T.y, T.width, T.height);
  }
  const hasPreview = !!previews && previews.length > 0;
  // Wrong shape: show the art the way the chosen fit puts it on the ordered
  // size, so the picture changes with Fit / Stretch / Fill.
  const fitSrc = needsFit && page === 0 ? fits[fitMode] : null;
  const fitMeta = fitSrc ? FIT_META.find(([k]) => k === fitMode) : null;
  const fileSrc = fitSrc || (hasPreview ? previews[Math.min(page, previews.length - 1)] : null);
  const canRotate = !!onRotate && (hasPreview || !!fits);
  const showDl = canDownload && view === 'download';

  const card = (
    <>
      <div className={s.verdictBox}>
        <span className={s.verdict} style={{ color: vColor }}><span aria-hidden="true" style={{ background: vColor }} />{vWord}</span>
        <h1 className={s.headline}>{headline}</h1>
        <p className={sh.p}>{sub}</p>
      </div>
      {status && <p className={sh.status} role="status">{status}</p>}

      <div>
        <div className={s.checksHead}>
          <span className={s.kick}>THE CHECKS</span>
          <label className={s.numsToggle}>
            <input type="checkbox" checked={nums} onChange={() => setNums(!nums)} />Show the numbers
          </label>
        </div>
        {sorted.map((r) => (
          <CheckRow key={r.id} row={r} n={r.status !== 'pass' ? numOf(r) : 0} open={openId === r.id} nums={nums}
            onToggle={() => setOpenId(openId === r.id ? null : r.id)} />
        ))}
      </div>

      {sendOpen && canSend && !shop ? (
        <SendFix source={source} rows={rows} verdict={verdict} job={job} onCancel={() => setSendOpen(false)} />
      ) : (
        <div className={s.actions}>
          {actionBtn(primary)}
          {secondary ? actionBtn(secondary, true)
            : showPrint && <a className={`${sh.btn} ${sh.btnGhost}`} href={order.href} onClick={onOrderClick} {...newTab}>{orderCfg.label}</a>}
          {showPrint && orderCfg.code && (
            <p className={sh.small}>Ordering by phone or email? Mention code <b>{orderCfg.code}</b>{orderCfg.offer ? ` for ${orderCfg.offer}` : ''}.</p>
          )}
          {!shop && verdict === 'fixable' && (
            <p className={sh.small}>Rather hand it off?{' '}
              <a href={fixHref} onClick={(e) => { if (canSend) { e.preventDefault(); setSendOpen(true); } }}>Have 1Oh1 fix it · $49</a></p>
          )}
          {!shop && verdict === 'ready' && <p className={sh.small}>Need your next piece designed? <a href={fixHref}>Work with 1Oh1</a></p>}
        </div>
      )}

      <div className={s.links}>
        {EMAIL_ENDPOINT && !shop
          ? <button type="button" className={s.link} onClick={() => setMailOpen(!mailOpen)} aria-expanded={mailOpen}>Email me this report</button>
          : <span />}
        {onReset && <button type="button" className={s.link} onClick={onReset}>Check another file</button>}
      </div>
      {mailOpen && EMAIL_ENDPOINT && !shop && <EmailCapture job={job} verdict={verdict} />}

      <p className={sh.small}><b>Before you print:</b> Will It Print? prepares your file as well as it can but can’t
        promise how it prints on a given press. Always check a printer’s proof.</p>
    </>
  );

  const panel = (
    <div className={s.panel}>
      <div className={s.fileHead}>
        <span className={s.fileName}>{job.file}</span>
        <span className={s.fileMeta}>{[job.size, job.method && `${job.method} press`].filter(Boolean).join(' · ')}</span>
      </div>
      <Meter />

      {canDownload && (
        <div role="group" aria-label="Preview" className={s.toggle}>
          <button type="button" aria-pressed={view === 'file'} className={view === 'file' ? s.tOn : ''} onClick={() => setView('file')}>Your file</button>
          <button type="button" aria-pressed={view === 'download'} className={view === 'download' ? s.tOn : ''} onClick={() => setView('download')}>What you’ll download</button>
        </div>
      )}

      <div className={s.stageRow}>
        <div className={s.stageCol}>
          {!showDl ? (
            fileSrc ? (
              <div className={s.stage}>
                <div className={`${s.art} ${fitSrc ? s.artFit : ''}`}>
                  <img src={fileSrc} alt={fitMeta ? `Your file on your ordered size, using ${fitMeta[1]}` : `Your file${previews?.length > 1 ? `, page ${page + 1}` : ''} as uploaded`} />
                  {!fitSrc && bleedBox && <span aria-hidden="true" className={s.bleedLine} style={bleedBox} />}
                  {!fitSrc && trimBox && <span aria-hidden="true" className={s.trimLine} style={trimBox} />}
                  {!fitSrc && pins.map((p) => (
                    <button key={p.id} type="button" className={`${s.pin} ${openId === p.row.id ? s.pinOn : ''}`}
                      style={{ left: p.left, top: p.top }} aria-label={`Mark ${p.n}: ${p.row.title}, ${p.row.short}`}
                      onClick={() => setOpenId(p.row.id)}>{p.n}</button>
                  ))}
                </div>
              </div>
            ) : <p className={s.noPrev}>{previews ? 'Preview not available for this file.' : 'Building a preview…'}</p>
          ) : dl.state === 'ready' ? (
            <div className={s.stage}><div className={s.art}><img src={dl.src} alt="Your file as the download gives it, with bleed and crop marks added" /></div></div>
          ) : (
            <p className={s.noPrev}>{dl.state === 'error' ? 'Couldn’t build a preview of the download. The download itself may still work.' : 'Building your download preview…'}</p>
          )}
          {!showDl && fitMeta && (
            <p className={s.fitCap} aria-live="polite">Shown on your ordered size: <b>{fitMeta[1]}</b>. Pick another way under How it fits.</p>
          )}
          {!showDl && previews && previews.length > 1 && (
            <div className={s.pages} role="group" aria-label="Pages">
              {previews.map((_, i) => (
                <button key={i} type="button" aria-pressed={page === i} className={page === i ? s.tOn : ''} onClick={() => setPage(i)}>
                  {previews.length === 2 ? (i === 0 ? 'Front' : 'Back') : `Page ${i + 1}`}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className={s.side}>
          {!showDl && !fitSrc && pinned.length > 0 && (
            <>
              <span className={s.kick}>MARKED ON YOUR FILE</span>
              {pinned.map((r) => (
                <button key={r.id} type="button" className={s.key} onClick={() => setOpenId(r.id)}>
                  <span aria-hidden="true" className={s.keyNum}>{numOf(r)}</span>{r.short}
                </button>
              ))}
            </>
          )}
          <span className={`${s.kick} ${s.gap}`}>LINES</span>
          <span className={s.legend}><svg aria-hidden="true" width="28" height="4" viewBox="0 0 28 4"><path d="M0 2h28" stroke="#00AEEF" strokeWidth="2" strokeDasharray="6 4" /></svg>Bleed: art runs past the cut</span>
          <span className={s.legend}><svg aria-hidden="true" width="28" height="4" viewBox="0 0 28 4"><path d="M0 2h28" stroke="#ffffff" strokeWidth="1.5" /></svg>Trim: where the blade cuts</span>
          {showDl && (
            <>
              <span className={s.legend}><svg aria-hidden="true" width="28" height="16" viewBox="0 0 28 16"><path d="M10 0v8M0 12h8" stroke="#ffffff" strokeWidth="1.5" /></svg>Crop marks for the cutter</span>
              <span className={s.note}>The download adds bleed and crop marks{needsFit ? ' and fits it to your size' : ''}. Your images and colors stay as they are.</span>
            </>
          )}

          {needsFit && (
            <>
              <span className={`${s.kick} ${s.gap}`}>HOW IT FITS</span>
              <div role="radiogroup" aria-label="Fit option" className={s.fits}>
                {FIT_META.map(([k, title, note]) => (
                  <label key={k} className={`${s.fit} ${fitMode === k ? s.fitOn : ''}`}>
                    <input type="radio" name="fitv2" checked={fitMode === k} onChange={() => onFitMode(k)} />
                    {fits[k] && <img src={fits[k]} alt="" />}
                    <span><b>{title}</b>{note}</span>
                  </label>
                ))}
              </div>
            </>
          )}

          {canRotate && (
            <>
              <span className={`${s.kick} ${s.gap}`}>TURN IT</span>
              <div className={s.rot}>
                <button type="button" onClick={() => onRotate(-90)}>Turn left</button>
                <button type="button" onClick={() => onRotate(90)}>Turn right</button>
                <span>{rotation}°</span>
              </div>
            </>
          )}

          {!shop && (
            <div className={s.tip}>
              <span className={s.tipTitle}>New to bleed? It takes a minute.</span>
              <a className={s.tipBtn} href="/what-is-bleed.html">Read it</a>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return <Shell wide shop={shop} card={card} panel={panel} label="Your file" />;
}
