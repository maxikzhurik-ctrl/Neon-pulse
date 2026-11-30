// Neon Pulse — авторитарный сервер: клиент шлёт только направление и намерение рывка.
const http = require('http'), fs = require('fs'), path = require('path');
const { WebSocketServer } = require('ws');
const PORT = process.env.PORT || 3000;
const R0 = 1800, R1 = 450, ROUND = 180, FOOD = 260, TICK = 30, MAXP = 60, BOTS = 6;
const FILES = { '/': 'index.html', '/index.html': 'index.html', '/style.css': 'style.css', '/game.js': 'game.js' };
const MIME = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript' };

const srv = http.createServer((q, r) => {
  const f = FILES[q.url.split('?')[0]];
  if (!f) { r.writeHead(404); return r.end(); }
  fs.readFile(path.join(__dirname, 'public', f), (e, d) => {
    if (e) { r.writeHead(500); return r.end(); }
    r.writeHead(200, { 'Content-Type': MIME[path.extname(f)] + '; charset=utf-8' }); r.end(d);
  });
});
const wss = new WebSocketServer({ server: srv, maxPayload: 256 });

const rnd = (a, b) => a + Math.random() * (b - a);
const rad = m => 4 * Math.sqrt(m);
const players = new Map(); let food = [], nid = 1, t0 = Date.now();
const zoneR = (now = Date.now()) => R0 - (R0 - R1) * Math.min(1, (now - t0) / 1000 / (ROUND * 0.8));
const spawnPt = r => { const a = rnd(0, 6.283), d = Math.sqrt(Math.random()) * r; return [Math.cos(a) * d, Math.sin(a) * d]; };
const send = (ws, o) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); };
const addFood = (x, y, v) => { food.push({ x: Math.round(x), y: Math.round(y), v: Math.round(v * 10) / 10 }); if (food.length > FOOD + 300) food.shift(); };
const refill = () => { while (food.length < FOOD) { const [x, y] = spawnPt(zoneR()); addFood(x, y, rnd(1, 2.5)); } };

