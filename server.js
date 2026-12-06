// Neon Pulse — авторитарный сервер. Две комнаты: FFA и «все против босса».
const http = require('http'), fs = require('fs'), path = require('path');
const { WebSocketServer } = require('ws');
const crypto = require('crypto');
const PORT = process.env.PORT || 3000;
const R0 = 1800, R1 = 450, ROUND = 180, FOOD = 260, TICK = 40, MAXP = 60, BOTS = 6, NSND = 11;
const FILES = { '/': 'index.html', '/index.html': 'index.html', '/style.css': 'style.css', '/game.js': 'game.js', '/dig.js': 'dig.js' };
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4', '.wav': 'audio/wav', '.mp4': 'video/mp4', '.jpg': 'image/jpeg' };
const AUD = /^\/a\/(boss\.mp4|s(?:[1-9]|1[01])\.mp3|d[12]\.mp3|p[1-3]\.jpg)$/;
const mdir = path.join(__dirname, 'public', 'm');   // любые mp3/ogg/m4a/wav из public/m попадают в меню музыки сами
// список треков без дублей: одинаковые по содержимому файлы (например, старые m1.mp3 рядом с новыми названиями) показываем один раз
let tcache = { key: '', list: [] };
const listTracks = () => { try {
  const fl = fs.readdirSync(mdir).filter(f => /\.(mp3|ogg|m4a|wav)$/i.test(f)).sort();
  const key = fl.map(f => { const st = fs.statSync(path.join(mdir, f)); return f + st.size + st.mtimeMs; }).join('|');
  if (tcache.key === key) return tcache.list;
  const seen = new Map(), legacy = f => /^m\d+\.\w+$/i.test(f);
  for (const f of fl) { const h = crypto.createHash('md5').update(fs.readFileSync(path.join(mdir, f))).digest('hex'), cur = seen.get(h); if (!cur || (legacy(cur) && !legacy(f))) seen.set(h, f); }
  tcache = { key, list: [...seen.values()].sort() }; return tcache.list;
} catch { return []; } };
// «Копатель»: лучшие результаты в памяти (сбрасываются при перезапуске сервера)
const top = new Map(), lastPost = new Map();
const topArr = () => [...top.values()].sort((a, b) => b.s - a.s).slice(0, 5).map(o => [o.n, o.d, o.g]);

const srv = http.createServer((q, r) => {
  const u = q.url.split('?')[0];
  if (u === '/health') { r.writeHead(200); return r.end('ok'); }
  if (u === '/top') { r.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); return r.end(JSON.stringify(topArr())); }
  if (u === '/score' && q.method === 'POST') {
    const ip = String(q.headers['x-forwarded-for'] || q.socket.remoteAddress).split(',')[0].trim(), now = Date.now();
    if (now - (lastPost.get(ip) || 0) < 4000) { r.writeHead(429); return r.end(); }
    lastPost.set(ip, now); if (lastPost.size > 5000) lastPost.clear();
    let b = ''; q.on('data', c => { b += c; if (b.length > 400) q.destroy(); });
    q.on('end', () => { try {
      const j = JSON.parse(b), d = j.d | 0, g = j.g | 0, secs = +j.s, n = String(j.n || '').replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 12) || 'P';
      if (!(d >= 0 && d <= 3000 && g >= 0 && g <= d * 7 && secs > 0 && d <= secs * 5 + 3)) { r.writeHead(400); return r.end(); }   // отсев явных подделок
      const s = d * 10 + g * 25, k = n.toLowerCase(), cur = top.get(k); if (!cur || s > cur.s) top.set(k, { n, d, g, s });
      if (top.size > 300) { const keep = [...top.entries()].sort((a, b) => b[1].s - a[1].s).slice(0, 100); top.clear(); keep.forEach(([k2, v]) => top.set(k2, v)); }
      r.writeHead(200, { 'Content-Type': 'application/json' }); r.end(JSON.stringify(topArr()));
    } catch { r.writeHead(400); r.end(); } });
    return; }
  if (u === '/tracks') { r.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); return r.end(JSON.stringify(listTracks())); }
  let f = FILES[u] || (AUD.test(u) ? u.slice(1) : null);
  if (!f && u.startsWith('/m/')) { let n = ''; try { n = decodeURIComponent(u.slice(3)); } catch {} if (listTracks().includes(n)) f = 'm/' + n; }
  if (!f) { r.writeHead(404); return r.end(); }
  const fp = path.join(__dirname, 'public', f);
  fs.stat(fp, (e, st) => {
    if (e) { r.writeHead(500); return r.end(); }
    const h = { 'Content-Type': MIME[path.extname(f)], 'Accept-Ranges': 'bytes', 'Cache-Control': /^[am]\//.test(f) ? 'public, max-age=86400' : 'no-store' };
    let s = 0, en = st.size - 1, code = 200; const m = /bytes=(\d*)-(\d*)/.exec(q.headers.range || '');
    if (m) { s = m[1] ? +m[1] : 0; en = m[2] ? Math.min(+m[2], st.size - 1) : st.size - 1; if (s > en) { r.writeHead(416); return r.end(); } code = 206; h['Content-Range'] = `bytes ${s}-${en}/${st.size}`; } // Range нужен Safari для <video>
    h['Content-Length'] = en - s + 1; r.writeHead(code, h); fs.createReadStream(fp, { start: s, end: en }).pipe(r);
  });
});
const wss = new WebSocketServer({ server: srv, maxPayload: 10000 });

