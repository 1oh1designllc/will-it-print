import { useCallback, useState } from 'react';
import Intake from './ui/Intake.jsx';
import Home, { NoteScreen } from './ui/Home.jsx';
import { shell as sh } from './ui/Shell.jsx';
import Result from './ui/Result.jsx';
import ResultV2 from './ui/ResultV2.jsx';
import Press from './ui/Press.jsx';
import { activeShop } from './shops.js';
import { consumeUnlock, blocked, recordCheck, metered, isPro, checksLeft, FREE_LIMIT, PRO_SUB_LINK } from './meter.js';

// Honor a ?pro=<token> unlock link once, at load, before anything renders.
const JUST_UNLOCKED = consumeUnlock();

// The 1Oh1 layout (Shell: black rail, white card, black panel) is the default.
// ?ui=legacy restores the original video/results page for comparison or rollback.
let USE_V2 = true;
try { USE_V2 = new URLSearchParams(window.location.search).get('ui') !== 'legacy'; } catch { /* ignore */ }
// White-label instance (?shop=<id>) always uses the V2 UI.
const SHOP = activeShop();
if (SHOP) USE_V2 = true;
import { toView } from './ui/present.js';
import { parseRaster } from './parsers/raster.js';
import { resolveRuleset } from './core/ruleset.js';
import { runChecks } from './core/checker.js';
import { dimensionsChecker } from './core/checks/dimensions.js';
import { bleedChecker } from './core/checks/bleed.js';
import { resolutionChecker } from './core/checks/resolution.js';
import { colorChecker } from './core/checks/color.js';
import { fontChecker } from './core/checks/fonts.js';
import { buildFixPlan } from './fix/plan.js';

const ALL = [dimensionsChecker, bleedChecker, resolutionChecker, colorChecker, fontChecker];
const ext = (name) => name.split('.').pop().toLowerCase();
const imageType = (name) => { const e = ext(name); return e === 'png' ? 'png' : (e === 'tif' || e === 'tiff') ? 'tiff' : 'jpg'; };

const FONT = '"Archivo",system-ui,sans-serif';
const PAGE = { position: 'relative', zIndex: 1, minHeight: '100vh', background: 'transparent', display: 'grid', placeItems: 'center', padding: 24, textAlign: 'center', fontFamily: FONT };

const Panel = ({ title, body }) => (
  <div style={PAGE}><div style={{ maxWidth: 420 }}>
    <h2 style={{ fontFamily: FONT, fontWeight: 800, margin: '0 0 8px' }}>{title}</h2>
    <p style={{ color: '#3A3A36' }}>{body}</p>
  </div></div>
);

// Low-resolution warning before letting the user export anyway.
function LowResModal({ onCancel, onAccept }) {
  return (
    <div className="modalOverlay" role="dialog" aria-modal="true" aria-labelledby="lrTitle" onClick={onCancel}>
      <div className="modalBox" onClick={(e) => e.stopPropagation()}>
        <div className="modalBar" aria-hidden="true"><span /><span /><span /><span /></div>
        <h2 id="lrTitle" className="modalTitle">Low resolution. Print at your own risk.</h2>
        <p className="modalBody">
          This file’s images fall below the recommended resolution for the size you ordered, so it
          will likely look soft or pixelated in print. This app <b>cannot add detail that isn’t
          already in the file</b> — exporting will not improve the resolution. If you continue,
          1Oh1 Design LLC is not responsible for poor print quality caused by low resolution.
        </p>
        <div className="modalActions">
          <button className="modalBtn modalGhost" onClick={onCancel}>Cancel</button>
          <button className="modalBtn modalSolid" onClick={onAccept}>Download anyway</button>
        </div>
      </div>
    </div>
  );
}

