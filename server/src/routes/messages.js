import { Router } from 'express';
import { q, parseJSON, notify, notifyAdmins } from '../db.js';
import { isAdmin, canAccessGroup, wrap } from '../middleware.js';
import { enqueueMessage, resolveRecipients, fillPlaceholders } from '../queue.js';
import { resolveAttachments } from './uploads.js';
import { draftMessage, aiProviders, aiStatus, streamDraft, warmUp } from '../ai.js';
import { anyConnected, isConnected } from '../whatsapp.js';

const r = Router();

const toSqlTime = (v) => {
  if (!v) return null;
  const d = new Date(v);
  return isNaN(d) ? null : d.toISOString().slice(0, 19).replace('T', ' ');
};

function stats(messageId) {
  const rows = q.all('SELECT status, COUNT(*) c FROM message_recipients WHERE message_id = ? GROUP BY status', messageId);
  const s = { total: 0, queued: 0, sending: 0, sent: 0, delivered: 0, read: 0, failed: 0 };
  for (const row of rows) { s[row.status] = row.c; s.total += row.c; }
  return s;
}

function shape(m) {
  const groupIds = parseJSON(m.group_ids, []);
  const groups = groupIds.length
    ? q.all(`SELECT id, name FROM groups WHERE id IN (${groupIds.map(() => '?').join(',')})`, ...groupIds)
    : [];
  const author = q.get('SELECT name FROM users WHERE id = ?', m.created_by);
  const reviewer = m.reviewed_by ? q.get('SELECT name FROM users WHERE id = ?', m.reviewed_by) : null;
  return {
    ...m,
    group_ids: groupIds,
    excluded: parseJSON(m.excluded, []),
    from_numbers: parseJSON(m.from_numbers, []),
    attachments: parseJSON(m.attachments, []),
    groups,
    author: author?.name || '',
    reviewer: reviewer?.name || null,
    stats: stats(m.id),
  };
}

function load(req, res) {
  const m = q.get('SELECT * FROM messages WHERE id = ?', req.params.id);
  if (!m || (!isAdmin(req) && m.created_by !== req.user.id)) {
    res.status(404).json({ error: 'Message not found' });
    return null;
  }
  return m;
}

function checkGroups(req, ids) {
  return ids.every((id) => canAccessGroup(req, id));
}

// ---- templates & AI ----
r.get('/templates', (_req, res) => res.json(q.all('SELECT * FROM templates ORDER BY id')));

r.post('/templates', (req, res) => {
  if (!isAdmin(req)) return res.status(403).json({ error: 'Admins only' });
  const { name, body, icon = 'file' } = req.body || {};
  if (!name || !body) return res.status(400).json({ error: 'Name and text are required' });
  res.json({ id: Number(q.run('INSERT INTO templates (name, icon, body) VALUES (?, ?, ?)', name, icon, body).lastInsertRowid) });
});

r.delete('/templates/:id', (req, res) => {
  if (!isAdmin(req)) return res.status(403).json({ error: 'Admins only' });
  q.run('DELETE FROM templates WHERE id = ?', req.params.id);
  res.json({ ok: true });
});

r.get('/ai-providers', wrap(async (_req, res) => res.json(await aiProviders())));
r.get('/ai-status', wrap(async (_req, res) => res.json(await aiStatus())));

// Called when Compose opens, so the AI is already loaded when the user taps "Write with AI"
r.post('/ai-warmup', (_req, res) => { warmUp().catch(() => {}); res.json({ ok: true }); });

// Streams the draft word by word (Server-Sent Events) so text appears immediately
r.post('/ai-draft/stream', async (req, res) => {
  const { prompt, tone, language, current } = req.body || {};
  if (!String(prompt || '').trim()) return res.status(400).json({ error: 'Describe what the message should say' });
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders?.();
  const send = (obj) => res.write(`data: ${JSON.stringify(obj)}

`);
  let closed = false;
  res.on('close', () => { closed = true; }); // client went away (req 'close' fires as soon as the body is read)
  try {
    const text = await streamDraft({ prompt, tone, language, current }, (t) => { if (!closed) send({ t }); });
    if (!closed) send({ done: true, text });
  } catch (e) {
    console.error('[ai]', e.message);
    if (!closed) send({ error: e.message || 'The AI writer had a problem. Please try again.' });
  }
  res.end();
});