const rnd = (a, b) => a + Math.random() * (b - a);
const rad = m => 4 * Math.sqrt(m);
const spawnPt = r => { const a = rnd(0, 6.283), d = Math.sqrt(Math.random()) * r; return [Math.cos(a) * d, Math.sin(a) * d]; };
const send = (ws, o) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); };
const BN = ['Nova', 'Zed', 'Kai', 'Mia', 'Rex', 'Lux', 'Ivy', 'Orb', 'Neo', 'Sol'];
const PFX = 'data:image/jpeg;base64,';
function okSkin(s) { // только маленький валидный JPEG; префикс добавляем сами
  if (typeof s !== 'string' || s.length > 9000 || !s.startsWith(PFX)) return null;
  const b = s.slice(PFX.length); if (!/^[A-Za-z0-9+\/]+={0,2}$/.test(b)) return null;
  const h = Buffer.from(b.slice(0, 8), 'base64'); return h[0] === 0xFF && h[1] === 0xD8 && h[2] === 0xFF ? s : null;
}

// Скины ботов: skins/*.jpg (c1..c6 — одна группа, остальные по одной), берём случайную группу, потом случайный файл
const BSK = {};
try { const dir = path.join(__dirname, 'skins'); for (const f of fs.readdirSync(dir)) if (/\.jpg$/i.test(f)) (BSK[f.replace(/\d*\.jpg$/i, '')] ||= []).push(PFX + fs.readFileSync(path.join(dir, f)).toString('base64')); } catch {}
const BG = Object.values(BSK);
const botSkin = () => { if (!BG.length) return null; const g = BG[Math.random() * BG.length | 0]; return g[Math.random() * g.length | 0]; };