// Turn a parser/loader error into something a non-developer can act on.
function friendlyError(e, name) {
  const msg = (e && e.message) || '';
  const isPdf = /\.pdf$/i.test(name || '');
  if (e?.code === 'ENCRYPTED' || /password|encrypt/i.test(msg)) {
    return 'This PDF is password-protected, so its contents can’t be read. Remove the password (or re-export without encryption) and try again.';
  }
  if (/invalid|corrupt|parse|No PDF header|FlateDecode|stream|expected|unexpected|malformed|not a png|not a jpeg|unsupported/i.test(msg)) {
    return `This file looks damaged or isn’t a valid ${isPdf ? 'PDF' : 'image'}. Re-export it and try again.`;
  }
  return 'Couldn’t read that file. Re-export it as a PDF, PNG, JPG, or TIFF and try again.';
}

function download(bytes, name) {
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  URL.revokeObjectURL(url);
}

const FOOT_LINKS = [
  ['/guide.html', 'Guide'],
  ['/privacy.html', 'Privacy'],
  ['/terms.html', 'Terms'],
  ['mailto:info@1oh1designllc.com?subject=Will%20It%20Print%3F%20feedback', 'Feedback'],
];

// Footer for the legacy page (?ui=legacy). The new layout has its own footer in Shell.
function Footer({ shop }) {
  const txt = '#4A4A50';
  const link = { fontFamily: FONT, fontSize: 12.5, color: txt, fontWeight: 600, textDecoration: 'none' };
  const dots = { margin: '0 9px', opacity: .5 };
  const links = shop ? (
    <span>
      <a href={shop.website} target="_blank" rel="noopener noreferrer" style={link}>{shop.name}</a>
      <span style={dots}>·</span>
      <span style={{ color: txt, fontSize: 12.5 }}>Preflight by <a href="https://willitprint.io" target="_blank" rel="noopener noreferrer" style={{ ...link, display: 'inline' }}>Will It Print?</a></span>
    </span>
  ) : (
    <span>
      {FOOT_LINKS.map(([href, label], i) => (
        <span key={href}>{i > 0 && <span style={dots}>·</span>}<a href={href} style={link}>{label}</a></span>
      ))}
      <span style={dots}>·</span>
      <span style={{ color: txt, fontSize: 12.5 }}>© {new Date().getFullYear()} 1Oh1 Design LLC</span>
    </span>
  );
  return (
    <footer style={{ position: 'relative', zIndex: 1, textAlign: 'center', padding: '20px 16px 30px',
      fontFamily: FONT, fontSize: 12.5, color: txt }}>{links}</footer>
  );
}

// Slim status strip shown on the intake screen once metering is live: either
// "Pro — unlimited" or "N free checks left this month" with an upgrade link.
function MeterBar() {
  if (!metered()) return null;
  const pro = isPro();
  const left = checksLeft();
  return (
    <div style={{ position: 'relative', zIndex: 2, maxWidth: 680, margin: '0 auto', padding: '8px 20px', display: 'flex', alignItems: 'center',
      gap: 10, fontFamily: FONT, fontSize: 12.5, color: '#2C2C31' }}>
      {pro ? (
        <span style={{ fontWeight: 700, color: '#1E7A4D' }}>✓ Pro — unlimited checks</span>
      ) : (
        <>
          <span style={{ fontWeight: 700 }}>
            {left > 0 ? `${left} free check${left === 1 ? '' : 's'} left this month` : 'No free checks left this month'}
          </span>
          {PRO_SUB_LINK && (
            <a href={PRO_SUB_LINK} target="_blank" rel="noopener noreferrer"
              style={{ marginLeft: 'auto', fontWeight: 800, color: '#fff', background: '#000000',
                textDecoration: 'none', padding: '6px 13px', borderRadius: 100 }}>Go Pro · $9/mo →</a>
          )}
        </>
      )}
    </div>
  );
}

