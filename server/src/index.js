import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { q, parseJSON } from './db.js';
import { loadUser, requireAuth, requireRole, requireAdmin, isAdmin, visibleGroupIds, wrap } from './middleware.js';
import authRoutes from './routes/auth.js';
import groupRoutes, { students } from './routes/groups.js';
import messageRoutes from './routes/messages.js';
import { uploadRoute, serveMedia } from './routes/uploads.js';
import * as wa from './whatsapp.js';
import { startQueue, numbersReport, capacityToday } from './queue.js';
import { publicKey, saveSubscription, removeSubscription, pushToUser, deviceCount, runAction } from './push.js';
import { warmUp } from './ai.js';
import { normalizePhone } from './auth.js';
import { securityHeaders, apiLimiter, limiter, isProd } from './security.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.resolve(here, '../../client/dist');

const app = express();
app.disable('x-powered-by');
// Behind Caddy (one proxy hop): use the visitor's real IP for rate limits and know when the request was HTTPS
app.set('trust proxy', Number(process.env.TRUST_PROXY ?? 1));
app.use(securityHeaders(path.join(dist, 'index.html')));
app.use('/api', apiLimiter);
// AI writer calls cost money / CPU: 20 a minute per person (or computer)
const aiLimiter = limiter({ windowMs: 60_000, max: 20, key: (req) => `ai:${req.user?.id ?? req.ip}`, message: 'The AI Writer is busy. Please wait a minute and try again.' });
app.use(express.json({ limit: '5mb' }));
app.use(loadUser);
app.use(['/api/messages/ai-draft', '/api/messages/ai-draft/stream'], aiLimiter);
app.use('/api/push/act', limiter({ windowMs: 60_000, max: 30 }));

app.get('/api/health', (_req, res) => res.json({ ok: true }));
app.use('/api/auth', authRoutes);
const guard = [requireAuth, requireRole];
app.use('/api/groups', guard, groupRoutes);
app.use('/api/students', guard, students);
app.use('/api/messages', guard, messageRoutes);
app.use('/api/uploads', guard, uploadRoute);
app.get('/media/:id', serveMedia);

// ---- dashboard ----
const pct = (now, before) => (before ? Math.round(((now - before) / before) * 100) : now ? 100 : 0);

app.get('/api/dashboard', guard, (req, res) => {
  const admin = isAdmin(req);
  const gids = visibleGroupIds(req);
  const scopeStudents = admin
    ? 'SELECT gm.student_id FROM group_members gm JOIN groups g ON g.id = gm.group_id AND g.archived = 0' // only students who are in a group
    : `SELECT student_id FROM group_members WHERE group_id IN (${(gids.length ? gids : [0]).join(',')})`;
  const ownMsg = admin ? '' : `AND m.created_by = ${Number(req.user.id)}`;

  const students = q.get(`SELECT COUNT(*) c FROM students WHERE id IN (${scopeStudents})`).c;
  const studentsOld = q.get(`SELECT COUNT(*) c FROM students WHERE id IN (${scopeStudents}) AND created_at < datetime('now','-30 days')`).c;
  const parents = q.get(`SELECT COUNT(DISTINCT parent_phone) c FROM students WHERE id IN (${scopeStudents})`).c;
  const parentsOld = q.get(`SELECT COUNT(DISTINCT parent_phone) c FROM students WHERE id IN (${scopeStudents}) AND created_at < datetime('now','-30 days')`).c;
  const classes = q.get(`SELECT COUNT(DISTINCT class_name) c FROM students WHERE class_name IS NOT NULL AND class_name <> '' AND id IN (${scopeStudents})`).c;
  const sentQ = (extra) => q.get(
    `SELECT COUNT(*) c FROM message_recipients r JOIN messages m ON m.id = r.message_id
     WHERE r.status IN ('sent','delivered','read') ${ownMsg} ${extra}`
  ).c;
  const sent = sentQ('');
  const sentThisMonth = sentQ(`AND r.updated_at >= datetime('now','-30 days')`);
  const sentPrevMonth = sentQ(`AND r.updated_at < datetime('now','-30 days') AND r.updated_at >= datetime('now','-60 days')`);
  const sentToday = sentQ(`AND date(r.updated_at) = date('now')`);
  const failed = q.get(`SELECT COUNT(*) c FROM message_recipients r JOIN messages m ON m.id = r.message_id WHERE r.status = 'failed' ${ownMsg}`).c;
  const failedToday = q.get(`SELECT COUNT(*) c FROM message_recipients r JOIN messages m ON m.id = r.message_id WHERE r.status = 'failed' AND date(r.updated_at) = date('now') ${ownMsg}`).c;
  const pending = q.get(`SELECT COUNT(*) c FROM messages m WHERE status = 'pending' ${ownMsg}`).c;
  const queued = q.get(`SELECT COUNT(*) c FROM message_recipients r JOIN messages m ON m.id = r.message_id WHERE r.status IN ('queued','sending') ${ownMsg}`).c;
  const drafts = admin ? 0 : q.get(`SELECT COUNT(*) c FROM messages m WHERE status IN ('draft','rejected') ${ownMsg}`).c;
  const groups = gids === null ? q.get('SELECT COUNT(*) c FROM groups WHERE archived = 0').c : gids.length;

  const recent = q.all(
    `SELECT * FROM messages m WHERE status <> 'draft' ${ownMsg} ORDER BY COALESCE(sent_at, updated_at) DESC LIMIT 5`
  ).map((m) => {
    const ids = parseJSON(m.group_ids, []);
    const names = ids.length ? q.all(`SELECT name FROM groups WHERE id IN (${ids.map(() => '?').join(',')})`, ...ids).map((g) => g.name) : [];
    return { id: m.id, title: m.title, status: m.status, groups: names, at: m.sent_at || m.scheduled_at || m.updated_at };
  });

  res.json({
    students, studentsGrowth: pct(students, studentsOld),
    parents, parentsGrowth: pct(parents, parentsOld),
    classes, groups,
    sent, sentGrowth: pct(sentThisMonth, sentPrevMonth), sentToday,
    pending, queued, failed, failedToday, drafts,
    whatsapp: capacityToday(),
    recent,
  });
});

