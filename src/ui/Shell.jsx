import s from './Shell.module.css';
import whiteLogo from '../assets/wip-logo-white.png';
import { DONATE_URL } from '../config.js';
import { metered, isPro, checksLeft, PRO_SUB_LINK } from '../meter.js';

/* The shared 1Oh1 layout: black rail, one white card on the left, a black
   panel on the right, CMYK bar along the bottom. Home and results both use it,
   so the two screens read as one tool. */

const ICON = {
  check: <path d="M4 12l5 5L20 6" />,
  guide: <path d="M4 5h7v15H4zM13 5h7v15h-7z" />,
  fix: <path d="M14 4l6 6-9 9H5v-6z" />,
  pro: <path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6-4.5-4.2 6.1-.7z" />,
};
const Icon = ({ name }) => (
  <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">{ICON[name]}</svg>
);

function Rail() {
  return (
    <nav className={s.rail} aria-label="Will It Print?">
      <a href="/" aria-label="Will It Print? home"><img className={s.railLogo} src={whiteLogo} alt="Will It Print?" /></a>
      <a className={`${s.railLink} ${s.railOn}`} href="/" aria-current="page"><Icon name="check" />Check</a>
      <a className={s.railLink} href="/guide.html"><Icon name="guide" />Guide</a>
      <a className={s.railLink} href="/fix.html"><Icon name="fix" />Fix it</a>
      {PRO_SUB_LINK && <a className={s.railLink} href={PRO_SUB_LINK} target="_blank" rel="noopener noreferrer"><Icon name="pro" />Pro</a>}
    </nav>
  );
}

const FOOT_LINKS = [
  ['/guide.html', 'Guide'],
  ['/privacy.html', 'Privacy'],
  ['/terms.html', 'Terms'],
  ['mailto:info@1oh1designllc.com?subject=Will%20It%20Print%3F%20feedback', 'Feedback'],
];

function Foot({ shop }) {
  if (shop) {
    return (
      <div className={s.foot}>
        {shop.website && <a href={shop.website} target="_blank" rel="noopener noreferrer">{shop.name}</a>}
        <span>Preflight by <a href="https://willitprint.io" target="_blank" rel="noopener noreferrer">Will It Print?</a></span>
      </div>
    );
  }
  return (
    <div className={s.foot}>
      {FOOT_LINKS.map(([href, label]) => <a key={href} href={href}>{label}</a>)}
      {DONATE_URL && <a href={DONATE_URL} target="_blank" rel="noopener noreferrer">Support the tool</a>}
      <span>© {new Date().getFullYear()} 1Oh1 Design LLC</span>
    </div>
  );
}

// Free-check count and the Go Pro button, top right of the black panel.
export function Meter() {
  if (!metered()) return null;
  if (isPro()) return <div className={s.meter}><span>Pro · unlimited checks</span></div>;
  const left = checksLeft();
  return (
    <div className={s.meter}>
      <span>{left > 0 ? `${left} free check${left === 1 ? '' : 's'} left this month` : 'No free checks left this month'}</span>
      {PRO_SUB_LINK && <a className={s.goPro} href={PRO_SUB_LINK} target="_blank" rel="noopener noreferrer">Go Pro · $9/mo</a>}
    </div>
  );
}

// The home screen's black panel: big question, one line, a tip and the
// bleed / trim / safe-area diagram.
export function HeroPanel({ shop }) {
  return (
    <>
      <Meter />
      <div className={s.hero}>
        <div className={s.heroText}>
          <h1 className={s.h1}>Will it print?</h1>
          <p className={s.lede}>Drop in your file. You get a plain-English answer in about ten seconds,
            then download it press-ready.</p>
        </div>
        <div className={s.heroFoot}>
          {!shop && (
            <div className={s.tip}>
              <span className={s.tipKick}>New to print?</span>
              <span className={s.tipTitle}>What bleed is, in one minute</span>
              <a className={s.tipBtn} href="/what-is-bleed.html">Read it</a>
            </div>
          )}
          <BleedDiagram />
        </div>
      </div>
    </>
  );
}

export function BleedDiagram() {
  return (
    <svg className={s.diagram} role="img" viewBox="0 0 430 300"
      aria-label="Diagram of a card: the bleed runs past the cut, the trim line is where the blade cuts, and the safe area keeps words away from the edge">
      <rect x="36" y="40" width="358" height="214" fill="none" stroke="#00AEEF" strokeWidth="2" strokeDasharray="7 5" />
      <rect x="48" y="52" width="334" height="190" fill="#ffffff" />
      <rect x="68" y="72" width="294" height="150" fill="none" stroke="#EC008C" strokeWidth="2" strokeDasharray="3 4" />
      <path d="M48 4v26M382 4v26M48 264v32M382 264v32M2 52h26M2 242h26M404 52h26M404 242h26" stroke="#ffffff" strokeWidth="1.5" />
      <text x="215" y="140" textAnchor="middle" fontFamily="Archivo, sans-serif" fontSize="16" fontWeight="800" fill="#000000">Safe area</text>
      <text x="215" y="162" textAnchor="middle" fontFamily="Archivo, sans-serif" fontSize="13" fill="#000000">Keep words inside the pink line</text>
      <text x="64" y="26" fontFamily="Archivo, sans-serif" fontSize="13" fontWeight="700" fill="#ffffff">Bleed: art runs past the cut</text>
      <text x="64" y="286" fontFamily="Archivo, sans-serif" fontSize="13" fontWeight="700" fill="#ffffff">Trim: where the blade cuts</text>
    </svg>
  );
}

export default function Shell({ card, panel, shop = null, wide = false, label = 'Your file' }) {
  return (
    <div className={`${s.shell} ${shop ? s.noRail : ''} ${wide ? s.wide : ''}`}>
      {!shop && <Rail />}
      <div className={s.main}>
        <div className={s.white}>
          <div className={s.card}>
            <div className={s.bar} aria-hidden="true"><span /><span /><span /><span /></div>
            <div className={s.cardIn}>{card}</div>
          </div>
          <Foot shop={shop} />
        </div>
        <section className={s.ink} aria-label={label}>{panel}</section>
        <div className={s.cmyk} aria-hidden="true"><span /><span /><span /><span /></div>
      </div>
    </div>
  );
}

export { s as shell };
