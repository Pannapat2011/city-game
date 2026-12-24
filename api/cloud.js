import { put } from '@vercel/blob';
import { json, tooMany, ipOf, sha, readJson } from './_lib.js';

// สำรองเมืองด้วยรหัสลับ เก็บเฉพาะค่าแฮชของรหัสเป็นชื่อไฟล์
const root = process.env.VERCEL_ENV === 'production' ? 'live' : 'test';
const MAX = 300000;
const int = (v, hi) => (Number.isFinite(v) ? Math.min(hi, Math.max(0, Math.round(v))) : 0);

export async function POST(req) {
  const ip = ipOf(req);
  const t = await req.text();
  if (t.length > MAX + 500) return json({ error: 'big' }, 413);
  let d;
  try { d = JSON.parse(t); } catch { return json({ error: 'bad' }, 400); }
  if (!d || typeof d !== 'object' || typeof d.c !== 'string' || !/^[A-HJ-NP-Z2-9]{12}$/.test(d.c)) return json({ error: 'bad' }, 400);
  const key = sha('city:' + d.c), path = `${root}/cities/${key}.json`;
  try {
    if (d.a === 'get') {
      if (tooMany('cg' + ip, 40)) return json({ error: 'slow' }, 429);
      const o = await readJson(path);
      return o ? json(o) : json({ error: 'none' }, 404);
    }
    if (d.a === 'put') {
      if (typeof d.z !== 'string' || d.z.length > MAX || !/^[dr]:[A-Za-z0-9+/=]+$/.test(d.z)) return json({ error: 'bad' }, 400);
      if (tooMany('cp' + ip, 12) || tooMany('ck' + key, 8) || tooMany('call', 60)) return json({ error: 'slow' }, 429);
      if (!d.f) {
        const o = await readJson(path);
        if (o && o.t > int(d.p, 1e15)) return json({ error: 'newer', t: o.t, pop: o.pop, items: o.items }, 409);
      }
      const now = Date.now();
      await put(path, JSON.stringify({ t: now, pop: int(d.pop, 1e9), items: int(d.items, 1000), z: d.z }), { access: 'private', allowOverwrite: true, contentType: 'application/json', cacheControlMaxAge: 60 });
      return json({ ok: 1, t: now });
    }
  } catch (e) {
    console.error('cloud', e.name, e.message);
    return json({ error: 'store' }, 503);
  }
  return json({ error: 'bad' }, 400);
}