// Upgrade screen shown when a free user is out of checks for the month.
function LimitGate({ onBack }) {
  return (
    <div style={{ position: 'relative', zIndex: 2, maxWidth: 560, margin: '48px auto', padding: '0 20px', fontFamily: FONT, textAlign: 'center' }}>
      <div style={{ display: 'flex', gap: 6, justifyContent: 'center', marginBottom: 18 }}>
        {['#00AEEF', '#EC008C', '#FFF200', '#000000'].map((c) => (
          <span key={c} style={{ width: 26, height: 10, background: c, display: 'block' }} />
        ))}
      </div>
      <h2 style={{ fontSize: 26, fontWeight: 900, letterSpacing: '-.02em', color: '#000000', margin: '0 0 10px' }}>
        You’ve used your {FREE_LIMIT} free check{FREE_LIMIT === 1 ? '' : 's'} this month
      </h2>
      <p style={{ fontSize: 15.5, color: '#2C2C31', margin: '0 0 22px', lineHeight: 1.5 }}>
        Go Pro for <b>unlimited checks</b> — ${'⁠'}9/month, cancel anytime. It unlocks the moment you subscribe.
      </p>
      {PRO_SUB_LINK && (
        <a href={PRO_SUB_LINK} target="_blank" rel="noopener noreferrer"
          style={{ display: 'inline-block', fontSize: 16, fontWeight: 800, color: '#fff', background: '#1E7A4D',
            textDecoration: 'none', padding: '14px 26px' }}>Go Pro — $9/mo →</a>
      )}
      <p style={{ marginTop: 20 }}>
        <button onClick={onBack} style={{ border: 'none', background: 'none', color: '#4A4A50', fontFamily: FONT,
          fontSize: 13.5, fontWeight: 600, cursor: 'pointer', textDecoration: 'underline' }}>Maybe later</button>
      </p>
      <p style={{ marginTop: 14, fontSize: 12, color: '#8A8A90' }}>
        Your free checks reset on the 1st. Pro is instant and your files never leave your browser.
      </p>
    </div>
  );
}

// Out-of-checks card for the new layout.
function LimitCard({ onBack }) {
  return (
    <>
      <h2 className={sh.h2}>You’ve used your {FREE_LIMIT} free check{FREE_LIMIT === 1 ? '' : 's'} this month</h2>
      <p className={sh.p}>Go Pro for unlimited checks at $9 a month, and cancel anytime. It unlocks the moment you subscribe.</p>
      {PRO_SUB_LINK && <a className={sh.btn} href={PRO_SUB_LINK} target="_blank" rel="noopener noreferrer">Go Pro · $9/mo</a>}
      <button type="button" className={sh.textBtn} onClick={onBack}>Maybe later</button>
      <p className={sh.small}>Your free checks reset on the 1st. Your files never leave your browser.</p>
    </>
  );
}

