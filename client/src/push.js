// Phone notifications (Web Push) helpers for the app.
import { api } from './api.js';

const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;

export function pushSupport() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    // iPhone: web push only works after "Add to Home Screen"
    if (isIOS() && !isStandalone()) return { ok: false, reason: 'ios-install' };
    return { ok: false, reason: 'unsupported' };
  }
  if (!window.isSecureContext) return { ok: false, reason: 'insecure' };
  return { ok: true };
}

const b64ToBytes = (b64) => {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
};

async function registration() {
  const existing = await navigator.serviceWorker.getRegistration();
  return existing || navigator.serviceWorker.register('/sw.js');
}

// 'on' | 'off' | 'blocked' | 'unsupported' | 'ios-install'
export async function pushState() {
  const s = pushSupport();
  if (!s.ok) return s.reason === 'ios-install' ? 'ios-install' : 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = reg && (await reg.pushManager.getSubscription());
  return sub && Notification.permission === 'granted' ? 'on' : 'off';
}

// every step has a time limit, so the button never hangs silently
const within = (promise, ms, msg) => Promise.race([promise, new Promise((_, rej) => setTimeout(() => rej(new Error(msg)), ms))]);

export async function enablePush() {
  let perm = Notification.permission;
  if (perm !== 'granted') {
    // older browsers use a callback instead of a promise
    perm = await within(new Promise((res) => { const r = Notification.requestPermission(res); if (r?.then) r.then(res); }), 120000, 'No answer to the notification permission question. Please try again.');
  }
  if (perm !== 'granted') throw new Error(perm === 'denied' ? 'Notifications are blocked. Allow them in your browser or phone settings.' : 'Notifications were not allowed.');
  const reg = await within(registration(), 15000, 'The app could not start its notification helper. Reload the page and try again.');
  await within(navigator.serviceWorker.ready, 15000, 'The notification helper is not ready yet. Reload the page and try again.');
  const { publicKey } = await api.get('/push/key');
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await within(reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(publicKey) }), 90000, 'Could not reach the phone notification service. Check the internet connection and try again.');
  await api.post('/push/subscribe', { subscription: sub.toJSON() });
  return true;
}

export async function disablePush() {
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = reg && (await reg.pushManager.getSubscription());
  if (sub) {
    await api.post('/push/unsubscribe', { endpoint: sub.endpoint }).catch(() => {});
    await sub.unsubscribe();
  }
}

export const testPush = () => api.post('/push/test');

// Notification sounds (played inside the app; closed-app notifications use the phone's own sound)
export const SOUNDS = [
  { id: 'crystal', name: 'Crystal', emoji: '💎', desc: 'Bright two-note glass ting' },
  { id: 'bubble', name: 'Bubble', emoji: '🫧', desc: 'Soft water-drop pops' },
  { id: 'marimba', name: 'Marimba', emoji: '🎵', desc: 'Warm wooden chime' },
  { id: 'aurora', name: 'Aurora', emoji: '✨', desc: 'Airy shimmering sparkle' },
];
const SOUND_KEY = 'umbrella_sound';
export const getSound = () => { try { return localStorage.getItem(SOUND_KEY) || 'crystal'; } catch { return 'crystal'; } };
export const setSound = (id) => { try { localStorage.setItem(SOUND_KEY, id); } catch { /* ignore */ } };
const players = {};
export function playChime(id = getSound()) {
  try {
    const a = (players[id] ||= new Audio(`/sounds/${id}.mp3`));
    a.currentTime = 0;
    a.volume = 0.95;
    a.play().catch(() => {});
  } catch { /* ignore */ }
}

// When a notification arrives while the app is open: chime + let the page refresh its bell
export function listenForPushes(onPush) {
  if (!('serviceWorker' in navigator)) return () => {};
  const h = (e) => { if (e.data?.type === 'lu-push') { playChime(); onPush?.(e.data); } };
  navigator.serviceWorker.addEventListener('message', h);
  return () => navigator.serviceWorker.removeEventListener('message', h);
}
