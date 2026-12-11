(() => {
const $ = id => document.getElementById(id), cv = $('c'), g = cv.getContext('2d');
let W, H, dpr;
const rs = () => { dpr = Math.min(devicePixelRatio || 1, 2); W = cv.width = innerWidth * dpr; H = cv.height = innerHeight * dpr; };
addEventListener('resize', rs); rs();

// ---------- Звук (Web Audio, без файлов) ----------
let AC, OUT, MUS, TG, MG, SFX, mus, muted = localStorage.pmu === '1', track = localStorage.ptn || '', mvol = localStorage.pmv ? +localStorage.pmv : .7, svol = localStorage.psv ? +localStorage.psv : .8;
const ac = () => {
  if (!AC) { AC = new (window.AudioContext || window.webkitAudioContext)(); OUT = AC.createGain(); OUT.gain.value = muted ? 0 : 1; OUT.connect(AC.destination); MG = AC.createGain(); MG.gain.value = mvol * mvol; MG.connect(OUT); SFX = AC.createGain(); SFX.gain.value = svol * svol; SFX.connect(OUT); MUS = AC.createGain(); MUS.gain.value = .5; MUS.connect(MG); startMusic();
    TG = AC.createGain(); TG.gain.value = .7; TG.connect(MG); mus = new Audio(); mus.loop = pmode === 'o'; mus.onended = () => { if (pmode === 's' && track) nextTrack(); }; mus.onerror = () => { $('mus').textContent = '⚠'; }; AC.createMediaElementSource(mus).connect(TG); setTrack(track); }
  if (AC.state === 'suspended') AC.resume();
};
document.addEventListener('visibilitychange', () => { if (!AC) return; if (document.hidden) { AC.suspend(); mus.pause(); } else { AC.resume(); if (track) mus.play().catch(() => {}); } });
$('mute').textContent = muted ? '🔇' : '🔊';
$('mute').onclick = () => { ac(); muted = !muted; localStorage.pmu = muted ? '1' : '0'; OUT.gain.value = muted ? 0 : 1; $('mute').textContent = muted ? '🔇' : '🔊'; };
// ---------- Выбор музыки: 🎹 синтвейв или любые треки из public/m (список приходит с сервера) ----------
let TRACKS = [], pmode = localStorage.pmm || 's', bag = [];   // s — по кругу вперемешку без повторов, o — один трек в цикле
function nextTrack() { if (!TRACKS.length) return; if (!bag.length) bag = TRACKS.filter(t => t !== track).sort(() => Math.random() - .5); setTrack(bag.pop()); }
$('pm').textContent = pmode === 's' ? '🔀' : '🔂';
$('pm').onclick = () => { pmode = pmode === 's' ? 'o' : 's'; localStorage.pmm = pmode; if (mus) mus.loop = pmode === 'o'; $('pm').textContent = pmode === 's' ? '🔀' : '🔂'; };
function setTrack(name, temp) { track = name; if (!temp) localStorage.ptn = name; $('mus').textContent = '🎵'; if (mus) { if (name) { mus.src = 'm/' + encodeURIComponent(name); mus.play().catch(() => {}); } else mus.pause(); } document.querySelectorAll('#ml button').forEach(b => b.classList.toggle('on', b.dataset.f === name)); }
function buildTracks() { const L = $('ml'); L.textContent = ''; for (const f of [''].concat(TRACKS)) { const b = document.createElement('button'); b.dataset.f = f; b.textContent = f ? f.replace(/\.[^.]+$/, '').replace(/_/g, ' ') : '🎹 Synth'; b.onclick = () => { ac(); bag = []; mini.prevTrack = null; setTrack(f); $('mp').classList.add('hide'); }; L.append(b); } setTrack(track); }
fetch('tracks').then(r => r.json()).then(t => { TRACKS = t; buildTracks(); }).catch(buildTracks);
$('mus').onclick = () => { ac(); $('mp').classList.toggle('hide'); };
// ползунки громкости: музыка и эффекты/голос босса отдельно
const vol = (id, get, set) => { const el = $(id); el.value = get() * 100; el.oninput = () => { ac(); set(el.value / 100); }; };
vol('vm', () => mvol, v => { mvol = v; localStorage.pmv = v; if (MG) MG.gain.value = v * v; });
vol('vs', () => svol, v => { svol = v; localStorage.psv = v; if (SFX) SFX.gain.value = v * v; });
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
  if (bph) { if (s % 2 === 0) kick(t); if (s % 4 === 2) note(55 * k * 1.414, t, .1, 'sawtooth', .05); }   // ярость босса
  if (s % 2 === 0) note(55 * k * (B && s % 8 === 4 ? 1.06 : 1), t, .22, B ? 'sawtooth' : 'square', .07);
  note(SCALE[ARP[s % 8]] * k * (B ? .5 : 1), t, .13, B ? 'square' : 'triangle', B ? .035 : .06);
  if (s === 0 && (i / 16 | 0) % 2 === 0) for (const m of [1, 1.2, 1.5]) note(110 * k * m, t, 3.2, 'sine', .03);
}
function startMusic() {
  noiseBuf = AC.createBuffer(1, AC.sampleRate * .1, AC.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  mnext = AC.currentTime + .1;
  setInterval(() => { if (track || AC.state !== 'running') { mnext = Math.max(mnext, AC.currentTime); return; } while (mnext < AC.currentTime + .25) { sched(mstep++, mnext); mnext += 60 / (mode === 'b' ? (bph ? 168 : 132) : 110) / 4; } }, 60);
}
function beep(f, d, type = 'sine', v = .08, sl = 0) {
  if (!AC) return; const o = AC.createOscillator(), a = AC.createGain(), t = AC.currentTime;
  o.type = type; o.frequency.setValueAtTime(f, t);
  if (sl) o.frequency.exponentialRampToValueAtTime(Math.max(30, f + sl), t + d);
  a.gain.setValueAtTime(v, t); a.gain.exponentialRampToValueAtTime(.001, t + d);
  o.connect(a); a.connect(SFX); o.start(t); o.stop(t + d);
}
const sfx = { roar: () => { beep(110, .9, 'sawtooth', .12, -70); beep(70, 1, 'square', .1, -30); }, warn: () => { beep(900, .12, 'square', .05); setTimeout(() => beep(900, .12, 'square', .05), 160); },
  laser: () => beep(1000, .5, 'sawtooth', .07, -800), boom: () => beep(120, .4, 'sine', .15, -90), zap: () => beep(600, .25, 'square', .08, -500), eat: () => beep(500 + Math.random() * 300, .08, 'sine', .04), dash: () => beep(300, .25, 'sawtooth', .05, 600),
  kill: () => { beep(200, .3, 'square', .08, 400); beep(600, .2, 'sine', .08, 300); }, die: () => beep(300, .7, 'sawtooth', .1, -250) };

// Реплики босса (нарезаны из загруженного mp4), громкость зависит от расстояния
const bsnd = []; let bossLoaded = 0;
async function loadBoss() { if (bossLoaded || !AC) return; bossLoaded = 1; for (const k of ['d1', 'd2', 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]) { try { const r = await fetch('a/' + (typeof k === 'number' ? 's' + k : k) + '.mp3'); bsnd[k] = await AC.decodeAudioData(await r.arrayBuffer()); } catch {} } }
// Смерть босса: два звука подряд (из ваших файлов), музыка на это время приглушается
function deathSnd() {
  if (!AC) return;
  for (const n of [MUS, TG]) n.gain.setTargetAtTime(.1, AC.currentTime, .1);
  setTimeout(() => { MUS.gain.setTargetAtTime(.5, AC.currentTime, .5); TG.gain.setTargetAtTime(.7, AC.currentTime, .5); }, 13000);
  for (const [k, t] of [['d1', 0], ['d2', 6]]) setTimeout(() => { if (muted) return; const b = bsnd[k]; if (b) { const s = AC.createBufferSource(); s.buffer = b; s.connect(SFX); s.start(); } else { const a = new Audio('a/' + k + '.mp3'); a.play().catch(() => {}); } }, t * 1000);
}
function bossSay(i, d) { if (!AC || muted) return; const b = bsnd[i];
  if (!b) { try { const a = new Audio('a/s' + i + '.mp3'); a.volume = Math.max(.12, Math.min(1, 1.1 - d / 1500)); a.play().catch(() => {}); } catch {} return; } const s = AC.createBufferSource(), v = AC.createGain(); s.buffer = b; v.gain.value = Math.max(.12, Math.min(1, 1.1 - d / 1500)); s.connect(v); v.connect(SFX); s.start(); }

// ---------- Сеть ----------
let mode = ['b', 'm', 't', 'i'].includes(localStorage.pm) ? localStorage.pm : 'f', bossI = null;
const skins = {}, BIM = [1, 2, 3].map(i => { const im = new Image(); im.src = 'a/p' + i + '.jpg'; return im; }); let skin = localStorage.ps || '';
let ws, myId = -1, snaps = [], food = [], R0 = 1800, zone = 1800, alive = false, shake = 0, parts = [], lastM = 20, last = {}, bph = false, lastLk = 0, bombs = [], bombsT = 0, rings = [], txts = [], off = null, jit = 0, pws = [], leaderId = -1;
const EMO = ['👋', '😂', '😡', '🔥'], PUI = ['🛡', '⚡', '🧲', '💎'], PUC = ['#4df', '#ff0', '#f6c', '#6f8'];
const SOC = new Set(['pr', 'rq', 'fa', 'fd', 'uf', 'idbad', 'dup', 'full', 'pn', 'cm', 'norm', 'inf']);
function connect(cb) {
  ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host);
  ws.onopen = () => { hello(); if (cb) cb(); };
  ws.onclose = () => { alive = false; snaps = []; if (!mini.on) show('menu'); if (!noRec) setTimeout(() => { if (!ws || ws.readyState > 1) connect(); }, 3000); };
  ws.onmessage = e => {
    let m; try { m = JSON.parse(e.data); } catch { return; }
    if (m.t === 'w') { R0 = m.R; alive = true; snaps = []; bossI = null; off = null; jit = 0; ph = []; dashWins = []; predSnap = null; corr = [0, 0]; pushAng(performance.now(), ang); sendInput(true);
      mode = m.g === 'boss' ? 'b' : m.g === 'team' ? 't' : m.g === 'tag' ? 'i' : 'f'; curRoom = m.rc || ''; myTeam = m.tm || 0; bubbles.clear(); if (mode === 'b') $('bv').play().catch(() => {});
      $('bb').classList.toggle('hide', m.g !== 'boss'); $('tb').classList.toggle('hide', m.g !== 'team' && m.g !== 'tag'); $('tb').classList.toggle('inf', m.g === 'tag'); $('tb').firstElementChild.textContent = m.g === 'tag' ? '🙂' : '🔴'; $('tb').children[2].textContent = m.g === 'tag' ? '🦠' : '🔵'; curMu = 0; $('mui').textContent = ''; $('rcode').classList.toggle('hide', !curRoom); $('rcode').textContent = '🏠 ' + curRoom; $('chatbtn').classList.toggle('hide', !curRoom); $('chatrow').classList.add('hide'); }
    else if (m.t === 'b') { const d = Math.hypot(m.x - cx, m.y - cy); bossSay(m.s, d); if (d < 900) shake = Math.max(shake, 7); }
    else if (m.t === 's') onSnap(m);
    else if (SOC.has(m.t)) onSocial(m);
    else if (m.t === 'bd') { if (alive) qadd('boss'); sess += earn(30); toast('🪙 +30'); deathSnd(); shake = 40; burst(m.x, m.y, 90, 0); burst(m.x, m.y, 60, 0); const f = $('flash'); f.style.transition = 'none'; f.style.opacity = fxLow ? .15 : .9; requestAnimationFrame(() => { f.style.transition = 'opacity 1.2s'; f.style.opacity = 0; });
      $('banner').textContent = '🎉'; $('banner').style.color = '#fff'; $('banner').classList.remove('hide'); setTimeout(() => $('banner').classList.add('hide'), 8000); }
    else if (m.t === 'pu') { qadd('pu'); beep(700, .12, 'sine', .08, 500); setTimeout(() => beep(1000, .12, 'sine', .08, 300), 90); rings.push({ x: cx, y: cy, l: 1, R: 140 }); }
    else if (m.t === 'k') { if (!m.v) { sess += earn(3); qadd('kill'); } sfx.kill(); shake = 14; burst(m.x, m.y, 30, 60);
      if (m.c > 1) { const cb = $('combo'); cb.textContent = '⚔×' + m.c; cb.classList.remove('pop'); void cb.offsetWidth; cb.classList.add('pop'); for (let i = 0; i < Math.min(m.c, 4); i++) setTimeout(() => beep(500 + i * 150 + m.c * 30, .1, 'square', .06), i * 70); }
      if (m.v) txts.push({ x: m.x + (Math.random() - .5) * 80, y: m.y - 90, s: '−' + m.v, l: 1 }); }
    else if (m.t === 'ph') { sfx.roar(); shake = 38; rings.push({ x: m.x, y: m.y, l: 1, R: 650 }); burst(m.x, m.y, 70, 0);
      const f = $('flash'); f.style.background = '#f24'; f.style.transition = 'none'; f.style.opacity = fxLow ? .15 : .8; requestAnimationFrame(() => { f.style.transition = 'opacity 1s'; f.style.opacity = 0; setTimeout(() => f.style.background = '#fff', 1100); });
      $('banner').textContent = '😈'; $('banner').style.color = '#f24'; $('banner').classList.remove('hide'); setTimeout(() => $('banner').classList.add('hide'), 2000); }
    else if (m.t === 'bm') { sfx.boom(); rings.push({ x: m.x, y: m.y, l: 1, R: 130 }); burst(m.x, m.y, 18, 20); if (Math.hypot(m.x - cx, m.y - cy) < 500) shake = Math.max(shake, 9); }
    else if (m.t === 'lh') { sfx.zap(); shake = 14; }
    else if (m.t === 'd') { alive = false; sfx.die(); shake = 25; burst(m.x, m.y, 40, 0); const mm = last.m | 0, best = +localStorage.pbest || 0; sess += earn(mm / 8 + last.k * 2 + (last.rk === 1 ? 20 : last.rk <= 3 ? 8 : 0) + (m.dm || 0) / 20); if (mm > best) localStorage.pbest = mm; $('ds').textContent = `⚖ ${mm}   ⚔ ${last.k}   🏆 ${last.rk}   🏅 ${Math.max(mm, best)}${mm > best ? ' ✨' : ''}   +${sess} 🪙`; sess = 0; setTimeout(() => show('dead'), 700); }
    else if (m.t === 'r') { if (alive) sess += earn(12 + (m.win ? (mode === 'i' ? 25 : 20) : 0)); if (m.win) qadd('win'); if (alive) qadd('round'); $('banner').textContent = m.b ? '💀' : '👑'; $('banner').style.color = `hsl(${m.w},90%,60%)`; $('banner').classList.remove('hide'); setTimeout(() => $('banner').classList.add('hide'), 3000); }
  };
}
function onSnap(m) {
  const pm = new Map(m.p.map(p => [p[0], p])); myId = m.id;
  { const o = performance.now() - m.ts; off = off === null || o < off ? o : off + .05; jit = jit * .9 + (o - off) * .1; }   // сдвиг часов: берём «самый быстрый» пакет
  snaps.push({ t: m.ts, p: m.p, pm, bs: m.b });
  bph = !!(m.b && m.b[8] === 2); bombs = m.bo || []; bombsT = performance.now();
  if (m.b && m.b[10] !== lastLk) { lastLk = m.b[10]; if (lastLk === 1) sfx.warn(); else if (lastLk === 2) sfx.laser(); } if (!m.b) lastLk = 0;
  $('bb').classList.toggle('rage', bph); $('bb').firstElementChild.textContent = bph ? '😈' : '💀';
  if (m.b) $('bf').style.width = (m.b[3] * 100) + '%'; if (snaps.length > 20) snaps.shift();
  if (m.tt) { const a = m.tt[0], b2 = m.tt[1]; $('tbr').style.width = (a / Math.max(1, a + b2) * 100) + '%'; $('tbt').textContent = a + ' : ' + b2; }
  if (m.mu !== undefined && m.mu !== curMu) { curMu = m.mu; showMut(); }
  if (m.f) food = m.f; zone = m.z; pws = m.pw || []; leaderId = m.lb.length ? m.lb[0][0] : -1;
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
  const k = Math.max(0, Math.min(1.25, (rt - a.t) / ((b.t - a.t) || 1)));
  bossI = a.bs && b.bs ? b.bs.map((v, i) => (i < 2 || i === 11) ? a.bs[i] + (v - a.bs[i]) * k : v) : b.bs;
  return b.p.map(q => { const o = a.pm.get(q[0]); return o ? [q[0], o[1] + (q[1] - o[1]) * k, o[2] + (q[2] - o[2]) * k, o[3] + (q[3] - o[3]) * k, q[4], q[5], q[6], q[7], q[8], q[9], q[10], q[11]] : q; });
}

// ---------- Управление (мышь / тач) ----------
let ang = 0, dashReq = 0, tOrigin = null, lastSend = 0, lastAng = 9, rtt = 80, rtts = [], corr = [0, 0], predSnap = null, ph = [], dashWins = [], pdReady = 0, mePos = null, curRoom = '', myTeam = 0, curMu = 0, fxLow = localStorage.pfx === '1';
const bubbles = new Map();
const pushAng = (t, a) => { if (!ph.length || ph[ph.length - 1][1] !== a) ph.push([t, a]); while (ph.length > 2 && ph[1][0] < t - 4000) ph.shift(); };
// Команды уходят сразу при повороте мыши (а не раз в 33 мс), и тут же применяются у меня локально (предсказание)
function sendInput(force) {
  if (!alive || !ws || ws.readyState !== 1) return;
  const now = performance.now(), a = +(ang + (curMu === 5 ? Math.PI : 0)).toFixed(3);   // 🪞 зеркало: управление наоборот
  if (!force && !dashReq && now - lastSend < (Math.abs(a - lastAng) > .015 ? 16 : 120)) return;
  const d = dashReq; dashReq = 0; lastSend = now; lastAng = a; pushAng(now, a);
  while (dashWins.length && dashWins[0] < now - 3000) dashWins.shift();
  if (d) { sfx.dash(); qadd('dash'); const ls = snaps[snaps.length - 1], s = ls && ls.pm.get(myId); if (now >= pdReady && (!s || s[3] > 14)) { dashWins.push(now); pdReady = now + 1200; } }
  ws.send(JSON.stringify({ t: 'i', a, d }));
}
// Смещение от моих собственных команд за [t0, t1] по истории углов и рывков
function integ(t0, t1, sp) {
  let x = 0, y = 0;
  for (let i = 0; i < ph.length; i++) {
    const a = ph[i][1], s = Math.max(t0, ph[i][0]), e = Math.min(t1, i + 1 < ph.length ? ph[i + 1][0] : t1); if (e <= s) continue;
    let dd = 0; for (const w of dashWins) dd += Math.max(0, Math.min(e, w + 300) - Math.max(s, w));
    const d = (e - s + dd * 1.6) / 1000 * sp; x += Math.cos(a) * d; y += Math.sin(a) * d;
  }
  return [x, y];
}
// Где я «на самом деле»: позиция из снапшота + то, что сервер ещё не успел учесть (мои команды за последний пинг)
function predictWith(ls, now) {
  const s = ls.pm.get(myId); if (!s || off === null || !ph.length) return null;
  const tS = ls.t + off - rtt, sp = 300 * Math.pow(s[3], -.15) * (((s[7] | 0) & 2) ? 1.45 : 1) * (curMu === 3 ? 1.35 : 1) * (mode === 'i' && s[11] === 2 ? 1.12 : 1), [dx, dy] = integ(tS, now, sp);
  let x = s[1] + dx, y = s[2] + dy; const d = Math.hypot(x, y); if (d > R0) { x *= R0 / d; y *= R0 / d; }
  return [x, y];
}
function onPong(m) {
  const r = performance.now() - m.c; rtts.push(r); if (rtts.length > 8) rtts.shift(); rtt = Math.min(...rtts) + 12;
  const med = [...rtts].sort((x, y) => x - y)[rtts.length >> 1] | 0, el = $('png'); el.textContent = '📶 ' + med; el.style.color = med < 80 ? '#6f8' : med < 180 ? '#fd4' : '#f66';
}
const setAng = (x, y, ox, oy) => { if (Math.hypot(x - ox, y - oy) > 8) { ang = Math.atan2(y - oy, x - ox); sendInput(); } };
cv.addEventListener('pointermove', e => { if (e.pointerType === 'touch') { if (tOrigin) setAng(e.clientX, e.clientY, tOrigin[0], tOrigin[1]); } else setAng(e.clientX, e.clientY, innerWidth / 2, innerHeight / 2); });
cv.addEventListener('pointerdown', e => { ac(); if (e.pointerType === 'touch') { tOrigin = [e.clientX, e.clientY]; } else { dashReq = 1; sendInput(); } });
cv.addEventListener('pointerup', () => tOrigin = null);
const emote = n => { if (alive && ws && ws.readyState === 1) ws.send(JSON.stringify({ t: 'e', e: n })); };
document.querySelectorAll('#em button').forEach((b, i) => b.onclick = () => emote(i + 1));
function openChat() { if (!curRoom || !alive) return; $('chatrow').classList.remove('hide'); $('chatin').focus(); }
function sendChat() { const s = $('chatin').value.trim(); if (s) sock({ t: 'ch', s }); $('chatin').value = ''; $('chatrow').classList.add('hide'); $('chatin').blur(); }
$('chatbtn').onclick = openChat; $('chatsend').onclick = sendChat;
$('chatin').addEventListener('keydown', e => { if (e.key === 'Enter') sendChat(); else if (e.key === 'Escape') { $('chatrow').classList.add('hide'); $('chatin').blur(); } });
addEventListener('keydown', e => { if (e.target && e.target.tagName === 'INPUT') return; if (e.code === 'Space') { e.preventDefault(); dashReq = 1; sendInput(); } else if (e.code === 'Enter') openChat(); else if (/^Digit[1-4]$/.test(e.code)) emote(+e.code.slice(5)); });
$('dash').addEventListener('pointerdown', e => { e.stopPropagation(); dashReq = 1; sendInput(); });
setInterval(() => sendInput(), 33);

// ---------- UI ----------
function show(id) { if (id === 'menu') stopMini(); $('menu').classList.add('hide'); $('dead').classList.add('hide'); $('hud').classList.add('hide'); if (id) $(id).classList.remove('hide'); if (!id) $('hud').classList.remove('hide'); }
function play(g, rc, tm) {
  mode = ['b', 'm', 't', 'i'].includes(g) ? g : 'f'; ac(); loadBoss(); localStorage.pn = $('name').value; localStorage.pm = mode; show(null); $('mp').classList.add('hide');
  if (mode === 'm') { sock({ t: 'l', m: 'm' }); alive = false; $('hud').classList.add('hide'); startMini(rc === 'D'); return; }
  stopMini();
  if (mode === 'b') $('bv').play().catch(() => {});
  const go = () => ws.send(JSON.stringify({ t: 'j', n: $('name').value, s: skin || undefined, g: mode, c: cosCode(), rc: rc || undefined, tm: tm || undefined }));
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

$('name').value = localStorage.pn || ''; $('playf').onclick = () => play('f'); $('playt').onclick = () => play('t'); $('playb').onclick = () => play('b'); $('playm').onclick = () => play('m'); $('again').onclick = () => play(mode, mode === 'm' && mini.daily ? 'D' : curRoom); $('back').onclick = () => show('menu');
$('share').onclick = async () => { const url = location.origin + location.pathname; try { if (navigator.share) await navigator.share({ title: 'Neon Pulse', text: mode === 'm' && mini.s ? `⬇ ${mini.s.depth}  💎 ${mini.s.gems}` : `⚖ ${last.m | 0}  ⚔ ${last.k}`, url }); else { await navigator.clipboard.writeText(url); $('share').textContent = '✓'; setTimeout(() => $('share').textContent = '📤', 1500); } } catch {} };
$('name').addEventListener('keydown', e => e.key === 'Enter' && play(mode));

// ---------- Частицы ----------
function burst(x, y, n, h) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, s = 80 + Math.random() * 300; parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, l: 1, h: h || Math.random() * 360 }); } }

