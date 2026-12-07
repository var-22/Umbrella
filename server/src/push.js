// Phone notifications (Web Push): pop-ups in the phone's notification tray, even when the app is closed.
// Interactive: approval requests can be approved and sent straight from the notification,
// and failed deliveries can be retried from it, without opening the app.
import * as webpushModule from 'web-push';
const webpush = webpushModule.default || webpushModule; // web-push v4 is ESM (named exports)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { db, q, setNotifyHook, notify } from './db.js';
import { enqueueMessage, resolveRecipients } from './queue.js';
import { anyConnected } from './whatsapp.js';

db.exec(`
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  device TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`);

// VAPID keys identify this server to the browsers' push services. Generated once, kept in the data folder.
const KEY_FILE = path.join(path.resolve(process.env.DATA_DIR || './data'), 'vapid.json');
let keys;
try { keys = JSON.parse(fs.readFileSync(KEY_FILE, 'utf8')); } catch {
  keys = webpush.generateVAPIDKeys();
  fs.writeFileSync(KEY_FILE, JSON.stringify(keys));
}
webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:notifications@learning-umbrella.local', keys.publicKey, keys.privateKey);

export const publicKey = () => keys.publicKey;

export function saveSubscription(userId, sub, device) {
  if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) throw Object.assign(new Error('Invalid subscription'), { status: 400 });
  q.run(
    `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, device) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, device = excluded.device`,
    userId, sub.endpoint, sub.keys.p256dh, sub.keys.auth, String(device || '').slice(0, 120),
  );
}

export function removeSubscription(endpoint) {
  q.run('DELETE FROM push_subscriptions WHERE endpoint = ?', endpoint);
}

export const deviceCount = (userId) => q.get('SELECT COUNT(*) c FROM push_subscriptions WHERE user_id = ?', userId).c;

// Sends a notification to every phone/computer this user turned notifications on for.
export async function pushToUser(userId, { title = 'The Learning Umbrella', body, url = '/', tag, type = 'general', image, actions, actionToken } = {}) {
  const subs = q.all('SELECT * FROM push_subscriptions WHERE user_id = ?', userId);
  const payload = JSON.stringify({
    title, body, url, type, actionToken,
    image: image === null ? undefined : image || `/notif/${type}.jpg`, // null = no picture, so the full text shows when expanded
    actions: actions || [{ action: 'open', title: 'Open' }],
    tag: tag || `lu-${type}-${Date.now()}`,
  });
  let sent = 0;
  await Promise.all(subs.map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 60 * 60 * 24, urgency: 'high' });
      sent++;
    } catch (e) {
      // 404/410 = the phone unsubscribed or the app was removed: forget it
      if (e.statusCode === 404 || e.statusCode === 410) removeSubscription(s.endpoint);
      else console.error('[push]', e.statusCode || '', e.body || e.message);
    }
  }));
  return sent;
}

// ---- one-tap actions from the notification ----
// A signed token lets the phone act without the app being open. Valid 3 days, for one user + message + action.
const SECRET = crypto.createHash('sha256').update('lu-actions:' + keys.privateKey).digest();
const sign = (body) => crypto.createHmac('sha256', SECRET).update(body).digest('base64url');

export function signAction(userId, messageId, action) {
  const body = Buffer.from(JSON.stringify({ u: userId, m: messageId, a: action, exp: Date.now() + 3 * 864e5 })).toString('base64url');
  return `${body}.${sign(body)}`;
}

function verifyAction(token) {
  const [body, sig] = String(token || '').split('.');
  if (!body || !sig) return null;
  const good = sign(body);
  if (sig.length !== good.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good))) return null;
  try {
    const data = JSON.parse(Buffer.from(body, 'base64url').toString());
    return data.exp > Date.now() ? data : null;
  } catch { return null; }
}

const isAdminUser = (id) => !!q.get(`SELECT 1 FROM users WHERE id = ? AND roles = 'admin'`, id);
const recipientCount = (m) => resolveRecipients(JSON.parse(m.group_ids || '[]'), JSON.parse(m.excluded || '[]')).length;

