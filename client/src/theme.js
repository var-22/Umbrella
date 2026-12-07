// App colour themes: switch instantly, remembered on this device.
export const THEMES = [
  { id: 'sunset', name: 'Sunset', colors: ['#ff7a1f', '#ff4b4b', '#ff3d6e'], bar: '#ff5a35' },
  { id: 'ocean', name: 'Ocean Blue', colors: ['#22c1ee', '#2f7bff', '#4f46e5'], bar: '#2f7bff' },
  { id: 'royal', name: 'Royal Purple', colors: ['#c26bff', '#8b5cf6', '#6d28d9'], bar: '#8b5cf6' },
  { id: 'emerald', name: 'Emerald', colors: ['#34d399', '#10b981', '#0d9488'], bar: '#10b981' },
  { id: 'rose', name: 'Rose', colors: ['#fb7185', '#f43f5e', '#db2777'], bar: '#f43f5e' },
  { id: 'gold', name: 'Golden', colors: ['#fbbf24', '#f59e0b', '#ea580c'], bar: '#f59e0b' },
  { id: 'midnight', name: 'Midnight', colors: ['#475569', '#1e293b', '#0f172a'], bar: '#1e293b' },
];

const KEY = 'umbrella_theme';

export function getTheme() {
  try { return localStorage.getItem(KEY) || 'sunset'; } catch { return 'sunset'; }
}

export function applyTheme(id, { animate = false } = {}) {
  const t = THEMES.find((x) => x.id === id) || THEMES[0];
  const root = document.documentElement;
  if (animate) {
    root.classList.add('theme-anim');
    setTimeout(() => root.classList.remove('theme-anim'), 450);
  }
  root.dataset.theme = t.id;
  // phone status bar / browser bar colour
  let meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) { meta = document.createElement('meta'); meta.name = 'theme-color'; document.head.appendChild(meta); }
  meta.content = t.bar;
  try { localStorage.setItem(KEY, t.id); } catch { /* ignore */ }
  return t.id;
}
