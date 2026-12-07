import { useEffect, useState, createContext, useContext, useCallback } from 'react';
import { isStandalone } from '../install.js';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  House, Users, Send, RotateCcwClock, Settings, ChevronLeft, IndianRupee, Check, Megaphone, FileText, Loader, WhatsApp,
} from '../icons.jsx';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';

// The school's multicolour umbrella (LEARN · SHARE · EXPLORE · LAUGH · GROW)
const PANELS = [
  { d: 'M60 10 Q18 14 10 56 Q20 49 30 56 Q38 22 60 10 Z', c: ['#5fd0ff', '#1e88e5'], label: 'LEARN', x: 33.5, y: 40, r: -48 },
  { d: 'M60 10 Q38 22 30 56 Q40 49 50 56 Q52 24 60 10 Z', c: ['#d27ae6', '#8e24aa'], label: 'SHARE', x: 44.6, y: 45, r: -66 },
  { d: 'M60 10 Q52 24 50 56 Q60 49 70 56 Q68 24 60 10 Z', c: ['#b6e36b', '#43a047'], label: 'EXPLORE', x: 60, y: 22.5, r: 90 },
  { d: 'M60 10 Q68 24 70 56 Q80 49 90 56 Q82 22 60 10 Z', c: ['#b39ddb', '#5e35b1'], label: 'LAUGH', x: 66.4, y: 24, r: 66 },
  { d: 'M60 10 Q82 22 90 56 Q100 49 110 56 Q102 14 60 10 Z', c: ['#7cc4ff', '#1565c0'], label: 'GROW', x: 71.8, y: 22.8, r: 48 },
];

