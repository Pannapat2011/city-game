import { createHash } from 'node:crypto';
import { get } from '@vercel/blob';

// ข้อมูลจริงกับข้อมูลทดสอบแยกโฟลเดอร์กัน
const root = process.env.VERCEL_ENV === 'production' ? 'live' : 'test';
export const PLAYERS = `${root}/players/`;
export const ADMIN = `${root}/admin.json`;

export const json = (data, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });

export const sha = s => createHash('sha256').update(s).digest('hex');

export async function readJson(path) {
  const r = await get(path, { access: 'private', useCache: false });
  if (!r || r.statusCode !== 200) return null;
  return JSON.parse(await new Response(r.stream).text());
}

// จำกัดจำนวนครั้งต่อชั่วโมง (จำในเครื่องที่รันอยู่เท่านั้น)
const hits = new Map();
export function tooMany(key, max, ms = 3600000) {
  const now = Date.now();
  if (hits.size > 5000) hits.clear();
  const l = (hits.get(key) || []).filter(t => now - t < ms);
  l.push(now);
  hits.set(key, l);
  return l.length > max;
}
export const ipOf = req => (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'x';

export async function body(req) {
  const t = await req.text();
  if (t.length > 2000) return null;
  try { const d = JSON.parse(t); return d && typeof d === 'object' ? d : null; } catch { return null; }
}