// Runs the button the user tapped in the notification. Returns { ok, title, body } for the confirmation pop-up.
export function runAction(token, action) {
  const t = verifyAction(token);
  if (!t || t.a !== action) return { ok: false, title: '⏰ This button has expired', body: 'Open the app to continue.' };
  const m = q.get('SELECT * FROM messages WHERE id = ?', t.m);
  if (!m) return { ok: false, title: 'Message not found', body: 'It may have been deleted.' };

  if (action === 'approve') {
    if (!isAdminUser(t.u)) return { ok: false, title: 'Admins only', body: 'Only an admin can approve messages.' };
    if (m.status !== 'pending') return { ok: false, title: `ℹ️ "${m.title}" was already handled`, body: 'Someone already approved or sent it back.' };
    q.run(`UPDATE messages SET status = 'approved', reviewed_by = ?, review_comment = NULL, updated_at = datetime('now') WHERE id = ?`, t.u, m.id);
    const n = recipientCount(m);
    notify(m.created_by, `Your message "${m.title}" was approved. Tap Send to send it to ${n} parents.`, `/history/${m.id}`);
    return { ok: true, title: `✅ "${m.title}" approved`, body: `The teacher has been told and will send it to ${n} parents.`, url: `/history/${m.id}` };
  }

  if (action === 'send') {
    if (m.created_by !== t.u) return { ok: false, title: 'Not allowed', body: 'Only the teacher who wrote this message can send it.' };
    if (m.status !== 'approved') return { ok: false, title: `ℹ️ "${m.title}" was already sent`, body: 'Open the app to see the delivery report.', url: `/history/${m.id}` };
    if (!anyConnected()) return { ok: false, title: '📵 No WhatsApp number connected', body: 'Ask the admin to link a school WhatsApp number, then tap Send.', url: '/settings/whatsapp' };
    const n = enqueueMessage(m.id);
    if (!n) return { ok: false, title: 'No parents to send to', body: 'The selected groups have no parents.' };
    return { ok: true, title: `🚀 Sending to ${n} parents`, body: `"${m.title}" is going out from the school's WhatsApp numbers now.`, url: `/history/${m.id}` };
  }

  if (action === 'retry') {
    if (m.created_by !== t.u && !isAdminUser(t.u)) return { ok: false, title: 'Not allowed', body: 'Open the app to continue.' };
    const info = q.run(`UPDATE message_recipients SET status = 'queued', error = NULL, wa_number = NULL WHERE message_id = ? AND status = 'failed'`, m.id);
    if (!info.changes) return { ok: true, title: '👍 Nothing to retry', body: `Every parent already has "${m.title}".` };
    q.run(`UPDATE messages SET status = 'sending', updated_at = datetime('now') WHERE id = ?`, m.id);
    return { ok: true, title: `🔁 Retrying ${info.changes} parent${info.changes > 1 ? 's' : ''}`, body: `Sending "${m.title}" again now.`, url: `/history/${m.id}` };
  }
  return { ok: false, title: 'Unknown action', body: 'Open the app to continue.' };
}

const snippet = (s, n) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };

// Rich look per kind of notification: emoji title, message preview, picture banner, action buttons
export function richNotification(text, link = '/', userId = null) {
  const t = String(text);
  const idMatch = /\/(?:approvals|history|compose)\/(\d+)/.exec(link);
  const msg = idMatch ? q.get('SELECT m.*, u.name AS author FROM messages m LEFT JOIN users u ON u.id = m.created_by WHERE m.id = ?', Number(idMatch[1])) : null;

  if (link.startsWith('/approvals')) {
    if (!msg) return { type: 'approval', title: '📝 Approval needed', actions: [{ action: 'open', title: '👀 Review' }] };
    return {
      type: 'approval',
      title: `📝 ${msg.title} · needs approval`,
      body: `${msg.author || 'A teacher'}: "${snippet(msg.body, 240)}"`,
      image: null, // no picture: the expanded notification shows the whole message, so it can be approved right there
      actions: [{ action: 'approve', title: '✅ Approve' }, { action: 'open', title: '👀 Review' }],
      actionToken: userId ? signAction(userId, msg.id, 'approve') : undefined,
      tag: `lu-approval-${msg.id}`,
    };
  }
  if (/approved/i.test(t)) {
    if (!msg) return { type: 'approved', title: '✅ Message approved', actions: [{ action: 'open', title: 'Open' }] };
    return {
      type: 'approved',
      title: `✅ "${msg.title}" approved · ready to send`,
      body: t,
      actions: [{ action: 'send', title: '🚀 Send now' }, { action: 'open', title: '👀 Open' }],
      actionToken: userId ? signAction(userId, msg.id, 'send') : undefined,
      tag: `lu-approved-${msg.id}`,
    };
  }
  if (/sent back/i.test(t)) return { type: 'rejected', title: msg ? `✏️ "${msg.title}" needs changes` : '✏️ Changes requested', actions: [{ action: 'open', title: '✏️ Edit message' }] };
  if (/finished sending/i.test(t)) {
    const failed = /\((\d+) failed\)/.exec(t);
    const name = msg ? `"${msg.title}"` : 'Your message';
    if (failed && msg) return {
      type: 'sent',
      title: `⚠️ ${name} · ${failed[1]} not delivered`,
      body: `${t} Tap Retry to send to them again.`,
      actions: [{ action: 'retry', title: '🔁 Retry failed' }, { action: 'open', title: '📊 Report' }],
      actionToken: userId ? signAction(userId, msg.id, 'retry') : undefined,
      tag: `lu-sent-${msg.id}`,
    };
    return { type: 'sent', title: `🚀 ${name} delivered to every parent`, actions: [{ action: 'open', title: '📊 View report' }] };
  }
  if (/whatsapp/i.test(t) && /(logged out|not connected|scan)/i.test(t)) return { type: 'whatsapp', title: '📵 WhatsApp disconnected', actions: [{ action: 'open', title: '🔗 Reconnect' }] };
  return { type: 'general', title: '🔔 The Learning Umbrella', actions: [{ action: 'open', title: 'Open' }] };
}

// Every in-app notification is also sent to the user's phone
setNotifyHook((userId, text, link) => {
  pushToUser(userId, { body: text, url: link || '/', ...richNotification(text, link || '/', userId) }).catch((e) => console.error('[push]', e.message));
});