function mk(name, ws, bot) {
  const [x, y] = spawnPt(zoneR() * 0.8);
  const p = { id: nid++, x, y, m: 20, a: rnd(0, 6.28), ds: 0, cd: 0, h: Math.random() * 360 | 0, n: name, ws, bot, k: 0, want: 0, ai: 0 };
  players.set(p.id, p); return p;
}
function kill(v, k) {
  players.delete(v.id);
  for (let i = 0; i < 7; i++) addFood(v.x + rnd(-30, 30), v.y + rnd(-30, 30), v.m / 9);
  if (k) { k.m += v.m * 0.7 + 5; k.k++; send(k.ws, { t: 'k', x: v.x, y: v.y }); }
  if (!v.bot) { send(v.ws, { t: 'd', x: v.x, y: v.y }); v.ws.p = null; }
}
function ai(p) {
  const now = Date.now(); if (now < p.ai) return; p.ai = now + 250;
  const Z = zoneR(); if (Math.hypot(p.x, p.y) > Z - 120) { p.a = Math.atan2(-p.y, -p.x); return; }
  let best = null, bd = 450;
  for (const q of players.values()) if (q !== p) { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < bd) { bd = d; best = q; } }
  if (best && best.m > p.m * 1.2) { p.a = Math.atan2(p.y - best.y, p.x - best.x); if (bd < 160) p.want = 1; return; }
  if (best && p.m > best.m * 1.3) { p.a = Math.atan2(best.y - p.y, best.x - p.x); if (bd < 200 && Math.random() < .4) p.want = 1; return; }
  let fb = null; bd = 600;
  for (const f of food) { const d = Math.hypot(f.x - p.x, f.y - p.y); if (d < bd) { bd = d; fb = f; } }
  if (fb) p.a = Math.atan2(fb.y - p.y, fb.x - p.x); else p.a += rnd(-1, 1);
}
function endRound() {
  let w = null; for (const p of players.values()) if (!w || p.m > w.m) w = p;
  for (const p of players.values()) send(p.ws, { t: 'r', w: w ? w.h : -1 });
  t0 = Date.now(); food = []; refill();
  for (const p of players.values()) { const [x, y] = spawnPt(R1 * .8); Object.assign(p, { x, y, m: 20, ds: 0, k: 0 }); }
}
function tick() {
  const now = Date.now(), dt = 1 / TICK;
  if ((now - t0) / 1000 > ROUND) endRound();
  const Z = zoneR(now);
  while (players.size < BOTS) mk('bot' + (nid % 100), null, true);
  for (const p of players.values()) {
    if (p.bot) ai(p);
    if (p.want && now >= p.cd && p.m > 14) { p.ds = now + 300; p.cd = now + 1200; p.m *= 0.94; }
    p.want = 0;
    const sp = 300 * Math.pow(p.m, -0.15) * (now < p.ds ? 2.6 : 1);   // скорость считает только сервер
    p.x += Math.cos(p.a) * sp * dt; p.y += Math.sin(p.a) * sp * dt;
    const d = Math.hypot(p.x, p.y);
    if (d > R0) { p.x *= R0 / d; p.y *= R0 / d; }
    if (d > Z) p.m -= (2 + p.m * 0.05) * dt;
    const r = rad(p.m) + 3;
    for (let i = food.length - 1; i >= 0; i--) { const f = food[i];
      if (Math.abs(f.x - p.x) < r && Math.abs(f.y - p.y) < r && Math.hypot(f.x - p.x, f.y - p.y) < r) { p.m += f.v; food[i] = food[food.length - 1]; food.pop(); } }
  }
  const arr = [...players.values()];
  for (const p of arr) if (p.m < 8 && players.has(p.id)) kill(p, null);
  for (let i = 0; i < arr.length; i++) for (let j = i + 1; j < arr.length; j++) {
    const a = arr[i], b = arr[j]; if (!players.has(a.id) || !players.has(b.id)) continue;
    if (Math.hypot(a.x - b.x, a.y - b.y) > Math.max(rad(a.m), rad(b.m)) * 0.9) continue;
    const pa = a.m * (Date.now() < a.ds ? 1.4 : 1), pb = b.m * (Date.now() < b.ds ? 1.4 : 1);
    if (pa > pb * 1.2) kill(b, a); else if (pb > pa * 1.2) kill(a, b);
  }
  refill();
}
function snap() {
  const now = Date.now(), tl = Math.max(0, ROUND - (now - t0) / 1000) | 0, Z = zoneR(now) | 0;
  const all = [...players.values()].sort((a, b) => b.m - a.m);
  const lb = all.slice(0, 5).map(p => [p.id, p.h, p.m | 0]);
  for (const p of all) { if (p.bot) continue;
    const ps = [], fs = [];
    for (const q of all) if (Math.abs(q.x - p.x) < 1000 && Math.abs(q.y - p.y) < 1000)
      ps.push([q.id, +q.x.toFixed(1), +q.y.toFixed(1), +q.m.toFixed(1), q.h, now < q.ds ? 1 : 0, q.n]);
    for (const f of food) if (Math.abs(f.x - p.x) < 800 && Math.abs(f.y - p.y) < 800) fs.push([f.x, f.y, f.v]);
    send(p.ws, { t: 's', id: p.id, p: ps, f: fs, lb, z: Z, tl, cd: Math.max(0, p.cd - now), k: p.k, rk: all.indexOf(p) + 1 });
  }
}
wss.on('connection', ws => {
  if (wss.clients.size > MAXP) return ws.close();
  let c = 0; const iv = setInterval(() => c = 0, 1000); ws.p = null;
  ws.on('message', d => {
    if (++c > 80) return ws.terminate();                // анти-флуд
    let m; try { m = JSON.parse(d); } catch { return; }
    if (m.t === 'j' && !ws.p) { ws.p = mk(String(m.n || '').replace(/[^\p{L}\p{N} _-]/gu, '').slice(0, 12), ws, 0); send(ws, { t: 'w', R: R0 }); }
    else if (m.t === 'i' && ws.p) { if (Number.isFinite(m.a)) ws.p.a = m.a; if (m.d) ws.p.want = 1; }
  });
  ws.on('close', () => { clearInterval(iv); if (ws.p) players.delete(ws.p.id); });
});
refill(); setInterval(tick, 1000 / TICK); setInterval(snap, 50);
srv.listen(PORT, () => console.log('Neon Pulse on :' + PORT));