r.post('/ai-draft', wrap(async (req, res) => {
  const { prompt, tone, language, current, provider } = req.body || {};
  if (!String(prompt || '').trim()) return res.status(400).json({ error: 'Describe what the message should say' });
  try {
    res.json(await draftMessage({ prompt, tone, language, current, provider }));
  } catch (e) {
    console.error('[ai]', e.message);
    const msg = e.status === 401 || /api key|auth/i.test(e.message)
      ? 'The AI writer is not set up yet.'
      : e.message;
    res.status(e.status && e.status < 500 ? e.status : 502).json({ error: msg });
  }
}));

// ---- recipients preview ----
r.post('/recipients', (req, res) => {
  const { group_ids = [], excluded = [], body = '' } = req.body || {};
  if (!checkGroups(req, group_ids)) return res.status(403).json({ error: 'You cannot use one of these groups' });
  const list = resolveRecipients(group_ids, excluded);
  const all = resolveRecipients(group_ids, []);
  res.json({
    count: list.length,
    recipients: all.map((x) => ({ ...x, excluded: excluded.includes(x.student_id) })),
    preview: list[0] ? fillPlaceholders(body, list[0]) : body,
  });
});

// ---- messages ----
r.get('/', (req, res) => {
  const { status, group_id, q: search = '', from, to, mine } = req.query;
  let rows = q.all(
    `SELECT * FROM messages WHERE (title LIKE ? OR body LIKE ?) ORDER BY COALESCE(sent_at, updated_at) DESC LIMIT 300`,
    `%${search}%`, `%${search}%`
  );
  if (!isAdmin(req) || mine === '1') rows = rows.filter((m) => m.created_by === req.user.id);
  if (status) {
    const set = status.split(',');
    rows = rows.filter((m) => set.includes(m.status));
  }
  if (group_id) rows = rows.filter((m) => parseJSON(m.group_ids, []).includes(Number(group_id)));
  if (from) rows = rows.filter((m) => m.created_at >= from);
  if (to) rows = rows.filter((m) => m.created_at.slice(0, 10) <= to);
  res.json(rows.map(shape));
});

r.get('/:id', (req, res) => {
  const m = load(req, res);
  if (!m) return;
  const recipients = q.all(
    `SELECT r.*, w.label AS number_label, w.phone AS number_phone FROM message_recipients r
     LEFT JOIN wa_numbers w ON w.id = r.wa_number WHERE r.message_id = ? ORDER BY r.id`,
    m.id
  );
  res.json({ ...shape(m), recipients });
});

// "Send from": only school numbers that exist; [] means any connected number
function pickNumbers(raw) {
  if (!Array.isArray(raw)) return [];
  const ids = [...new Set(raw.map(Number).filter(Number.isInteger))];
  return ids.filter((id) => q.get('SELECT 1 FROM wa_numbers WHERE id = ?', id));
}
// for sending now: is at least one of the chosen numbers connected?
function chosenProblem(ids) {
  if (!ids.length || ids.some(isConnected)) return null;
  const names = ids.map((id) => q.get('SELECT label FROM wa_numbers WHERE id = ?', id)?.label).filter(Boolean).join(', ');
  return `${names || 'The chosen number'} ${ids.length > 1 ? 'are' : 'is'} not connected. Pick another number or "Any connected number".`;
}
const saveNumbers = (id, raw) => { if (raw !== undefined) q.run('UPDATE messages SET from_numbers = ? WHERE id = ?', JSON.stringify(pickNumbers(raw)), id); };

