import { q, parseJSON, notify, notifyAdmins } from './db.js';
import { isConnected, downFor, connectedIds, sendToParent } from './whatsapp.js';

const MIN_DELAY = Number(process.env.SEND_DELAY_MIN_MS || 4000);
const MAX_DELAY = Number(process.env.SEND_DELAY_MAX_MS || 9000);
// a number that drops out (not just a short reconnect) hands its waiting parents to the other numbers after this long
const HANDOVER_MS = Number(process.env.WA_HANDOVER_MS || 120000);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const SCHOOL_TZ = process.env.SCHOOL_TZ || 'Asia/Kolkata';
const todayText = () => new Date().toLocaleDateString('en-IN', { timeZone: SCHOOL_TZ, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

// minutes the school's time zone is ahead of UTC (330 for India), so the daily limit resets at the school's midnight
function tzOffsetMin() {
  const now = new Date();
  const local = new Date(now.toLocaleString('en-US', { timeZone: SCHOOL_TZ }));
  const utc = new Date(now.toLocaleString('en-US', { timeZone: 'UTC' }));
  return Math.round((local - utc) / 60000);
}
const schoolDay = () => q.get(`SELECT date('now', ?) d`, `${tzOffsetMin()} minutes`).d;
// parents carried over from an earlier day go out from this hour (school time), not at midnight
const SEND_FROM_HOUR = Number(process.env.SEND_FROM_HOUR ?? 7);
const schoolHour = () => Number(new Date().toLocaleString('en-US', { timeZone: SCHOOL_TZ, hour: 'numeric', hourCycle: 'h23' }));

export function fillPlaceholders(body, r) {
  return body
    .replaceAll('{date}', todayText())
    .replaceAll('{parent_name}', r.parent_name || 'Parent')
    .replaceAll('{student_name}', r.student_name || 'your child')
    .replaceAll('{class}', [r.class_name, r.section].filter(Boolean).join(' '));
}

// Resolve unique parent recipients for a set of groups
export function resolveRecipients(groupIds, excluded = []) {
  if (!groupIds.length) return [];
  const ph = groupIds.map(() => '?').join(',');
  const rows = q.all(
    `SELECT s.id AS student_id, s.name AS student_name, s.class_name, s.section, s.parent_name, s.parent_phone AS phone,
            MIN(gm.group_id) AS group_id
     FROM group_members gm JOIN students s ON s.id = gm.student_id
     JOIN groups g ON g.id = gm.group_id AND g.archived = 0
     WHERE gm.group_id IN (${ph})
     GROUP BY s.id ORDER BY s.class_name, s.name`,
    ...groupIds
  );
  const ex = new Set(excluded.map(Number));
  return rows.filter((r) => !ex.has(r.student_id));
}

// Freeze recipient list into message_recipients and mark message ready to send
export function enqueueMessage(messageId) {
  const m = q.get('SELECT * FROM messages WHERE id = ?', messageId);
  const recips = resolveRecipients(parseJSON(m.group_ids, []), parseJSON(m.excluded, []));
  q.run('DELETE FROM message_recipients WHERE message_id = ?', messageId);
  for (const r of recips) {
    q.run(
      `INSERT INTO message_recipients (message_id, student_id, group_id, student_name, parent_name, phone, text)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      messageId, r.student_id, r.group_id, r.student_name, r.parent_name, r.phone, fillPlaceholders(m.body, r)
    );
  }
  const scheduled = m.scheduled_at && new Date(m.scheduled_at.replace(' ', 'T') + 'Z') > new Date();
  q.run(
    `UPDATE messages SET status = ?, updated_at = datetime('now') WHERE id = ?`,
    scheduled ? 'scheduled' : 'sending', messageId
  );
  return recips.length;
}

// ---- daily limit per school number ----

// messages this number has actually sent today (school time)
export function sentToday(numberId) {
  const off = `${tzOffsetMin()} minutes`;
  return q.get(
    `SELECT COUNT(*) c FROM message_recipients
     WHERE wa_number = ? AND sent_at IS NOT NULL AND status IN ('sent','delivered','read') AND date(sent_at, ?) = date('now', ?)`,
    numberId, off, off
  ).c;
}
// parents already given to this number that it hasn't sent yet
const assignedWaiting = (numberId) => q.get(
  `SELECT COUNT(*) c FROM message_recipients r JOIN messages m ON m.id = r.message_id
   WHERE r.wa_number = ? AND r.status IN ('queued','sending') AND m.status = 'sending'`,
  numberId
).c;

// Every number with how much it has sent today, for the WhatsApp screens
export function numbersReport() {
  return q.all('SELECT * FROM wa_numbers ORDER BY id').map((n, i) => {
    const sent = sentToday(n.id);
    return { ...n, position: i + 1, sentToday: sent, leftToday: Math.max(0, n.daily_limit - sent), waiting: assignedWaiting(n.id) };
  });
}

// How many more parents can still be sent to today across all connected numbers
export function capacityToday() {
  const nums = numbersReport();
  const connected = nums.filter((n) => isConnected(n.id));
  const room = connected.reduce((a, n) => a + n.leftToday, 0);
  const waiting = q.get(
    `SELECT COUNT(*) c FROM message_recipients r JOIN messages m ON m.id = r.message_id WHERE r.status IN ('queued','sending') AND m.status = 'sending'`
  ).c;
  return {
    numbers: nums.length,
    connected: connected.length,
    dailyTotal: connected.reduce((a, n) => a + n.daily_limit, 0),
    sentToday: nums.reduce((a, n) => a + n.sentToday, 0),
    waiting,
    leftToday: Math.max(0, room - waiting), // room for a NEW message after what's already waiting
  };
}

// Give waiting parents to numbers in blocks: the first block (up to that number's room for today) to
// number 1, the next block to number 2, and so on. Parents nobody has room for wait until tomorrow.
function plan() {
  const nums = q.all('SELECT * FROM wa_numbers ORDER BY id');
  const byId = new Map(nums.map((n) => [n.id, n]));

  // hand back parents held by numbers that were removed, dropped out, or are out of today's messages
  for (const { wa_number: nid } of q.all(
    `SELECT DISTINCT wa_number FROM message_recipients WHERE status = 'queued' AND wa_number IS NOT NULL`
  )) {
    const n = byId.get(nid);
    const release = !n || downFor(nid) > HANDOVER_MS || sentToday(nid) >= n.daily_limit;
    if (release) q.run(`UPDATE message_recipients SET wa_number = NULL WHERE status = 'queued' AND wa_number = ?`, nid);
  }

  const free = nums
    .filter((n) => isConnected(n.id))
    .map((n) => ({ id: n.id, room: n.daily_limit - sentToday(n.id) - assignedWaiting(n.id) }))
    .filter((n) => n.room > 0);
  if (!free.length) return;

  const off = `${tzOffsetMin()} minutes`;
  const morning = schoolHour() >= SEND_FROM_HOUR ? 1 : 0;
  const rows = q.all(
    `SELECT r.id, m.from_numbers FROM message_recipients r JOIN messages m ON m.id = r.message_id
     WHERE m.status = 'sending' AND r.status = 'queued' AND r.wa_number IS NULL
       AND (? OR date(m.updated_at, ?) = date('now', ?))
     ORDER BY m.id, r.id LIMIT 5000`,
    morning, off, off
  );
  // a message may be limited to certain numbers ("Send from"); [] or only removed numbers = any number
  const allowedCache = new Map();
  const allowed = (raw) => {
    if (!allowedCache.has(raw)) {
      const ids = parseJSON(raw, []).filter((id) => byId.has(id));
      allowedCache.set(raw, ids.length ? new Set(ids) : null);
    }
    return allowedCache.get(raw);
  };
  const give = new Map();
  for (const r of rows) {
    const only = allowed(r.from_numbers);
    const n = free.find((x) => x.room > 0 && (!only || only.has(x.id)));   // first number with room: blocks fill in order
    if (!n) continue;
    n.room -= 1;
    if (!give.has(n.id)) give.set(n.id, []);
    give.get(n.id).push(r.id);
    if (!free.some((x) => x.room > 0)) break;
  }
  for (const [nid, ids] of give) {
    for (let i = 0; i < ids.length; i += 500) {
      const block = ids.slice(i, i + 500);
      q.run(`UPDATE message_recipients SET wa_number = ? WHERE id IN (${block.map(() => '?').join(',')})`, nid, ...block);
    }
  }
}

function finishIfDone(messageId) {
  const left = q.get(
    `SELECT COUNT(*) c FROM message_recipients WHERE message_id = ? AND status IN ('queued','sending')`,
    messageId
  ).c;
  if (left === 0) {
    q.run(`UPDATE messages SET status = 'sent', sent_at = datetime('now'), updated_at = datetime('now') WHERE id = ? AND status = 'sending'`, messageId);
    const m = q.get('SELECT created_by, title FROM messages WHERE id = ?', messageId);
    const failed = q.get(`SELECT COUNT(*) c FROM message_recipients WHERE message_id = ? AND status = 'failed'`, messageId).c;
    if (m) notify(m.created_by, `"${m.title}" finished sending${failed ? ` (${failed} failed)` : ''}.`, `/history/${messageId}`);
  }
}

// Tell people (once) why parents are still waiting
const alerted = new Set();
function explainWaiting() {
  const waiting = q.all(
    `SELECT m.id, m.title, m.created_by, COUNT(*) c FROM message_recipients r JOIN messages m ON m.id = r.message_id
     WHERE m.status = 'sending' AND r.status = 'queued' AND r.wa_number IS NULL GROUP BY m.id`
  );
  if (!waiting.length) return;
  const day = schoolDay();
  if (!connectedIds().length) {
    const key = `none:${day}`;
    if (!alerted.has(key)) {
      alerted.add(key);
      notifyAdmins('Messages are waiting, but no school WhatsApp number is connected. Open WhatsApp numbers to link one.', '/settings/whatsapp');
    }
    return;
  }
  for (const m of waiting) {
    // limited to certain numbers ("Send from") and none of them is connected
    const only = parseJSON(q.get('SELECT from_numbers FROM messages WHERE id = ?', m.id)?.from_numbers, [])
      .filter((id) => q.get('SELECT 1 FROM wa_numbers WHERE id = ?', id));
    if (only.length && !only.some(isConnected)) {
      const key = `down:${m.id}:${day}`;
      if (alerted.has(key)) continue;
      alerted.add(key);
      const names = only.map((id) => q.get('SELECT label FROM wa_numbers WHERE id = ?', id).label).join(', ');
      notify(m.created_by, `"${m.title}" is waiting: it was set to send from ${names}, which is not connected. It sends as soon as that number is back.`, `/history/${m.id}`);
      continue;
    }
    const key = `full:${m.id}:${day}`;
    if (alerted.has(key)) continue;
    alerted.add(key);
    notify(m.created_by, `"${m.title}": the ${only.length ? 'chosen ' : ''}WhatsApp number${only.length === 1 ? ' has' : 's have'} no room left for today. ${m.c} parent${m.c > 1 ? 's' : ''} will get it tomorrow morning.`, `/history/${m.id}`);
  }
}

// ---- one worker per school number, all sending at the same time ----
const busy = new Set();
const nextAt = new Map();

async function work(nid) {
  busy.add(nid);
  try {
    const n = q.get('SELECT * FROM wa_numbers WHERE id = ?', nid);
    if (!n) return;
    if (sentToday(nid) >= n.daily_limit) {
      q.run(`UPDATE message_recipients SET wa_number = NULL WHERE status = 'queued' AND wa_number = ?`, nid);
      return;
    }
    const row = q.get(
      `SELECT r.* FROM message_recipients r JOIN messages m ON m.id = r.message_id
       WHERE m.status = 'sending' AND r.status = 'queued' AND r.wa_number = ? ORDER BY m.id, r.id LIMIT 1`,
      nid
    );
    if (!row) return;

    q.run(`UPDATE message_recipients SET status = 'sending' WHERE id = ?`, row.id);
    try {
      const att = parseJSON(q.get('SELECT attachments FROM messages WHERE id = ?', row.message_id)?.attachments, []);
      const waId = await sendToParent(nid, row.phone, row.text, att);
      q.run(
        `UPDATE message_recipients SET status = 'sent', wa_id = ?, error = NULL, sent_at = datetime('now'), updated_at = datetime('now')
         WHERE id = ? AND status = 'sending'`,
        waId, row.id
      );
    } catch (e) {
      // lost the connection: give the parent back so another number can send it
      const transient = !e.permanent && !isConnected(nid);
      q.run(
        `UPDATE message_recipients SET status = ?, error = ?, wa_number = CASE WHEN ? THEN NULL ELSE wa_number END, updated_at = datetime('now') WHERE id = ?`,
        transient ? 'queued' : 'failed', transient ? null : e.message, transient ? 1 : 0, row.id
      );
    }
    finishIfDone(row.message_id);
    nextAt.set(nid, Date.now() + MIN_DELAY + Math.random() * (MAX_DELAY - MIN_DELAY));
  } catch (e) {
    console.error(`[queue] number ${nid}`, e);
  } finally {
    busy.delete(nid);
  }
}

function tick() {
  // promote scheduled messages that are due
  q.run(`UPDATE messages SET status = 'sending' WHERE status = 'scheduled' AND scheduled_at <= datetime('now')`);
  // messages with nobody left to send to
  for (const m of q.all(
    `SELECT id FROM messages m WHERE status = 'sending'
     AND NOT EXISTS (SELECT 1 FROM message_recipients r WHERE r.message_id = m.id AND r.status IN ('queued','sending'))`
  )) finishIfDone(m.id);

  plan();
  explainWaiting();
  const now = Date.now();
  for (const nid of connectedIds()) {
    if (!busy.has(nid) && now >= (nextAt.get(nid) || 0)) work(nid);
  }
}

export function startQueue() {
  // Recover rows stuck in 'sending' from a crash
  q.run(`UPDATE message_recipients SET status = 'queued' WHERE status = 'sending'`);
  (async function loop() {
    for (;;) {
      try { tick(); } catch (e) { console.error('[queue]', e); }
      await sleep(1000);
    }
  })();
}

export { notifyAdmins };