// ---------- Мини-игра ⛏ «Копатель»: логика в dig.js, здесь экран, ввод и звук ----------
const mini = { on: false, s: null, pr: 0, cx: 3, parts: [], shake: 0, kl: 0, kr: 0, ptr: 0, msg: 0, msgT: 0, hint: 0, over: 0, prevTrack: null, sk: null, warn: 0 };
const mdir = () => (mini.kr - mini.kl) || mini.ptr;
addEventListener('keydown', e => { if (!mini.on) return; if (e.code === 'ArrowLeft' || e.code === 'KeyA') mini.kl = 1; else if (e.code === 'ArrowRight' || e.code === 'KeyD') mini.kr = 1; });
addEventListener('keyup', e => { if (e.code === 'ArrowLeft' || e.code === 'KeyA') mini.kl = 0; else if (e.code === 'ArrowRight' || e.code === 'KeyD') mini.kr = 0; });
const mptr = e => { if (mini.on) mini.ptr = e.clientX < innerWidth / 2 ? -1 : 1; };
cv.addEventListener('pointerdown', mptr); cv.addEventListener('pointermove', e => { if (mini.ptr) mptr(e); });
addEventListener('pointerup', () => mini.ptr = 0); addEventListener('pointercancel', () => mini.ptr = 0);
function startMini(daily) {
  Object.assign(mini, { on: true, daily: !!daily, s: Dig(daily ? hashS(dayStr(Date.now())) : undefined), pr: 0, cx: 3, parts: [], shake: 0, msgT: 0, hint: 6, over: 0, sk: null });
  $('top').textContent = daily ? '📅' : '';
  if (skin) { mini.sk = new Image(); mini.sk.src = skin; }
  const k = TRACKS.find(t => /копаю/i.test(t)); if (k && track !== k) { mini.prevTrack = track; setTrack(k, true); }   // тематический трек
}
function stopMini() { if (!mini.on) return; mini.on = false; sock({ t: 'l', m: '' }); if (mini.prevTrack !== null) { setTrack(mini.prevTrack, true); mini.prevTrack = null; } }
function mfx(r, c, n, col, sp) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, v = (sp || 3) * (.3 + Math.random()); mini.parts.push({ r: r + .5, c: c + .5, vr: Math.sin(a) * v, vc: Math.cos(a) * v, l: 1, col }); } }
function mEvent(e) {
  const k = e[0];
  if (k === 'hit') { beep(100 + Math.random() * 50, .05, 'square', .035); mfx(e[1], e[2], 2, e[3] === 2 ? '#9ab' : '#a8f', 2); }
  else if (k === 'gem') { beep(900, .1, 'sine', .08, 500); setTimeout(() => beep(1300, .15, 'sine', .07, 300), 70); mfx(e[1], e[2], 14, '#5ef', 5); mini.shake = 3; }
  else if (k === 'air') { beep(450, .3, 'sine', .08, 500); mfx(e[1], e[2], 12, '#9ff', 4); }
  else if (k === 'lava') { beep(90, .45, 'sawtooth', .12, -40); mfx(e[1], e[2], 22, '#f80', 6); mini.shake = 16; }
  else if (k === 'mile') { for (let i = 0; i < 4; i++) setTimeout(() => beep(500 + i * 160, .12, 'square', .06), i * 80); mini.msg = e[1]; mini.msgT = 1.4; mini.shake = 8; }
  else if (k === 'over') { sfx.die(); mini.over = 1; mini.shake = 14; setTimeout(finishMini, 900); }
}
function finishMini() {
  const s = mini.s; if (!mini.on) return;
  const best = +localStorage.dbest || 0, sc = s.score(); if (sc > best) localStorage.dbest = sc;
  const ec = earn(Math.floor(s.depth / 4) + s.gems * 2); qadd('dig', s.depth); qadd('gem', s.gems); $('ds').textContent = `⬇ ${s.depth}   💎 ${s.gems}   ⭐ ${sc}   🏅 ${Math.max(sc, best)}${sc > best ? ' ✨' : ''}   +${ec} 🪙`;
  show('dead');
  fetch('score', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ n: $('name').value, d: s.depth, g: s.gems, s: +s.t.toFixed(1), dl: mini.daily ? dayStr(Date.now()) : undefined }) })
    .then(r => r.json()).then(t => { const L = $('top'); L.textContent = ''; t.forEach(([n, d, gm], i) => { const row = document.createElement('div'); row.textContent = `${['🥇', '🥈', '🥉', '4', '5'][i]}  ${n}  ⭐ ${d * 10 + gm * 25}`; L.append(row); }); }).catch(() => {});
}
function drawMini(dt, now) {
  const s = mini.s, C = s.C, cs = Math.floor(Math.min(W / C, 72 * dpr)), x0 = (W - C * cs) / 2;
  s.update(dt, mini.over ? 0 : mdir());
  for (const e of s.ev.splice(0)) mEvent(e);
  mini.pr += (s.r - mini.pr) * Math.min(1, dt * 18); mini.cx += (s.c - mini.cx) * Math.min(1, dt * 20);
  mini.shake *= Math.pow(.001, dt); mini.hint -= dt; mini.msgT -= dt;
  const oy = H * .36 - mini.pr * cs, px = x0 + (mini.cx + .5) * cs, py = oy + (mini.pr + .5) * cs;
  if (s.ox < 25 && !s.over) { mini.warn -= dt; if (mini.warn <= 0) { mini.warn = .55; beep(320, .08, 'square', .04); } }
  g.fillStyle = '#07070f'; g.fillRect(0, 0, W, H);
  g.save(); g.translate((Math.random() - .5) * mini.shake * dpr * (fxLow ? .25 : 1), (Math.random() - .5) * mini.shake * dpr * (fxLow ? .25 : 1));
  if (oy > 0) { const gr = g.createLinearGradient(0, 0, 0, oy); gr.addColorStop(0, '#16163a'); gr.addColorStop(1, '#3a2060'); g.fillStyle = gr; g.fillRect(0, 0, W, oy); }   // небо над поверхностью
  const r0 = Math.max(0, Math.floor(-oy / cs) - 1), r1 = Math.ceil((H - oy) / cs) + 1;
  for (let r = r0; r <= r1; r++) { const row = s.row(r), y = oy + r * cs;
    for (let c = 0; c < C; c++) { const x = x0 + c * cs, ty = row.t[c];
      if (ty === 0) { g.fillStyle = (r + c) % 2 ? '#0d0d1a' : '#0a0a15'; g.fillRect(x, y, cs, cs); continue; }
      const gap = Math.max(1, cs * .04), hue = (265 + r * 1.3) % 360, mx = x + cs / 2, my = y + cs / 2;
      g.fillStyle = ty === 2 ? '#39465f' : ty === 5 ? `rgb(220,${70 + Math.sin(now / 200 + c) * 30 | 0},20)` : `hsl(${hue},38%,${(r + c) % 2 ? 22 : 20}%)`;
      g.fillRect(x + gap, y + gap, cs - 2 * gap, cs - 2 * gap);
      g.fillStyle = 'rgba(255,255,255,.07)'; g.fillRect(x + gap, y + gap, cs - 2 * gap, cs * .12);
      if (ty === 2 && row.h[c] < 3) { g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = 2 * dpr; g.beginPath();
        for (let i = 0; i < 3 - row.h[c]; i++) { g.moveTo(x + cs * (.2 + i * .25), y + gap); g.lineTo(x + cs * (.35 + i * .2), my); g.lineTo(x + cs * (.25 + i * .25), y + cs - gap); } g.stroke(); }
      else if (ty === 3) { const q = cs * .27; g.fillStyle = (r * 7 + c) % 2 ? '#5ef' : '#f6d'; g.shadowColor = g.fillStyle; g.shadowBlur = 10 * dpr; g.beginPath(); g.moveTo(mx, my - q); g.lineTo(mx + q, my); g.lineTo(mx, my + q); g.lineTo(mx - q, my); g.closePath(); g.fill(); g.shadowBlur = 0; }
      else if (ty === 4) { g.fillStyle = 'rgba(120,255,255,.25)'; g.strokeStyle = '#6ff'; g.lineWidth = 3 * dpr; g.beginPath(); g.arc(mx, my, cs * .26 + Math.sin(now / 200 + c) * cs * .02, 0, 6.283); g.fill(); g.stroke(); g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.arc(mx - cs * .08, my - cs * .09, cs * .05, 0, 6.283); g.fill(); }
      if (s.tgt && s.tgt.r === r && s.tgt.c === c) { g.fillStyle = `rgba(255,255,255,${.28 * Math.min(1, s.prog / .22)})`; g.fillRect(x + gap, y + gap, cs - 2 * gap, cs - 2 * gap); }
    } }
  for (let i = mini.parts.length - 1; i >= 0; i--) { const p = mini.parts[i]; p.r += p.vr * dt; p.c += p.vc * dt; p.vr += 9 * dt; p.l -= dt * 1.8; if (p.l <= 0) { mini.parts.splice(i, 1); continue; }
    g.globalAlpha = p.l; g.fillStyle = p.col; g.fillRect(x0 + p.c * cs - 2, oy + p.r * cs - 2, 4 * dpr, 4 * dpr); } g.globalAlpha = 1;
  // шахтёр с буром
  const rr = cs * .36, dx = s.tgt ? s.tgt.c - s.c : 0, dy = s.tgt ? s.tgt.r - s.r : 1, jit = s.tgt ? Math.sin(now / 25) * cs * .03 : 0;
  g.save(); g.translate(px + jit, py);
  g.fillStyle = '#aab'; g.beginPath(); g.moveTo(dx * cs * .62, dy * cs * .62); g.lineTo(-dy * cs * .16 + dx * cs * .3, dx * cs * .16 + dy * cs * .3); g.lineTo(dy * cs * .16 + dx * cs * .3, -dx * cs * .16 + dy * cs * .3); g.closePath(); g.fill();
  if (mini.sk && mini.sk.complete && mini.sk.naturalWidth) { g.save(); g.beginPath(); g.arc(0, 0, rr, 0, 6.283); g.clip(); g.drawImage(mini.sk, -rr, -rr, rr * 2, rr * 2); g.restore(); }
  else { g.fillStyle = '#fb3'; g.beginPath(); g.arc(0, 0, rr, 0, 6.283); g.fill(); }
  g.strokeStyle = '#fff'; g.lineWidth = 3 * dpr; g.beginPath(); g.arc(0, 0, rr, 0, 6.283); g.stroke();
  drawCos(g, 0, 0, rr, cosCode(), now);
  g.fillStyle = '#ff6'; g.beginPath(); g.arc(0, -rr * 1.05, cs * .07, 0, 6.283); g.fill();   // шахтёрская лампа
  g.restore();
  // темнота: чем глубже, тем уже круг света
  const lr = cs * (5.2 - Math.min(2.2, s.r / 90)), dk = Math.min(.93, .3 + s.r / 220), dg = g.createRadialGradient(px, py, cs * 1.1, px, py, lr);
  dg.addColorStop(0, 'rgba(4,4,10,0)'); dg.addColorStop(1, `rgba(4,4,10,${dk})`); g.fillStyle = dg; g.fillRect(-30, -30, W + 60, H + 60);
  g.restore();
  // HUD: кислород, глубина, самоцветы
  const bx = 124 * dpr, bw = W - bx - 16 * dpr, by = 16 * dpr, bh = 12 * dpr;
  g.fillStyle = 'rgba(255,255,255,.16)'; g.fillRect(bx, by, bw, bh);
  g.fillStyle = s.ox < 25 ? (Math.sin(now / 90) > 0 ? '#f33' : '#f99') : '#4ef'; g.fillRect(bx, by, bw * s.ox / 100, bh);
  g.strokeStyle = '#4ef'; g.lineWidth = 2 * dpr; g.beginPath(); g.arc(bx - 14 * dpr, by + bh / 2, 7 * dpr, 0, 6.283); g.stroke();
  const tx = (t, x, y) => { g.lineJoin = 'round'; g.lineWidth = 5 * dpr; g.strokeStyle = 'rgba(0,0,0,.7)'; g.strokeText(t, x, y); g.fillText(t, x, y); };   // обводка, чтобы цифры читались на любом фоне
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = `bold ${30 * dpr}px system-ui`; tx('⬇ ' + s.depth, W / 2, by + 52 * dpr);
  g.textAlign = 'right'; g.font = `bold ${22 * dpr}px system-ui`; tx('💎 ' + s.gems, W - 14 * dpr, by + 50 * dpr);
  if (mini.msgT > 0) { g.globalAlpha = Math.min(1, mini.msgT); g.textAlign = 'center'; g.font = `bold ${64 * dpr}px system-ui`; g.fillStyle = '#ff0'; g.fillText('⬇ ' + mini.msg, W / 2, H * .62 - (1.4 - mini.msgT) * 30 * dpr); g.globalAlpha = 1; }
  if (mini.hint > 0 && !s.over) { g.globalAlpha = Math.min(.5, mini.hint); g.font = `${48 * dpr}px system-ui`; g.fillStyle = '#fff'; g.textAlign = 'left'; g.fillText('◀', 18 * dpr, H * .6); g.textAlign = 'right'; g.fillText('▶', W - 18 * dpr, H * .6); g.globalAlpha = 1; }
}