function Room(mode) {
  const B = mode === 'boss', ZE = B ? 900 : R1;
  const players = new Map(); let food = [], nid = 1, t0 = Date.now(), lastT = Date.now(), boss = null, pu = [], pn = 0, puid = 1, tn = 0;
  const hum = () => { let n = 0; for (const p of players.values()) if (!p.bot) n++; return n; };
  const zoneR = (now = Date.now()) => R0 - (R0 - ZE) * Math.min(1, (now - t0) / 1000 / (ROUND * 0.8));
  const addFood = (x, y, v) => { food.push({ x: Math.round(x), y: Math.round(y), v: Math.round(v * 10) / 10 }); if (food.length > FOOD + 300) food.shift(); };
  const refill = () => { while (food.length < FOOD) { const [x, y] = spawnPt(zoneR()); addFood(x, y, rnd(1, 2.5)); } };
  const newBoss = () => { const mx = 700 + 300 * Math.max(1, hum()), n = Date.now();
    return { x: 0, y: 0, r: 90, max: mx, hp: mx, a: 0, ds: 0, wu: 0, cd: n + 5000, stun: 0, say: n + 3000, sa: 0, dead: 0, ph: 1, bk: 0, lk: 0, lt: 0, la: 0, ld: 1, bombs: [], nb: 0 }; };
  if (B) boss = newBoss();
  function spawn() { for (let i = 0; i < 6; i++) { const [x, y] = spawnPt(zoneR() * .85); if (!boss || Math.hypot(x - boss.x, y - boss.y) > 500) return [x, y]; } return spawnPt(zoneR() * .85); }
  function mk(name, ws, bot, sk) {
    const [x, y] = spawn();
    const p = { id: nid++, x, y, m: 20, a: rnd(0, 6.28), ds: 0, cd: 0, h: Math.random() * 360 | 0, n: name || 'P' + nid, sk: sk || null, ws, bot, k: 0, want: 0, ai: 0, inv: 0, hit: 0, dmg: 0, li: 0, sh: 0, hs: 0, mg: 0, em: 0, ee: 0, et: 0, cb: 0, ls: 0, vx: 0, vy: 0 };
    players.set(p.id, p); return p;
  }
  function kill(v, k) {
    players.delete(v.id);
    for (let i = 0; i < 7; i++) addFood(v.x + rnd(-30, 30), v.y + rnd(-30, 30), v.m / 9);
    if (k) { const n = Date.now(); k.cb = n - k.ls < 6000 ? k.cb + 1 : 1; k.ls = n;   // серия убийств: бонус к массе
      k.m += v.m * 0.7 + 5 + (k.cb - 1) * 4; k.k++; send(k.ws, { t: 'k', x: v.x, y: v.y, c: k.cb }); }
    if (!v.bot) { send(v.ws, { t: 'd', x: v.x, y: v.y }); v.ws.p = null; }
  }
  function ai(p) {
    const now = Date.now(); if (now < p.ai) return; p.ai = now + 250;
    const Z = zoneR(); if (Math.hypot(p.x, p.y) > Z - 120) { p.a = Math.atan2(-p.y, -p.x); return; }
    if (boss) { const d = Math.hypot(boss.x - p.x, boss.y - p.y); if (d < 420) { p.a = Math.atan2(p.y - boss.y, p.x - boss.x); if (d < 220) p.want = 1; return; } }
    let best = null, bd = 450;
    for (const q of players.values()) if (q !== p) { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < bd) { bd = d; best = q; } }
    if (best && best.m > p.m * 1.2) { p.a = Math.atan2(p.y - best.y, p.x - best.x); if (bd < 160) p.want = 1; return; }
    if (best && p.m > best.m * 1.3) { p.a = Math.atan2(best.y - p.y, best.x - p.x); if (bd < 200 && Math.random() < .4) p.want = 1; return; }
    let fb = null; bd = 600;
    for (const f of food) { const d = Math.hypot(f.x - p.x, f.y - p.y); if (d < bd) { bd = d; fb = f; } }
    if (fb) p.a = Math.atan2(fb.y - p.y, fb.x - p.x); else p.a += rnd(-1, 1);
  }
  function endRound(bossLost) {
    let w = null;
    for (const p of players.values()) { const s = B ? p.dmg : p.m; if (!w || s > (B ? w.dmg : w.m)) w = p; }
    for (const p of players.values()) send(p.ws, { t: 'r', w: w ? w.h : -1, b: B && !bossLost ? 1 : 0 });
    t0 = Date.now(); food = []; pu = []; refill(); if (B) boss = newBoss();
    for (const p of players.values()) { const [x, y] = spawn(); Object.assign(p, { x, y, m: 20, ds: 0, k: 0, inv: 0, dmg: 0, li: 0, sh: 0, hs: 0, mg: 0, vx: 0, vy: 0, cb: 0 }); }
  }
  function phase2(now) {   // ФАЗА 2 (HP ≤ 30%): новая картинка, лазеры, бомбы-мишени, ударная волна
    boss.ph = 2; boss.r = 100; boss.bk = Math.floor(Math.random() * 3); boss.stun = now + 1400; boss.wu = 0; boss.ds = 0; boss.cd = now + 3500;
    boss.lk = 0; boss.lt = now + 2500; boss.nb = now + 3000; boss.say = now + 1500;
    for (const p of players.values()) {
      const dx = p.x - boss.x, dy = p.y - boss.y, d = Math.hypot(dx, dy) || 1;
      if (d < 650) { const k = (650 - d) * 3.6 / d; p.vx += dx * k; p.vy += dy * k; }
      send(p.ws, { t: 'ph', x: boss.x | 0, y: boss.y | 0 });
    }
  }
  function bossDie(now) {   // смерть босса: дождь добычи, награда, 8 секунд празднования
    boss.dead = now; boss.hp = 0; boss.lk = 0; boss.bombs = [];
    for (let i = 0; i < 45; i++) { const a = rnd(0, 6.283), d = rnd(40, 330); addFood(boss.x + Math.cos(a) * d, boss.y + Math.sin(a) * d, rnd(3, 7)); }
    for (const p of players.values()) { p.m += 10 + p.dmg * 0.05; send(p.ws, { t: 'bd', x: boss.x | 0, y: boss.y | 0 }); }
  }
  function tickBoss(now, dt, arr) {
    if (boss.dead) { if (now - boss.dead > 8000) endRound(true); return; }
    const mx = 700 + 300 * Math.max(1, hum()); boss.hp *= mx / boss.max; boss.max = mx;
    if (boss.ph === 1 && boss.hp > 0 && boss.hp <= boss.max * 0.3) phase2(now);
    let tg = null, bd = 1e9;
    for (const p of arr) { const d = Math.hypot(p.x - boss.x, p.y - boss.y); if (d < bd) { bd = d; tg = p; } }
    if (tg && now >= boss.stun) {
      if (now >= boss.cd && bd < 800) { boss.wu = now + 400; boss.cd = now + (boss.ph === 2 ? 3800 : 5500); }      // замах перед рывком
      const win = now < boss.wu;
      if (!win && boss.wu) { boss.wu = 0; boss.ds = now + 600; }
      const ch = now < boss.ds;
      if (!ch) boss.a = Math.atan2(tg.y - boss.y, tg.x - boss.x);
      if (!win) { const sp = ch ? 460 : (boss.ph === 2 ? 215 : 170); boss.x += Math.cos(boss.a) * sp * dt; boss.y += Math.sin(boss.a) * sp * dt; }
    }
    const lim = zoneR(now) - boss.r, d0 = Math.hypot(boss.x, boss.y); if (d0 > lim) { boss.x *= lim / d0; boss.y *= lim / d0; }
    if (now >= boss.say) { boss.sa = now; boss.say = now + (boss.ph === 2 ? rnd(2000, 5000) : rnd(4000, 9000));
      const o = { t: 'b', s: 1 + Math.floor(Math.random() * NSND), x: boss.x | 0, y: boss.y | 0 };
      for (const p of players.values()) send(p.ws, o); }
    if (boss.ph === 2) {
      if (now >= boss.lt) {   // цикл лазеров: пауза → предупреждение 1.2с → вращение 3с
        if (boss.lk === 0) { boss.lk = 1; boss.lt = now + 1200; boss.la = rnd(0, 6.283); boss.ld = -boss.ld; }
        else if (boss.lk === 1) { boss.lk = 2; boss.lt = now + 3000; } else { boss.lk = 0; boss.lt = now + 2500; }
      }
      if (boss.lk === 2) {
        boss.la += boss.ld * 0.8 * dt;
        for (const p of arr) { if (!players.has(p.id) || now < p.ds || now < p.li || now < p.sh) continue;   // рывок = неуязвимость к лазеру
          const rx = p.x - boss.x, ry = p.y - boss.y;
          for (let k = 0; k < 3; k++) { const a = boss.la + k * 2.094, c = Math.cos(a), s = Math.sin(a);
            if (rx * c + ry * s > 0 && Math.abs(-rx * s + ry * c) < rad(p.m) + 13) { p.m *= 0.8; p.li = now + 500; send(p.ws, { t: 'lh' }); break; } } }
      }
      if (now >= boss.nb && boss.bombs.length < 4) {   // бомбы-мишени под ногами игроков
        const hs = arr.filter(p => !p.bot && players.has(p.id)), t2 = hs.length ? hs[Math.random() * hs.length | 0] : tg;
        if (t2) boss.bombs.push({ x: t2.x + rnd(-60, 60), y: t2.y + rnd(-60, 60), t: now + 1300 }); boss.nb = now + 1500;
      }
      for (let i = boss.bombs.length - 1; i >= 0; i--) { const b = boss.bombs[i]; if (now < b.t) continue; boss.bombs.splice(i, 1);
        for (const p of arr) if (players.has(p.id) && now >= p.ds && now >= p.sh && Math.hypot(p.x - b.x, p.y - b.y) < 110 + rad(p.m) * 0.5) { p.m *= 0.75; send(p.ws, { t: 'lh' }); }
        for (const q of players.values()) send(q.ws, { t: 'bm', x: b.x | 0, y: b.y | 0 }); }
    }
    for (const p of arr) {
      if (!players.has(p.id) || now < p.inv) continue;
      if (Math.hypot(p.x - boss.x, p.y - boss.y) > rad(p.m) + boss.r * 0.85) continue;
      if (now < p.ds) { if (p.hit) continue;                                  // рывок по боссу = урон
        p.hit = 1; const dm = p.m * 1.5 + 10; boss.hp -= dm; p.dmg += dm; p.inv = now + 800; p.m *= 0.92; boss.stun = now + 250;
        const a = Math.atan2(p.y - boss.y, p.x - boss.x); p.vx += Math.cos(a) * 960; p.vy += Math.sin(a) * 960;
        send(p.ws, { t: 'k', x: boss.x | 0, y: boss.y | 0, v: dm | 0 });
      } else if (now >= p.sh) { boss.hp = Math.min(boss.max, boss.hp + boss.max * .03); kill(p, null); }   // без рывка — тебя съели
    }
    if (boss.hp <= 0) bossDie(now);
  }
  function tick() {
    const now = Date.now(), dt = Math.min(0.1, (now - lastT) / 1000); lastT = now;
    if (!hum()) { t0 = now; if (B) boss = newBoss(); return; }   // пустую комнату не считаем
    if ((now - t0) / 1000 > ROUND) endRound(false);
    const Z = zoneR(now);
    while (players.size < BOTS) mk(BN[nid % BN.length], null, true, botSkin());
    for (const p of players.values()) {
      if (p.bot) ai(p);
      if (p.want && now >= p.cd && p.m > 14) { p.ds = now + 300; p.cd = now + 1200; p.m *= 0.94; p.hit = 0; }
      p.want = 0;
      const sp = 300 * Math.pow(p.m, -0.15) * (now < p.ds ? 2.6 : 1) * (now < p.hs ? 1.45 : 1);   // скорость считает только сервер
      p.x += (Math.cos(p.a) * sp + p.vx) * dt; p.y += (Math.sin(p.a) * sp + p.vy) * dt;
      const kd = Math.exp(-6 * dt); p.vx *= kd; p.vy *= kd;   // отбрасывание затухает плавно
      const d = Math.hypot(p.x, p.y);
      if (d > R0) { p.x *= R0 / d; p.y *= R0 / d; }
      if (d > Z) p.m -= (2 + p.m * 0.05) * dt;
      const r = rad(p.m) + 3 + (now < p.mg ? 160 : 0);   // магнит
      for (let i = food.length - 1; i >= 0; i--) { const f = food[i];
        if (Math.abs(f.x - p.x) < r && Math.abs(f.y - p.y) < r && Math.hypot(f.x - p.x, f.y - p.y) < r) { p.m += f.v; food[i] = food[food.length - 1]; food.pop(); } }
    }
    // бонусы на карте: 🛡 щит · ⚡ ускорение · 🧲 магнит · 💎 джекпот массы
    if (now >= pn && pu.length < 6) { const [x, y] = spawnPt(Z * .9); pu.push({ id: puid++, x: x | 0, y: y | 0, k: Math.floor(Math.random() * 4), t: now + 30000 }); pn = now + 5000; }
    for (let i = pu.length - 1; i >= 0; i--) { const u = pu[i]; if (now > u.t) { pu.splice(i, 1); continue; }
      for (const p of players.values()) if (Math.hypot(p.x - u.x, p.y - u.y) < rad(p.m) + 18) {
        if (u.k === 0) p.sh = now + 5000; else if (u.k === 1) p.hs = now + 6000; else if (u.k === 2) p.mg = now + 8000; else p.m += p.m * 0.2 + 8;
        send(p.ws, { t: 'pu', k: u.k }); pu.splice(i, 1); break; } }
    const arr = [...players.values()];
    for (const p of arr) if (p.m < 8 && players.has(p.id)) kill(p, null);
    for (let i = 0; i < arr.length; i++) for (let j = i + 1; j < arr.length; j++) {   // игроки едят друг друга в обоих режимах
      const a = arr[i], b = arr[j]; if (!players.has(a.id) || !players.has(b.id)) continue;
      if (Math.hypot(a.x - b.x, a.y - b.y) > Math.max(rad(a.m), rad(b.m)) * 0.9) continue;
      const pa = a.m * (now < a.ds ? 1.4 : 1), pb = b.m * (now < b.ds ? 1.4 : 1);
      if (pa > pb * 1.2) { if (now >= b.sh) kill(b, a); } else if (pb > pa * 1.2) { if (now >= a.sh) kill(a, b); }   // щит не даёт съесть
    }
    if (boss) tickBoss(now, dt, arr.filter(p => players.has(p.id)));
    refill();
    if ((++tn & 1) === 0) snap(now);   // снапшот ровно по тику симуляции: 20 Гц, метка времени = момент расчёта
  }
  function snap(now = Date.now()) {
    const tl = Math.max(0, ROUND - (now - t0) / 1000) | 0, Z = zoneR(now) | 0;
    const all = [...players.values()].sort((a, b) => b.m - a.m);
    const lb = all.slice(0, 5).map(p => [p.id, p.h, p.m | 0, p.n]);
    const bb = boss ? [boss.x | 0, boss.y | 0, boss.r, +Math.max(0, boss.hp / boss.max).toFixed(3), now < boss.wu ? 1 : 0, now < boss.ds ? 1 : 0, now - boss.sa < 600 ? 1 : 0, boss.dead ? now - boss.dead : -1, boss.ph, boss.bk, boss.lk, +boss.la.toFixed(3)] : undefined;
    const bo = boss && boss.ph === 2 ? boss.bombs.map(b => [b.x | 0, b.y | 0, b.t - now]) : undefined;
    for (const p of all) { if (p.bot || !p.ws || p.ws.readyState !== 1 || p.ws.bufferedAmount > 200000) continue; // не душим медленных клиентов
      const ps = [], fs = [], sk = {}, need = new Set(lb.map(r => r[0]));
      for (const q of all) if (Math.abs(q.x - p.x) < 1300 && Math.abs(q.y - p.y) < 1300) {   // радиус больше экрана: объекты не «выскакивают» на краю
        ps.push([q.id, +q.x.toFixed(1), +q.y.toFixed(1), +q.m.toFixed(1), q.h, now < q.ds ? 1 : 0, q.n, (now < q.sh ? 1 : 0) | (now < q.hs ? 2 : 0) | (now < q.mg ? 4 : 0), now < q.ee ? q.em : 0]); need.add(q.id); }
      for (const f of food) if (Math.abs(f.x - p.x) < 1100 && Math.abs(f.y - p.y) < 1100) fs.push([f.x, f.y, f.v]);
      const pw = pu.filter(u => Math.abs(u.x - p.x) < 1100 && Math.abs(u.y - p.y) < 1100).map(u => [u.x, u.y, u.k]);
      for (const id of need) { const q = players.get(id); if (q && q.sk && !p.ws.known.has(id)) { sk[id] = q.sk; p.ws.known.add(id); } }
      send(p.ws, { t: 's', id: p.id, p: ps, f: fs, lb, sk, b: bb, bo, pw, ts: now, z: Z, tl, cd: Math.max(0, p.cd - now), k: p.k, rk: all.indexOf(p) + 1 });
    }
  }
  const api = { players, tick, snap, hum,
    join(ws, name, sk) { ws.known = new Set(); ws.room = api; ws.p = mk(name, ws, 0, sk); send(ws, { t: 'w', R: R0, g: mode }); } };
  return api;
}
const rooms = { f: Room('ffa'), b: Room('boss') };