// ---- notifications ----
app.get('/api/notifications', requireAuth, (req, res) => {
  res.json(q.all('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 50', req.user.id));
});
// ---- phone notifications (web push) ----
app.get('/api/push/key', requireAuth, (req, res) => res.json({ publicKey: publicKey(), devices: deviceCount(req.user.id) }));
app.post('/api/push/subscribe', requireAuth, wrap((req, res) => {
  saveSubscription(req.user.id, req.body?.subscription, req.headers['user-agent']);
  res.json({ ok: true, devices: deviceCount(req.user.id) });
}));
app.post('/api/push/unsubscribe', requireAuth, (req, res) => { if (req.body?.endpoint) removeSubscription(req.body.endpoint); res.json({ ok: true }); });
app.post('/api/push/act', (req, res) => res.json(runAction(req.body?.token, req.body?.action))); // tapped a button in a phone notification
app.post('/api/push/test', requireAuth, wrap(async (req, res) => {
  const sent = await pushToUser(req.user.id, { type: 'general', title: '🔔 You are all set!', body: 'Notifications are on. You will be alerted about approvals, replies and sending updates.', url: '/settings', actions: [{ action: 'open', title: '⚙️ Settings' }, { action: 'later', title: '👍 Got it' }] });
  res.json({ sent });
}));

app.post('/api/notifications/read', requireAuth, (req, res) => {
  q.run('UPDATE notifications SET read = 1 WHERE user_id = ?', req.user.id);
  res.json({ ok: true });
});