// ---------- Профиль: уникальный ID, друзья, монеты и магазин ----------
const sock = o => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); };
const AL = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', IDR = /^NP-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/;
const rid = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => AL[b % AL.length]).join('');
const jget = (k, d) => { try { return JSON.parse(localStorage[k]) || d; } catch { return d; } };
let uid = localStorage.puid, usec = localStorage.psec;
if (!IDR.test(uid || '') || !usec) { uid = 'NP-' + rid(6); usec = rid(24); localStorage.puid = uid; localStorage.psec = usec; }
let fr = jget('pfr', []), out = jget('pout', []), fnames = jget('pfn', {}), pres = new Map(), inb = [], noRec = false, toastT = 0, sess = 0;
let coins = +localStorage.pc || 0, owned = jget('pw', []), eq = jget('pe', { t: 0, h: 0, a: 0 }), tab = 't', pvOn = false, pvp = [], pvImg = null;
const hello = () => sock({ t: 'hi', id: uid, k: usec, n: $('name').value || localStorage.pn || '', f: fr, o: out });
const saveSoc = () => { localStorage.pfr = JSON.stringify(fr); localStorage.pout = JSON.stringify(out); localStorage.pfn = JSON.stringify(fnames); sock({ t: 'fl', f: fr, o: out }); };
function toast(t) { const el = $('toast'); el.textContent = t; el.classList.remove('hide'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.add('hide'), 3500); }
function onSocial(m) {
  if (m.t === 'pr') {
    pres = new Map(m.l.map(r => [r[0], r])); let ch = 0;
    for (const [id, n, , , ok] of m.l) {
      if (n && fnames[id] !== n) { fnames[id] = n; ch = 1; }
      if (ok && out.includes(id)) { out = out.filter(x => x !== id); if (!fr.includes(id)) fr.push(id); ch = 1; toast('🤝 ' + (fnames[id] || id)); }   // заявку приняли
    }
    if (ch) saveSoc(); renderFr();
  } else if (m.t === 'rq') { const nw = m.l.filter(x => !inb.some(y => y[0] === x[0])); inb = m.l; if (nw.length) toast('🔔 ' + (nw[0][1] || nw[0][0])); renderFr(); }
  else if (m.t === 'fa') toast('🤝 ' + (m.n || m.id));
  else if (m.t === 'fd') { out = out.filter(x => x !== m.id); saveSoc(); renderFr(); }
  else if (m.t === 'uf') { fr = fr.filter(x => x !== m.id); out = out.filter(x => x !== m.id); saveSoc(); renderFr(); }
  else if (m.t === 'idbad') { uid = 'NP-' + rid(6); usec = rid(24); localStorage.puid = uid; localStorage.psec = usec; hello(); renderFr(); }
  else if (m.t === 'dup') { noRec = true; toast('⚠ 2×'); }
  else if (m.t === 'full') { show('menu'); beep(150, .3, 'square', .08); }
  else if (m.t === 'pn') onPong(m);
  else if (m.t === 'inf') { if (m.me) { toast('🦠'); beep(200, .35, 'sawtooth', .1, -120); shake = Math.max(shake, 12); } else { sess += earn(3); qadd('inf'); beep(700, .1, 'square', .06, 300); } }
  else if (m.t === 'cm') { bubbles.set(m.id, { s: m.s, t: performance.now() + 4500 }); }
  else if (m.t === 'norm') { curRoom = ''; show('menu'); toast('🏠 ✖'); }
}
function renderFr() {
  $('myid').textContent = uid; $('badge').textContent = inb.length; $('badge').classList.toggle('hide', !inb.length);
  const L = $('frl'); L.textContent = '';
  const sp = t => { const s = document.createElement('span'); s.textContent = t; return s; };
  const btn = (t, f) => { const b = document.createElement('button'); b.textContent = t; b.onclick = f; return b; };
  const row = (cls, ...els) => { const d = document.createElement('div'); d.className = 'fr ' + cls; d.append(...els); L.append(d); };
  for (const [id, n] of inb) row('rq', sp('🔔'), sp(n || id), btn('✔', () => { if (!fr.includes(id)) fr.push(id); out = out.filter(x => x !== id); inb = inb.filter(x => x[0] !== id); saveSoc(); renderFr(); }), btn('✖', () => { sock({ t: 'dc', id }); inb = inb.filter(x => x[0] !== id); renderFr(); }));
  const on = id => { const p = pres.get(id); return p && p[2] ? 1 : 0; };
  for (const id of [...fr].sort((a, b) => on(b) - on(a))) {
    const p = pres.get(id), md = p ? p[3] : '';
    row(on(id) ? 'on' : '', sp(on(id) ? '🟢' : p && p[4] ? '⚪' : '⏳'), sp(fnames[id] || id), sp(on(id) ? ({ f: '👥', b: '👹', m: '⛏', t: '🔴🔵', i: '🦠' }[md] || '') : ''),
      on(id) && (md === 'f' || md === 'b' || md === 't' || md === 'i') ? btn('▶', () => { closePanels(); play(md, p && p[5] || ''); }) : sp(''),
      btn('✖', () => { fr = fr.filter(x => x !== id); saveSoc(); renderFr(); }));
  }
  for (const id of out) row('wait', sp('⏳'), sp(id), sp(''), sp(''), btn('✖', () => { out = out.filter(x => x !== id); saveSoc(); renderFr(); }));
}
function addFriend() {
  let id = $('addid').value.toUpperCase().replace(/[\s_]/g, ''); if (/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/.test(id)) id = 'NP-' + id;
  if (!IDR.test(id) || id === uid || fr.includes(id) || out.includes(id)) { $('addid').classList.add('no'); setTimeout(() => $('addid').classList.remove('no'), 400); beep(150, .15, 'square', .06); return; }
  out.push(id); $('addid').value = ''; $('addbtn').classList.remove('pulse'); saveSoc(); renderFr(); toast('⏳ ' + id);
}
function handleAddParam() {
  const a = (new URLSearchParams(location.search).get('add') || '').toUpperCase();
  if (IDR.test(a) && a !== uid) { openFr(); $('addid').value = a; $('addbtn').classList.add('pulse'); }   // ссылка-приглашение
  const rc = (new URLSearchParams(location.search).get('room') || '').toUpperCase();
  if (/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}$/.test(rc)) { openRm(); $('rcin').value = rc; $('rcgo').classList.add('pulse'); }   // ссылка-приглашение в комнату
  if (location.search) history.replaceState(null, '', location.pathname);
}
const SHOP = {
  t: [[1, '✨', 60], [2, '🔥', 120], [3, '🌈', 200], [4, '❄️', 150], [5, '💖', 250], [6, '⚡', 300]],
  h: [[1, '🎩', 80], [2, '🎓', 80], [3, '🧢', 100], [4, '👒', 120], [5, '🎀', 100], [6, '🎧', 160], [7, '😎', 200], [8, '🥽', 250]],
  a: [[1, '🟡', 150], [2, '🌈', 300], [3, '⚡', 250], [4, '🟣', 200]],
};
const TABS = { t: '✨', h: '🎩', a: '🔮' }, HATS = [null, ['🎩', 0], ['🎓', 0], ['🧢', 0], ['👒', 0], ['🎀', 0], ['🎧', 0], ['😎', 1], ['🥽', 1]];
const cosCode = () => eq.t * 100 + eq.h * 10 + eq.a;
const saveShop = () => { localStorage.pc = coins; localStorage.pw = JSON.stringify(owned); localStorage.pe = JSON.stringify(eq); $('coins').textContent = '🪙 ' + coins; };
function earn(n) { n = Math.max(0, Math.round(n)); if (n) { coins += n; saveShop(); } return n; }
const dayStr = t => new Date(t).toISOString().slice(0, 10), canGift = () => localStorage.pday !== dayStr(Date.now());
function claimGift() {
  if (!canGift()) return; const st = localStorage.pday === dayStr(Date.now() - 864e5) ? Math.min(7, (+localStorage.pstr || 0) + 1) : 1, n = 20 + st * 5;
  localStorage.pday = dayStr(Date.now()); localStorage.pstr = st; earn(n); toast('🎁 +' + n + ' 🪙'); beep(700, .12, 'sine', .08, 500); renderShop();
}
function renderShop() {
  saveShop(); $('scoins').textContent = '🪙 ' + coins; $('gift').classList.toggle('hide', !canGift()); $('bgift').classList.toggle('hide', !canGift());
  const T = $('stabs'); T.textContent = '';
  for (const k in TABS) { const b = document.createElement('button'); b.textContent = TABS[k]; b.className = k === tab ? 'on' : ''; b.onclick = () => { tab = k; renderShop(); }; T.append(b); }
  const G = $('sgrid'); G.textContent = '';
  for (const [id, ic, pr] of SHOP[tab]) {
    const key = tab + id, has = owned.includes(key), on = eq[tab] === id, b = document.createElement('button'), i = document.createElement('span'), p = document.createElement('span');
    b.className = 'it' + (on ? ' on' : '') + (has ? ' own' : ''); i.className = 'ic'; i.textContent = ic; p.textContent = on ? '✓' : has ? '' : '🪙 ' + pr; b.append(i, p);
    b.onclick = () => {
      if (has) eq[tab] = on ? 0 : id;
      else if (coins >= pr) { coins -= pr; owned.push(key); eq[tab] = id; beep(900, .12, 'sine', .08, 500); }
      else { b.classList.add('no'); setTimeout(() => b.classList.remove('no'), 400); beep(150, .15, 'square', .06); return; }
      renderShop();
    };
    G.append(b);
  }
}
function closePanels() { $('frp').classList.add('hide'); $('shp').classList.add('hide'); $('rmp').classList.add('hide'); $('qp').classList.add('hide'); pvOn = false; }
// --- комнаты друзей: код из 4 символов, режим на выбор, команда на выбор ---
let rg = 'f', rt = 0;
function openRm() { closePanels(); $('rmp').classList.remove('hide'); }
document.querySelectorAll('#rmodes button').forEach(b => b.onclick = () => { rg = b.dataset.g; document.querySelectorAll('#rmodes button').forEach(x => x.classList.toggle('on', x === b)); });
document.querySelectorAll('#tpick button').forEach(b => b.onclick = () => { rt = +b.dataset.t; document.querySelectorAll('#tpick button').forEach(x => x.classList.toggle('on', x === b)); });
$('brm').onclick = openRm;
$('rmcreate').onclick = () => { closePanels(); play(rg, 'NEW', rt); };
$('rcgo').onclick = () => { const c = $('rcin').value.toUpperCase().replace(/\s/g, ''); if (!/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}$/.test(c)) { $('rcin').classList.add('no'); setTimeout(() => $('rcin').classList.remove('no'), 400); beep(150, .15, 'square', .06); return; } closePanels(); play('f', c, rt); };
$('rcode').onclick = async () => { const url = location.origin + location.pathname + '?room=' + curRoom; try { if (navigator.share) await navigator.share({ title: 'Neon Pulse', text: '🏠 ' + curRoom, url }); else { await navigator.clipboard.writeText(url); toast('🔗 ✓'); } } catch {} };
function openFr() { closePanels(); $('frp').classList.remove('hide'); renderFr(); }
function openShop() { closePanels(); $('shp').classList.remove('hide'); renderShop(); pvOn = true; requestAnimationFrame(pvLoop); }
document.querySelectorAll('[data-close]').forEach(b => b.onclick = closePanels);
$('bfr').onclick = openFr; $('bshop').onclick = openShop; $('gift').onclick = $('bgift').onclick = claimGift; $('addbtn').onclick = addFriend;
$('addid').addEventListener('keydown', e => { if (e.key === 'Enter') addFriend(); });
$('cpid').onclick = async () => { try { await navigator.clipboard.writeText(uid); toast('📋 ' + uid); } catch { toast(uid); } };
$('shid').onclick = async () => { const url = location.origin + location.pathname + '?add=' + uid; try { if (navigator.share) await navigator.share({ title: 'Neon Pulse', text: '🤝 ' + uid, url }); else { await navigator.clipboard.writeText(url); toast('🔗 ✓'); } } catch {} };
// --- косметика: след, аксессуар, аура (рисуется у всех игроков и в превью магазина) ---
function trailP(tr, x, y, r, now, h) {
  const o = { x: x + (Math.random() - .5) * r, y: y + (Math.random() - .5) * r, vx: (Math.random() - .5) * 30, vy: (Math.random() - .5) * 30, l: .9, h };
  if (tr === 2) { o.h = 20 + Math.random() * 30; o.vy = -60 - Math.random() * 60; }
  else if (tr === 3) o.h = (now / 4) % 360;
  else if (tr === 4) { o.e = '❄'; o.vy = 25; o.l = 1.2; }
  else if (tr === 5) { o.e = '💖'; o.vy = -45; }
  else if (tr === 6) { o.h = 55; o.vx *= 4; o.vy *= 4; o.s = 3; }
  return o;
}
function drawPart(c, p) {
  if (p.e) { c.globalAlpha = Math.min(1, p.l); c.font = '15px system-ui'; c.textAlign = 'center'; c.fillStyle = '#fff'; c.fillText(p.e, p.x, p.y); c.globalAlpha = 1; }
  else { c.fillStyle = `hsla(${p.h},100%,60%,${p.l})`; c.beginPath(); c.arc(p.x, p.y, (p.s || 4) * p.l, 0, 6.283); c.fill(); }
}
function drawCos(c, x, y, r, cs, now) {
  const au = cs % 10, ht = (cs / 10 | 0) % 10;
  if (au) {
    c.lineWidth = 4;
    if (au === 1) { c.strokeStyle = `hsl(45,100%,${55 + 12 * Math.sin(now / 150)}%)`; c.beginPath(); c.arc(x, y, r + 8, 0, 6.283); c.stroke(); }
    else if (au === 2) { c.strokeStyle = `hsl(${now / 4 % 360},100%,60%)`; c.beginPath(); c.arc(x, y, r + 8, 0, 6.283); c.stroke(); c.strokeStyle = `hsl(${(now / 4 + 120) % 360},100%,60%)`; c.beginPath(); c.arc(x, y, r + 13, 0, 6.283); c.stroke(); }
    else if (au === 3) { c.strokeStyle = '#8ff'; c.lineWidth = 2; c.beginPath(); for (let i = 0; i <= 24; i++) { const a = i / 24 * 6.283, rr = r + 8 + (Math.random() - .5) * 8; c[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * rr, y + Math.sin(a) * rr); } c.closePath(); c.stroke(); }
    else if (au === 4) { c.shadowColor = '#a0f'; c.shadowBlur = 18 + 8 * Math.sin(now / 200); c.strokeStyle = '#70c'; c.beginPath(); c.arc(x, y, r + 8, 0, 6.283); c.stroke(); c.shadowBlur = 0; }
  }
  const H = HATS[ht]; if (H) { c.font = `${Math.max(14, r * 1.15) | 0}px system-ui`; c.textAlign = 'center'; c.fillStyle = '#fff'; c.fillText(H[0], x, H[1] ? y + r * .42 : y - r * .55); }
}
function pvLoop(t) {   // живое превью в магазине
  if (!pvOn) return; requestAnimationFrame(pvLoop);
  const c = $('pv').getContext('2d'), x = 60, y = 62, r = 26; c.clearRect(0, 0, 120, 120);
  if (eq.t && Math.random() < .5) pvp.push(trailP(eq.t, x, y + 10, r, t, 200));
  for (let i = pvp.length - 1; i >= 0; i--) { const p = pvp[i]; p.x += p.vx * .016; p.y += (p.vy + 40) * .016; p.l -= .025; if (p.l <= 0) { pvp.splice(i, 1); continue; } drawPart(c, p); }
  if (skin && (!pvImg || pvImg.src !== skin)) { pvImg = new Image(); pvImg.src = skin; }
  if (skin && pvImg && pvImg.complete && pvImg.naturalWidth) { c.save(); c.beginPath(); c.arc(x, y, r, 0, 6.283); c.clip(); c.drawImage(pvImg, x - r, y - r, r * 2, r * 2); c.restore(); }
  else { c.fillStyle = 'hsl(200,90%,55%)'; c.beginPath(); c.arc(x, y, r, 0, 6.283); c.fill(); }
  drawCos(c, x, y, r, cosCode(), t);
}

