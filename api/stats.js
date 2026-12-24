import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { list, put } from '@vercel/blob';
import { PLAYERS, ADMIN, json, sha, readJson, tooMany, ipOf, body } from './_lib.js';

// แฮชของกุญแจตั้งรหัสครั้งแรก ตัวกุญแจอยู่กับเจ้าของเกมเท่านั้น
const SETUP_HASH = '4300f4569ad2c898efaaed37db95785dcf3db8d63777165a0429c340cf999df3';
const same = (a, b) => a.length === b.length && timingSafeEqual(a, b);
const goodKey = k => typeof k === 'string' && same(Buffer.from(sha(k)), Buffer.from(SETUP_HASH));

async function players() {
  const out = [];
  let cursor;
  do {
    const r = await list({ prefix: PLAYERS, limit: 1000, cursor });
    for (let i = 0; i < r.blobs.length; i += 15)
      out.push(...await Promise.all(r.blobs.slice(i, i + 15).map(b => readJson(b.pathname).catch(() => null))));
    cursor = r.hasMore ? r.cursor : null;
  } while (cursor);
  return out.filter(Boolean);
}

export async function POST(req) {
  const d = await body(req);
  if (!d) return json({ error: 'bad' }, 400);
  if (tooMany('a' + ipOf(req), 20, 600000)) return json({ error: 'slow' }, 429);
  try {
    const admin = await readJson(ADMIN);
    const ready = !!admin && admin.key === SETUP_HASH;
    if (d.action === 'setup' || d.action === 'check') {
      if (!goodKey(d.key)) return json({ error: 'key' }, 403);
      if (ready) return json({ error: 'used' }, 409);
      if (d.action === 'check') return json({ ok: 1, n: (await players()).length });
      if (typeof d.pass !== 'string' || d.pass.length < 8 || d.pass.length > 100) return json({ error: 'short' }, 400);
      const salt = randomBytes(16).toString('hex');
      await put(ADMIN, JSON.stringify({ key: SETUP_HASH, salt, hash: scryptSync(d.pass, salt, 32).toString('hex') }),
        { access: 'private', allowOverwrite: !!admin, contentType: 'application/json', cacheControlMaxAge: 60 });
      return json({ players: await players() });
    }
    if (!ready) return json({ error: 'nosetup' }, 409);
    if (typeof d.pass !== 'string' || d.pass.length > 100 || !same(scryptSync(d.pass, admin.salt, 32), Buffer.from(admin.hash, 'hex'))) return json({ error: 'pass' }, 403);
    return json({ players: await players() });
  } catch (e) {
    console.error('stats', e.name, e.message);
    return json({ error: 'store' }, 503);
  }
}
