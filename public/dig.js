// «Копатель»: чистая логика мини-игры (без DOM), поэтому её можно тестировать отдельно.
(function (root) {
  const C = 7;
  // детерминированный генератор: с одним зерном шахта у всех одинаковая («шахта дня»)
  function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  // типы клеток: 0 пусто · 1 земля · 2 камень (3 удара) · 3 самоцвет · 4 баллон кислорода · 5 лава
  function gen(r, seed) {
    const rnd = seed ? mulberry32(seed ^ Math.imul(r + 1, 2654435761)) : Math.random, t = [], h = [], d = Math.min(1, r / 160);
    for (let c = 0; c < C; c++) {
      let v = 0;
      if (r > 0) {
        v = 1;
        if (r > 2) { const x = rnd(), lv = .02 + .09 * d, st = .08 + .3 * d, gm = .07, ox = .03;
          v = x < lv ? 5 : x < lv + st ? 2 : x < lv + st + gm ? 3 : x < lv + st + gm + ox ? 4 : 1; }
      }
      t.push(v); h.push(v === 2 ? 3 : 1);
    }
    if (r > 2 && r % 11 === 0) { const c = rnd() * C | 0; t[c] = 4; h[c] = 1; }   // баллон гарантирован раз в 11 рядов
    return { t, h };
  }
  function Dig(seed) {
    const s = { C, rows: new Map(), r: 0, c: 3, ox: 100, depth: 0, gems: 0, t: 0, over: false, prog: 0, tgt: null, fall: 0, mv: 0, ev: [] };
    s.row = r => { let o = s.rows.get(r); if (!o) { o = gen(r, seed); s.rows.set(r, o); s.rows.delete(r - 40); } return o; };
    s.score = () => s.depth * 10 + s.gems * 25;
    const step = () => {
      s.depth = Math.max(s.depth, s.r); s.ev.push(['step']);
      if (s.r % 25 === 0 && s.r) { s.ox = Math.min(100, s.ox + 15); s.ev.push(['mile', s.r]); }
    };
    // dir: -1 влево, 1 вправо, 0 — копаем вниз
    s.update = (dt, dir) => {
      if (s.over) return;
      s.t += dt; s.ox -= (3.2 + s.r * .02) * dt;
      if (s.ox <= 0) { s.ox = 0; s.over = true; s.ev.push(['over']); return; }
      s.mv -= dt;
      if (s.row(s.r + 1).t[s.c] === 0) {                       // под ногами пусто — падаем
        s.fall += dt; if (s.fall >= .07) { s.fall = 0; s.r++; s.tgt = null; s.prog = 0; step(); } return;
      }
      s.fall = 0;
      let tr = s.r + 1, tc = s.c;
      if (dir) { const nc = s.c + dir; if (nc >= 0 && nc < C) { tr = s.r; tc = nc; } }   // у стены копаем вниз
      if (tr === s.r && s.row(tr).t[tc] === 0) { if (s.mv <= 0) { s.c = tc; s.mv = .09; s.tgt = null; s.prog = 0; } return; }
      const k = tr * C + tc;
      if (!s.tgt || s.tgt.k !== k) { s.tgt = { k, r: tr, c: tc }; s.prog = 0; }
      const cell = s.row(tr), ty = cell.t[tc]; s.prog += dt;
      if (s.prog < (ty === 5 ? .18 : .22)) return;
      s.prog = 0; cell.h[tc]--; s.ev.push(['hit', tr, tc, ty]);
      if (cell.h[tc] > 0) return;
      cell.t[tc] = 0; s.tgt = null;
      if (ty === 3) { s.gems++; s.ev.push(['gem', tr, tc]); }
      else if (ty === 4) { s.ox = Math.min(100, s.ox + 24); s.ev.push(['air', tr, tc]); }
      else if (ty === 5) { s.ox -= 28; s.ev.push(['lava', tr, tc]); }
      else s.ev.push(['dust', tr, tc, ty]);
    };
    return s;
  }
  root.Dig = Dig; if (typeof module !== 'undefined') module.exports = Dig;
})(typeof window !== 'undefined' ? window : globalThis);
