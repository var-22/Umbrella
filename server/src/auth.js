import crypto from 'node:crypto';

export function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(pw, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(pw, stored) {
  const [salt, hash] = String(stored).split(':');
  if (!salt || !hash) return false;
  const test = crypto.scryptSync(pw, salt, 64);
  const buf = Buffer.from(hash, 'hex');
  return buf.length === test.length && crypto.timingSafeEqual(buf, test);
}

export const newToken = () => crypto.randomBytes(32).toString('hex');

// Normalises a phone number to digits with country code. Returns null if invalid.
export function normalizePhone(raw) {
  let d = String(raw || '').replace(/[^\d+]/g, '');
  if (d.startsWith('+')) d = d.slice(1);
  else if (d.startsWith('00')) d = d.slice(2);
  else {
    d = d.replace(/^0+/, '');
    if (d.length === 10) d = (process.env.DEFAULT_COUNTRY_CODE || '91') + d;
  }
  d = d.replace(/\D/g, '');
  return d.length >= 11 && d.length <= 15 ? d : null;
}
