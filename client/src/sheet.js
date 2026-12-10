import { parseCSV } from './api.js';

// Reads a student list file and returns its rows (arrays of cell text).
// Works with: CSV / TSV / TXT (UTF-8, UTF-16 or old Windows encodings) and Excel .xlsx.
// Anything else (old .xls, PDFs, images, broken files) is refused with a clear message
// instead of turning into rows of unreadable characters.

const UNREADABLE = 'This file can’t be read. In Excel use File → Save As → “CSV UTF-8” (or Excel Workbook .xlsx) and upload that.';

export async function readSheetFile(file) {
  const buf = new Uint8Array(await file.arrayBuffer());
  if (!buf.length) throw new Error('This file is empty');
  const starts = (...bytes) => bytes.every((b, i) => buf[i] === b);

  if (starts(0x50, 0x4b, 0x03, 0x04)) return readXlsx(buf);                       // .xlsx (a zip)
  if (starts(0xd0, 0xcf, 0x11, 0xe0)) throw new Error('This is an old Excel file (.xls). In Excel use File → Save As → “Excel Workbook (.xlsx)” or “CSV UTF-8”, then upload that.');
  if (starts(0x25, 0x50, 0x44, 0x46)) throw new Error('This is a PDF. Upload the Excel sheet or a CSV file instead.');

  return parseCSV(checkText(decodeText(buf)));
}

function decodeText(buf) {
  if (buf[0] === 0xff && buf[1] === 0xfe) return new TextDecoder('utf-16le').decode(buf.subarray(2));
  if (buf[0] === 0xfe && buf[1] === 0xff) return new TextDecoder('utf-16be').decode(buf.subarray(2));
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf).replace(/^﻿/, '');
  } catch {
    return new TextDecoder('windows-1252').decode(buf);                           // older "CSV (Comma delimited)" saves
  }
}

// Real text has almost no control characters; binary files are full of them.
function checkText(text) {
  const bad = (text.match(/[\u0000-\u0008\u000B\u000C\u000E-\u001F�]/g) || []).length;
  if (bad > 3 && bad > text.length * 0.002) throw new Error(UNREADABLE);
  return text;
}

// ---------- .xlsx: a zip of XML files; we read the first sheet ----------
async function readXlsx(buf) {
  const files = unzipIndex(buf);
  const text = async (name) => (files[name] ? new TextDecoder('utf-8').decode(await inflate(buf, files[name])) : null);
  const xml = (s) => new DOMParser().parseFromString(s, 'application/xml');

  const shared = [];
  const ss = await text('xl/sharedStrings.xml');
  if (ss) for (const si of xml(ss).getElementsByTagName('si')) {
    shared.push([...si.getElementsByTagName('t')].map((t) => t.textContent).join(''));
  }

  const sheetName = await firstSheetPath(text, xml, files);
  const sheetXml = sheetName && await text(sheetName);
  if (!sheetXml) throw new Error(UNREADABLE);

  const rows = [];
  for (const row of xml(sheetXml).getElementsByTagName('row')) {
    const out = [];
    let next = 0;
    for (const c of row.getElementsByTagName('c')) {
      const ref = c.getAttribute('r');
      const col = ref ? colIndex(ref) : next;
      next = col + 1;
      const type = c.getAttribute('t');
      const v = c.getElementsByTagName('v')[0]?.textContent ?? '';
      let value;
      if (type === 's') value = shared[Number(v)] ?? '';
      else if (type === 'inlineStr') value = [...c.getElementsByTagName('t')].map((t) => t.textContent).join('');
      else if (type === 'b') value = v === '1' ? 'TRUE' : 'FALSE';
      else if (type === 'str' || type === 'e') value = v;
      else value = plainNumber(v);
      while (out.length < col) out.push('');
      out[col] = value;
    }
    rows.push(out);
  }
  return rows.filter((r) => r.some((x) => String(x).trim()));
}

// phone numbers saved as numbers can come out as 9.19876543210E11 — write them out in full
function plainNumber(v) {
  if (!v) return '';
  const n = Number(v);
  if (!Number.isFinite(n)) return v;
  if (/e/i.test(v) || (Number.isInteger(n) && Math.abs(n) >= 1e6)) return BigInt(Math.round(n)).toString();
  return v;
}

function colIndex(ref) {
  let n = 0;
  for (const ch of ref.replace(/\d+$/, '').toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

async function firstSheetPath(text, xml, files) {
  try {
    const wb = xml(await text('xl/workbook.xml'));
    const rid = wb.getElementsByTagName('sheet')[0]?.getAttribute('r:id');
    const rels = xml(await text('xl/_rels/workbook.xml.rels'));
    for (const rel of rels.getElementsByTagName('Relationship')) {
      if (rel.getAttribute('Id') === rid) {
        const target = rel.getAttribute('Target').replace(/^\/?(xl\/)?/, '');
        if (files[`xl/${target}`]) return `xl/${target}`;
      }
    }
  } catch { /* fall back below */ }
  return Object.keys(files).filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort((a, b) => parseInt(a.slice(19)) - parseInt(b.slice(19)))[0];
}

// minimal zip reader: the central directory says where each file is and how it's stored
function unzipIndex(buf) {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 66000); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error(UNREADABLE);
  const count = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  const files = {};
  for (let k = 0; k < count && view.getUint32(p, true) === 0x02014b50; k++) {
    const method = view.getUint16(p + 10, true);
    const size = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const local = view.getUint32(p + 42, true);
    const name = new TextDecoder().decode(buf.subarray(p + 46, p + 46 + nameLen));
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    files[name] = { method, start, size };
    p += 46 + nameLen + extraLen + commentLen;
  }
  return files;
}

async function inflate(buf, { method, start, size }) {
  const data = buf.subarray(start, start + size);
  if (method === 0) return data;
  if (method !== 8 || typeof DecompressionStream === 'undefined') throw new Error(UNREADABLE);
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
