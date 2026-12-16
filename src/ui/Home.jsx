import { useRef, useState } from 'react';
import Shell, { HeroPanel, shell as sh } from './Shell.jsx';
import s from './Home.module.css';
import defaultLogo from '../assets/wip-logo.png';
import { PRESETS, groupsOf, METHOD_LABEL, presetIntent, customIntent } from './presets.js';

/* Home: one card with one big drop zone, one "what are you printing?" pick,
   and an "I know my specs" switch that opens the exact fields for pros. */

const OK_EXT = ['png', 'jpg', 'jpeg', 'tif', 'tiff', 'pdf'];
const MAX_MB = 150; // the whole file loads into browser memory; cap it so a tab can't crash
const ext = (name) => name.split('.').pop().toLowerCase();
const sizeOf = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const specsOf = (p) => ({ w: String(p.w), h: String(p.h), unit: 'in', bleed: String(p.bleed), method: p.method });

const Tick = () => (
  <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#000000" strokeWidth="3"><path d="M4 12l5 5L20 6" /></svg>
);

export default function Home({ onAnalyze = () => {}, shop = null, status = '' }) {
  const presets = shop?.presets || PRESETS;
  const groups = groupsOf(presets);
  const logo = shop?.logo || defaultLogo;
  const first = presets.find((p) => p.key === 'flyer-letter') || presets[0];
  const [file, setFile] = useState(null);
  const [err, setErr] = useState('');
  const [drag, setDrag] = useState(false);
  const [sel, setSel] = useState(shop ? presets[0].key : first.key); // preset key or 'custom'
  const [pro, setPro] = useState(false);
  const [specs, setSpecs] = useState(specsOf(shop ? presets[0] : first));
  const [edited, setEdited] = useState(false);
  const input = useRef(null);

  const take = (f) => {
    if (!f) return;
    if (!OK_EXT.includes(ext(f.name))) { setErr(`Can’t read .${ext(f.name)} yet. Use a PDF, PNG, JPG or TIFF.`); return; }
    if (f.size === 0) { setErr('That file is empty. It may not have finished exporting, so re-export it and try again.'); return; }
    if (f.size > MAX_MB * 1024 * 1024) { setErr(`That file is ${(f.size / 1048576).toFixed(0)} MB, too big to check in the browser. Keep it under ${MAX_MB} MB (flatten or downsample images, then re-export).`); return; }
    setErr(''); setFile(f);
  };

  const preset = presets.find((p) => p.key === sel);
  const custom = sel === 'custom' || (pro && edited);
  const specsValid = +specs.w > 0 && +specs.h > 0;
  const ready = !!file && (custom ? specsValid : !!preset);
  const analyze = () => onAnalyze(file, custom ? customIntent(specs) : presetIntent(preset));

  const pick = (key) => {
    setSel(key);
    if (key === 'custom') { setPro(true); return; }
    const p = presets.find((x) => x.key === key);
    if (p) { setSpecs(specsOf(p)); setEdited(false); }
  };
  const setSpec = (k, v) => { setSpecs({ ...specs, [k]: v }); setEdited(true); };

  const hint = sel === 'custom'
    ? 'Enter your size and bleed below.'
    : preset ? `${METHOD_LABEL[preset.method]} press · needs ${preset.bleed} in bleed${custom ? ' (your specs below are used instead)' : ''}` : '';

  const card = (
    <>
      <img className={shop ? sh.shopLogo : sh.logo} src={logo} alt={shop ? shop.name : 'Will It Print?'} />
      {status && <p className={sh.status} role="status">{status}</p>}

      {file ? (
        <div className={s.fileRow}>
          <svg aria-hidden="true" width="28" height="34" viewBox="0 0 28 34" fill="none" stroke="#000000" strokeWidth="2"><path d="M2 2h16l8 8v22H2z" /><path d="M18 2v8h8" /></svg>
          <div className={s.fileText}>
            <span className={s.fileName}>{file.name}</span>
            <span className={s.fileMeta}>{sizeOf(file.size)}</span>
          </div>
          <button type="button" className={s.remove} onClick={() => setFile(null)}>Remove</button>
        </div>
      ) : (
        <button type="button" className={`${s.drop} ${drag ? s.dropOn : ''}`}
          onClick={() => input.current.click()}
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); take(e.dataTransfer.files[0]); }}>
          <svg aria-hidden="true" width="36" height="36" viewBox="0 0 36 36" fill="none" stroke="#000000" strokeWidth="2.5"><path d="M18 8v20M8 18h20" /></svg>
          <span className={s.dropBig}>Drop your file here</span>
          <span className={s.dropSmall}>or click to browse · PDF, PNG, JPG, TIFF</span>
        </button>
      )}
      <input ref={input} type="file" accept=".png,.jpg,.jpeg,.tif,.tiff,.pdf" hidden
        onChange={(e) => { take(e.target.files[0]); e.target.value = ''; }} />
      {err && <p className={sh.status + ' ' + sh.bad} role="alert">{err}</p>}

      <div className={s.field}>
        <label htmlFor="wip-product" className={s.label}>What are you printing?</label>
        <select id="wip-product" className={s.select} value={sel} onChange={(e) => pick(e.target.value)}>
          {groups.map((g) => (
            <optgroup key={g.label} label={g.label}>
              {g.items.map((p) => <option key={p.key} value={p.key}>{g.label} · {p.w} × {p.h} in</option>)}
            </optgroup>
          ))}
          <option value="custom">Custom size</option>
        </select>
        <span className={s.hint}>{hint}</span>
      </div>

      <label className={s.check}>
        <input type="checkbox" checked={pro} onChange={() => setPro(!pro)} disabled={sel === 'custom'} />
        I know my specs
      </label>
      {pro && (
        <div className={s.specs}>
          <label className={s.spec}>Trim width<input type="number" min="0" step="any" value={specs.w} onChange={(e) => setSpec('w', e.target.value)} /></label>
          <label className={s.spec}>Trim height<input type="number" min="0" step="any" value={specs.h} onChange={(e) => setSpec('h', e.target.value)} /></label>
          <label className={s.spec}>Units
            <select value={specs.unit} onChange={(e) => setSpec('unit', e.target.value)}><option value="in">in</option><option value="mm">mm</option></select></label>
          <label className={s.spec}>Bleed ({specs.unit})<input type="number" min="0" step="any" value={specs.bleed} onChange={(e) => setSpec('bleed', e.target.value)} /></label>
          <label className={`${s.spec} ${s.span2}`}>Press
            <select value={specs.method} onChange={(e) => setSpec('method', e.target.value)}>
              {Object.entries(METHOD_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select></label>
        </div>
      )}

      <button type="button" className={sh.btn} disabled={!ready} onClick={analyze}>
        {file ? 'Check my file' : 'Add a file to check it'}
      </button>

      <div className={s.ticks}>
        <span><Tick />Free</span>
        <span><Tick />Stays private</span>
        <span><Tick />About 10 seconds</span>
      </div>
      <p className={sh.small}>Your file never leaves your browser. Will It Print? is a preflight aid, not a
        guarantee, so always approve a printer’s proof before production.</p>
    </>
  );

  return <Shell card={card} panel={<HeroPanel shop={shop} />} shop={shop} label="Print basics" />;
}

// A plain card on the same layout, for "checking", errors and the free-check limit.
export function NoteScreen({ shop = null, children }) {
  const logo = shop?.logo || defaultLogo;
  return (
    <Shell shop={shop} label="Print basics" panel={<HeroPanel shop={shop} />}
      card={<><img className={shop ? sh.shopLogo : sh.logo} src={logo} alt={shop ? shop.name : 'Will It Print?'} />{children}</>} />
  );
}
