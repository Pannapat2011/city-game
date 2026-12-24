import http from 'node:http';
import { WebSocketServer } from 'ws';

// ตัวส่งต่อข้อความระหว่างเจ้าของห้องกับเพื่อน ไม่เก็บเมืองหรือข้อความใดไว้
const rooms = new Map(); // รหัสห้อง -> { key, host, seen, g: Map(เลขคน -> {ws,pid,name}) }
const MAXGUEST = 3, CODE = /^[A-HJ-NP-Z2-9]{5}$/, HEX = /^[0-9a-f]{24}$/;
const say = (ws, o) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); };
const tidy = s => [...String(s).replace(/[\p{C}<>&"'`]/gu, '').replace(/\s+/g, ' ').trim()].slice(0, 20).join('') || 'เพื่อน';

const server = http.createServer((q, s) => { s.writeHead(426, { 'content-type': 'text/plain' }); s.end('ws'); });
const wss = new WebSocketServer({ server, maxPayload: 262144 });

function drop(ws) {
  const r = ws.r; if (!r) return; ws.r = null;
  if (r.host === ws) { r.host = null; r.gone = Date.now(); for (const g of r.g.values()) say(g.ws, { t: 'away' }); }
  else { const g = r.g.get(ws.n); if (g && g.ws === ws) { r.g.delete(ws.n); say(r.host, { t: 'out', n: ws.n }); } }
  if (!r.host && !r.g.size) rooms.delete(r.code);
}

wss.on('connection', (ws, req) => {
  const o = req.headers.origin; if (o) { let h = ''; try { h = new URL(o).host; } catch { } if (h !== req.headers.host && h !== req.headers['x-forwarded-host']) return ws.close(4003, 'origin'); }
  let tok = 80, last = Date.now(), t0 = setTimeout(() => ws.r || ws.close(4000, 'idle'), 10000); ws.live = Date.now();
  ws.on('message', (raw) => {
    const now = Date.now(); tok = Math.min(80, tok + (now - last) * .05); last = now; ws.live = now; if (tok < 1) return; tok -= 1; // ราว 50 ข้อความต่อวินาที
    let d; try { d = JSON.parse(raw); } catch { return; } if (!d || typeof d !== 'object') return;
    if (d.t === 'ping') return say(ws, { t: 'pong' });
    if (!ws.r) {
      if (!CODE.test(d.room)) return ws.close(4001, 'bad');
      let r = rooms.get(d.room);
      if (d.t === 'host') {
        if (!HEX.test(d.key)) return ws.close(4001, 'bad'); if (r && r.key !== d.key) { say(ws, { t: 'taken' }); return ws.close(4004, 'taken'); }
        if (!r) { if (rooms.size > 300) return ws.close(4005, 'busy'); rooms.set(d.room, r = { code: d.room, key: d.key, host: null, g: new Map() }); }
        const old = r.host; r.host = ws; ws.r = r; ws.n = 0; if (old && old !== ws) { old.r = null; old.close(4006, 'moved'); }
        clearTimeout(t0); say(ws, { t: 'ok', n: 0, g: [...r.g].map(([n, g]) => [n, g.pid, g.name]) }); for (const g of r.g.values()) say(g.ws, { t: 'back' }); return;
      }
      if (d.t === 'join') {
        if (!HEX.test(d.pid)) return ws.close(4001, 'bad'); if (!r || !r.host) { say(ws, { t: 'none' }); return ws.close(4004, 'none'); }
        let n = 0; for (const [k, g] of r.g) if (g.pid === d.pid) { n = k; g.ws.r = null; g.ws.close(4006, 'moved'); }
        if (!n) { if (r.g.size >= MAXGUEST) { say(ws, { t: 'full' }); return ws.close(4004, 'full'); } n = 1; while (r.g.has(n)) n++; }
        const name = tidy(d.name); r.g.set(n, { ws, pid: d.pid, name }); ws.r = r; ws.n = n; clearTimeout(t0); say(ws, { t: 'ok', n }); say(r.host, { t: 'in', n, pid: d.pid, name }); return;
      }
      return ws.close(4001, 'bad');
    }
    const r = ws.r;
    if (r.host === ws) { if (d.t === 'm') { if (d.to) say(r.g.get(d.to)?.ws, { t: 'm', m: d.m }); else for (const [n, g] of r.g) if (n !== d.no) say(g.ws, { t: 'm', m: d.m }); } else if (d.t === 'kick') { const g = r.g.get(d.n); if (g) { say(g.ws, { t: 'kick' }); g.ws.close(4007, 'kick'); } } else if (d.t === 'end') { for (const g of r.g.values()) { say(g.ws, { t: 'end' }); g.ws.r = null; g.ws.close(4008, 'end'); } r.g.clear(); ws.close(4008, 'end'); } }
    else if (d.t === 'm') say(r.host, { t: 'm', f: ws.n, m: d.m });
  });
  ws.on('close', () => { clearTimeout(t0); drop(ws); }); ws.on('error', () => { });
});
setInterval(() => { const now = Date.now(); for (const ws of wss.clients) if (now - ws.live > 65000) ws.terminate(); }, 20000).unref();

export default server;
