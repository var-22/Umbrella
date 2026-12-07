import { q, parseJSON } from './db.js';
import { SESSION_DAYS } from './security.js';

const expiry = `-${SESSION_DAYS} days`;
// remove sign-ins nobody has used for SESSION_DAYS (hourly)
const prune = () => { try { q.run('DELETE FROM sessions WHERE last_seen IS NULL OR last_seen < datetime(\'now\', ?)', expiry); } catch { /* db busy: next time */ } };
prune();
setInterval(prune, 60 * 60 * 1000).unref();

export function loadUser(req, _res, next) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (token && /^[a-f0-9]{64}$/.test(token)) {
    const s = q.get(
      `SELECT s.token, s.role, s.last_seen, u.id, u.name, u.email, u.phone, u.roles, u.classes
       FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token = ? AND s.last_seen >= datetime('now', ?)`,
      token, expiry
    );
    if (s) {
      // keep an active sign-in alive (written at most every 10 minutes)
      q.run(`UPDATE sessions SET last_seen = datetime('now') WHERE token = ? AND last_seen < datetime('now', '-10 minutes')`, token);
      req.user = {
        id: s.id, name: s.name, email: s.email, phone: s.phone,
        roles: s.roles.split(','), classes: parseJSON(s.classes, []),
        role: s.role, token: s.token,
      };
    }
  }
  next();
}

export const requireAuth = (req, res, next) =>
  req.user ? next() : res.status(401).json({ error: 'Please sign in' });

export const requireRole = (req, res, next) =>
  req.user?.role ? next() : res.status(403).json({ error: 'Select a role first' });

export const requireAdmin = (req, res, next) =>
  req.user?.role === 'admin' ? next() : res.status(403).json({ error: 'Admins only' });

export const isAdmin = (req) => req.user?.role === 'admin';

// Groups the current user may see/use
export function visibleGroupIds(req) {
  if (isAdmin(req)) return null; // all
  return q
    .all(
      `SELECT id FROM groups WHERE created_by = ?
       UNION SELECT group_id FROM group_teachers WHERE user_id = ?`,
      req.user.id, req.user.id
    )
    .map((r) => r.id);
}

export function canAccessGroup(req, groupId) {
  const ids = visibleGroupIds(req);
  return ids === null || ids.includes(Number(groupId));
}

export const wrap = (fn) => (req, res, next) => {
  try {
    const r = fn(req, res, next);
    if (r && typeof r.catch === 'function') r.catch(next);
  } catch (e) {
    next(e);
  }
};
