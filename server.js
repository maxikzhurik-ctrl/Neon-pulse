// Neon Pulse — авторитарный сервер. Две комнаты: FFA и «все против босса».
const http = require('http'), fs = require('fs'), path = require('path');
const { WebSocketServer } = require('ws');
const crypto = require('crypto');
const PORT = process.env.PORT || 3000;
const R0 = 1800, R1 = 450, ROUND = 180, FOOD = 260, TICK = 40, MAXP = 60, MAXS = 400, BOTS = +(process.env.NP_BOTS ?? 6), NSND = 11;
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
const top = new Map(), topD = new Map(), lastPost = new Map(); let dayKey = '';
const topArr = (M = top) => [...M.values()].sort((a, b) => b.s - a.s).slice(0, 5).map(o => [o.n, o.d, o.g]);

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
      const s = d * 10 + g * 25, k = n.toLowerCase(), day = new Date().toISOString().slice(0, 10), dly = j.dl === day, M = dly ? topD : top;   // dl — шахта дня (одна на всех)
      if (dly && dayKey !== day) { topD.clear(); dayKey = day; }
      const cur = M.get(k); if (!cur || s > cur.s) M.set(k, { n, d, g, s });
      if (M.size > 300) { const keep = [...M.entries()].sort((a, b) => b[1].s - a[1].s).slice(0, 100); M.clear(); keep.forEach(([k2, v]) => M.set(k2, v)); }
      r.writeHead(200, { 'Content-Type': 'application/json' }); r.end(JSON.stringify(topArr(M)));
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
// ================= Друзья: у каждого игрока свой ID, дружба — по взаимному согласию =================
// ID и секрет генерирует браузер. Сервер запоминает хэш секрета (чужой ID занять нельзя), списки друзей и заявки.
const ID_RE = /^NP-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/;
const DATA = process.env.DATA_FILE || path.join(__dirname, 'data.json');
const claims = new Map(), known = new Map(), reqs = new Map();   // id→хэш секрета · id→{n,fr,out,ws} · 'a>b'→{from,to,t}
const hsh = k => crypto.createHash('sha256').update(String(k)).digest('hex');
const nm = s => String(s || '').replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 12);
const idList = a => Array.isArray(a) ? [...new Set(a.filter(x => typeof x === 'string' && ID_RE.test(x)))].slice(0, 100) : [];
const live = id => { const u = known.get(id); return u && u.ws && u.ws.readyState === 1 ? u : null; };
const modeOf = ws => ws.p && ws.room ? ws.room.mode : ws.mini ? 'm' : '';
const likes = (u, id) => !!u && (u.fr.has(id) || u.out.has(id));   // «они согласны»: уже друг или сами отправили заявку
let dirty = false, pend = new Set();
const mark = id => { if (id) pend.add(id); };
function presence(id) {   // кто из моих друзей онлайн и во что играет (только при взаимности)
  const u = live(id); if (!u) return;
  const rows = [], mf = new Set();
  for (const x of new Set([...u.fr, ...u.out])) {
    const o = known.get(x), ok = likes(o, id), on = ok && !!live(x);
    rows.push([x, ok ? o.n : '', on ? 1 : 0, on ? modeOf(o.ws) : '', ok ? 1 : 0, on && o.ws.p && o.ws.room ? o.ws.room.code : '']);
    if (ok && u.fr.has(x)) mf.add(x);
  }
  u.ws.mf = mf; send(u.ws, { t: 'pr', l: rows });
}
function inbox(id) {
  const u = live(id); if (!u) return; const l = [];
  for (const r of reqs.values()) if (r.to === id) { const f = known.get(r.from); l.push([r.from, f ? f.n : '']); }
  send(u.ws, { t: 'rq', l });
}
function flush() {
  if (!pend.size) return; const ids = [...pend], todo = new Set(ids); pend = new Set();
  for (const [wid, w] of known) if (w.ws) for (const id of ids) if (w.fr.has(id) || w.out.has(id)) { todo.add(wid); break; }
  for (const id of todo) presence(id);
}
function setLists(u, id, f, o) {
  const before = new Set(u.fr);
  u.fr = new Set(idList(f).filter(x => x !== id)); u.out = new Set(idList(o).filter(x => x !== id && !u.fr.has(x)));
  for (const k of [...reqs.keys()]) { const r = reqs.get(k); if (r.from === id && !u.out.has(r.to)) reqs.delete(k); }   // отменённые заявки
  for (const to of u.out) { const k = id + '>' + to; if (!reqs.has(k)) { reqs.set(k, { from: id, to, t: Date.now() }); mark(to); inbox(to); } }   // новые
  for (const x of u.fr) { const k = x + '>' + id; if (reqs.has(k)) { reqs.delete(k); const a = live(x); if (a) send(a.ws, { t: 'fa', id, n: u.n }); mark(x); } }   // принятые
  for (const x of before) if (!u.fr.has(x)) { const o2 = live(x); if (o2) send(o2.ws, { t: 'uf', id }); mark(x); }   // удалён из друзей
  mark(id); inbox(id); dirty = true;
}
try { const d = JSON.parse(fs.readFileSync(DATA, 'utf8'));
  for (const [k, v] of Object.entries(d.claims || {})) claims.set(k, v);
  for (const [k, v] of Object.entries(d.known || {})) known.set(k, { n: v.n || '', fr: new Set(v.fr || []), out: new Set(v.out || []), ws: null });
  for (const r of d.reqs || []) reqs.set(r.from + '>' + r.to, r); } catch {}
