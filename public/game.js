(() => {
const $ = id => document.getElementById(id), cv = $('c'), g = cv.getContext('2d');
let W, H, dpr;
const rs = () => { dpr = Math.min(devicePixelRatio || 1, 2); W = cv.width = innerWidth * dpr; H = cv.height = innerHeight * dpr; };
addEventListener('resize', rs); rs();

// ---------- Звук (Web Audio, без файлов) ----------
let AC, OUT, MUS, muted = localStorage.pmu === '1';
const ac = () => {
  if (!AC) { AC = new (window.AudioContext || window.webkitAudioContext)(); OUT = AC.createGain(); OUT.gain.value = muted ? 0 : 1; OUT.connect(AC.destination); MUS = AC.createGain(); MUS.gain.value = .5; MUS.connect(OUT); startMusic(); }
  if (AC.state === 'suspended') AC.resume();
};
document.addEventListener('visibilitychange', () => { if (AC) document.hidden ? AC.suspend() : AC.resume(); });
$('mute').textContent = muted ? '🔇' : '🔊';
$('mute').onclick = () => { ac(); muted = !muted; localStorage.pmu = muted ? '1' : '0'; OUT.gain.value = muted ? 0 : 1; $('mute').textContent = muted ? '🔇' : '🔊'; };
// ---------- Фоновая музыка: процедурный синтвейв (секвенсор на Web Audio) ----------
const SCALE = [220, 261.63, 293.66, 329.63, 392, 440, 523.25], ARP = [0, 2, 4, 2, 5, 4, 2, 1], BAR = [0, 0, 5, 3];
let mnext = 0, mstep = 0, noiseBuf;
function note(f, t, d, type, v) { const o = AC.createOscillator(), a = AC.createGain(); o.type = type; o.frequency.value = f; a.gain.setValueAtTime(.0001, t); a.gain.exponentialRampToValueAtTime(v, t + .01); a.gain.exponentialRampToValueAtTime(.0001, t + d); o.connect(a); a.connect(MUS); o.start(t); o.stop(t + d + .02); }
function kick(t) { const o = AC.createOscillator(), a = AC.createGain(); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(40, t + .15); a.gain.setValueAtTime(.5, t); a.gain.exponentialRampToValueAtTime(.001, t + .2); o.connect(a); a.connect(MUS); o.start(t); o.stop(t + .22); }
function hat(t) { const s = AC.createBufferSource(), a = AC.createGain(), h = AC.createBiquadFilter(); s.buffer = noiseBuf; h.type = 'highpass'; h.frequency.value = 7000; a.gain.setValueAtTime(.08, t); a.gain.exponentialRampToValueAtTime(.001, t + .05); s.connect(h); h.connect(a); a.connect(MUS); s.start(t); s.stop(t + .06); }
function sched(i, t) {
  const B = mode === 'b', s = i % 16, bar = BAR[(i / 16 | 0) % 4], k = Math.pow(2, bar / 12);
  if (s % 4 === 0 || (B && s % 8 === 6)) kick(t);
  if (s % 2) hat(t);
  if (s % 2 === 0) note(55 * k * (B && s % 8 === 4 ? 1.06 : 1), t, .22, B ? 'sawtooth' : 'square', .07);
  note(SCALE[ARP[s % 8]] * k * (B ? .5 : 1), t, .13, B ? 'square' : 'triangle', B ? .035 : .06);
  if (s === 0 && (i / 16 | 0) % 2 === 0) for (const m of [1, 1.2, 1.5]) note(110 * k * m, t, 3.2, 'sine', .03);
}
function startMusic() {
  noiseBuf = AC.createBuffer(1, AC.sampleRate * .1, AC.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  mnext = AC.currentTime + .1;
  setInterval(() => { if (AC.state !== 'running') { mnext = Math.max(mnext, AC.currentTime); return; } while (mnext < AC.currentTime + .25) { sched(mstep++, mnext); mnext += 60 / (mode === 'b' ? 132 : 110) / 4; } }, 60);
}
function beep(f, d, type = 'sine', v = .08, sl = 0) {
  if (!AC) return; const o = AC.createOscillator(), a = AC.createGain(), t = AC.currentTime;
  o.type = type; o.frequency.setValueAtTime(f, t);
  if (sl) o.frequency.exponentialRampToValueAtTime(Math.max(30, f + sl), t + d);
  a.gain.setValueAtTime(v, t); a.gain.exponentialRampToValueAtTime(.001, t + d);
  o.connect(a); a.connect(OUT); o.start(t); o.stop(t + d);
}
const sfx = { eat: () => beep(500 + Math.random() * 300, .08, 'sine', .04), dash: () => beep(300, .25, 'sawtooth', .05, 600),
  kill: () => { beep(200, .3, 'square', .08, 400); beep(600, .2, 'sine', .08, 300); }, die: () => beep(300, .7, 'sawtooth', .1, -250) };

// Реплики босса (нарезаны из загруженного mp4), громкость зависит от расстояния
const bsnd = []; let bossLoaded = 0;
async function loadBoss() { if (bossLoaded || !AC) return; bossLoaded = 1; for (let i = 1; i <= 11; i++) { try { const r = await fetch('a/s' + i + '.mp3'); bsnd[i] = await AC.decodeAudioData(await r.arrayBuffer()); } catch {} } }
function bossSay(i, d) { if (!AC || muted) return; const b = bsnd[i];
  if (!b) { try { const a = new Audio('a/s' + i + '.mp3'); a.volume = Math.max(.12, Math.min(1, 1.1 - d / 1500)); a.play().catch(() => {}); } catch {} return; } const s = AC.createBufferSource(), v = AC.createGain(); s.buffer = b; v.gain.value = Math.max(.12, Math.min(1, 1.1 - d / 1500)); s.connect(v); v.connect(OUT); s.start(); }

// ---------- Сеть ----------
let mode = localStorage.pm === 'b' ? 'b' : 'f', bossI = null;
const skins = {}; let skin = localStorage.ps || '';
let ws, myId = -1, snaps = [], food = [], R0 = 1800, zone = 1800, alive = false, shake = 0, parts = [], lastM = 20, last = {};
function connect(cb) {
  ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host);
  ws.onopen = cb;
  ws.onclose = () => { alive = false; snaps = []; show('menu'); };
  ws.onmessage = e => {
    let m; try { m = JSON.parse(e.data); } catch { return; }
    if (m.t === 'w') { R0 = m.R; alive = true; snaps = []; bossI = null; $('bb').classList.toggle('hide', m.g !== 'boss'); }
    else if (m.t === 'b') { const d = Math.hypot(m.x - cx, m.y - cy); bossSay(m.s, d); if (d < 900) shake = Math.max(shake, 7); }
    else if (m.t === 's') onSnap(m);
    else if (m.t === 'k') { sfx.kill(); shake = 14; burst(m.x, m.y, 30, 60); }
    else if (m.t === 'd') { alive = false; sfx.die(); shake = 25; burst(m.x, m.y, 40, 0); $('ds').textContent = `⚖ ${last.m | 0}   ⚔ ${last.k}   🏆 ${last.rk}`; setTimeout(() => show('dead'), 700); }
    else if (m.t === 'r') { $('banner').textContent = m.b ? '💀' : '👑'; $('banner').style.color = `hsl(${m.w},90%,60%)`; $('banner').classList.remove('hide'); setTimeout(() => $('banner').classList.add('hide'), 3000); }
  };
}
function onSnap(m) {
  const pm = new Map(m.p.map(p => [p[0], p])); myId = m.id;
  snaps.push({ t: performance.now(), p: m.p, pm, bs: m.b });
  if (m.b) $('bf').style.width = (m.b[3] * 100) + '%'; if (snaps.length > 20) snaps.shift();
  food = m.f; zone = m.z;
  if (m.sk) for (const id in m.sk) { const im = new Image(); im.src = m.sk[id]; skins[id] = im; }
  const me = pm.get(myId); if (me) { if (me[3] > lastM + .4) sfx.eat(); lastM = me[3]; last = { m: me[3], k: m.k, rk: m.rk }; }
  $('tl').textContent = m.tl; $('mv').textContent = me ? me[3] | 0 : 0; $('kv').textContent = m.k; $('rv').textContent = m.rk;
  $('dash').style.setProperty('--p', 100 - Math.min(100, m.cd / 12));
  const mx = Math.max(1, m.lb[0][2]);
  const L = $('lb'); L.textContent = '';
  for (const r of m.lb) {
    const d = document.createElement('div'), i = document.createElement('i'), n = document.createElement('span'), v = document.createElement('b');
    if (r[0] === myId) d.className = 'me';
    d.style.setProperty('--c', `hsla(${r[1]},90%,55%,.4)`); d.style.setProperty('--w', (r[2] / mx * 100) + '%');
    i.style.background = `hsl(${r[1]},90%,55%)`; const sk = skins[r[0]]; if (sk) i.style.background = `url(${sk.src}) center/cover`;
    n.textContent = r[3]; v.textContent = r[2]; d.append(i, n, v); L.append(d);
  }
}
// Интерполяция: рисуем мир на 100 мс «в прошлом»
function interp(rt) {
  while (snaps.length > 2 && snaps[1].t <= rt) snaps.shift();
  const a = snaps[0], b = snaps[1]; if (!a) { bossI = null; return []; } if (!b) { bossI = a.bs; return a.p; }
  const k = Math.max(0, Math.min(1.2, (rt - a.t) / (b.t - a.t)));
  bossI = a.bs && b.bs ? b.bs.map((v, i) => i < 2 ? a.bs[i] + (v - a.bs[i]) * k : v) : b.bs;
  return b.p.map(q => { const o = a.pm.get(q[0]); return o ? [q[0], o[1] + (q[1] - o[1]) * k, o[2] + (q[2] - o[2]) * k, o[3] + (q[3] - o[3]) * k, q[4], q[5], q[6]] : q; });
}

// ---------- Управление (мышь / тач) ----------
let ang = 0, dashReq = 0, tOrigin = null;
const setAng = (x, y, ox, oy) => { if (Math.hypot(x - ox, y - oy) > 8) ang = Math.atan2(y - oy, x - ox); };
cv.addEventListener('pointermove', e => { if (e.pointerType === 'touch') { if (tOrigin) setAng(e.clientX, e.clientY, tOrigin[0], tOrigin[1]); } else setAng(e.clientX, e.clientY, innerWidth / 2, innerHeight / 2); });
cv.addEventListener('pointerdown', e => { ac(); if (e.pointerType === 'touch') { tOrigin = [e.clientX, e.clientY]; } else dashReq = 1; });
cv.addEventListener('pointerup', () => tOrigin = null);
addEventListener('keydown', e => { if (e.code === 'Space') { e.preventDefault(); dashReq = 1; } });
$('dash').addEventListener('pointerdown', e => { e.stopPropagation(); dashReq = 1; });
setInterval(() => { if (alive && ws.readyState === 1) { ws.send(JSON.stringify({ t: 'i', a: +ang.toFixed(3), d: dashReq })); if (dashReq) sfx.dash(); dashReq = 0; } }, 33);

// ---------- UI ----------
function show(id) { $('menu').classList.add('hide'); $('dead').classList.add('hide'); $('hud').classList.add('hide'); if (id) $(id).classList.remove('hide'); if (!id) $('hud').classList.remove('hide'); }
function play(g) {
  mode = g === 'b' ? 'b' : 'f'; ac(); loadBoss(); localStorage.pn = $('name').value; localStorage.pm = mode; show(null);
  if (mode === 'b') $('bv').play().catch(() => {});
  const go = () => ws.send(JSON.stringify({ t: 'j', n: $('name').value, s: skin || undefined, g: mode }));
  if (ws && ws.readyState === 1) go(); else if (ws && ws.readyState === 0) ws.addEventListener('open', go, { once: true }); else connect(go);
}
// ---------- Свой скин: центр-кроп до 64×64 JPEG (~3 КБ) ----------
const pg = $('prev').getContext('2d');
function drawPrev() { pg.clearRect(0, 0, 64, 64); $('skinx').classList.toggle('hide', !skin); if (!skin) return; const im = new Image(); im.onload = () => { pg.save(); pg.beginPath(); pg.arc(32, 32, 32, 0, 6.283); pg.clip(); pg.drawImage(im, 0, 0, 64, 64); pg.restore(); }; im.src = skin; }
$('file').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; const im = new Image(), u = URL.createObjectURL(f);
  im.onload = () => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), s = Math.min(im.width, im.height);
    x.fillStyle = '#000'; x.fillRect(0, 0, 64, 64); x.drawImage(im, (im.width - s) / 2, (im.height - s) / 2, s, s, 0, 0, 64, 64);
    skin = c.toDataURL('image/jpeg', .7); try { localStorage.ps = skin; } catch {} URL.revokeObjectURL(u); drawPrev(); };
  im.onerror = () => URL.revokeObjectURL(u); im.src = u; };
