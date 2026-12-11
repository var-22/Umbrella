import makeWASocket, {
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestWaWebVersion,
  Browsers,
} from 'baileys';
import QRCode from 'qrcode';
import pino from 'pino';
import fs from 'node:fs';
import path from 'node:path';
import { q, notifyAdmins } from './db.js';
import { uploadPath, uploadKinds, INLINE_VIDEO, INLINE_IMAGE } from './routes/uploads.js';

const AUTH_ROOT = path.resolve(process.env.DATA_DIR || './data', 'wa-auth');
const logger = pino({ level: process.env.WA_LOG_LEVEL || 'warn' });

// The admin links any number of SCHOOL WhatsApp numbers (table wa_numbers).
// One linked-device session per number, saved in data/wa-auth/n<numberId>.
const sessions = new Map(); // numberId -> session
const authDir = (id) => path.join(AUTH_ROOT, `n${Number(id)}`);
const hasSavedLogin = (id) => fs.existsSync(path.join(authDir(id), 'creds.json'));
// remembers that this number was linked by code (as Chrome), so reconnects use the same identity
const CHROME_MARK = 'linked-by-code';
const hasSavedChromeLogin = (id) => fs.existsSync(path.join(authDir(id), CHROME_MARK));
const numberRow = (id) => q.get('SELECT * FROM wa_numbers WHERE id = ?', Number(id));

function session(id) {
  const nid = Number(id);
  if (!sessions.has(nid)) {
    sessions.set(nid, {
      id: nid,
      state: { status: 'closed', qr: null, code: null, codePhone: null, me: null, lastError: null }, // closed | connecting | qr | code | open | error
      sock: null, reconnectTimer: null, manualStop: false, failures: 0, pairPhone: null,
      downSince: Date.now(), // when this number stopped being usable (null while connected)
    });
  }
  return sessions.get(nid);
}

let cachedVersion = null;
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);

// WhatsApp Web version that WhatsApp currently accepts (cached; falls back to the bundled one)
async function waVersion() {
  if (cachedVersion) return cachedVersion;
  try {
    const { version } = await withTimeout(fetchLatestWaWebVersion({}), 5000);
    cachedVersion = version;
  } catch { /* use bundled */ }
  return cachedVersion || undefined;
}

const REFUSED_MSG = 'WhatsApp refused the connection from this network. If a VPN (for example Cloudflare WARP) is on, turn it off, then tap Try again.';

// DEMO_MODE=1 (product demos only): WhatsApp is simulated. Nothing is ever sent; statuses
// move sent → delivered → read on their own so the History screen looks real.
const DEMO = process.env.DEMO_MODE === '1';
function demoSend() {
  const id = 'DEMO' + Math.random().toString(36).slice(2, 12).toUpperCase();
  const bump = (st, ms) => setTimeout(() => {
    q.run(`UPDATE message_recipients SET status = ?, updated_at = datetime('now') WHERE wa_id = ?`, st, id);
  }, ms);
  bump('delivered', 1500 + Math.random() * 1500);
  if (Math.random() < 0.8) bump('read', 4000 + Math.random() * 5000);
  return id;
}

export function getStatus(id) {
  if (DEMO) return { status: 'open', qr: null, code: null, codePhone: null, me: { id: `9198765${String(id).padStart(5, '0')}`, name: 'Demo' }, lastError: null };
  return { ...session(id).state };
}
export const isConnected = (id) => {
  if (DEMO) return !!numberRow(id);
  const s = sessions.get(Number(id));
  return !!s && s.state.status === 'open' && !!s.sock;
};
// How long (ms) this number has been unusable; 0 while connected
export const downFor = (id) => (isConnected(id) ? 0 : Date.now() - (sessions.get(Number(id))?.downSince || 0));
export const connectedIds = () => q.all('SELECT id FROM wa_numbers ORDER BY id').map((r) => r.id).filter(isConnected);
export const anyConnected = () => connectedIds().length > 0;

const STATUS_MAP = { 2: 'sent', 3: 'delivered', 4: 'read', 5: 'read' };
const RANK = { queued: 0, sending: 1, sent: 2, delivered: 3, read: 4, failed: -1 };

