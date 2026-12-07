// Illustrations used on the dashboard (inline SVG, crisp at any size)
import { UmbrellaMark } from './ui.jsx';

export function SchoolBuilding({ width = 150 }) {
  return (
    <svg width={width} height={width * 0.66} viewBox="0 0 240 158" aria-hidden="true">
      <defs>
        <linearGradient id="sbWall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff4e8" /><stop offset="1" stopColor="#ffe1cf" /></linearGradient>
        <linearGradient id="sbRoof" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ff6b5b" /><stop offset="1" stopColor="#e2364a" /></linearGradient>
        <linearGradient id="sbGrass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#b9e27a" /><stop offset="1" stopColor="#7cc04a" /></linearGradient>
        <linearGradient id="sbTree" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#9ad15a" /><stop offset="1" stopColor="#4f9a33" /></linearGradient>
      </defs>
      {/* clouds */}
      <g fill="#fff" opacity=".95">
        <ellipse cx="62" cy="30" rx="16" ry="8" /><ellipse cx="74" cy="25" rx="11" ry="9" /><ellipse cx="84" cy="31" rx="12" ry="7" />
        <ellipse cx="196" cy="22" rx="14" ry="7" /><ellipse cx="207" cy="17" rx="10" ry="8" /><ellipse cx="217" cy="23" rx="11" ry="6" />
      </g>
      {/* ground */}
      <path d="M8 150 Q60 118 120 122 Q180 118 236 150 Z" fill="url(#sbGrass)" />
      {/* side wings */}
      <rect x="62" y="74" width="116" height="56" rx="3" fill="url(#sbWall)" />
      <path d="M56 76 L120 58 L184 76 Z" fill="url(#sbRoof)" />
      {/* wing windows */}
      {[72, 92, 148, 168].map((x) => (
        <g key={x}>
          <rect x={x - 6} y="86" width="14" height="13" rx="1.5" fill="#e2364a" /><rect x={x - 4.5} y="87.5" width="11" height="10" rx="1" fill="#fff" />
          <path d={`M${x + 1} 87.5 V97.5 M${x - 4.5} 92.5 H${x + 6.5}`} stroke="#e2364a" strokeWidth="1" />
          <rect x={x - 6} y="106" width="14" height="13" rx="1.5" fill="#e2364a" /><rect x={x - 4.5} y="107.5" width="11" height="10" rx="1" fill="#fff" />
          <path d={`M${x + 1} 107.5 V117.5 M${x - 4.5} 112.5 H${x + 6.5}`} stroke="#e2364a" strokeWidth="1" />
        </g>
      ))}
      {/* centre tower */}
      <rect x="100" y="56" width="40" height="76" rx="3" fill="#fff7ef" />
      <path d="M94 60 L120 34 L146 60 Z" fill="url(#sbRoof)" />
      <rect x="118.6" y="12" width="2.2" height="24" fill="#a3303d" />
      <path d="M120.8 12 h14 l-4 4.5 l4 4.5 h-14 Z" fill="#ff4d5e" />
      <circle cx="120" cy="50" r="7" fill="#fff" stroke="#e2364a" strokeWidth="2" />
      <path d="M120 46 V50 L123 52" stroke="#e2364a" strokeWidth="1.6" fill="none" strokeLinecap="round" />
      <rect x="110" y="66" width="20" height="14" rx="1.5" fill="#e2364a" /><rect x="111.5" y="67.5" width="17" height="11" rx="1" fill="#fff" />
      <path d="M120 67.5 V78.5 M111.5 73 H128.5" stroke="#e2364a" strokeWidth="1" />
      <path d="M108 132 V102 a12 12 0 0 1 24 0 V132 Z" fill="#e2364a" />
      <path d="M120 92 V132" stroke="#b72738" strokeWidth="1.4" />
      <rect x="96" y="130" width="48" height="4" rx="1" fill="#f2c4b2" /><rect x="92" y="134" width="56" height="4" rx="1" fill="#e9b39f" />
      {/* trees */}
      {[[34, 120, 1.1], [52, 128, .8], [206, 120, 1.1], [190, 128, .8]].map(([x, y, s], i) => (
        <g key={i} transform={`translate(${x} ${y}) scale(${s})`}>
          <rect x="-2" y="0" width="4" height="16" rx="1" fill="#8a5a3c" />
          <ellipse cx="0" cy="-10" rx="13" ry="18" fill="url(#sbTree)" />
          <ellipse cx="-4" cy="-16" rx="5" ry="7" fill="#fff" opacity=".18" />
        </g>
      ))}
    </svg>
  );
}

export function PhoneArt({ width = 74 }) {
  return (
    <svg width={width} height={width * 1.25} viewBox="0 0 80 100" aria-hidden="true" style={{ overflow: 'visible' }}>
      <g transform="rotate(-14 40 50)">
        <rect x="14" y="6" width="50" height="92" rx="10" fill="#2a2433" />
        <rect x="17.5" y="9.5" width="43" height="85" rx="7.5" fill="#fff" />
        <rect x="32" y="12" width="14" height="3.5" rx="1.75" fill="#2a2433" />
        <g transform="translate(22 32)">
          <UmbrellaMark size={34} labels={false} />
        </g>
        <rect x="25" y="72" width="28" height="3" rx="1.5" fill="#ffd3c4" />
        <rect x="29" y="78" width="20" height="3" rx="1.5" fill="#ffe8e0" />
      </g>
    </svg>
  );
}