setInterval(flush, 400);
setInterval(() => {   // сохранение на диск (на бесплатном Render диск не постоянный — после перезапуска всё обнулится)
  for (const [k, r] of reqs) if (Date.now() - r.t > 12096e5) reqs.delete(k);
  if (!dirty) return; dirty = false;
  try { fs.writeFileSync(DATA, JSON.stringify({ claims: Object.fromEntries(claims), known: Object.fromEntries([...known].map(([k, u]) => [k, { n: u.n, fr: [...u.fr], out: [...u.out] }])), reqs: [...reqs.values()] })); } catch {}
}, 20000);
const okCs = c => Number.isInteger(c) && c >= 0 && c < 1000 && (c / 100 | 0) <= 6 && ((c / 10 | 0) % 10) <= 8 && c % 10 <= 4 ? c : 0;   // косметика: след/аксессуар/аура
const randCs = () => Math.random() < .5 ? (Math.random() * 7 | 0) * 100 + (Math.random() * 9 | 0) * 10 + (Math.random() * 5 | 0) : 0;

const BSK = {};
try { const dir = path.join(__dirname, 'skins'); for (const f of fs.readdirSync(dir)) if (/\.jpg$/i.test(f)) (BSK[f.replace(/\d*\.jpg$/i, '')] ||= []).push(PFX + fs.readFileSync(path.join(dir, f)).toString('base64')); } catch {}
const BG = Object.values(BSK);
const botSkin = () => { if (!BG.length) return null; const g = BG[Math.random() * BG.length | 0]; return g[Math.random() * g.length | 0]; };