// connect(id)              → shows a QR code to scan
// connect(id, { phone })   → gives an 8-character code to type into WhatsApp on that phone (no scanning)
export async function connect(id, { phone } = {}) {
  if (DEMO) return getStatus(id);
  const s = session(id);
  const state = s.state;
  if (phone !== undefined) {
    // switching method (or asking for a fresh code): start over with a new socket.
    // Never throw away a number that is already linked (it may just be reconnecting).
    if (state.status === 'open' || hasSavedLogin(s.id)) {
      if (!s.sock) return connect(id);
      return getStatus(id);
    }
    s.manualStop = true;
    clearTimeout(s.reconnectTimer);
    try { s.sock?.end?.(undefined); } catch { /* ignore */ }
    s.sock = null;
    fs.rmSync(authDir(s.id), { recursive: true, force: true }); // a half-finished link can't be reused
    Object.assign(state, { status: 'closed', qr: null, code: null, codePhone: null, lastError: null });
    s.pairPhone = phone || null;
  }
  if (s.sock && ['open', 'qr', 'code', 'connecting'].includes(state.status)) return getStatus(id);
  s.manualStop = false;
  clearTimeout(s.reconnectTimer);
  if (state.status === 'error' || state.status === 'closed') s.failures = 0; // user pressed "Try again" / "Show QR"
  state.status = 'connecting';

  const dir = authDir(s.id);
  const { state: authState, saveCreds } = await useMultiFileAuthState(dir);
  const version = await waVersion();

  const sock = makeWASocket({
    version,
    auth: authState,
    logger,
    // Linking by phone-number code only works when we present as a web browser (Chrome);
    // WhatsApp rejects codes from "Desktop" apps with a wrong-number style error.
    browser: s.pairPhone || hasSavedChromeLogin(s.id) ? Browsers.macOS('Chrome') : Browsers.macOS('Desktop'),
    markOnlineOnConnect: false,
    syncFullHistory: false,
    connectTimeoutMs: 20000,
    qrTimeout: 60000,
    // upload each photo/video to WhatsApp once per number, then reuse it for every parent
    mediaCache: mediaCacheFor(s.id),
    mediaUploadTimeoutMs: 60 * 60 * 1000, // big videos can take a while to upload
  });
  s.sock = sock;
  const retry = (ms) => { s.reconnectTimer = setTimeout(() => connect(s.id).catch((e) => console.error('[wa] reconnect', e)), ms); };
  const goneDown = () => { if (!s.downSince) s.downSince = Date.now(); };

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', async (u) => {
    if (s.sock !== sock) return; // event from an old, replaced socket
    const { connection, lastDisconnect, qr } = u;
    if (qr) {
      s.failures = 0;
      state.lastError = null;
      if (s.pairPhone) {
        // link with phone number: ask WhatsApp for a pairing code once, then wait for the user to type it
        if (!state.code) {
          try {
            const code = await sock.requestPairingCode(s.pairPhone);
            state.code = code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code;
            state.codePhone = s.pairPhone;
            state.status = 'code';
          } catch (e) {
            state.status = 'error';
            state.lastError = `Could not get a code for +${s.pairPhone}. Check the number and try again.`;
            console.error('[wa] pairing code', e.message);
          }
        }
      } else {
        state.status = 'qr';
        state.qr = await QRCode.toDataURL(qr, { margin: 1, width: 320 });
      }
    }
    if (connection === 'open') {
      s.failures = 0;
      s.downSince = null;
      state.lastError = null;
      state.status = 'open';
      state.qr = null;
      state.code = null;
      if (s.pairPhone) { try { fs.writeFileSync(path.join(dir, CHROME_MARK), '1'); } catch { /* ignore */ } }
      s.pairPhone = null;
      state.me = sock.user ? { id: sock.user.id.split(':')[0].split('@')[0], name: sock.user.name || '' } : null;
      if (state.me) q.run('UPDATE wa_numbers SET phone = ? WHERE id = ?', state.me.id, s.id);
      console.log(`[wa] number ${s.id} connected as`, state.me?.id);
    }
    if (connection === 'close') {
      const code = lastDisconnect?.error?.output?.statusCode;
      const reason = lastDisconnect?.error?.message || 'closed';
      console.log(`[wa] number ${s.id} connection closed`, code || '', reason);
      s.sock = null;
      state.qr = null;
      goneDown();
      if (code !== DisconnectReason.restartRequired) state.code = null; // the code is only good for this attempt
      if (code === DisconnectReason.loggedOut) {
        state.status = 'closed';
        state.me = null;
        fs.rmSync(dir, { recursive: true, force: true });
        const row = numberRow(s.id);
        if (row) notifyAdmins(`WhatsApp "${row.label}"${row.phone ? ` (+${row.phone})` : ''} was logged out. Its messages move to the other numbers. Open WhatsApp numbers to link it again.`, '/settings/whatsapp');
      } else if (code === DisconnectReason.restartRequired) {
        state.status = 'connecting'; // normal right after scanning the QR
        retry(300);
      } else if (!s.manualStop) {
        s.failures += 1;
        const refused = code === 405 || code === 428 || code === 403;
        if (s.pairPhone && !hasSavedLogin(s.id)) {
          // the pairing code expired or was refused: let the user ask for a new one
          state.status = 'error';
          state.lastError = 'The code expired before it was entered. Tap "Get a new code" and type it within a couple of minutes.';
        } else if (!hasSavedLogin(s.id) && s.failures >= 3) {
          state.status = 'error';
          state.lastError = refused ? REFUSED_MSG : `Could not reach WhatsApp (${reason}). Check the internet connection, then tap Try again.`;
        } else {
          // back off: 2s, 4s, 8s ... up to 60s, so WhatsApp doesn't block the number for hammering
          state.status = 'connecting';
          state.lastError = s.failures >= 2 ? (refused ? REFUSED_MSG : `Reconnecting… (${reason})`) : null;
          retry(Math.min(60000, 2000 * 2 ** Math.min(s.failures - 1, 5)));
        }
      } else {
        state.status = 'closed';
      }
    }
  });

  sock.ev.on('messages.update', (updates) => {
    for (const { key, update } of updates) {
      const st = STATUS_MAP[update?.status];
      if (!st || !key?.id) continue;
      const r = q.get('SELECT id, status FROM message_recipients WHERE wa_id = ?', key.id);
      if (r && RANK[st] > (RANK[r.status] ?? 0)) {
        q.run(`UPDATE message_recipients SET status = ?, updated_at = datetime('now') WHERE id = ?`, st, r.id);
      }
    }
  });

  return getStatus(id);
}

