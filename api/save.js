import { put } from '@vercel/blob';
import { PLAYERS, json, tooMany, ipOf, body } from './_lib.js';

const num = (v, lo, hi) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : 0);

export async function POST(req) {
  const d = await body(req);
  if (!d || typeof d.id !== 'string' || !/^[0-9a-f]{24}$/.test(d.id) || typeof d.name !== 'string') return json({ error: 'bad' }, 400);
  const name = [...d.name.replace(/[\p{C}]/gu, '').replace(/\s+/g, ' ').trim()].slice(0, 20).join('');
  if (!name) return json({ error: 'bad' }, 400);
  if (tooMany('s' + ipOf(req), 120) || tooMany('p' + d.id, 20)) return json({ error: 'slow' }, 429);
  try {
    await put(`${PLAYERS}${d.id}.json`, JSON.stringify({
      name,
      sec: num(d.sec, 0, 1e8),
      pop: num(d.pop, 0, 1e9),
      money: num(d.money, -1e12, 1e12),
      items: num(d.items, 0, 1000),
      at: Date.now(),
    }), { access: 'private', allowOverwrite: true, contentType: 'application/json', cacheControlMaxAge: 60 });
  } catch (e) {
    console.error('save', e.name, e.message);
    return json({ error: 'store' }, 503);
  }
  return json({ ok: 1 });
}