$('skinx').onclick = () => { skin = ''; localStorage.removeItem('ps'); drawPrev(); };
drawPrev();

$('name').value = localStorage.pn || ''; $('playf').onclick = () => play('f'); $('playb').onclick = () => play('b'); $('again').onclick = () => play(mode); $('back').onclick = () => show('menu');
$('name').addEventListener('keydown', e => e.key === 'Enter' && play(mode));

// ---------- Частицы ----------
function burst(x, y, n, h) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, s = 80 + Math.random() * 300; parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, l: 1, h: h || Math.random() * 360 }); } }

// ---------- Рендер ----------
let cx = 0, cy = 0, cz = 1, prev = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.05, (now - prev) / 1000); prev = now;
  g.fillStyle = '#07070f'; g.fillRect(0, 0, W, H);
  const ps = interp(now - 100), me = ps.find(p => p[0] === myId);
  if (me) { cx += (me[1] - cx) * Math.min(1, dt * 10); cy += (me[2] - cy) * Math.min(1, dt * 10); cz += ((1 / (1 + Math.sqrt(me[3]) * .03)) - cz) * Math.min(1, dt * 3); }
  const z = Math.max(.3, cz) * dpr;
  shake *= Math.pow(.001, dt);
  g.save(); g.translate(W / 2 + (Math.random() - .5) * shake * dpr, H / 2 + (Math.random() - .5) * shake * dpr); g.scale(z, z); g.translate(-cx, -cy);
  // сетка
  const vw = W / z / 2 + 100, vh = H / z / 2 + 100; g.strokeStyle = '#ffffff0d'; g.lineWidth = 1 / z; g.beginPath();
  for (let x = Math.floor((cx - vw) / 100) * 100; x < cx + vw; x += 100) { g.moveTo(x, cy - vh); g.lineTo(x, cy + vh); }
  for (let y = Math.floor((cy - vh) / 100) * 100; y < cy + vh; y += 100) { g.moveTo(cx - vw, y); g.lineTo(cx + vw, y); }
  g.stroke();
  // опасная зона (красная вне круга) + границы
  g.fillStyle = 'rgba(255,30,60,.16)'; g.beginPath(); g.rect(cx - vw - 2000, cy - vh - 2000, vw * 2 + 4000, vh * 2 + 4000); g.arc(0, 0, zone, 0, 6.283, true); g.fill('evenodd');
  g.strokeStyle = '#f36'; g.lineWidth = 4; g.beginPath(); g.arc(0, 0, zone, 0, 6.283); g.stroke();
  g.strokeStyle = '#fff3'; g.beginPath(); g.arc(0, 0, R0, 0, 6.283); g.stroke();
  // еда
  g.globalCompositeOperation = 'lighter';
  for (const f of food) { g.fillStyle = `hsl(${(f[0] * 7 + f[1] * 3) % 360},100%,60%)`; g.beginPath(); g.arc(f[0], f[1], 3 + f[2] * 1.5, 0, 6.283); g.fill(); }
  g.globalCompositeOperation = 'source-over';
  // частицы
  for (let i = parts.length - 1; i >= 0; i--) { const p = parts[i]; p.x += p.vx * dt; p.y += p.vy * dt; p.l -= dt * 1.5; if (p.l <= 0) { parts.splice(i, 1); continue; }
    g.fillStyle = `hsla(${p.h},100%,60%,${p.l})`; g.beginPath(); g.arc(p.x, p.y, 4 * p.l, 0, 6.283); g.fill(); }
  // босс: видео-«гифка» в круге
  if (bossI) { const [bx, by, br, , wu, ch, sy] = bossI, R = br * (sy ? 1 + Math.sin(now / 40) * .06 : 1);
    if (wu) { g.strokeStyle = `rgba(255,40,60,${.4 + .4 * Math.sin(now / 50)})`; g.lineWidth = 8; g.beginPath(); g.arc(bx, by, R + 40 + (now % 400) / 8, 0, 6.283); g.stroke(); }
    g.shadowColor = ch ? '#fff' : '#f24'; g.shadowBlur = 50; g.fillStyle = '#000'; g.beginPath(); g.arc(bx, by, R, 0, 6.283); g.fill(); g.shadowBlur = 0;
    const v = $('bv'); if (v.readyState >= 2) { g.save(); g.beginPath(); g.arc(bx, by, R, 0, 6.283); g.clip(); g.drawImage(v, bx - R, by - R, R * 2, R * 2); g.restore(); }
    if (sy) { g.font = '44px system-ui'; g.textAlign = 'center'; g.fillText('💬', bx + R * .75, by - R * .85); }
    g.strokeStyle = sy ? '#fff' : '#f24'; g.lineWidth = 6; g.beginPath(); g.arc(bx, by, R, 0, 6.283); g.stroke(); }
  // игроки (мелкие сначала)
  ps.sort((a, b) => a[3] - b[3]);
  for (const p of ps) {
    const r = 4 * Math.sqrt(p[3]), c = `hsl(${p[4]},90%,55%)`;
    if (p[5]) { g.fillStyle = `hsla(${p[4]},100%,60%,.25)`; g.beginPath(); g.arc(p[1], p[2], r * 1.5, 0, 6.283); g.fill(); if (Math.random() < .6) parts.push({ x: p[1], y: p[2], vx: 0, vy: 0, l: .5, h: p[4] }); }
    g.shadowColor = c; g.shadowBlur = 25; g.fillStyle = c; g.beginPath(); g.arc(p[1], p[2], r, 0, 6.283); g.fill(); g.shadowBlur = 0;
    const sk = skins[p[0]];
    if (sk && sk.complete && sk.naturalWidth) { g.save(); g.beginPath(); g.arc(p[1], p[2], r, 0, 6.283); g.clip(); g.drawImage(sk, p[1] - r, p[2] - r, r * 2, r * 2); g.restore(); }
    else { g.fillStyle = '#0006'; g.beginPath(); g.arc(p[1], p[2], r * .7, 0, 6.283); g.fill(); }
    if (p[0] === myId) { g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.arc(p[1], p[2], r + 5, 0, 6.283); g.stroke(); }
    if (p[6]) { g.fillStyle = '#fffc'; g.font = '14px system-ui'; g.textAlign = 'center'; g.fillText(p[6], p[1], p[2] - r - 8); }
  }
  g.restore();
  if (bossI && me) { const sx = W / 2 + (bossI[0] - cx) * z, sy = H / 2 + (bossI[1] - cy) * z, e = 40 * dpr;
    if (sx < 0 || sy < 0 || sx > W || sy > H) { const a = Math.atan2(sy - H / 2, sx - W / 2);
      g.save(); g.translate(Math.max(e, Math.min(W - e, sx)), Math.max(e, Math.min(H - e, sy))); g.rotate(a); g.fillStyle = '#f24'; g.shadowColor = '#f24'; g.shadowBlur = 15;
      g.beginPath(); g.moveTo(16 * dpr, 0); g.lineTo(-12 * dpr, -11 * dpr); g.lineTo(-12 * dpr, 11 * dpr); g.fill(); g.restore(); } }
}
requestAnimationFrame(frame);
})();