export async function logout(id) {
  if (DEMO) return getStatus(id);
  const s = session(id);
  s.manualStop = true;
  clearTimeout(s.reconnectTimer);
  try { await s.sock?.logout(); } catch { /* ignore */ }
  try { s.sock?.end?.(undefined); } catch { /* ignore */ }
  s.sock = null;
  s.downSince ||= Date.now();
  fs.rmSync(authDir(s.id), { recursive: true, force: true });
  s.pairPhone = null;
  Object.assign(s.state, { status: 'closed', qr: null, code: null, codePhone: null, me: null, lastError: null });
  return getStatus(id);
}

// Unlink and forget a number completely (used when the admin removes it)
export async function remove(id) {
  await logout(id);
  sessions.delete(Number(id));
}

// Uploaded-media cache per school number (Baileys asks for get/set). Entries last 12 hours.
const mediaCaches = new Map();
function mediaCacheFor(id) {
  if (!mediaCaches.has(id)) {
    const store = new Map();
    const TTL = 12 * 60 * 60 * 1000;
    mediaCaches.set(id, {
      get: (k) => { const e = store.get(k); if (!e) return undefined; if (Date.now() - e.at > TTL) { store.delete(k); return undefined; } return e.v; },
      set: (k, v) => { store.set(k, { v, at: Date.now() }); if (store.size > 1000) store.delete(store.keys().next().value); },
      del: (k) => store.delete(k),
      flushAll: () => store.clear(),
    });
  }
  return mediaCaches.get(id);
}
const CAPTION_MAX = 1000; // WhatsApp captions are limited; longer text is sent as its own message
// WhatsApp plays videos up to 16 MB in the chat; a bigger one goes as a file the parent taps to download
const VIDEO_INLINE_MAX = 16 * 1024 * 1024;
// photos/videos per album (one grouped bubble); more than this start a new album
const ALBUM_MAX = 30;

async function parentJid(sock, phone) {
  const jid = `${phone}@s.whatsapp.net`;
  const [check] = await sock.onWhatsApp(jid);
  if (!check?.exists) {
    const err = new Error('Number is not on WhatsApp');
    err.permanent = true;
    throw err;
  }
  return check.jid || jid;
}

