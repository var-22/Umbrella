import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { hashPassword } from './auth.js';

const DATA_DIR = path.resolve(process.env.DATA_DIR || './data');
fs.mkdirSync(DATA_DIR, { recursive: true });

export const db = new DatabaseSync(path.join(DATA_DIR, 'umbrella.db'));
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT UNIQUE,
  phone TEXT UNIQUE,
  password_hash TEXT NOT NULL,
  roles TEXT NOT NULL DEFAULT 'teacher',
  classes TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS students (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  class_name TEXT,
  section TEXT,
  roll_no TEXT,
  parent_name TEXT,
  parent_phone TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS groups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'class',
  class_name TEXT,
  section TEXT,
  created_by INTEGER REFERENCES users(id),
  archived INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS group_teachers (
  group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (group_id, user_id)
);
CREATE TABLE IF NOT EXISTS group_members (
  group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  PRIMARY KEY (group_id, student_id)
);
CREATE TABLE IF NOT EXISTS templates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  icon TEXT NOT NULL DEFAULT 'file',
  body TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  created_by INTEGER NOT NULL REFERENCES users(id),
  sender_role TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  group_ids TEXT NOT NULL DEFAULT '[]',
  excluded TEXT NOT NULL DEFAULT '[]',
  note TEXT,
  review_comment TEXT,
  reviewed_by INTEGER REFERENCES users(id),
  scheduled_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  sent_at TEXT
);
CREATE TABLE IF NOT EXISTS message_recipients (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  message_id INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  student_id INTEGER,
  group_id INTEGER,
  student_name TEXT,
  parent_name TEXT,
  phone TEXT NOT NULL,
  text TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',
  wa_id TEXT,
  error TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_recip_msg ON message_recipients(message_id);
CREATE INDEX IF NOT EXISTS idx_recip_wa ON message_recipients(wa_id);
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  link TEXT,
  read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`);

// ---- attachments (photos, videos, PDFs) ----
db.exec(`
CREATE TABLE IF NOT EXISTS uploads (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  mime TEXT NOT NULL,
  kind TEXT NOT NULL,
  size INTEGER NOT NULL,
  file TEXT NOT NULL,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`);
if (!db.prepare('PRAGMA table_info(messages)').all().some((col) => col.name === 'attachments')) {
  db.exec("ALTER TABLE messages ADD COLUMN attachments TEXT NOT NULL DEFAULT '[]'");
}
// which school numbers a message may go out from: [] = any connected number (automatic)
if (!db.prepare('PRAGMA table_info(messages)').all().some((col) => col.name === 'from_numbers')) {
  db.exec("ALTER TABLE messages ADD COLUMN from_numbers TEXT NOT NULL DEFAULT '[]'");
}
// ---- school WhatsApp numbers (the admin links as many as needed) ----
// Sending fills them in blocks: the first `daily_limit` parents go from number 1, the next from number 2, …
// Each number sends at most `daily_limit` messages a day; anyone left over waits for the next day.
export const DEFAULT_DAILY_LIMIT = Number(process.env.WA_DAILY_LIMIT || 50);
db.exec(`
CREATE TABLE IF NOT EXISTS wa_numbers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  label TEXT NOT NULL,
  daily_limit INTEGER NOT NULL DEFAULT ${DEFAULT_DAILY_LIMIT},
  phone TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`);
{
  const cols = db.prepare('PRAGMA table_info(message_recipients)').all().map((c) => c.name);
  if (!cols.includes('wa_number')) db.exec('ALTER TABLE message_recipients ADD COLUMN wa_number INTEGER'); // which school number sends / sent it
  if (!cols.includes('sent_at')) db.exec('ALTER TABLE message_recipients ADD COLUMN sent_at TEXT'); // when it actually went out (for the daily limit)
}
{
  // sign-ins expire after SESSION_DAYS without use
  const cols = db.prepare('PRAGMA table_info(sessions)').all().map((c) => c.name);
  if (!cols.includes('last_seen')) {
    db.exec('ALTER TABLE sessions ADD COLUMN last_seen TEXT');
    db.exec("UPDATE sessions SET last_seen = datetime('now')");
  }
}
db.exec(`
CREATE INDEX IF NOT EXISTS idx_recip_queue ON message_recipients(status, wa_number);
CREATE INDEX IF NOT EXISTS idx_recip_sent ON message_recipients(wa_number, sent_at);
`);

export const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

export const q = {
  get: (sql, ...p) => db.prepare(sql).get(...p),
  all: (sql, ...p) => db.prepare(sql).all(...p),
  run: (sql, ...p) => db.prepare(sql).run(...p),
};

export function tx(fn) {
  db.exec('BEGIN');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

// ---- seed ----
// First start on an empty database: create the first admin.
// On a real server set ADMIN_EMAIL / ADMIN_PASSWORD (and SEED_DEMO=0) in the .env file.
if (!q.get('SELECT id FROM users LIMIT 1')) {
  const prod = process.env.NODE_ENV === 'production';
  const adminEmail = process.env.ADMIN_EMAIL || 'admin@school.com';
  const adminPassword = process.env.ADMIN_PASSWORD || (prod ? '' : 'admin123');
  // On the internet, never create an admin with a known or weak password
  if (prod && (adminPassword.length < 8 || ['admin123', 'change-me', 'changeme', 'password'].includes(adminPassword.toLowerCase()))) {
    console.error('STOPPED: set a strong ADMIN_PASSWORD (8+ characters) in deploy/.env before the first start.');
    process.exit(1);
  }
  q.run(
    `INSERT INTO users (name, email, password_hash, roles, classes) VALUES (?, ?, ?, ?, ?)`,
    'Admin', adminEmail, hashPassword(adminPassword), 'admin', '[]'
  );
  console.log(`Seeded admin: ${adminEmail}`);
  if (process.env.SEED_DEMO !== '0' && !prod) { // the demo teacher (teacher123) is never created on a server
    q.run(
      `INSERT INTO users (name, email, password_hash, roles, classes) VALUES (?, ?, ?, ?, ?)`,
      'Class Teacher', 'teacher@school.com', hashPassword('teacher123'), 'teacher', '[]'
    );
    console.log('Seeded demo teacher: teacher@school.com / teacher123');
  }
}

if (!q.get('SELECT id FROM templates LIMIT 1')) {
  const t = [
    ['Fee Payment Reminder', 'rupee', 'Dear {parent_name}, this is a gentle reminder that the school fee for {student_name} is due. Kindly pay at the earliest. Thank you.'],
    ['Attendance Notification', 'check', 'Dear {parent_name}, {student_name} was marked absent today. Please contact the class teacher if this is unexpected.'],
    ['Holiday Announcement', 'megaphone', 'Dear {parent_name}, the school will remain closed on [date] on account of [occasion]. Classes resume on [date].'],
    ['Exam Schedule', 'file', 'Dear {parent_name}, the exam schedule for {student_name} has been released. Exams begin on [date]. Please help your child prepare well.'],
    ['Parent-Teacher Meeting', 'users', 'Dear {parent_name}, you are invited to the Parent-Teacher Meeting for {student_name} on [date] at [time]. We look forward to meeting you.'],
    ['Homework Notification', 'home', "Dear {parent_name}, today's homework for {student_name}: [details]. Please ensure it is completed by tomorrow."],
  ];
  for (const [name, icon, body] of t) q.run('INSERT INTO templates (name, icon, body) VALUES (?, ?, ?)', name, icon, body);
}

export const parseJSON = (s, d) => {
  try { return JSON.parse(s); } catch { return d; }
};

// Other modules (phone push notifications) can listen to every notification
let notifyHook = null;
export const setNotifyHook = (fn) => { notifyHook = fn; };

export function notify(userId, text, link) {
  q.run('INSERT INTO notifications (user_id, text, link) VALUES (?, ?, ?)', userId, text, link || null);
  try { notifyHook?.(userId, text, link); } catch (e) { console.error('[notify]', e.message); }
}

export function notifyAdmins(text, link) {
  for (const u of q.all(`SELECT id FROM users WHERE ',' || roles || ',' LIKE '%,admin,%'`)) notify(u.id, text, link);
}

// One role per account: an admin is only an admin, a teacher is only a teacher (no switching).
q.run(`UPDATE users SET roles = CASE WHEN ',' || roles || ',' LIKE '%,admin,%' THEN 'admin' ELSE 'teacher' END WHERE roles NOT IN ('admin', 'teacher')`);
q.run(`UPDATE sessions SET role = (SELECT roles FROM users WHERE users.id = sessions.user_id) WHERE role IS NULL OR role <> (SELECT roles FROM users WHERE users.id = sessions.user_id)`);
