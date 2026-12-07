import { Router } from 'express';
import { q, tx } from '../db.js';
import { normalizePhone } from '../auth.js';
import { isAdmin, visibleGroupIds, canAccessGroup, wrap } from '../middleware.js';

const r = Router();

function groupSummary(g) {
  const counts = q.get(
    `SELECT COUNT(*) students, COUNT(DISTINCT s.parent_phone) parents
     FROM group_members gm JOIN students s ON s.id = gm.student_id WHERE gm.group_id = ?`,
    g.id
  );
  const teachers = q.all(
    'SELECT u.id, u.name FROM group_teachers gt JOIN users u ON u.id = gt.user_id WHERE gt.group_id = ?',
    g.id
  );
  const creator = q.get('SELECT name FROM users WHERE id = ?', g.created_by);
  return { ...g, archived: !!g.archived, ...counts, teachers, created_by_name: creator?.name || '' };
}

r.get('/', (req, res) => {
  const ids = visibleGroupIds(req);
  const { q: search = '', archived = '0', class_name, teacher_id } = req.query;
  let rows = q.all(
    `SELECT * FROM groups WHERE archived = ? AND (name LIKE ? OR IFNULL(class_name,'') LIKE ?) ORDER BY created_at DESC`,
    archived === '1' ? 1 : 0, `%${search}%`, `%${search}%`
  );
  if (ids) rows = rows.filter((g) => ids.includes(g.id));
  if (class_name) rows = rows.filter((g) => g.class_name === class_name);
  let out = rows.map(groupSummary);
  if (teacher_id) out = out.filter((g) => g.created_by === Number(teacher_id) || g.teachers.some((t) => t.id === Number(teacher_id)));
  res.json(out);
});

r.get('/:id', (req, res) => {
  const g = q.get('SELECT * FROM groups WHERE id = ?', req.params.id);
  if (!g || !canAccessGroup(req, g.id)) return res.status(404).json({ error: 'Group not found' });
  const members = q.all(
    `SELECT s.* FROM group_members gm JOIN students s ON s.id = gm.student_id WHERE gm.group_id = ? ORDER BY s.roll_no, s.name`,
    g.id
  );
  res.json({ ...groupSummary(g), members });
});

function validateMembers(members) {
  const flagged = [];
  const seen = new Set();
  const clean = [];
  members.forEach((m, i) => {
    const phone = normalizePhone(m.parent_phone);
    const issues = [];
    if (!String(m.name || '').trim()) issues.push('Missing student name');
    if (!phone) issues.push('Invalid WhatsApp number');
    const key = `${String(m.name || '').trim().toLowerCase()}|${phone}`;
    if (phone && seen.has(key)) issues.push('Duplicate');
    seen.add(key);
    if (issues.length) flagged.push({ row: i + 1, name: m.name, parent_phone: m.parent_phone, issues });
    else clean.push({ ...m, parent_phone: phone });
  });
  return { clean, flagged };
}

r.post('/validate', (req, res) => {
  const { clean, flagged } = validateMembers(req.body?.members || []);
  res.json({ valid: clean.length, flagged });
});

