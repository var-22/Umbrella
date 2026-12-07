import { Router } from 'express';
import { q, tx, parseJSON } from '../db.js';
import { verifyPassword, newToken, hashPassword, normalizePhone } from '../auth.js';
import { requireAuth, requireAdmin, wrap } from '../middleware.js';
import { loginByIp, loginByAccount, loginSucceeded, passwordProblem } from '../security.js';

const r = Router();

const publicUser = (u, role) => ({
  id: u.id, name: u.name, email: u.email, phone: u.phone,
  roles: (Array.isArray(u.roles) ? u.roles : u.roles.split(',')),
  classes: Array.isArray(u.classes) ? u.classes : parseJSON(u.classes, []),
  role: role ?? u.role ?? null,
});

// a real hash of a throwaway password: unknown accounts take as long to check as real ones
const DUMMY_HASH = hashPassword(newToken());

r.post('/login', loginByIp, loginByAccount, wrap((req, res) => {
  const { login, password } = req.body || {};
  if (!login || !password || typeof login !== 'string' || typeof password !== 'string' || login.length > 200 || password.length > 200) {
    return res.status(400).json({ error: 'Enter your email/phone and password' });
  }
  const phone = normalizePhone(login);
  const u = q.get('SELECT * FROM users WHERE lower(email) = lower(?) OR phone = ?', String(login).trim(), phone);
  const ok = verifyPassword(password, u ? u.password_hash : DUMMY_HASH);
  if (!u || !ok) return res.status(401).json({ error: 'Incorrect login or password' });
  loginSucceeded(req);
  const role = u.roles === 'admin' ? 'admin' : 'teacher'; // every account has exactly one role
  const token = newToken();
  q.run("INSERT INTO sessions (token, user_id, role, last_seen) VALUES (?, ?, ?, datetime('now'))", token, u.id, role);
  res.json({ token, user: publicUser(u, role) });
}));

r.get('/me', requireAuth, (req, res) => res.json({ user: publicUser(req.user) }));

// Roles can't be switched: an admin stays an admin and a teacher stays a teacher.
r.post('/role', requireAuth, (_req, res) => res.status(403).json({ error: 'Each account has one fixed role' }));

const oneRole = (body) => {
  const r = body?.role || (Array.isArray(body?.roles) ? (body.roles.includes('admin') ? 'admin' : body.roles[0]) : null);
  return r === 'admin' ? 'admin' : r === 'teacher' ? 'teacher' : null;
};

r.post('/logout', requireAuth, (req, res) => {
  q.run('DELETE FROM sessions WHERE token = ?', req.user.token);
  res.json({ ok: true });
});

r.post('/password', requireAuth, loginByIp, wrap((req, res) => {
  const { current, next } = req.body || {};
  const u = q.get('SELECT password_hash FROM users WHERE id = ?', req.user.id);
  if (!verifyPassword(current || '', u.password_hash)) return res.status(400).json({ error: 'Current password is wrong' });
  const problem = passwordProblem(next);
  if (problem) return res.status(400).json({ error: problem });
  q.run('UPDATE users SET password_hash = ? WHERE id = ?', hashPassword(next), req.user.id);
  q.run('DELETE FROM sessions WHERE user_id = ? AND token <> ?', req.user.id, req.user.token); // sign out everywhere else
  res.json({ ok: true });
}));

// ---- staff management (admin) ----
r.get('/users', requireAuth, requireAdmin, (req, res) => {
  const rows = q.all('SELECT id, name, email, phone, roles, classes FROM users ORDER BY name');
  res.json(rows.map((u) => publicUser(u, null)));
});

r.post('/users', requireAuth, requireAdmin, wrap((req, res) => {
  const { name, email, phone, password, classes = [] } = req.body || {};
  const role = oneRole(req.body) || 'teacher';
  if (!name || (!email && !phone) || !password) return res.status(400).json({ error: 'Name, email or phone, and password are required' });
  const p = phone ? normalizePhone(phone) : null;
  if (phone && !p) return res.status(400).json({ error: 'Invalid phone number' });
  const problem = passwordProblem(password);
  if (problem) return res.status(400).json({ error: problem });
  try {
    const info = q.run(
      'INSERT INTO users (name, email, phone, password_hash, roles, classes) VALUES (?, ?, ?, ?, ?, ?)',
      name, email || null, p, hashPassword(password), role, JSON.stringify(classes)
    );
    res.json({ id: Number(info.lastInsertRowid) });
  } catch {
    res.status(409).json({ error: 'A user with that email or phone already exists' });
  }
}));

r.put('/users/:id', requireAuth, requireAdmin, wrap((req, res) => {
  const { name, classes, password } = req.body || {};
  const role = oneRole(req.body);
  const u = q.get('SELECT * FROM users WHERE id = ?', req.params.id);
  if (!u) return res.status(404).json({ error: 'Not found' });
  const problem = password ? passwordProblem(password) : null;
  if (problem) return res.status(400).json({ error: problem });
  if (role && role !== u.roles && u.id === req.user.id) return res.status(400).json({ error: "You can't change your own role" });
  q.run(
    'UPDATE users SET name = ?, roles = ?, classes = ? WHERE id = ?',
    name ?? u.name, role || u.roles, classes ? JSON.stringify(classes) : u.classes, u.id
  );
  if (password) {
    q.run('UPDATE users SET password_hash = ? WHERE id = ?', hashPassword(password), u.id);
    if (u.id !== req.user.id) q.run('DELETE FROM sessions WHERE user_id = ?', u.id); // a reset password signs them out
  }
  if (role && role !== u.roles) q.run('UPDATE sessions SET role = ? WHERE user_id = ?', role, u.id); // takes effect right away
  res.json({ ok: true });
}));

r.delete('/users/:id', requireAuth, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (id === req.user.id) return res.status(400).json({ error: "You can't delete yourself" });
  if (!q.get('SELECT id FROM users WHERE id = ?', id)) return res.status(404).json({ error: 'Not found' });
  // Keep the school's history: their messages, groups and attachments move to the admin removing them
  tx(() => {
    const me = req.user.id;
    q.run('UPDATE messages SET created_by = ? WHERE created_by = ?', me, id);
    q.run('UPDATE messages SET reviewed_by = ? WHERE reviewed_by = ?', me, id);
    q.run('UPDATE groups SET created_by = ? WHERE created_by = ?', me, id);
    q.run('UPDATE uploads SET created_by = ? WHERE created_by = ?', me, id);
    q.run('DELETE FROM users WHERE id = ?', id); // sign-ins, notifications, group links go with it
  });
  res.json({ ok: true });
});

export default r;