r.post('/', wrap((req, res) => {
  const { title, body = '', group_ids = [], excluded = [], scheduled_at, note, action = 'draft' } = req.body || {};
  const attachments = resolveAttachments(req.body?.attachments);
  if (!String(body || '').trim() && !attachments.length) return res.status(400).json({ error: 'Write a message or attach a photo, video or PDF' });
  if (action !== 'draft' && !group_ids.length) return res.status(400).json({ error: 'Select at least one group' });
  if (!checkGroups(req, group_ids)) return res.status(403).json({ error: 'You cannot use one of these groups' });
  if (action === 'send' && !isAdmin(req)) return res.status(403).json({ error: 'Teacher messages must be submitted for approval' });

  const status = action === 'send' ? 'approved' : action === 'submit' ? 'pending' : 'draft';
  const id = Number(q.run(
    `INSERT INTO messages (title, body, created_by, sender_role, status, group_ids, excluded, note, scheduled_at, attachments) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    String(title || '').trim() || body.trim().slice(0, 40) || (attachments[0] ? attachments[0].name : 'Attachment'), body.trim(), req.user.id, req.user.role, status,
    JSON.stringify(group_ids.map(Number)), JSON.stringify(excluded.map(Number)), note || null, toSqlTime(scheduled_at), JSON.stringify(attachments)
  ).lastInsertRowid);
  saveNumbers(id, req.body?.from_numbers);

  if (action === 'send') {
    const problem = !scheduled_at && chosenProblem(pickNumbers(req.body?.from_numbers));
    if (problem) {
      q.run(`UPDATE messages SET status = 'draft' WHERE id = ?`, id);
      return res.status(409).json({ error: `${problem} Your message was saved as a draft.`, id });
    }
    if (!anyConnected()) {
      q.run(`UPDATE messages SET status = 'draft' WHERE id = ?`, id);
      return res.status(409).json({ error: 'No school WhatsApp number is connected. Link one in Settings → WhatsApp numbers. Your message was saved as a draft.', id, needWhatsApp: true });
    }
    if (!resolveRecipients(group_ids, excluded).length) {
      q.run(`UPDATE messages SET status = 'draft' WHERE id = ?`, id);
      return res.status(400).json({ error: 'The selected groups have no parents to send to', id });
    }
    enqueueMessage(id);
  }
  if (action === 'submit') notifyAdmins(`${req.user.name} submitted "${title || 'a message'}" for approval.`, `/approvals/${id}`);
  res.json(shape(q.get('SELECT * FROM messages WHERE id = ?', id)));
}));

r.put('/:id', wrap((req, res) => {
  const m = load(req, res);
  if (!m) return;
  const editable = ['draft', 'rejected'].includes(m.status) || (isAdmin(req) && ['pending', 'scheduled'].includes(m.status));
  if (!editable) return res.status(409).json({ error: 'This message is locked and can no longer be edited' });
  const { title, body, group_ids, excluded, scheduled_at, note } = req.body || {};
  if (group_ids && !checkGroups(req, group_ids)) return res.status(403).json({ error: 'You cannot use one of these groups' });
  if (req.body?.attachments !== undefined) q.run('UPDATE messages SET attachments = ? WHERE id = ?', JSON.stringify(resolveAttachments(req.body.attachments)), m.id);
  saveNumbers(m.id, req.body?.from_numbers);
  q.run(
    `UPDATE messages SET title = ?, body = ?, group_ids = ?, excluded = ?, scheduled_at = ?, note = ?,
       status = CASE WHEN status = 'rejected' THEN 'draft' ELSE status END, updated_at = datetime('now') WHERE id = ?`,
    title ?? m.title, body ?? m.body,
    group_ids ? JSON.stringify(group_ids.map(Number)) : m.group_ids,
    excluded ? JSON.stringify(excluded.map(Number)) : m.excluded,
    scheduled_at !== undefined ? toSqlTime(scheduled_at) : m.scheduled_at, note ?? m.note, m.id
  );
  if (m.status === 'scheduled') enqueueMessage(m.id); // re-freeze recipients
  res.json(shape(q.get('SELECT * FROM messages WHERE id = ?', m.id)));
}));

r.post('/:id/submit', (req, res) => {
  const m = load(req, res);
  if (!m) return;
  if (!['draft', 'rejected'].includes(m.status)) return res.status(409).json({ error: 'Only drafts can be submitted' });
  if (!parseJSON(m.group_ids, []).length) return res.status(400).json({ error: 'Select at least one group first' });
  if (isAdmin(req)) {
    if (!anyConnected()) return res.status(409).json({ error: 'No school WhatsApp number is connected. Link one in Settings → WhatsApp numbers, then send again.', needWhatsApp: true });
    saveNumbers(m.id, req.body?.from_numbers);
    const problem = !m.scheduled_at && chosenProblem(pickNumbers(parseJSON(q.get('SELECT from_numbers FROM messages WHERE id = ?', m.id).from_numbers, [])));
    if (problem) return res.status(409).json({ error: problem });
    q.run(`UPDATE messages SET status = 'approved', reviewed_by = ? WHERE id = ?`, req.user.id, m.id);
    enqueueMessage(m.id);
  } else {
    q.run(`UPDATE messages SET status = 'pending', note = COALESCE(?, note), updated_at = datetime('now') WHERE id = ?`, req.body?.note || null, m.id);
    notifyAdmins(`${req.user.name} submitted "${m.title}" for approval.`, `/approvals/${m.id}`);
  }
  res.json({ ok: true });
});

r.post('/:id/withdraw', (req, res) => {
  const m = load(req, res);
  if (!m) return;
  if (m.status !== 'pending') return res.status(409).json({ error: 'Only pending messages can be withdrawn' });
  q.run(`UPDATE messages SET status = 'draft', updated_at = datetime('now') WHERE id = ?`, m.id);
  res.json({ ok: true });
});

r.post('/:id/approve', (req, res) => {
  if (!isAdmin(req)) return res.status(403).json({ error: 'Admins only' });
  const m = load(req, res);
  if (!m) return;
  if (m.status !== 'pending') return res.status(409).json({ error: 'This message is not waiting for approval' });
  const { title, body } = req.body || {};
  q.run(
    `UPDATE messages SET status = 'approved', title = ?, body = ?, reviewed_by = ?, review_comment = NULL, updated_at = datetime('now') WHERE id = ?`,
    title || m.title, body || m.body, req.user.id, m.id
  );
  // Approval does NOT send. The teacher taps Send; it goes out from the school's WhatsApp numbers.
  const n = resolveRecipients(parseJSON(m.group_ids, []), parseJSON(m.excluded, [])).length;
  notify(m.created_by, `Your message "${title || m.title}" was approved${body && body !== m.body ? ' with edits' : ''}. Tap Send to send it to ${n} parents.`, `/history/${m.id}`);
  res.json({ ok: true, recipients: n });
});

// The author sends their approved message (from the school's WhatsApp numbers)
r.post('/:id/send', (req, res) => {
  const m = load(req, res);
  if (!m) return;
  if (m.created_by !== req.user.id) return res.status(403).json({ error: 'Only the teacher who wrote this message can send it' });
  if (m.status !== 'approved') return res.status(409).json({ error: m.status === 'pending' ? 'This message is still waiting for admin approval' : 'This message has already been sent' });
  if (!anyConnected()) return res.status(409).json({ error: 'No school WhatsApp number is connected yet. Ask the admin to link one, then tap Send again.', needWhatsApp: true });
  const chosen = req.body?.from_numbers !== undefined ? pickNumbers(req.body.from_numbers) : pickNumbers(parseJSON(m.from_numbers, []));
  const problem = !m.scheduled_at && chosenProblem(chosen);
  if (problem) return res.status(409).json({ error: problem });
  q.run('UPDATE messages SET from_numbers = ? WHERE id = ?', JSON.stringify(chosen), m.id);
  const n = enqueueMessage(m.id);
  if (!n) return res.status(400).json({ error: 'The selected groups have no parents to send to' });
  res.json({ ok: true, recipients: n });
});

r.post('/:id/reject', (req, res) => {
  if (!isAdmin(req)) return res.status(403).json({ error: 'Admins only' });
  const m = load(req, res);
  if (!m) return;
  if (m.status !== 'pending') return res.status(409).json({ error: 'This message is not waiting for approval' });
  const comment = String(req.body?.comment || '').trim();
  if (!comment) return res.status(400).json({ error: 'Add a comment so the teacher knows what to change' });
  q.run(`UPDATE messages SET status = 'rejected', review_comment = ?, reviewed_by = ?, updated_at = datetime('now') WHERE id = ?`, comment, req.user.id, m.id);
  notify(m.created_by, `Your message "${m.title}" was sent back: ${comment}`, `/compose/${m.id}`);
  res.json({ ok: true });
});

r.post('/:id/pause', (req, res) => {
  const m = load(req, res);
  if (!m) return;
  if (m.status !== 'sending') return res.status(409).json({ error: 'Only a sending batch can be paused' });
  q.run(`UPDATE messages SET status = 'paused' WHERE id = ?`, m.id);
  res.json({ ok: true });
});

r.post('/:id/resume', (req, res) => {
  const m = load(req, res);
  if (!m) return;
  if (m.status !== 'paused') return res.status(409).json({ error: 'This batch is not paused' });
  q.run(`UPDATE messages SET status = 'sending' WHERE id = ?`, m.id);
  res.json({ ok: true });
});

r.post('/:id/cancel', (req, res) => {
  const m = load(req, res);
  if (!m) return;
  if (!['scheduled', 'paused'].includes(m.status)) return res.status(409).json({ error: 'Only scheduled or paused messages can be cancelled' });
  q.run(`UPDATE message_recipients SET status = 'failed', error = 'Cancelled' WHERE message_id = ? AND status = 'queued'`, m.id);
  q.run(`UPDATE messages SET status = 'sent', sent_at = datetime('now') WHERE id = ?`, m.id);
  res.json({ ok: true });
});

r.post('/:id/retry', (req, res) => {
  const m = load(req, res);
  if (!m) return;
  const ids = req.body?.recipient_ids;
  const info = ids?.length
    ? q.run(`UPDATE message_recipients SET status = 'queued', error = NULL, wa_number = NULL WHERE message_id = ? AND status = 'failed' AND id IN (${ids.map(() => '?').join(',')})`, m.id, ...ids)
    : q.run(`UPDATE message_recipients SET status = 'queued', error = NULL, wa_number = NULL WHERE message_id = ? AND status = 'failed'`, m.id);
  if (info.changes) q.run(`UPDATE messages SET status = 'sending', updated_at = datetime('now') WHERE id = ?`, m.id);
  res.json({ retried: info.changes });
});

r.delete('/:id', (req, res) => {
  const m = load(req, res);
  if (!m) return;
  if (!['draft', 'rejected'].includes(m.status)) return res.status(409).json({ error: 'Only drafts can be deleted' });
  q.run('DELETE FROM messages WHERE id = ?', m.id);
  res.json({ ok: true });
});

// ---- export ----
const csvCell = (v) => {
  const s = v == null ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

r.get('/:id/export', (req, res) => {
  const m = load(req, res);
  if (!m) return;
  const rows = q.all(
    `SELECT r.*, g.name AS group_name, w.label AS number_label, w.phone AS number_phone FROM message_recipients r
     LEFT JOIN groups g ON g.id = r.group_id LEFT JOIN wa_numbers w ON w.id = r.wa_number WHERE r.message_id = ? ORDER BY r.id`,
    m.id
  );
  const header = ['Message', 'Group', 'Student', 'Parent', 'Phone', 'Status', 'Sent from', 'Error', 'Updated (UTC)'];
  const from = (x) => (x.number_label ? `${x.number_label}${x.number_phone ? ` (+${x.number_phone})` : ''}` : '');
  const lines = [header, ...rows.map((x) => [m.title, x.group_name, x.student_name, x.parent_name, x.phone, x.status, from(x), x.error, x.updated_at])];
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="message-${m.id}-report.csv"`);
  res.send('﻿' + lines.map((l) => l.map(csvCell).join(',')).join('\r\n'));
});

export default r;
