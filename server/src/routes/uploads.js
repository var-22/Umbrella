import { Router } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { q, UPLOAD_DIR } from '../db.js';

// Photos, videos and PDFs: any size up to WhatsApp's file limit (2 GB).
// A photo or video over 16 MB, or in a format WhatsApp can't show in the chat (HEIC, MKV, AVI…), reaches parents as a file.
export const MAX_FILE_MB = 2000;
const TYPES = {
  'image/jpeg': ['image', 'jpg', MAX_FILE_MB], 'image/png': ['image', 'png', MAX_FILE_MB], 'image/webp': ['image', 'webp', MAX_FILE_MB],
  'image/heic': ['image', 'heic', MAX_FILE_MB], 'image/heif': ['image', 'heif', MAX_FILE_MB],
  'video/mp4': ['video', 'mp4', MAX_FILE_MB], 'video/3gpp': ['video', '3gp', MAX_FILE_MB], 'video/quicktime': ['video', 'mov', MAX_FILE_MB],
  'video/x-m4v': ['video', 'm4v', MAX_FILE_MB], 'video/x-matroska': ['video', 'mkv', MAX_FILE_MB], 'video/webm': ['video', 'webm', MAX_FILE_MB],
  'video/x-msvideo': ['video', 'avi', MAX_FILE_MB],
  'application/pdf': ['document', 'pdf', MAX_FILE_MB],
};
// other names browsers use for the same types
const ALIASES = { 'image/jpg': 'image/jpeg', 'image/heic-sequence': 'image/heic', 'image/heif-sequence': 'image/heif', 'video/avi': 'video/x-msvideo', 'video/msvideo': 'video/x-msvideo', 'video/mkv': 'video/x-matroska', 'video/mov': 'video/quicktime', 'video/3gp': 'video/3gpp' };
// videos WhatsApp plays inside the chat (when 16 MB or smaller)
export const INLINE_VIDEO = new Set(['video/mp4', 'video/3gpp', 'video/quicktime', 'video/x-m4v']);
// photos WhatsApp shows inside the chat (when 16 MB or smaller)
export const INLINE_IMAGE = new Set(['image/jpeg', 'image/png', 'image/webp']);

export const uploadKinds = TYPES;

// Check the file really is what it says (by its first bytes), so nobody can upload a web page or
// program renamed as a photo.
const at = (buf, off, sig) => buf.length >= off + sig.length && buf.subarray(off, off + sig.length).equals(Buffer.from(sig));
const ascii = (s) => [...s].map((c) => c.charCodeAt(0));
const LOOKS_LIKE = {
  'image/jpeg': (b) => at(b, 0, [0xff, 0xd8, 0xff]),
  'image/png': (b) => at(b, 0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  'image/webp': (b) => at(b, 0, ascii('RIFF')) && at(b, 8, ascii('WEBP')),
  'image/heic': (b) => at(b, 4, ascii('ftyp')),
  'image/heif': (b) => at(b, 4, ascii('ftyp')),
  'video/mp4': (b) => at(b, 4, ascii('ftyp')),
  'video/3gpp': (b) => at(b, 4, ascii('ftyp')),
  'video/quicktime': (b) => at(b, 4, ascii('ftyp')) || at(b, 4, ascii('moov')) || at(b, 4, ascii('wide')) || at(b, 4, ascii('mdat')),
  'video/x-m4v': (b) => at(b, 4, ascii('ftyp')),
  'video/x-matroska': (b) => at(b, 0, [0x1a, 0x45, 0xdf, 0xa3]),
  'video/webm': (b) => at(b, 0, [0x1a, 0x45, 0xdf, 0xa3]),
  'video/x-msvideo': (b) => at(b, 0, ascii('RIFF')) && at(b, 8, ascii('AVI ')),
  'application/pdf': (b) => b.subarray(0, 1024).includes(Buffer.from('%PDF-')),
};

// File name shown to parents: no folders, control characters or quotes
const cleanName = (raw) => String(raw).replace(/[/\\]/g, '_').replace(/[\u0000-\u001f\u007f"<>]/g, '').trim().slice(0, 120) || 'file';

const sizeText = (mb) => (mb >= 1000 ? `${(mb / 1000).toFixed(0)} GB` : `${mb} MB`);

// Upload one file: raw body, Content-Type = file type, X-File-Name = file name.
// The file is written straight to disk as it arrives, so even a 2 GB video never sits in memory.
export const uploadRoute = Router();
uploadRoute.post('/', (req, res) => {
  let mime = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  mime = ALIASES[mime] || mime;
  const t = TYPES[mime];
  if (!t) { req.resume(); return res.status(415).json({ error: 'Only photos (JPG, PNG, WEBP, HEIC), videos (MP4, MOV, MKV, WEBM, AVI, 3GP) and PDF files can be attached' }); }
  const [kind, ext, maxMb] = t;
  const max = maxMb * 1024 * 1024;
  const tooBig = `${kind === 'document' ? 'PDFs' : kind === 'video' ? 'Videos' : 'Photos'} must be under ${sizeText(maxMb)} for WhatsApp`;
  if (Number(req.headers['content-length'] || 0) > max) { req.resume(); return res.status(413).json({ error: tooBig }); }

  let name = 'file';
  try { name = cleanName(decodeURIComponent(String(req.headers['x-file-name'] || 'file'))); } catch { /* keep default */ }
  const id = crypto.randomUUID();
  const file = `${id}.${ext}`;
  const full = path.join(UPLOAD_DIR, file);
  const part = `${full}.part`;
  const out = fs.createWriteStream(part, { flags: 'wx' });
  let size = 0;
  let head = Buffer.alloc(0);
  let done = false;
  const fail = (status, error) => {
    if (done) return;
    done = true;
    req.unpipe(out);
    out.destroy();
    fs.rm(part, { force: true }, () => {});
    req.resume(); // drain the rest of the upload
    if (!res.headersSent) res.status(status).json({ error });
  };
  req.on('data', (chunk) => {
    size += chunk.length;
    if (head.length < 4096) head = Buffer.concat([head, chunk.subarray(0, 4096 - head.length)]);
    if (size > max) fail(413, tooBig);
  });
  req.on('close', () => { if (!req.complete) fail(400, 'The upload was interrupted. Please try again.'); });
  out.on('error', () => fail(500, 'Could not save the file. The server may be out of space.'));
  out.on('finish', () => {
    if (done) return;
    if (!size) return fail(400, 'The file is empty');
    if (!LOOKS_LIKE[mime](head)) return fail(415, "This file doesn't look like a real photo, video or PDF. Please choose another file.");
    done = true;
    fs.renameSync(part, full);
    q.run('INSERT INTO uploads (id, name, mime, kind, size, file, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)', id, name, mime, kind, size, file, req.user.id);
    res.json({ id, name, mime, kind, size, url: `/media/${id}` });
  });
  req.pipe(out);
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
export const MAX_ATTACHMENTS = 100; // files per message: the same as WhatsApp lets you share at once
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