export default function App() {
  const [stage, setStage] = useState('intake');
  const [job, setJob] = useState(null);   // { view, doc, result, source, intent }
  const [error, setError] = useState('');
  const [status, setStatus] = useState(JUST_UNLOCKED ? 'Pro unlocked. Unlimited checks.' : '');
  const [fitMode, setFitMode] = useState('proportional'); // wrong-shape fit choice
  const [orig, setOrig] = useState(null);   // unrotated source + base intent
  const [rotation, setRotation] = useState(0); // artwork turns (0/90/180/270)
  const [showLowRes, setShowLowRes] = useState(false); // low-res download warning

  const reset = () => {
    setStage('intake'); setJob(null); setError(''); setStatus('');
    setFitMode('proportional'); setOrig(null); setRotation(0);
  };

  // Build doc + checks + previews for a (possibly rotated) source and intent.
  async function analyzeSource(source, intent) {
    let doc;
    if (source.kind === 'pdf') {
      const { parsePdf } = await import('./parsers/pdf.js');
      doc = await parsePdf(source.bytes, source.name, intent);
    } else {
      doc = parseRaster(source.bytes, source.name, intent);
    }
    const result = runChecks(doc, resolveRuleset(intent), ALL);
    const view = toView(result, { filename: source.name, intent });
    setJob({ view, doc, result, source, intent });
    setStage('result');
    // Best-effort previews (additive — never blocks the result if they fail).
    try {
      const { loadSourceImages, makeThumb, makeFitOptions } = await import('./ui/preview.js');
      const imgs = await loadSourceImages(source);
      if (!imgs.length) { setJob((j) => (j && j.source === source ? { ...j, previews: [] } : j)); return; }
      {
        // Big enough to read on the results panel, not just a thumbnail.
        const previews = imgs.map((im) => makeThumb(im, USE_V2 ? 1000 : 320)).filter(Boolean);
        const wrongShape = view.rows.some((r) => r.chooseFit);
        // Larger render (560px) so the fit option also reads crisply when it
        // drives the main preview, not just the small radio thumbnails.
        const fits = wrongShape ? makeFitOptions(imgs[0], intent.trimSize.width, intent.trimSize.height, USE_V2 ? 1000 : 560) : null;
        setJob((j) => (j && j.source === source ? { ...j, previews, fits } : j));
      }
    } catch { setJob((j) => (j && j.source === source ? { ...j, previews: j.previews || [] } : j)); }
  }

  async function handleAnalyze(file, intent) {
    // Free-tier gate: out of free checks and not Pro -> show the upgrade screen
    // instead of running. (Dormant until a Pro checkout link exists.)
    if (blocked()) { setStage('limit'); return; }
    setStage('analyzing'); setStatus(''); setFitMode('proportional');
    setRotation(0);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const kind = ext(file.name) === 'pdf' ? 'pdf' : 'raster';
      const source = { kind, bytes, name: file.name, imageType: kind === 'raster' ? imageType(file.name) : undefined };
      setOrig({ source, intent });
      await analyzeSource(source, intent);
      recordCheck();   // count one completed check against the monthly free tier
    } catch (e) {
      setError(friendlyError(e, file.name));
      setStage('error');
    }
  }

  // Re-run analysis on the artwork turned by `rot` (passed explicitly so we
  // don't read stale state right after setState).
  async function rerun(rot) {
    if (!orig) return;
    setFitMode('proportional'); setStatus('');
    try {
      const { rotateSource } = await import('./ui/rotate.js');
      const source = await rotateSource(orig.source, rot);
      await analyzeSource(source, orig.intent);
    } catch (e) {
      setStatus(`Couldn’t rotate: ${e.message}`);
    }
  }

  const rotate = (d) => { const n = (((rotation + d) % 360) + 360) % 360; setRotation(n); rerun(n); };

  // Primary button: export when good; for a low-res blocker, warn first.
  function onFix() {
    if (!job) return;
    const v = job.view.verdict;
    if (v === 'ready' || v === 'fixable') { doExport(); return; }
    if (job.view.primary?.lowRes) { setShowLowRes(true); return; }
    // other blockers: no export path
  }

  // Build the print-ready PDF (applies fixable actions + marks + bleed).
  // Low-res files export as-is — nothing is upscaled.
  async function buildExport(j, fm) {
    // Wrong-shape files resolve via the chosen fit; everything else fills normally.
    const wrongShape = j.view.rows.some((r) => r.chooseFit);
    const fit = wrongShape ? fm : 'fill';
    if (j.source.kind === 'pdf') {
      const { renderPrintReadyPdf } = await import('./fix/render-pdf.js');
      return renderPrintReadyPdf(j.source.bytes, j.doc, { fit });
    }
    const actions = j.result.findings.filter((f) => f.fixAction).map((f) => f.fixAction);
    const plan = buildFixPlan(j.doc, actions);
    const { renderPrintReady } = await import('./fix/render.js');
    return { bytes: await renderPrintReady(plan, j.source, { fit }), notes: [] };
  }
  const isTiff = (j) => j.source.kind !== 'pdf' && j.source.imageType === 'tiff';

  async function doExport() {
    if (!job) return;
    if (isTiff(job)) { setStatus('Checks apply to TIFF, but print-ready export isn’t available for TIFF yet. Export a PNG, JPG, or PDF.'); return; }
    const outName = job.source.name.replace(/\.[^.]+$/, '') + '-print-ready.pdf';
    try {
      const { bytes, notes } = await buildExport(job, fitMode);
      download(bytes, outName);
      setStatus(`Saved a print-ready PDF. ${notes.join(' ')}`.trim());
    } catch (e) {
      setStatus(`Couldn’t build the print-ready file: ${e.message}`);
    }
  }

  // "What you'll download": render page 1 of the real export, so the preview
  // is exactly what the button gives them.
  const getDownloadPreview = useCallback(async () => {
    if (!job || isTiff(job)) return null;
    const { bytes } = await buildExport(job, fitMode);
    const { loadSourceImages, makeThumb } = await import('./ui/preview.js');
    const imgs = await loadSourceImages({ kind: 'pdf', bytes }, 1);
    return imgs[0] ? makeThumb(imgs[0], 1000) : null;
  }, [job, fitMode]); // eslint-disable-line react-hooks/exhaustive-deps

  if (USE_V2) {
    const v = job?.view;
    const canDownload = !!job && !isTiff(job)
      && (v.verdict === 'ready' || v.verdict === 'fixable' || !!v.secondary?.lowRes);
    return (
      <>
        {stage === 'intake' ? <Home onAnalyze={handleAnalyze} shop={SHOP} status={status} />
          : stage === 'limit' ? <NoteScreen shop={SHOP}><LimitCard onBack={reset} /></NoteScreen>
          : stage === 'analyzing' ? (
            <NoteScreen shop={SHOP}>
              <h2 className={sh.h2} role="status">Checking your file…</h2>
              <p className={sh.p}>About ten seconds. Your file stays in your browser.</p>
            </NoteScreen>
          ) : stage === 'error' ? (
            <NoteScreen shop={SHOP}>
              <h2 className={sh.h2}>Couldn’t read that file</h2>
              <p className={sh.p}>{error}</p>
              <button type="button" className={sh.btn} onClick={reset}>Try another file</button>
            </NoteScreen>
          ) : (
            <ResultV2 {...v} onFix={onFix} onReset={reset} previews={job.previews} fits={job.fits}
              fitMode={fitMode} onFitMode={setFitMode} rotation={rotation} onRotate={rotate} shop={SHOP}
              source={job.source} status={status} canDownload={canDownload} getDownloadPreview={getDownloadPreview}
              pages={job.doc.pages.map((p) => ({ media: p.media, trim: p.trim }))} />
          )}
        {showLowRes && (
          <LowResModal onCancel={() => setShowLowRes(false)} onAccept={() => { setShowLowRes(false); doExport(); }} />
        )}
      </>
    );
  }

  // ?ui=legacy — the original page, unchanged.
  return (
    <>
      <Press />
      {stage !== 'intake' && stage !== 'result' && (
        <nav style={{ position: 'sticky', top: 0, zIndex: 5, display: 'flex', alignItems: 'center',
          padding: '10px 20px', background: '#fff', borderBottom: '2px solid #000000', fontFamily: FONT, fontSize: 12 }}>
          <button onClick={reset} style={{ marginLeft: 'auto', padding: '6px 14px', cursor: 'pointer',
            border: '2px solid #000000', background: '#fff', color: '#000000', fontWeight: 700 }}>Check another file</button>
        </nav>
      )}
      {status && <div style={{ padding: '9px 20px', background: '#fff', borderBottom: '2px solid #1E7A4D',
        fontFamily: FONT, fontSize: 12, color: '#000000' }}>{status}</div>}

      {stage === 'intake' ? <><MeterBar /><Intake onAnalyze={handleAnalyze} v2={false} shop={SHOP} /></>
        : stage === 'limit' ? <LimitGate onBack={reset} />
        : stage === 'analyzing' ? <Panel title="Checking your file…" body="One moment." />
        : stage === 'error' ? <Panel title="Couldn't read that file" body={error} />
        : <Result {...job.view} primary={job.view.legacyPrimary} onFix={onFix} onReset={reset} previews={job.previews}
            fits={job.fits} fitMode={fitMode} onFitMode={setFitMode}
            rotation={rotation} onRotate={rotate} shop={SHOP} source={job.source} />}

      <Footer shop={SHOP} />

      {showLowRes && (
        <LowResModal
          onCancel={() => setShowLowRes(false)}
          onAccept={() => { setShowLowRes(false); doExport(); }}
        />
      )}
    </>
  );
}