// ---- school WhatsApp numbers ----
// The admin links any number of school numbers. Each sends at most its daily limit (50) a day;
// a message fills them in blocks: first 50 parents from number 1, next 50 from number 2, …
const DAILY_MAX = 1000;
const numberOr404 = (req, res) => {
  const n = q.get('SELECT * FROM wa_numbers WHERE id = ?', Number(req.params.id));
  if (!n) res.status(404).json({ error: 'That WhatsApp number was removed' });
  return n;
};
app.get('/api/whatsapp', guard, (req, res) => {
  const admin = isAdmin(req);
  const numbers = numbersReport().map((n) => {
    const st = wa.getStatus(n.id);
    // only admins see the QR / pairing code
    return { ...n, ...st, qr: admin ? st.qr : null, code: admin ? st.code : null };
  });
  res.json({ numbers, summary: capacityToday() });
});
// Live sending view: per number who is being sent now, who is next, today's count; plus a feed of the latest sends
app.get('/api/whatsapp/live', guard, requireAdmin, (_req, res) => {
  const numbers = numbersReport().map((n) => {
    const st = wa.getStatus(n.id);
    const current = q.get(
      `SELECT r.parent_name, r.student_name, r.phone, m.title FROM message_recipients r JOIN messages m ON m.id = r.message_id
       WHERE r.wa_number = ? AND r.status = 'sending' LIMIT 1`, n.id);
    const next = q.all(
      `SELECT r.id, r.parent_name, r.student_name FROM message_recipients r JOIN messages m ON m.id = r.message_id
       WHERE r.wa_number = ? AND r.status = 'queued' AND m.status = 'sending' ORDER BY m.id, r.id LIMIT 3`, n.id);
    return { id: n.id, label: n.label, position: n.position, phone: st.me?.id || n.phone, status: st.status,
      sentToday: n.sentToday, daily_limit: n.daily_limit, leftToday: n.leftToday, waiting: n.waiting, current: current || null, next };
  });
  const tomorrow = q.get(
    `SELECT COUNT(*) c FROM message_recipients r JOIN messages m ON m.id = r.message_id
     WHERE r.status = 'queued' AND r.wa_number IS NULL AND m.status = 'sending'`).c;
  const feed = q.all(
    `SELECT r.id, r.parent_name, r.student_name, r.phone, r.status, r.error, COALESCE(r.sent_at, r.updated_at) AS at,
            m.id AS message_id, m.title, w.label AS number_label, r.wa_number
     FROM message_recipients r JOIN messages m ON m.id = r.message_id LEFT JOIN wa_numbers w ON w.id = r.wa_number
     WHERE r.sent_at IS NOT NULL OR (r.status = 'failed' AND r.error <> 'Cancelled')
     ORDER BY COALESCE(r.sent_at, r.updated_at) DESC, r.id DESC LIMIT 30`);
  res.json({ numbers, tomorrow, feed, summary: capacityToday() });
});
app.post('/api/whatsapp/numbers', guard, requireAdmin, (req, res) => {
  const count = q.get('SELECT COUNT(*) c FROM wa_numbers').c;
  const label = String(req.body?.label || '').trim().slice(0, 40) || `Number ${count + 1}`;
  const id = Number(q.run('INSERT INTO wa_numbers (label) VALUES (?)', label).lastInsertRowid);
  res.json({ id, label });
});
app.put('/api/whatsapp/numbers/:id', guard, requireAdmin, (req, res) => {
  const n = numberOr404(req, res);
  if (!n) return;
  const label = req.body?.label !== undefined ? String(req.body.label).trim().slice(0, 40) || n.label : n.label;
  let limit = n.daily_limit;
  if (req.body?.daily_limit !== undefined) {
    limit = Math.round(Number(req.body.daily_limit));
    if (!(limit >= 1 && limit <= DAILY_MAX)) return res.status(400).json({ error: `Daily limit must be between 1 and ${DAILY_MAX}` });
  }
  q.run('UPDATE wa_numbers SET label = ?, daily_limit = ? WHERE id = ?', label, limit, n.id);
  res.json({ ok: true });
});
app.post('/api/whatsapp/numbers/:id/connect', guard, requireAdmin, wrap(async (req, res) => {
  const n = numberOr404(req, res);
  if (!n) return;
  // { phone } = link with phone number (pairing code); { method: 'qr' } = QR code; nothing = reconnect
  if (req.body?.phone !== undefined) {
    const phone = normalizePhone(req.body.phone);
    if (!phone || phone.length < 11) return res.status(400).json({ error: 'Enter the WhatsApp number with country code, e.g. 98765 43210' });
    return res.json(await wa.connect(n.id, { phone }));
  }
  if (req.body?.method === 'qr') return res.json(await wa.connect(n.id, { phone: '' }));
  res.json(await wa.connect(n.id));
}));
app.post('/api/whatsapp/numbers/:id/logout', guard, requireAdmin, wrap(async (req, res) => {
  const n = numberOr404(req, res);
  if (!n) return;
  res.json(await wa.logout(n.id));
}));
app.delete('/api/whatsapp/numbers/:id', guard, requireAdmin, wrap(async (req, res) => {
  const n = numberOr404(req, res);
  if (!n) return;
  await wa.remove(n.id);
  q.run(`UPDATE message_recipients SET wa_number = NULL WHERE status = 'queued' AND wa_number = ?`, n.id); // others take over
  q.run('DELETE FROM wa_numbers WHERE id = ?', n.id);
  res.json({ ok: true });
}));

// unknown API address: a clear 404 instead of the web page
app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

// ---- static client (production build) ----
if (fs.existsSync(dist)) {
  app.use(express.static(dist, {
    dotfiles: 'ignore',
    setHeaders: (res, file) => {
      // the service worker and page must always be fresh; hashed build files can be cached
      if (/(sw\.js|index\.html|guide\.html|guide\.js|manifest\.webmanifest)$/.test(file)) res.setHeader('Cache-Control', 'no-cache');
      else if (file.includes(`${path.sep}assets${path.sep}`)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    },
  }));
  app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

app.use((err, req, res, _next) => {
  const status = Number(err.status || err.statusCode) || 500;
  if (status >= 500) console.error(`[error] ${req.method} ${req.path}`, err);
  if (res.headersSent) return res.end();
  // never show internal error details (file paths, SQL) to visitors on the server
  let message = err.message || 'Something went wrong';
  if (status === 413) message = 'That is too large to upload';
  else if (status >= 500 && isProd) message = 'Something went wrong. Please try again.';
  res.status(status).json({ error: message });
});

const PORT = Number(process.env.PORT || 4000);
const server = app.listen(PORT, () => {
  console.log(`Learning Umbrella server on http://localhost:${PORT}`);
  wa.autoStart();
  startQueue();
  // AI_WARMUP_ON_START=0 on a shared server: load the AI only when someone opens Compose
  if (process.env.AI_WARMUP_ON_START !== '0') setTimeout(() => warmUp().then((ok) => ok && console.log('[ai] writer ready')).catch(() => {}), 3000);
});
// big video uploads on a slow connection can take a long time (Node's default cuts them off after 5 minutes)
server.requestTimeout = 2 * 60 * 60 * 1000;