function saveGroup(req, res, existing) {
  const { name, type = 'class', class_name = null, section = null, teacher_ids = [], members = [] } = req.body || {};
  if (!String(name || '').trim()) return res.status(400).json({ error: 'Group name is required' });
  const { clean, flagged } = validateMembers(members);

  const id = tx(() => {
    let gid;
    if (existing) {
      gid = existing.id;
      q.run('UPDATE groups SET name = ?, type = ?, class_name = ?, section = ? WHERE id = ?', name.trim(), type, class_name, section, gid);
    } else {
      gid = Number(q.run('INSERT INTO groups (name, type, class_name, section, created_by) VALUES (?, ?, ?, ?, ?)', name.trim(), type, class_name, section, req.user.id).lastInsertRowid);
    }
    if (isAdmin(req)) {
      q.run('DELETE FROM group_teachers WHERE group_id = ?', gid);
      for (const t of teacher_ids) q.run('INSERT OR IGNORE INTO group_teachers (group_id, user_id) VALUES (?, ?)', gid, t);
    }
    q.run('DELETE FROM group_members WHERE group_id = ?', gid);
    for (const m of clean) {
      let sid = m.id ? q.get('SELECT id FROM students WHERE id = ?', m.id)?.id : null;
      if (!sid) {
        sid = q.get('SELECT id FROM students WHERE lower(name) = lower(?) AND parent_phone = ?', m.name.trim(), m.parent_phone)?.id;
      }
      if (sid) {
        q.run(
          'UPDATE students SET name = ?, class_name = ?, section = ?, roll_no = ?, parent_name = ?, parent_phone = ? WHERE id = ?',
          m.name.trim(), m.class_name || class_name, m.section || section, m.roll_no || null, m.parent_name || null, m.parent_phone, sid
        );
      } else {
        sid = Number(q.run(
          'INSERT INTO students (name, class_name, section, roll_no, parent_name, parent_phone) VALUES (?, ?, ?, ?, ?, ?)',
          m.name.trim(), m.class_name || class_name, m.section || section, m.roll_no || null, m.parent_name || null, m.parent_phone
        ).lastInsertRowid);
      }
      q.run('INSERT OR IGNORE INTO group_members (group_id, student_id) VALUES (?, ?)', gid, sid);
    }
    return gid;
  });
  res.json({ id, saved: clean.length, flagged });
}

r.post('/', wrap((req, res) => saveGroup(req, res, null)));

r.put('/:id', wrap((req, res) => {
  const g = q.get('SELECT * FROM groups WHERE id = ?', req.params.id);
  if (!g || !canAccessGroup(req, g.id)) return res.status(404).json({ error: 'Group not found' });
  saveGroup(req, res, g);
}));

r.post('/:id/archive', (req, res) => {
  const g = q.get('SELECT * FROM groups WHERE id = ?', req.params.id);
  if (!g || !canAccessGroup(req, g.id)) return res.status(404).json({ error: 'Group not found' });
  if (!isAdmin(req) && g.created_by !== req.user.id) return res.status(403).json({ error: 'Only the creator or an admin can archive this group' });
  q.run('UPDATE groups SET archived = ? WHERE id = ?', req.body?.archived === false ? 0 : 1, g.id);
  res.json({ ok: true });
});

// Delete a whole group for good. Past messages and their delivery reports are kept;
// the students stay in the school list (they may be in other groups).
r.delete('/:id', (req, res) => {
  const g = q.get('SELECT * FROM groups WHERE id = ?', req.params.id);
  if (!g || !canAccessGroup(req, g.id)) return res.status(404).json({ error: 'Group not found' });
  if (!isAdmin(req) && g.created_by !== req.user.id) return res.status(403).json({ error: 'Only the teacher who made this group or an admin can delete it' });
  q.run('DELETE FROM groups WHERE id = ?', g.id);
  res.json({ ok: true });
});

r.post('/merge', wrap((req, res) => {
  if (!isAdmin(req)) return res.status(403).json({ error: 'Admins only' });
  const { ids = [], name } = req.body || {};
  if (ids.length < 2 || !name) return res.status(400).json({ error: 'Pick at least two groups and a name' });
  const id = tx(() => {
    const gid = Number(q.run('INSERT INTO groups (name, type, created_by) VALUES (?, ?, ?)', name, 'custom', req.user.id).lastInsertRowid);
    for (const src of ids) {
      q.run('INSERT OR IGNORE INTO group_members (group_id, student_id) SELECT ?, student_id FROM group_members WHERE group_id = ?', gid, src);
      q.run('UPDATE groups SET archived = 1 WHERE id = ?', src);
    }
    return gid;
  });
  res.json({ id });
}));

// ---- school student list ----
export const students = Router();
students.get('/', (req, res) => {
  const { q: search = '', class_name } = req.query;
  let rows = q.all(
    `SELECT * FROM students WHERE (name LIKE ? OR IFNULL(parent_name,'') LIKE ? OR parent_phone LIKE ?) ORDER BY class_name, name LIMIT 500`,
    `%${search}%`, `%${search}%`, `%${search}%`
  );
  if (class_name) rows = rows.filter((s) => s.class_name === class_name);
  res.json(rows);
});

export default r;
