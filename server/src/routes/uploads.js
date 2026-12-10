import { Router } from 'express';
import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { q, UPLOAD_DIR } from '../db.js';

// WhatsApp limits: photos/videos up to 16 MB, documents up to 100 MB (we cap PDFs and videos at 50 MB;
// a video over 16 MB is sent to parents as a video file instead of a playable video)
const TYPES = {
  'image/jpeg': ['image', 'jpg', 16], 'image/png': ['image', 'png', 16], 'image/webp': ['image', 'webp', 16],
  'video/mp4': ['video', 'mp4', 50], 'video/3gpp': ['video', '3gp', 50], 'video/quicktime': ['video', 'mov', 50],
  'application/pdf': ['document', 'pdf', 50],
};

export const uploadKinds = TYPES;

// Check the file really is what it says (by its first bytes), so nobody can upload a web page or
// program renamed as a photo.
const at = (buf, off, sig) => buf.length >= off + sig.length && buf.subarray(off, off + sig.length).equals(Buffer.from(sig));
const ascii = (s) => [...s].map((c) => c.charCodeAt(0));
const LOOKS_LIKE = {
  'image/jpeg': (b) => at(b, 0, [0xff, 0xd8, 0xff]),
  'image/png': (b) => at(b, 0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  'image/webp': (b) => at(b, 0, ascii('RIFF')) && at(b, 8, ascii('WEBP')),
  'video/mp4': (b) => at(b, 4, ascii('ftyp')),
  'video/3gpp': (b) => at(b, 4, ascii('ftyp')),
  'video/quicktime': (b) => at(b, 4, ascii('ftyp')) || at(b, 4, ascii('moov')) || at(b, 4, ascii('wide')) || at(b, 4, ascii('mdat')),
  'application/pdf': (b) => b.subarray(0, 1024).includes(Buffer.from('%PDF-')),
};

// File name shown to parents: no folders, control characters or quotes
const cleanName = (raw) => String(raw).replace(/[/\\]/g, '_').replace(/[\u0000-\u001f\u007f"<>]/g, '').trim().slice(0, 120) || 'file';

// Upload one file: raw body, Content-Type = file type, X-File-Name = file name
export const uploadRoute = Router();
uploadRoute.post('/', express.raw({ type: () => true, limit: '50mb' }), (req, res) => {
  const mime = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  const t = TYPES[mime];
  if (!t) return res.status(415).json({ error: 'Only photos (JPG, PNG, WEBP), videos (MP4) and PDF files can be attached' });
  const [kind, ext, maxMb] = t;
  const buf = req.body;
  if (!Buffer.isBuffer(buf) || !buf.length) return res.status(400).json({ error: 'The file is empty' });
  if (buf.length > maxMb * 1024 * 1024) {
    return res.status(413).json({ error: `${kind === 'document' ? 'PDFs' : kind === 'video' ? 'Videos' : 'Photos'} must be under ${maxMb} MB for WhatsApp` });
  }
  if (!LOOKS_LIKE[mime](buf)) return res.status(415).json({ error: "This file doesn't look like a real photo, video or PDF. Please choose another file." });
  let name = 'file';
  try { name = cleanName(decodeURIComponent(String(req.headers['x-file-name'] || 'file'))); } catch { /* keep default */ }
  const id = crypto.randomUUID();
  const file = `${id}.${ext}`;
  fs.writeFileSync(path.join(UPLOAD_DIR, file), buf);
  q.run('INSERT INTO uploads (id, name, mime, kind, size, file, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)', id, name, mime, kind, buf.length, file, req.user.id);
  res.json({ id, name, mime, kind, size: buf.length, url: `/media/${id}` });
});

// Serve an attachment (ids are random UUIDs, so links can't be guessed)
export function serveMedia(req, res) {
  if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) return res.status(404).end();
  const u = q.get('SELECT * FROM uploads WHERE id = ?', req.params.id);
  if (!u) return res.status(404).end();
  res.setHeader('Content-Type', u.mime);
  res.setHeader('Cache-Control', 'private, max-age=86400');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox");
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  if (u.kind === 'document') {
    const ascii = cleanName(u.name).replace(/[^\x20-\x7e]/g, '_');
    res.setHeader('Content-Disposition', `inline; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(cleanName(u.name))}`);
  }
  res.sendFile(path.join(UPLOAD_DIR, u.file));
}

// Look up attachments by id (validated list for a message)
export const MAX_ATTACHMENTS = 20; // files per message
export function resolveAttachments(list) {
  const out = [];
  for (const a of Array.isArray(list) ? list.slice(0, MAX_ATTACHMENTS) : []) {
    const id = typeof a === 'string' ? a : a?.id;
    const u = id && q.get('SELECT id, name, mime, kind, size FROM uploads WHERE id = ?', id);
    if (u) out.push({ ...u, url: `/media/${u.id}` });
  }
  return out;
}

export const uploadPath = (id) => {
  const u = q.get('SELECT file FROM uploads WHERE id = ?', id);
  return u ? path.join(UPLOAD_DIR, u.file) : null;
};