function Room(mode, code) {   // mode: ffa | boss | team; code — приватная комната друзей
  const B = mode === 'boss', TM = mode === 'team', IT = mode === 'tag', RT = IT ? 120 : ROUND, NB = code ? Math.min(2, BOTS) : BOTS, ZE = B ? 900 : R1;
  const players = new Map(); let food = [], nid = 1, t0 = Date.now(), lastT = Date.now(), boss = null, pu = [], pn = 0, puid = 1, tn = 0, mut = 0, mz = [], mn = 0;
  const hum = () => { let n = 0; for (const p of players.values()) if (!p.bot) n++; return n; };
  const zoneR = (now = Date.now()) => R0 - (R0 - ZE) * Math.min(1, (now - t0) / 1000 / (RT * 0.8));
  const addFood = (x, y, v) => { food.push({ x: Math.round(x), y: Math.round(y), v: Math.round(v * 10) / 10 }); if (food.length > FOOD + 300) food.shift(); };
  const refill = () => { while (food.length < FOOD) { const [x, y] = spawnPt(zoneR()); addFood(x, y, rnd(1, 2.5)); } };
  const newBoss = () => { const mx = 700 + 300 * Math.max(1, hum()), n = Date.now();
    return { x: 0, y: 0, r: 90, max: mx, hp: mx, a: 0, ds: 0, wu: 0, cd: n + 5000, stun: 0, say: n + 3000, sa: 0, dead: 0, ph: 1, bk: 0, lk: 0, lt: 0, la: 0, ld: 1, bombs: [], nb: 0 }; };
  if (B) boss = newBoss();
  // мутатор раунда: 1 🌑 тьма · 2 ☄️ метеориты · 3 ⚡ скорость · 4 🍀 двойная еда · 5 🪞 зеркало (в 25% раундов без мутатора)
  const pickMut = () => B ? 0 : Math.random() < .25 ? 0 : 1 + Math.floor(Math.random() * 5);
  mut = pickMut();
  function spawn() { for (let i = 0; i < 6; i++) { const [x, y] = spawnPt(zoneR() * .85); if (!boss || Math.hypot(x - boss.x, y - boss.y) > 500) return [x, y]; } return spawnPt(zoneR() * .85); }
  function mk(name, ws, bot, sk, cs, tm) {
    const [x, y] = spawn();
    let team = 0, hue = Math.random() * 360 | 0;
    if (TM) {   // команды: 1 — красные, 2 — синие; выбор друга учитываем, если команды остаются почти равными
      let c1 = 0, c2 = 0; for (const q of players.values()) q.team === 1 ? c1++ : c2++;
      team = bot || !(tm === 1 || tm === 2) ? (c1 <= c2 ? 1 : 2) : Math.abs((tm === 1 ? c1 + 1 : c1) - (tm === 2 ? c2 + 1 : c2)) <= 1 ? tm : (c1 <= c2 ? 1 : 2);
      hue = (team === 1 ? 355 : 215) + (Math.random() * 24 - 12 | 0);
    }
    if (IT) team = 1;   // заражение: все начинают здоровыми
    const p = { id: nid++, x, y, m: 20, a: rnd(0, 6.28), ds: 0, cd: 0, h: hue, team, n: name || 'P' + nid, sk: sk || null, cs: cs | 0, uid: ws && ws.uid || null, ws, bot, k: 0, want: 0, ai: 0, inv: 0, hit: 0, dmg: 0, li: 0, sh: 0, hs: 0, mg: 0, em: 0, ee: 0, et: 0, cb: 0, ls: 0, vx: 0, vy: 0 };
    players.set(p.id, p); return p;
  }
  function kill(v, k) {
    players.delete(v.id);
    for (let i = 0; i < 7; i++) addFood(v.x + rnd(-30, 30), v.y + rnd(-30, 30), v.m / 9);
    if (k) { const n = Date.now(); k.cb = n - k.ls < 6000 ? k.cb + 1 : 1; k.ls = n;   // серия убийств: бонус к массе
      k.m += v.m * 0.7 + 5 + (k.cb - 1) * 4; k.k++; send(k.ws, { t: 'k', x: v.x, y: v.y, c: k.cb }); }
    if (!v.bot) { send(v.ws, { t: 'd', x: v.x, y: v.y, dm: v.dmg | 0 }); v.ws.p = null; mark(v.ws.uid); }
  }
  function ai(p) {
    const now = Date.now(); if (now < p.ai) return; p.ai = now + 250;
    const Z = zoneR(); if (Math.hypot(p.x, p.y) > Z - 120) { p.a = Math.atan2(-p.y, -p.x); return; }
    if (IT) {   // заражённые бегут к здоровым, здоровые от заражённых
      let be = null, bd2 = 650; for (const q of players.values()) if (q.team !== p.team) { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < bd2) { bd2 = d; be = q; } }
      if (be) { const s2 = p.team === 2 ? 1 : -1; p.a = Math.atan2((be.y - p.y) * s2, (be.x - p.x) * s2); if (bd2 < 170) p.want = 1; return; }
    }
    if (boss) { const d = Math.hypot(boss.x - p.x, boss.y - p.y); if (d < 420) { p.a = Math.atan2(p.y - boss.y, p.x - boss.x); if (d < 220) p.want = 1; return; } }
    let best = null, bd = 450;
    for (const q of players.values()) if (q !== p && !(TM && q.team === p.team)) { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < bd) { bd = d; best = q; } }
    if (best && best.m > p.m * 1.2) { p.a = Math.atan2(p.y - best.y, p.x - best.x); if (bd < 160) p.want = 1; return; }
    if (best && p.m > best.m * 1.3) { p.a = Math.atan2(best.y - p.y, best.x - p.x); if (bd < 200 && Math.random() < .4) p.want = 1; return; }
    let fb = null; bd = 600;
    for (const f of food) { const d = Math.hypot(f.x - p.x, f.y - p.y); if (d < bd) { bd = d; fb = f; } }
    if (fb) p.a = Math.atan2(fb.y - p.y, fb.x - p.x); else p.a += rnd(-1, 1);
  }
  function endRound(bossLost) {
    let w = null;
    for (const p of players.values()) { const s = B ? p.dmg : p.m; if (!w || s > (B ? w.dmg : w.m)) w = p; }
    let tw = 0;
    if (TM) { let a1 = 0, a2 = 0; for (const p of players.values()) p.team === 1 ? a1 += p.m : a2 += p.m; tw = a1 >= a2 ? 1 : 2; }   // победила команда с большей общей массой
    else if (IT) { let h = 0; for (const p of players.values()) if (p.team === 1) h++; tw = h > 0 ? 1 : 2; }   // заражение: 1 — выжившие, 2 — зараза
    for (const p of players.values()) send(p.ws, { t: 'r', w: TM ? (tw === 1 ? 355 : 215) : IT ? (tw === 1 ? 190 : 110) : w ? w.h : -1, b: B && !bossLost ? 1 : 0, tw, win: (TM || IT) && p.team === tw ? 1 : 0 });
    t0 = Date.now(); food = []; pu = []; mz = []; mut = pickMut(); refill(); if (B) boss = newBoss();
    for (const p of players.values()) { const [x, y] = spawn(); Object.assign(p, { x, y, m: 20, ds: 0, k: 0, inv: 0, dmg: 0, li: 0, sh: 0, hs: 0, mg: 0, vx: 0, vy: 0, cb: 0, team: IT ? 1 : p.team }); }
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
    if ((now - t0) / 1000 > RT) endRound(false);
    const Z = zoneR(now);
    while (players.size < NB) mk(BN[nid % BN.length], null, true, botSkin(), randCs());
    for (const p of players.values()) {
      if (p.bot) ai(p);
      if (p.want && now >= p.cd && p.m > 14) { p.ds = now + 300; p.cd = now + 1200; p.m *= 0.94; p.hit = 0; }
      p.want = 0;
      const sp = 300 * Math.pow(p.m, -0.15) * (now < p.ds ? 2.6 : 1) * (now < p.hs ? 1.45 : 1) * (mut === 3 ? 1.35 : 1) * (IT && p.team === 2 ? 1.12 : 1);   // скорость считает только сервер
      p.x += (Math.cos(p.a) * sp + p.vx) * dt; p.y += (Math.sin(p.a) * sp + p.vy) * dt;
      const kd = Math.exp(-6 * dt); p.vx *= kd; p.vy *= kd;   // отбрасывание затухает плавно
      const d = Math.hypot(p.x, p.y);
      if (d > R0) { p.x *= R0 / d; p.y *= R0 / d; }
      if (Math.min(d, R0) > Z) p.m -= (2 + p.m * 0.05) * dt;   // у стены, пока зона не сузилась, масса не тает
      const r = rad(p.m) + 3 + (now < p.mg ? 160 : 0);   // магнит
      for (let i = food.length - 1; i >= 0; i--) { const f = food[i];
        if (Math.abs(f.x - p.x) < r && Math.abs(f.y - p.y) < r && Math.hypot(f.x - p.x, f.y - p.y) < r) { p.m += f.v * (mut === 4 ? 2 : 1); food[i] = food[food.length - 1]; food.pop(); } }
    }
    // мутатор ☄️: метеориты с предупреждением (как бомбы босса)
    if (mut === 2) {
      if (now >= mn && mz.length < 6) { mn = now + 1800; const hs = [...players.values()].filter(q => !q.bot), t2 = Math.random() < .5 && hs.length ? hs[Math.random() * hs.length | 0] : null, [x, y] = t2 ? [t2.x + rnd(-80, 80), t2.y + rnd(-80, 80)] : spawnPt(Z * .95); mz.push({ x: x | 0, y: y | 0, t: now + 1300 }); }
      for (let i = mz.length - 1; i >= 0; i--) { const o = mz[i]; if (now < o.t) continue; mz.splice(i, 1);
        for (const p of players.values()) if (now >= p.ds && now >= p.sh && Math.hypot(p.x - o.x, p.y - o.y) < 110 + rad(p.m) * 0.5) { p.m *= 0.75; send(p.ws, { t: 'lh' }); }
        for (const q of players.values()) send(q.ws, { t: 'bm', x: o.x, y: o.y }); }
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
      if (TM && a.team === b.team) continue;   // свои не едят своих
      if (Math.hypot(a.x - b.x, a.y - b.y) > Math.max(rad(a.m), rad(b.m)) * 0.9) continue;
      if (IT) {   // заражение: касание заражённого превращает здорового (щит защищает), никого не едят
        if (a.team !== b.team) { const h = a.team === 1 ? a : b, f = h === a ? b : a; if (now >= h.sh) { h.team = 2; f.k++; send(h.ws, { t: 'inf', me: 1 }); send(f.ws, { t: 'inf', me: 0 }); } }
        continue;
      }
      const pa = a.m * (now < a.ds ? 1.4 : 1), pb = b.m * (now < b.ds ? 1.4 : 1);
      if (pa > pb * 1.2) { if (now >= b.sh) kill(b, a); } else if (pb > pa * 1.2) { if (now >= a.sh) kill(a, b); }   // щит не даёт съесть
    }
    if (IT) {   // первый заражённый через 3 секунды; все заражены — раунд окончен
      let nh = 0, ni = 0; for (const p of players.values()) p.team === 1 ? nh++ : ni++;
      if (!ni && players.size >= 2 && now - t0 > 3000) { const l = [...players.values()], hs = l.filter(q => !q.bot), pool = hs.length ? hs : l, c = pool[Math.random() * pool.length | 0]; c.team = 2; send(c.ws, { t: 'inf', me: 1 }); }
      else if (!nh && ni && now - t0 > 3000) endRound(false);
    }
    if (boss) tickBoss(now, dt, arr.filter(p => players.has(p.id)));
    refill();
    if ((++tn & 1) === 0) snap(now);   // снапшот ровно по тику симуляции: 20 Гц, метка времени = момент расчёта
  }
  function snap(now = Date.now()) {
    const tl = Math.max(0, RT - (now - t0) / 1000) | 0, Z = zoneR(now) | 0;
    const all = [...players.values()].sort((a, b) => b.m - a.m);
    const lb = all.slice(0, 5).map(p => [p.id, p.h, p.m | 0, p.n]);
    const bb = boss ? [boss.x | 0, boss.y | 0, boss.r, +Math.max(0, boss.hp / boss.max).toFixed(3), now < boss.wu ? 1 : 0, now < boss.ds ? 1 : 0, now - boss.sa < 600 ? 1 : 0, boss.dead ? now - boss.dead : -1, boss.ph, boss.bk, boss.lk, +boss.la.toFixed(3)] : undefined;
    const bo = boss && boss.ph === 2 ? boss.bombs.map(b => [b.x | 0, b.y | 0, b.t - now]) : mut === 2 && mz.length ? mz.map(o => [o.x, o.y, o.t - now]) : undefined;
    let tt; if (TM) { tt = [0, 0]; for (const q of all) tt[q.team - 1] += q.m | 0; }
    else if (IT) { tt = [0, 0]; for (const q of all) tt[q.team === 1 ? 0 : 1]++; }   // здоровые : заражённые
    for (const p of all) { if (p.bot || !p.ws || p.ws.readyState !== 1 || p.ws.bufferedAmount > 24000) continue; // очередь больше ~5 снапшотов: пропускаем, чтобы задержка не росла
      const ps = [], fs = [], sk = {}, need = new Set(lb.map(r => r[0]));
      for (const q of all) if (Math.abs(q.x - p.x) < 1300 && Math.abs(q.y - p.y) < 1300) {   // радиус больше экрана: объекты не «выскакивают» на краю
        ps.push([q.id, +q.x.toFixed(1), +q.y.toFixed(1), +q.m.toFixed(1), q.h, now < q.ds ? 1 : 0, q.n, (now < q.sh ? 1 : 0) | (now < q.hs ? 2 : 0) | (now < q.mg ? 4 : 0), now < q.ee ? q.em : 0, q.cs, p.ws.mf && q.uid && p.ws.mf.has(q.uid) ? 1 : 0, q.team]); need.add(q.id); }
      const wf = p.ws.nf || tn % 10 === 0; p.ws.nf = false;   // еда реже (4 Гц): она почти неподвижна, а трафик падает почти вдвое
      if (wf) for (const f of food) if (Math.abs(f.x - p.x) < 1100 && Math.abs(f.y - p.y) < 1100) fs.push([f.x, f.y, f.v]);
      const pw = pu.filter(u => Math.abs(u.x - p.x) < 1100 && Math.abs(u.y - p.y) < 1100).map(u => [u.x, u.y, u.k]);
      for (const id of need) { const q = players.get(id); if (q && q.sk && !p.ws.known.has(id)) { sk[id] = q.sk; p.ws.known.add(id); } }
      send(p.ws, { t: 's', id: p.id, p: ps, f: wf ? fs : undefined, tt, mu: mut, lb, sk, b: bb, bo, pw, ts: now, z: Z, tl, cd: Math.max(0, p.cd - now), k: p.k, rk: all.indexOf(p) + 1 });
    }
  }
  const api = { players, tick, snap, hum, mode: B ? 'b' : TM ? 't' : IT ? 'i' : 'f', code: code || '',
    join(ws, name, sk, cs, tm) { ws.known = new Set(); ws.room = api; ws.mini = false; ws.nf = true; ws.p = mk(name, ws, 0, sk, cs, tm); mark(ws.uid); send(ws, { t: 'w', R: R0, g: mode, rc: code || '', tm: ws.p.team }); } };
  return api;
}
const rooms = { f: Room('ffa'), b: Room('boss'), t: Room('team'), i: Room('tag') };
// приватные комнаты друзей: код из 4 символов, исчезают через 30 секунд после ухода последнего игрока
const AL = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', priv = new Map();
const totalHum = () => rooms.f.hum() + rooms.b.hum() + rooms.t.hum() + rooms.i.hum() + [...priv.values()].reduce((n, r) => n + r.hum(), 0);
function makePrivate(g) {
  if (priv.size >= 60) return null; let c; do { c = Array.from({ length: 4 }, () => AL[Math.random() * AL.length | 0]).join(''); } while (priv.has(c));
  const r = Room(g === 'b' ? 'boss' : g === 't' ? 'team' : g === 'i' ? 'tag' : 'ffa', c); r.timer = setInterval(safe(r.tick), 1000 / TICK); r.empty = 0; priv.set(c, r); return r;
}
setInterval(() => { for (const [c, r] of priv) { r.empty = r.hum() ? 0 : r.empty + 10; if (r.empty >= 30) { clearInterval(r.timer); priv.delete(c); } } }, 10000);