// ---------- Задания дня, мутаторы раунда, режим эффектов ----------
const rng = a => () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const hashS = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const QP = [['kill', '⚔', 3, 30], ['pu', '🎁', 4, 25], ['round', '🏁', 2, 30], ['boss', '👹', 1, 50], ['win', '🏆', 1, 35], ['dash', '⚡', 12, 20], ['dig', '⛏', 80, 30], ['gem', '💎', 12, 25], ['inf', '🦠', 3, 30]];
function quests() {   // три задания на день, одинаковые у всех (зависят только от даты)
  const d = dayStr(Date.now()); let q = jget('pq', null);
  if (!q || q.d !== d) { const r = rng(hashS(d)), idx = []; while (idx.length < 3) { const i = r() * QP.length | 0; if (!idx.includes(i)) idx.push(i); } q = { d, l: idx.map(i => QP[i][0]), p: {}, c: {} }; localStorage.pq = JSON.stringify(q); }
  return q;
}
function qadd(id, n = 1) {
  const q = quests(); if (!q.l.includes(id)) return; const df = QP.find(x => x[0] === id), was = q.p[id] || 0;
  q.p[id] = Math.min(df[2], was + n); localStorage.pq = JSON.stringify(q); if (was < df[2] && q.p[id] >= df[2]) toast('📋 ✓ ' + df[1]); renderQ();
}
function renderQ() {
  const q = quests(), L = $('ql'); L.textContent = ''; let ready = 0;
  for (const id of q.l) {
    const df = QP.find(x => x[0] === id), p = q.p[id] || 0, done = p >= df[2], got = q.c[id];
    const row = document.createElement('div'), ic = document.createElement('span'), bar = document.createElement('div'), fill = document.createElement('b'), num = document.createElement('span'), btn = document.createElement('button');
    row.className = 'q' + (got ? ' got' : ''); ic.textContent = df[1]; fill.style.width = (p / df[2] * 100) + '%'; bar.append(fill); num.textContent = p + '/' + df[2];
    btn.textContent = got ? '✓' : '🪙 ' + df[3]; btn.disabled = !done || !!got; if (done && !got) ready++;
    btn.onclick = () => { q.c[id] = 1; localStorage.pq = JSON.stringify(q); earn(df[3]); beep(900, .12, 'sine', .08, 500); toast('🪙 +' + df[3]); renderQ(); };
    row.append(ic, bar, num, btn); L.append(row);
  }
  $('qbadge').classList.toggle('hide', !ready);
}
function openQ() { closePanels(); $('qp').classList.remove('hide'); renderQ(); }
$('bq').onclick = openQ;
const MUI = ['', '🌑', '☄️', '⚡', '🍀', '🪞'];
function showMut() {
  $('mui').textContent = MUI[curMu] || ''; if (!curMu || !alive) return;
  const el = $('mut'); el.textContent = MUI[curMu]; el.classList.remove('hide', 'pop'); void el.offsetWidth; el.classList.add('pop'); setTimeout(() => el.classList.add('hide'), 2600);
}
const fxBtn = () => { $('fxb').textContent = fxLow ? '🌗' : '✨'; };
$('fxb').onclick = () => { fxLow = !fxLow; localStorage.pfx = fxLow ? '1' : '0'; fxBtn(); };
fxBtn();
$('playi').onclick = () => play('i'); $('playd').onclick = () => play('m', 'D');

