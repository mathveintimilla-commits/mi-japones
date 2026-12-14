// Reconocimiento de caracteres y revisión de trazos (datos: KanjiVG)
const Rec = (() => {
  const N = 8; let DB = null; const cache = {};
  function init(data) { DB = data; }
  function template(ch) {
    if (!DB[ch]) return null;
    if (!cache[ch]) {
      const s = DB[ch][0], strokes = [];
      for (let i = 0; i < s.length; i += N * 2) {
        const st = [];
        for (let k = 0; k < N; k++) st.push([s.charCodeAt(i + 2*k) - 93, s.charCodeAt(i + 2*k + 1) - 93]);
        strokes.push(st);
      }
      cache[ch] = { raw: strokes, norm: normalize(strokes), size: extent(strokes) / 109, n: strokes.length };
    }
    return cache[ch];
  }
  function box(strokes) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const s of strokes) for (const [x, y] of s) { x0 = Math.min(x0,x); y0 = Math.min(y0,y); x1 = Math.max(x1,x); y1 = Math.max(y1,y); }
    return [x0, y0, x1, y1];
  }
  function extent(s) { const b = box(s); return Math.max(b[2]-b[0], b[3]-b[1]); }
  function normalize(strokes) {
    const b = box(strokes), m = Math.max(b[2]-b[0], b[3]-b[1], 1), cx = (b[0]+b[2])/2, cy = (b[1]+b[3])/2;
    return strokes.map(s => s.map(([x,y]) => [(x-cx)/m, (y-cy)/m]));
  }
  function resample(p) {
    const L = [0];
    for (let i = 1; i < p.length; i++) L.push(L[i-1] + Math.hypot(p[i][0]-p[i-1][0], p[i][1]-p[i-1][1]));
    const out = []; let j = 0;
    for (let k = 0; k < N; k++) {
      const s = L[L.length-1] * k / (N-1);
      while (j < p.length-2 && L[j+1] < s) j++;
      const q = p[Math.min(j+1, p.length-1)], seg = (L[j+1] ?? L[j]) - L[j];
      const t = seg ? Math.min(Math.max((s-L[j])/seg, 0), 1) : 0;
      out.push([p[j][0] + (q[0]-p[j][0])*t, p[j][1] + (q[1]-p[j][1])*t]);
    }
    return out;
  }
  function dist(a, b, rev) {
    let d = 0;
    for (let k = 0; k < N; k++) { const q = b[rev ? N-1-k : k]; d += Math.hypot(a[k][0]-q[0], a[k][1]-q[1]); }
    return d / N;
  }
  // Empareja trazos sin importar el orden ni la dirección, para poder señalar esos errores
  function match(user, t) {
    const pairs = [];
    user.forEach((u, i) => t.norm.forEach((s, j) => {
      const f = dist(u, s, false), r = dist(u, s, true);
      // pequeña preferencia por el orden y la dirección correctos en caso de empate
      pairs.push({ i, j, f, r, c: Math.min(f, r + 0.04) + 0.004 * Math.abs(i-j) });
    }));
    pairs.sort((a, b) => a.c - b.c);
    const ui = new Set(), tj = new Set(), got = [];
    for (const p of pairs) if (!ui.has(p.i) && !tj.has(p.j)) { ui.add(p.i); tj.add(p.j); got.push(p); }
    const sum = got.reduce((a, p) => a + p.c, 0);
    const extra = Math.abs(user.length - t.n);
    return { got: got.sort((a,b) => a.i-b.i), score: sum / Math.max(got.length, 1) + 0.12 * extra };
  }
  const prep = strokes => normalize(strokes.map(resample));
  // strokes: coordenadas en el sistema 0..109 del lienzo
  function recognize(strokes, max = 10) {
    if (!strokes.length) return [];
    const user = prep(strokes), size = extent(strokes) / 109, out = [];
    const tol = user.length > 9 ? 2 : 1;
    for (const ch in DB) {
      if (Math.abs(DB[ch][0].length / (N*2) - user.length) > tol) continue;
      const t = template(ch);
      let s = match(user, t).score;
      s -= 0.003 * DB[ch][1];                       // los caracteres frecuentes van primero
      if (ch < '㄀') s += 0.05 * Math.abs(size - t.size) - 0.01; // distingue ゃ de や
      out.push([s, ch]);
    }
    out.sort((a, b) => a[0] - b[0]);
    return out.slice(0, max).map(x => x[1]);
  }
  function check(strokes, ch) {
    const t = template(ch);
    if (!t) return null;
    if (!strokes.length) return { ok: false, shapeOk: false, msgs: ['No has dibujado nada.'] };
    const user = prep(strokes), m = match(user, t), msgs = [];
    const shape = m.got.reduce((a,p) => a + Math.min(p.f, p.r), 0) / m.got.length;
    const worst = Math.max(...m.got.map(p => Math.min(p.f, p.r)));
    const shapeOk = shape < 0.17 && worst < 0.34;
    if (user.length !== t.n) msgs.push(`Número de trazos: hiciste ${user.length} y son ${t.n}.`);
    if (!shapeOk) msgs.push('La forma no se parece lo suficiente. Mira el modelo e inténtalo de nuevo.');
    else {
      const bad = m.got.filter((p, k) => k && p.j < m.got[k-1].j);
      if (bad.length) msgs.push('Orden incorrecto. Tus trazos corresponden a los números ' + m.got.map(p => p.j+1).join(' → ') + ' del modelo.');
      const rev = m.got.filter(p => p.r + 0.05 < p.f).map(p => p.i+1);
      if (rev.length) msgs.push('Dirección invertida en tu trazo ' + rev.join(', ') + '.');
    }
    return { ok: !msgs.length, shapeOk, msgs };
  }
  return { init, recognize, check, template, has: c => !!DB[c] };
})();