wss.on('connection', ws => {
  if (wss.clients.size > MAXS) return ws.close();
  let c = 0; const iv = setInterval(() => c = 0, 1000);
  ws.p = null; ws.room = null; ws.known = new Set(); ws.isAlive = true; ws.on('pong', () => ws.isAlive = true);
  ws.on('error', () => {});
  ws.on('message', d => {
    if (++c > 150) return ws.terminate();                // анти-флуд
    let m; try { m = JSON.parse(d); } catch { return; }
    if (!m || typeof m !== 'object') return;
    if (m.t === 'j' && !ws.p) {
      const name = String(m.n || '').replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 12);
      if (totalHum() >= MAXP) return send(ws, { t: 'full' });
      if (ws.uid) { const u = known.get(ws.uid); if (u && name) u.n = name; }
      let room;
      if (typeof m.rc === 'string' && m.rc) { room = m.rc === 'NEW' ? makePrivate(m.g) : priv.get(m.rc.toUpperCase().slice(0, 4)); if (!room) return send(ws, { t: 'norm' }); }
      else room = m.g === 'b' ? rooms.b : m.g === 't' ? rooms.t : m.g === 'i' ? rooms.i : rooms.f;
      room.join(ws, name, okSkin(m.s), okCs(m.c), m.tm | 0);
    } else if (m.t === 'i' && ws.p) { if (Number.isFinite(m.a)) ws.p.a = m.a; if (m.d) ws.p.want = 1; }
    else if (m.t === 'e' && ws.p) { const n = m.e | 0, p = ws.p, now = Date.now(); if (n >= 1 && n <= 4 && now >= p.et) { p.em = n; p.ee = now + 2000; p.et = now + 1200; } }   // эмоции
    else if (m.t === 'pg' && typeof m.c === 'number') send(ws, { t: 'pn', c: m.c });   // пинг
    else if (m.t === 'ch' && ws.p && ws.room && ws.room.code) {   // чат только в приватных комнатах друзей
      const p = ws.p, now = Date.now(); if (now < (p.ct || 0)) return; p.ct = now + 800;
      const s = String(m.s || '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 60);
      if (s) for (const q of ws.room.players.values()) send(q.ws, { t: 'cm', id: p.id, n: p.n, s });
    }
    else if (m.t === 'hi' && !ws.uid) {   // знакомство: ID + секрет, списки друзей
      const id = m.id; if (typeof id !== 'string' || !ID_RE.test(id) || typeof m.k !== 'string' || m.k.length < 16 || m.k.length > 64) return;
      const h = hsh(m.k), c = claims.get(id);
      if (c && c !== h) return send(ws, { t: 'idbad' });   // этот ID уже занят другим секретом
      if (!c) { if (claims.size > 200000) return; claims.set(id, h); dirty = true; }
      let u = known.get(id); if (!u) { u = { n: '', fr: new Set(), out: new Set(), ws: null }; known.set(id, u); }
      if (u.ws && u.ws !== ws) { send(u.ws, { t: 'dup' }); try { u.ws.close(); } catch {} }
      u.ws = ws; ws.uid = id; ws.mf = new Set(); u.n = nm(m.n) || u.n || 'P';
      setLists(u, id, m.f, m.o);
    } else if (m.t === 'fl' && ws.uid) { const u = known.get(ws.uid); if (u && u.ws === ws) setLists(u, ws.uid, m.f, m.o); }
    else if (m.t === 'dc' && ws.uid && typeof m.id === 'string' && ID_RE.test(m.id)) {   // отклонить заявку
      reqs.delete(m.id + '>' + ws.uid); const a = live(m.id); if (a) send(a.ws, { t: 'fd', id: ws.uid }); inbox(ws.uid); dirty = true; }
    else if (m.t === 'l') {   // выйти из матча (например, в мини-игру)
      if (ws.p && ws.room) { ws.room.players.delete(ws.p.id); ws.p = null; } ws.mini = m.m === 'm'; mark(ws.uid); }
  });
  ws.on('close', () => { clearInterval(iv); if (ws.p && ws.room) ws.room.players.delete(ws.p.id);
    if (ws.uid) { const u = known.get(ws.uid); if (u && u.ws === ws) { u.ws = null; mark(ws.uid); } } });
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
srv.listen(PORT, () => console.log('Neon Pulse v12 on :' + PORT));