wss.on('connection', ws => {
  if (wss.clients.size > MAXP) return ws.close();
  let c = 0; const iv = setInterval(() => c = 0, 1000);
  ws.p = null; ws.room = null; ws.known = new Set(); ws.isAlive = true; ws.on('pong', () => ws.isAlive = true);
  ws.on('error', () => {});
  ws.on('message', d => {
    if (++c > 80) return ws.terminate();                // анти-флуд
    let m; try { m = JSON.parse(d); } catch { return; }
    if (!m || typeof m !== 'object') return;
    if (m.t === 'j' && !ws.p) {
      const name = String(m.n || '').replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 12);
      (m.g === 'b' ? rooms.b : rooms.f).join(ws, name, okSkin(m.s));
    } else if (m.t === 'i' && ws.p) { if (Number.isFinite(m.a)) ws.p.a = m.a; if (m.d) ws.p.want = 1; }
    else if (m.t === 'e' && ws.p) { const n = m.e | 0, p = ws.p, now = Date.now(); if (n >= 1 && n <= 4 && now >= p.et) { p.em = n; p.ee = now + 2000; p.et = now + 1200; } }   // эмоции
  });
  ws.on('close', () => { clearInterval(iv); if (ws.p && ws.room) ws.room.players.delete(ws.p.id); });
});
setInterval(() => wss.clients.forEach(w => { if (!w.isAlive) return w.terminate(); w.isAlive = false; w.ping(); }), 15000);
const safe = f => () => { try { f(); } catch (e) { console.error(e); } };
process.on('uncaughtException', e => console.error(e));
process.on('unhandledRejection', e => console.error(e));
for (const r of Object.values(rooms)) { setInterval(safe(r.tick), 1000 / TICK); }
// диагностика: сразу видно, если какие-то файлы не попали в деплой
const NEED = ['public/index.html', 'public/style.css', 'public/game.js', 'public/dig.js', 'public/a/boss.mp4', 'public/a/d1.mp3', 'public/a/d2.mp3', 'public/a/p1.jpg', 'public/a/p2.jpg', 'public/a/p3.jpg']
  .concat(Array.from({ length: NSND }, (_, i) => `public/a/s${i + 1}.mp3`), []);
const miss = NEED.filter(f => !fs.existsSync(path.join(__dirname, f)));
console.log(miss.length ? 'MISSING FILES: ' + miss.join(', ') : 'assets ok', '| bot skins:', Object.values(BSK).flat().length, '| tracks:', listTracks().length);
srv.listen(PORT, () => console.log('Neon Pulse v9 on :' + PORT));