// Sends one parent their message from school number `id`, with any photos / videos / PDFs.
// The first attachment carries the text as its caption. Returns the id used for delivery tracking.
export async function sendToParent(id, phone, text, attachments = []) {
  if (DEMO) return demoSend();
  if (!isConnected(id)) throw new Error('WhatsApp not connected');
  const sock = sessions.get(Number(id)).sock;
  const to = await parentJid(sock, phone);
  const body = String(text || '').trim();
  if (!attachments.length) {
    const res = await sock.sendMessage(to, { text: body });
    return res?.key?.id || null;
  }
  const captionFits = body && body.length <= CAPTION_MAX;
  const gap = (ms) => new Promise((r) => setTimeout(r, ms));

  // What each file becomes: photos and videos WhatsApp shows in the chat go into an album
  // (one grouped bubble); big files, HEIC, MKV/AVI and PDFs go as separate files after it.
  const inChat = [];
  const asFiles = [];
  for (const a of attachments) {
    const file = uploadPath(a.id);
    if (!file || !fs.existsSync(file)) continue;
    const media = { url: file };
    const size = fs.statSync(file).size;
    if (a.kind === 'image' && INLINE_IMAGE.has(a.mime) && size <= VIDEO_INLINE_MAX) inChat.push({ kind: 'image', content: { image: media, mimetype: a.mime } });
    else if (a.kind === 'video' && INLINE_VIDEO.has(a.mime) && size <= VIDEO_INLINE_MAX) inChat.push({ kind: 'video', content: { video: media, mimetype: a.mime } });
    else asFiles.push({ content: { document: media, mimetype: a.mime, fileName: a.name || `${a.kind === 'image' ? 'photo' : a.kind === 'video' ? 'video' : 'file'}.${uploadKinds[a.mime]?.[1] || 'bin'}` } });
  }
  const first = inChat[0] || asFiles[0];
  if (first && captionFits) first.content.caption = body; // the message text sits under the first photo

  let trackId = null;
  const send = async (content) => {
    const res = await sock.sendMessage(to, content);
    trackId ||= res?.key?.id || null;
  };
  // albums of up to ALBUM_MAX photos/videos each; a single photo is just sent on its own
  for (let i = 0; i < inChat.length; i += ALBUM_MAX) {
    const group = inChat.slice(i, i + ALBUM_MAX);
    let parentKey = null;
    if (group.length > 1) {
      try {
        const parent = await sock.sendMessage(to, { album: {
          expectedImageCount: group.filter((x) => x.kind === 'image').length,
          expectedVideoCount: group.filter((x) => x.kind === 'video').length,
        } });
        parentKey = parent?.key || null;
      } catch (e) {
        console.warn('[wa] album not accepted, sending the photos one by one:', e.message);
      }
    }
    for (const item of group) {
      await send(parentKey ? { ...item.content, albumParentKey: parentKey } : item.content);
      await gap(parentKey ? 500 : 1200); // small gap between files
    }
  }
  for (const item of asFiles) {
    await send(item.content);
    await gap(1200);
  }
  if (body && !captionFits) {
    const res = await sock.sendMessage(to, { text: body });
    trackId ||= res?.key?.id || null;
  }
  return trackId;
}

// Moves an existing login folder into a new school number, so nobody has to scan again
function adoptLogin(fromDir, label, onlyFiles = false) {
  const nid = Number(q.run('INSERT INTO wa_numbers (label) VALUES (?)', label).lastInsertRowid);
  const dest = authDir(nid);
  if (onlyFiles) {
    fs.mkdirSync(dest, { recursive: true });
    for (const f of fs.readdirSync(fromDir)) {
      if (/^[un]\d+$/.test(f)) continue;
      fs.renameSync(path.join(fromDir, f), path.join(dest, f));
    }
  } else {
    fs.renameSync(fromDir, dest);
  }
  console.log(`[wa] moved an existing WhatsApp login to school number ${nid} ("${label}")`);
}

// On boot: reconnect every school number that has a saved login.
// Older versions saved one login for the whole school (wa-auth/creds.json) or one per staff member
// (wa-auth/u<userId>); those become school numbers so they keep working without a new scan.
export function autoStart() {
  if (DEMO) { console.log('[wa] DEMO MODE: WhatsApp is simulated, nothing will be sent'); return; }
  fs.mkdirSync(AUTH_ROOT, { recursive: true });
  const count = () => q.get('SELECT COUNT(*) c FROM wa_numbers').c;
  if (fs.existsSync(path.join(AUTH_ROOT, 'creds.json'))) adoptLogin(AUTH_ROOT, `Number ${count() + 1}`, true);
  for (const f of fs.readdirSync(AUTH_ROOT)) {
    const m = /^u(\d+)$/.exec(f);
    if (!m) continue;
    const dir = path.join(AUTH_ROOT, f);
    if (!fs.existsSync(path.join(dir, 'creds.json'))) { fs.rmSync(dir, { recursive: true, force: true }); continue; }
    const user = q.get('SELECT name FROM users WHERE id = ?', Number(m[1]));
    adoptLogin(dir, user ? `${user.name}'s phone` : `Number ${count() + 1}`);
  }
  for (const { id } of q.all('SELECT id FROM wa_numbers ORDER BY id')) {
    if (hasSavedLogin(id)) connect(id).catch((e) => console.error('[wa] autostart', e));
  }
}