export function UmbrellaMark({ size = 56, labels = true }) {
  const id = `um${size}`;
  return (
    <svg width={size} height={size * 0.88} viewBox="0 0 120 106" aria-hidden="true" style={{ display: 'block', overflow: 'visible' }}>
      <defs>
        {PANELS.map((p, i) => (
          <linearGradient key={i} id={`${id}g${i}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={p.c[0]} />
            <stop offset="1" stopColor={p.c[1]} />
          </linearGradient>
        ))}
        <linearGradient id={`${id}gloss`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".55" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={`${id}stem`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#66bb6a" />
          <stop offset="1" stopColor="#2e7d32" />
        </linearGradient>
        <filter id={`${id}sh`} x="-20%" y="-20%" width="140%" height="160%">
          <feDropShadow dx="0" dy="2.5" stdDeviation="2.2" floodColor="#3a1060" floodOpacity=".22" />
        </filter>
      </defs>
      {/* handle */}
      <path d="M60 54 V90 a8 8 0 0 1 -16 0" fill="none" stroke={`url(#${id}stem)`} strokeWidth="5.5" strokeLinecap="round" />
      {/* tip */}
      <path d="M60 11 V2" stroke="#43a047" strokeWidth="4" strokeLinecap="round" />
      <g filter={`url(#${id}sh)`}>
        {PANELS.map((p, i) => (
          <path key={i} d={p.d} fill={`url(#${id}g${i})`} stroke="#fff" strokeWidth=".9" strokeLinejoin="round" />
        ))}
      </g>
      {/* glossy highlight */}
      <path d="M60 12 Q26 16 17 44 Q34 26 60 18 Q86 26 103 44 Q94 16 60 12 Z" fill={`url(#${id}gloss)`} />
      {labels && PANELS.map((p, i) => (
        <text key={i} transform={`translate(${p.x} ${p.y}) rotate(${p.r})`} fill="#fff" fontSize={i === 2 ? 4.8 : 5.2}
          fontWeight="800" fontFamily="Inter, Arial, sans-serif" letterSpacing=".4" textAnchor="start"
          dominantBaseline="middle" style={{ paintOrder: 'stroke' }} stroke="rgba(0,0,0,.12)" strokeWidth=".4">
          {p.label}
        </text>
      ))}
    </svg>
  );
}

// Logo inside a bright white badge (for the orange headers)
export function UmbrellaLogo({ size = 60 }) {
  return (
    <span className="logo-badge" style={{ width: size, height: size, borderRadius: size * 0.3 }}>
      <UmbrellaMark size={size * 0.9} labels={size >= 56} />
    </span>
  );
}

// Full lock-up exactly like the school logo: umbrella + serif wordmark
export function BrandLockup({ compact = false }) {
  return (
    <div className={`lockup ${compact ? 'compact' : ''}`}>
      <UmbrellaMark size={compact ? 84 : 140} />
      <div className="lockup-text">
        <div className="lockup-the">The</div>
        <div className="lockup-name">Learning<br />Umbrella</div>
        <div className="lockup-tag">Pre-school &amp; Day Care</div>
      </div>
    </div>
  );
}

export function WhatsAppIcon({ size = 24, ...p }) {
  return <WhatsApp size={size} {...p} />;
}

export function SchoolArt() {
  return (
    <svg width="96" height="62" viewBox="0 0 120 78" aria-hidden="true">
      <circle cx="14" cy="50" r="10" fill="#f9a99a" /><rect x="13" y="56" width="2" height="16" fill="#e0533a" />
      <circle cx="106" cy="50" r="10" fill="#f9a99a" /><rect x="105" y="56" width="2" height="16" fill="#e0533a" />
      <rect x="59" y="4" width="2" height="16" fill="#c73d27" /><path d="M61 4h12l-3 3 3 3H61z" fill="#ff5a2c" />
      <path d="M30 34 60 18l30 16z" fill="#c73d27" />
      <rect x="34" y="34" width="52" height="38" fill="#e0533a" />
      <rect x="40" y="42" width="10" height="9" rx="1" fill="#fff" /><rect x="70" y="42" width="10" height="9" rx="1" fill="#fff" />
      <rect x="54" y="38" width="12" height="9" rx="1" fill="#fff" />
      <path d="M54 72V58a6 6 0 0 1 12 0v14z" fill="#fff" />
    </svg>
  );
}

const duo = (I) => (p) => <I weight="duotone" {...p} />;
export const TEMPLATE_ICONS = {
  rupee: duo(IndianRupee), check: duo(Check), megaphone: duo(Megaphone), file: duo(FileText), users: duo(Users), home: duo(House),
};

const STATUS = {
  draft: ['Draft', ''],
  pending: ['Pending approval', 'amber'],
  approved: ['Approved', 'blue'],
  rejected: ['Rejected', 'red'],
  scheduled: ['Scheduled', 'solid'],
  sending: ['Sending', 'blue'],
  paused: ['Paused', 'amber'],
  sent: ['Delivered', 'green'],
  queued: ['Queued', ''],
  delivered: ['Delivered', 'green'],
  read: ['Read', 'green'],
  failed: ['Failed', 'red'],
};
export function StatusPill({ status, label }) {
  const [text, cls] = STATUS[status] || [status, ''];
  return <span className={`pill ${cls}`}>{label || text}</span>;
}

export function TopBar({ title, sub, back = true, right }) {
  const nav = useNavigate();
  const { user } = useAuth() || {};
  const role = user?.role;
  return (
    <header className="topbar">
      {back && (
        <button className="icon-btn" onClick={() => (window.history.length > 1 ? nav(-1) : nav('/'))} aria-label="Back">
          <ChevronLeft size={20} />
        </button>
      )}
      <h1>
        {title}
        {sub && <span className="sub">{sub}</span>}
      </h1>
      {role && <span className={`role-pill sm ${role}`} title={`You are in ${role} view`}>{role === 'admin' ? 'Admin' : 'Teacher'}</span>}
      {right}
    </header>
  );
}

export function BottomNav({ pending = 0 }) {
  const items = [
    ['/', 'Home', House],
    ['/groups', 'Groups', Users],
    ['/messages', 'Messages', Send],
    ['/history', 'History', RotateCcwClock],
    ['/settings', 'Settings', Settings],
  ];
  const { user, logout } = useAuth() || {};
  return (
    <nav className="bottom-nav">
      {/* desktop sidebar only: brand at the top */}
      <div className="side-brand">
        <span className="side-logo"><UmbrellaMark size={40} labels={false} /></span>
        <span>
          <b>The Learning Umbrella</b>
          <small>Pre-School &amp; Day Care</small>
        </span>
      </div>
      <div className="side-label">MENU</div>
      {items.map(([to, label, Icon]) => (
        <NavLink key={to} to={to} end={to === '/'}>
          {({ isActive }) => (
            <>
              <span className="nav-ico"><Icon size={25} weight={isActive ? 'fill' : 'bold'} /></span>
              <span>{label}</span>
              {label === 'Messages' && pending > 0 && <span className="nav-count">{pending}</span>}
            </>
          )}
        </NavLink>
      ))}
      {/* desktop sidebar only: who is signed in */}
      {user && (
        <div className="side-foot">
          <div className="side-user">
            <span className="side-avatar">{user.name[0]?.toUpperCase()}</span>
            <span className="side-user-text">
              <b>{user.name}</b>
              <span className={`role-pill sm ${user.role}`}>{user.role === 'admin' ? 'Admin' : 'Teacher'}</span>
            </span>
          </div>
          {!isStandalone() && <button className="side-btn" onClick={() => window.dispatchEvent(new Event('umbrella:install'))}>⬇ Install the app</button>}
          <button className="side-btn ghost" onClick={logout}>⎋ Sign out</button>
        </div>
      )}
    </nav>
  );
}

export function Sheet({ open, onClose, title, children }) {
  useEffect(() => {
    if (!open) return;
    const h = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={title}>
        <div className="sheet-grip" />
        {title && <h3>{title}</h3>}
        {children}
      </div>
    </div>
  );
}

export function Spinner({ size = 18 }) {
  return <Loader size={size} className="spin" />;
}

export function Empty({ icon: Icon, children }) {
  return (
    <div className="empty">
      {Icon && <Icon size={44} />}
      <div>{children}</div>
    </div>
  );
}

// ---- toast ----
const ToastCtx = createContext(() => {});
export function ToastProvider({ children }) {
  const [msg, setMsg] = useState(null);
  const show = useCallback((m) => {
    setMsg(m);
    clearTimeout(window.__toastT);
    window.__toastT = setTimeout(() => setMsg(null), 2800);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {msg && <div className="toast" role="status">{msg}</div>}
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

// ---- data hook ----
export function useData(url, deps = []) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!url) return;
    let alive = true;
    api.get(url).then((d) => alive && (setData(d), setError(null))).catch((e) => alive && setError(e.message));
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, tick, ...deps]);
  return { data, error, reload: () => setTick((t) => t + 1), setData };
}