// Лицо босса: видео (фаза 1) или одна из картинок с глитчем (фаза 2)
function face(bx, by, R, ph, bk) {
  g.save(); g.beginPath(); g.arc(bx, by, R, 0, 6.283); g.clip();
  if (ph === 2) { const im = BIM[bk]; if (im && im.complete && im.naturalWidth) { const j = Math.random() < .12 ? 16 : 3, ox = (Math.random() - .5) * j, oy = (Math.random() - .5) * j;
      g.drawImage(im, bx - R + ox, by - R + oy, R * 2, R * 2);
      if (Math.random() < .12) { const sy = Math.random(); g.drawImage(im, 0, sy * im.naturalHeight, im.naturalWidth, 24, bx - R + 30, by - R + sy * R * 2, R * 2, 18); }
      g.fillStyle = 'rgba(255,0,40,.2)'; g.fillRect(bx - R, by - R, R * 2, R * 2); } }
  else { const v = $('bv'); if (v.readyState >= 2) g.drawImage(v, bx - R, by - R, R * 2, R * 2); }
  g.restore();
}

// ---------- Рендер ----------
let cx = 0, cy = 0, cz = 1, prev = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.05, (now - prev) / 1000); prev = now;
  if (mini.on) { drawMini(dt, now); return; }
  g.fillStyle = '#07070f'; g.fillRect(0, 0, W, H);
  const ps = interp(off === null ? 0 : now - off - Math.min(300, 85 + jit * 2.5)).slice();
  let me = ps.find(p => p[0] === myId); mePos = null;
  const ls = snaps[snaps.length - 1];
  if (me && ls && alive) {   // предсказание: мой кружок идёт по моим командам сразу, сервер лишь поправляет
    if (ls !== predSnap) {   // пришёл новый снапшот: поправку растворяем плавно, без рывка
      const o = predSnap ? predictWith(predSnap, now) : null, n = predictWith(ls, now);
      if (o && n) { const jx = n[0] - o[0], jy = n[1] - o[1]; if (Math.hypot(jx, jy) > 160) corr = [0, 0]; else { corr[0] -= jx; corr[1] -= jy; } } else corr = [0, 0];
      predSnap = ls;
    }
    const raw = predictWith(ls, now);
    if (raw) { const kk = Math.exp(-dt / .12); corr[0] *= kk; corr[1] *= kk; mePos = [raw[0] + corr[0], raw[1] + corr[1]]; const i = ps.indexOf(me); me = me.slice(); me[1] = mePos[0]; me[2] = mePos[1]; ps[i] = me; }
  }
  const fb = bossI && bossI[7] >= 0 && bossI[7] < 4500 ? bossI : null;   // во время смерти босса камера уезжает к нему
  if (me || fb) { const tx = fb ? fb[0] : me[1], ty = fb ? fb[1] : me[2], tz = Math.max(fb ? .5 : 1 / (1 + Math.sqrt(me[3]) * .03), Math.max(innerWidth, innerHeight) / 2200),   // экран не шире зоны, которую шлёт сервер
      kk = Math.min(1, dt * (fb ? 4 : 30));   // камера держится за предсказанным кружком почти жёстко
    cx += (tx - cx) * kk; cy += (ty - cy) * kk; cz += (tz - cz) * Math.min(1, dt * 3); }
  const z = Math.max(.3, cz) * dpr;
  shake *= Math.pow(.001, dt);
  g.save(); g.translate(W / 2 + (Math.random() - .5) * shake * dpr * (fxLow ? .25 : 1), H / 2 + (Math.random() - .5) * shake * dpr * (fxLow ? .25 : 1)); g.scale(z, z); g.translate(-cx, -cy);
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
  const er = mePos && me ? 4 * Math.sqrt(me[3]) + 3 + (((me[7] | 0) & 4) ? 160 : 0) : 0;   // съеденную мной еду прячем сразу, не дожидаясь сервера
  for (const f of food) { if (er && Math.abs(f[0] - mePos[0]) < er && Math.abs(f[1] - mePos[1]) < er && Math.hypot(f[0] - mePos[0], f[1] - mePos[1]) < er) continue; g.fillStyle = curMu === 4 ? '#fc3' : `hsl(${(f[0] * 7 + f[1] * 3) % 360},100%,60%)`; g.beginPath(); g.arc(f[0], f[1], 3 + f[2] * 1.5, 0, 6.283); g.fill(); }
  g.globalCompositeOperation = 'source-over';
  for (const u of pws) { const bob = Math.sin(now / 250 + u[0]) * 4; g.fillStyle = 'rgba(255,255,255,.12)'; g.beginPath(); g.arc(u[0], u[1], 22, 0, 6.283); g.fill();
    g.strokeStyle = PUC[u[2]]; g.lineWidth = 3; g.beginPath(); g.arc(u[0], u[1], 22 + Math.sin(now / 150) * 2, 0, 6.283); g.stroke(); g.font = '26px system-ui'; g.textAlign = 'center'; g.fillText(PUI[u[2]], u[0], u[1] + 9 + bob); }
  // частицы
  for (let i = parts.length - 1; i >= 0; i--) { const p = parts[i]; p.x += p.vx * dt; p.y += p.vy * dt; p.l -= dt * 1.5; if (p.l <= 0) { parts.splice(i, 1); continue; }
    drawPart(g, p); }
  // бомбы-мишени (фаза 2)
  for (const o of bombs) { const left = Math.max(0, o[2] - (now - bombsT)), p = 1 - Math.min(1, left / 1300);
    g.strokeStyle = `rgba(255,40,60,${.5 + .4 * Math.sin(now / 60)})`; g.lineWidth = 5; g.beginPath(); g.arc(o[0], o[1], 110, 0, 6.283); g.stroke();
    g.fillStyle = `rgba(255,40,60,${.12 + .3 * p})`; g.beginPath(); g.arc(o[0], o[1], 110 * p, 0, 6.283); g.fill(); }
  // босс: видео / картинка в круге, лазеры, анимация смерти
  if (bossI) { const [bx, by, br, , wu, ch, sy, dd, ph, bk, lk, la] = bossI, dying = dd >= 0, pr = dying ? Math.min(1, dd / 3500) : 0;
    if (ph === 2 && lk && !dying) for (let k = 0; k < 3; k++) { const a = la + k * 2.094, ex = bx + Math.cos(a) * 2200, ey = by + Math.sin(a) * 2200;
      if (lk === 1) { g.strokeStyle = `rgba(255,60,80,${.25 + .25 * Math.sin(now / 40)})`; g.lineWidth = 4; g.setLineDash([22, 18]); g.beginPath(); g.moveTo(bx, by); g.lineTo(ex, ey); g.stroke(); g.setLineDash([]); }
      else { g.globalCompositeOperation = 'lighter'; g.shadowColor = '#f24'; g.shadowBlur = 30; g.strokeStyle = '#f24'; g.lineWidth = 30 + Math.sin(now / 30) * 4; g.beginPath(); g.moveTo(bx, by); g.lineTo(ex, ey); g.stroke();
        g.shadowBlur = 0; g.strokeStyle = '#fff'; g.lineWidth = 9; g.beginPath(); g.moveTo(bx, by); g.lineTo(ex, ey); g.stroke(); g.globalCompositeOperation = 'source-over'; } }
    if (dying) { for (let k = 0; k < 3; k++) { const rr = br + ((dd * .5 + k * 140) % 520); g.strokeStyle = `hsla(${(k * 120 + now / 5) % 360},100%,60%,${Math.max(0, 1 - rr / 600)})`; g.lineWidth = 10; g.beginPath(); g.arc(bx, by, rr, 0, 6.283); g.stroke(); }
      if (Math.random() < .8) parts.push({ x: bx + (Math.random() - .5) * 200, y: by + (Math.random() - .5) * 200, vx: (Math.random() - .5) * 500, vy: -Math.random() * 400 - 100, l: 1.2, h: Math.random() * 360 }); }
    if (pr < 1) { const R = br * (sy ? 1 + Math.sin(now / 40) * .06 : 1) * (dying ? (1 - .75 * pr) * (1 + .08 * Math.sin(now / 25)) : 1); g.globalAlpha = 1 - pr * .6;
      if (wu) { g.strokeStyle = `rgba(255,40,60,${.4 + .4 * Math.sin(now / 50)})`; g.lineWidth = 8; g.beginPath(); g.arc(bx, by, R + 40 + (now % 400) / 8, 0, 6.283); g.stroke(); }
      g.shadowColor = ch ? '#fff' : ph === 2 ? '#f0f' : '#f24'; g.shadowBlur = 50; g.fillStyle = '#000'; g.beginPath(); g.arc(bx, by, R, 0, 6.283); g.fill(); g.shadowBlur = 0;
      face(bx, by, R, ph, bk);
      if (sy) { g.font = '44px system-ui'; g.textAlign = 'center'; g.fillText(ph === 2 ? '😈' : '💬', bx + R * .75, by - R * .85); }
      g.strokeStyle = sy ? '#fff' : ph === 2 ? '#f0f' : '#f24'; g.lineWidth = 6; g.beginPath(); g.arc(bx, by, R, 0, 6.283); g.stroke(); g.globalAlpha = 1; } }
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
    const fx = p[7] | 0;
    if (fx & 1) { g.strokeStyle = `rgba(80,220,255,${.5 + .3 * Math.sin(now / 90)})`; g.lineWidth = 5; g.beginPath(); g.arc(p[1], p[2], r + 11, 0, 6.283); g.stroke(); }
    if ((fx & 2) && Math.random() < .7) parts.push({ x: p[1], y: p[2], vx: 0, vy: 0, l: .45, h: 55 });
    if (fx & 4) { g.strokeStyle = 'rgba(255,60,200,.25)'; g.lineWidth = 2; g.beginPath(); g.arc(p[1], p[2], r + 163, 0, 6.283); g.stroke(); }
    const cs = p[9] | 0, hh = HATS[(cs / 10 | 0) % 10], tr = (cs / 100 | 0) % 10;
    if (tr && Math.random() < .5 && parts.length < 600) parts.push(trailP(tr, p[1], p[2], r, now, p[4]));
    if (cs) drawCos(g, p[1], p[2], r, cs, now);
    if (p[10]) { g.font = '16px system-ui'; g.textAlign = 'center'; g.fillText('💚', p[1] - r * .9 - 8, p[2] - r - 8); }   // друг
    if (p[11]) { g.strokeStyle = mode === 'i' ? (p[11] === 1 ? '#8ef' : '#7f3') : p[11] === 1 ? '#f35' : '#38f'; g.lineWidth = 4; g.beginPath(); g.arc(p[1], p[2], r + 3, 0, 6.283); g.stroke();   // команда / заражение
      if (mode === 'i' && p[11] === 2) { g.font = '18px system-ui'; g.textAlign = 'center'; g.fillText('🦠', p[1], p[2] - r - 30); } }
    const bu = bubbles.get(p[0]); if (bu) { if (now > bu.t) bubbles.delete(p[0]); else { g.font = '15px system-ui'; const bw = g.measureText(bu.s).width + 16; g.fillStyle = 'rgba(0,0,0,.7)'; g.fillRect(p[1] - bw / 2, p[2] - r - 62, bw, 24); g.fillStyle = '#fff'; g.textAlign = 'center'; g.fillText(bu.s, p[1], p[2] - r - 45); } }
    if (p[0] === leaderId) { g.font = '26px system-ui'; g.textAlign = 'center'; g.fillText('👑', p[1], p[2] - r - 24 - (hh && !hh[1] ? 22 : 0) + Math.sin(now / 200) * 3); }
    if (p[8]) { g.font = '34px system-ui'; g.textAlign = 'center'; g.fillText(EMO[p[8] - 1], p[1] + r * .8, p[2] - r - 6 + Math.sin(now / 150) * 4); }
    if (p[6]) { g.fillStyle = '#fffc'; g.font = '14px system-ui'; g.textAlign = 'center'; g.fillText(p[6], p[1], p[2] - r - 8 - (hh && !hh[1] ? 14 : 0)); }
  }
  for (let i = rings.length - 1; i >= 0; i--) { const r = rings[i]; r.l -= dt * 1.6; if (r.l <= 0) { rings.splice(i, 1); continue; }
    g.strokeStyle = `rgba(255,${80 + r.l * 120 | 0},60,${r.l})`; g.lineWidth = 8 * r.l + 2; g.beginPath(); g.arc(r.x, r.y, r.R * (1 - r.l), 0, 6.283); g.stroke(); }
  g.font = 'bold 34px system-ui'; g.textAlign = 'center';
  for (let i = txts.length - 1; i >= 0; i--) { const t = txts[i]; t.y -= 70 * dt; t.l -= dt * 1.2; if (t.l <= 0) { txts.splice(i, 1); continue; } g.fillStyle = `rgba(255,230,80,${t.l})`; g.fillText(t.s, t.x, t.y); }
  g.restore();
  if (bossI && me) { const sx = W / 2 + (bossI[0] - cx) * z, sy = H / 2 + (bossI[1] - cy) * z, e = 40 * dpr;
    if (sx < 0 || sy < 0 || sx > W || sy > H) { const a = Math.atan2(sy - H / 2, sx - W / 2);
      g.save(); g.translate(Math.max(e, Math.min(W - e, sx)), Math.max(e, Math.min(H - e, sy))); g.rotate(a); g.fillStyle = '#f24'; g.shadowColor = '#f24'; g.shadowBlur = 15;
      g.beginPath(); g.moveTo(16 * dpr, 0); g.lineTo(-12 * dpr, -11 * dpr); g.lineTo(-12 * dpr, 11 * dpr); g.fill(); g.restore(); } }
  if (curMu === 1 && me && alive) { const sx = W / 2 + (me[1] - cx) * z, sy = H / 2 + (me[2] - cy) * z, dg = g.createRadialGradient(sx, sy, 90 * dpr, sx, sy, 300 * dpr);   // 🌑 тьма: видно только рядом
    dg.addColorStop(0, 'rgba(3,3,8,0)'); dg.addColorStop(1, `rgba(3,3,8,${fxLow ? .8 : .95})`); g.fillStyle = dg; g.fillRect(0, 0, W, H); }
  if (alive) { const mr = 46 * dpr, mx = 14 * dpr + mr, my = 62 * dpr + mr, sc = mr / R0;   // мини-карта: арена, зона, игроки, босс
    g.fillStyle = 'rgba(0,0,0,.45)'; g.beginPath(); g.arc(mx, my, mr, 0, 6.283); g.fill(); g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = dpr; g.stroke();
    g.strokeStyle = 'rgba(255,60,90,.9)'; g.beginPath(); g.arc(mx, my, zone * sc, 0, 6.283); g.stroke();
    for (const p of ps) { g.fillStyle = p[0] === myId ? '#fff' : `hsl(${p[4]},90%,60%)`; g.beginPath(); g.arc(mx + p[1] * sc, my + p[2] * sc, (p[0] === myId ? 3.2 : 2) * dpr, 0, 6.283); g.fill(); }
    if (bossI) { g.fillStyle = '#f24'; g.beginPath(); g.arc(mx + bossI[0] * sc, my + bossI[1] * sc, 4.5 * dpr, 0, 6.283); g.fill(); } }
  if (bph) { const gr = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .35, W / 2, H / 2, Math.max(W, H) * .75); gr.addColorStop(0, 'rgba(255,0,40,0)'); gr.addColorStop(1, `rgba(255,0,40,${(.28 + .12 * Math.sin(now / 200)) * (fxLow ? .4 : 1)})`); g.fillStyle = gr; g.fillRect(0, 0, W, H); }   // красная виньетка ярости
}
connect(); renderFr(); renderShop(); renderQ(); handleAddParam(); setInterval(() => sock({ t: 'pg', c: performance.now() }), 1500);
requestAnimationFrame(frame);
})();
