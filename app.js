'use strict';
const $ = s => document.querySelector(s);
const view = $('#view');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let cards = JSON.parse(localStorage.getItem('cards') || '[]');
let cfg = JSON.parse(localStorage.getItem('cfg') || '{}');
let ACC = {};
const live = () => cards.filter(c => !c.deleted);
function save() {
  try { localStorage.setItem('cards', JSON.stringify(cards)); }
  catch (e) { alert('No se pudo guardar: memoria llena. Exporta una copia desde Ajustes.'); }
}
const kata2hira = s => s.replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 96));
const isKana = s => /^[ぁ-ヿー]+$/.test(s);

// ---------- acento tonal ----------
function lookup(word) {
  const e = ACC[word] || ACC[kata2hira(word)];
  return e ? e.split('|').map(x => { const [r, a] = x.split(':'); return { reading: r, accents: a.split(',').map(Number) }; }) : [];
}
function moras(r) { return r.match(/.[ゃゅょぁぃぅぇぉゎャュョァィゥェォヮ]?/g) || []; }
function pitchHTML(reading, n) {
  if (!reading || n === '' || n == null || isNaN(n)) return '<div class="mute">Acento tonal: sin dato</div>';
  n = Number(n); const m = moras(reading);
  if (n > m.length) return '<div class="bad">El número de acento es mayor que la cantidad de moras.</div>';
  const high = i => n === 0 ? i > 0 : n === 1 ? i === 0 : i > 0 && i < n;
  const cells = [...m, 'が'].map((x, i) => `<span class="${high(i)?'h':'l'} ${n && i===n-1?'drop':''} ${i===m.length?'part':''}">${esc(x)}</span>`).join('');
  const name = n === 0 ? 'heiban (plano)' : n === 1 ? 'atamadaka' : n === m.length ? 'odaka' : 'nakadaka';
  return `<div class="pitch" lang="ja">${cells}</div><div class="mute">[${n}] ${name}. La línea arriba es tono alto; が muestra cómo suena la partícula.</div>`;
}

// ---------- audio ----------
function speak(text) {
  if (!('speechSynthesis' in window)) return alert('Este navegador no tiene voz.');
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text); u.lang = 'ja-JP'; u.rate = 0.85;
  const v = speechSynthesis.getVoices().find(v => v.lang.replace('_','-').startsWith('ja'));
  if (v) u.voice = v;
  speechSynthesis.speak(u);
}
const links = w => `<div class="mute">Verificar en la web: <a target="_blank" rel="noopener" href="https://forvo.com/search/${encodeURIComponent(w)}/ja/">Forvo (audio)</a> · <a target="_blank" rel="noopener" href="https://jisho.org/search/${encodeURIComponent(w)}">Jisho (significado)</a></div>`;

// ---------- lienzo ----------
function pad(el, onChange) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 436; el.appendChild(cv);
  const g = cv.getContext('2d'); let strokes = [], cur = null;
  const ink = () => getComputedStyle(document.body).color;
  function draw() {
    g.clearRect(0,0,436,436);
    g.strokeStyle = 'rgba(128,128,128,.3)'; g.lineWidth = 1; g.setLineDash([8,8]);
    g.beginPath(); g.moveTo(218,0); g.lineTo(218,436); g.moveTo(0,218); g.lineTo(436,218); g.stroke(); g.setLineDash([]);
    g.strokeStyle = ink(); g.lineWidth = 12; g.lineCap = g.lineJoin = 'round';
    for (const s of strokes) { g.beginPath(); s.forEach(([x,y],i) => i ? g.lineTo(x*4,y*4) : g.moveTo(x*4,y*4)); g.stroke(); }
  }
  const pos = e => { const r = cv.getBoundingClientRect(); return [(e.clientX-r.left)/r.width*109, (e.clientY-r.top)/r.height*109]; };
  cv.onpointerdown = e => { e.preventDefault(); cv.setPointerCapture(e.pointerId); cur = [pos(e)]; strokes.push(cur); draw(); };
  cv.onpointermove = e => { if (cur) { cur.push(pos(e)); draw(); } };
  cv.onpointerup = cv.onpointercancel = () => { if (cur) { cur = null; onChange?.(strokes); } };
  draw();
  return {
    get strokes() { return strokes; },
    clear() { strokes = []; draw(); onChange?.(strokes); },
    undo() { strokes.pop(); draw(); onChange?.(strokes); }
  };
}
function modelSVG(ch) {
  const t = Rec.template(ch); if (!t) return '';
  return `<svg class="model" viewBox="0 0 109 109">` + t.raw.map((s, i) =>
    `<path d="M${s.map(p=>p.join(' ')).join(' L')}"/><text x="${s[0][0]-7}" y="${s[0][1]}">${i+1}</text>`).join('') + '</svg>';
}
function animate(box) {
  box.querySelectorAll('svg.model').forEach(svg => {
    let delay = 0;
    svg.querySelectorAll('path').forEach(p => {
      const L = p.getTotalLength();
      p.style.strokeDasharray = L + ' ' + L;
      p.animate([{strokeDashoffset:L, opacity:1},{strokeDashoffset:0, opacity:1}], {duration:600, delay, fill:'both'});
      delay += 700;
    });
  });
}
// Escribir con el dedo dentro de un campo de texto
function writer(container, input) {
  container.innerHTML = `<div class="row"><button type="button" class="toggle">✍️ Dibujar caracteres</button></div><div class="pad" hidden></div>`;
  const box = container.querySelector('.pad'); let p;
  container.querySelector('.toggle').onclick = () => {
    box.hidden = !box.hidden;
    if (box.hidden || p) return;
    box.innerHTML = '<div class="row cands"><span class="mute">Dibuja un carácter y toca el que corresponda.</span></div><div class="slot"></div><div class="row"><button type="button" class="u">Deshacer</button><button type="button" class="c">Borrar</button></div><div class="res"></div>';
    const cands = box.querySelector('.cands'), res = box.querySelector('.res');
    p = pad(box.querySelector('.slot'), strokes => {
      res.innerHTML = '';
      cands.innerHTML = Rec.recognize(strokes).map(c => `<button type="button" lang="ja">${c}</button>`).join('') || '<span class="mute">Dibuja un carácter y toca el que corresponda.</span>';
      cands.querySelectorAll('button').forEach(b => b.onclick = () => {
        const ch = b.textContent, r = Rec.check(p.strokes, ch);
        input.value += ch; input.dispatchEvent(new Event('input'));
        p.clear();
        res.innerHTML = r.ok ? `<p class="ok">${ch}: orden y dirección correctos.</p>`
          : `<div class="card"><b lang="ja">${ch}</b>${r.msgs.map(m=>`<div class="bad">${m}</div>`).join('')}${modelSVG(ch)}</div>`;
        animate(res);
      });
    });
    box.querySelector('.u').onclick = () => p.undo();
    box.querySelector('.c').onclick = () => p.clear();
  };
}

// ---------- añadir / editar ----------
function addView(id) {
  const c = cards.find(x => x.id === id) || { type:'palabra' };
  view.innerHTML = `<h2>${c.id ? 'Editar tarjeta' : 'Añadir'}</h2><form id="f">
  <label>Tipo</label><select name="type"><option value="palabra">Palabra</option><option value="oracion">Oración (gramática)</option></select>
  <label>En japonés</label><input name="jp" lang="ja" autocomplete="off" value="${esc(c.jp)}" required><div id="wjp"></div>
  <label>Lectura en kana</label><input name="reading" lang="ja" autocomplete="off" value="${esc(c.reading)}"><div id="wrd"></div>
  <label>Traducción al español</label><input name="meaning" value="${esc(c.meaning)}" required>
  <div id="pbox"><label>Número de acento tonal</label><input name="accent" inputmode="numeric" pattern="[0-9]*" value="${esc(c.accent)}"><div id="pitch" class="card"></div></div>
  <div id="cbox"><label>Parte a completar (partícula, contador, verbo…). Debe aparecer en la oración</label><input name="blank" lang="ja" value="${esc(c.blank)}"></div>
  <label>Notas de gramática</label><textarea name="notes" rows="2">${esc(c.notes)}</textarea>
  <label>Etiquetas (ej.: partículas, lección 3)</label><input name="tags" value="${esc(c.tags)}">
  <div class="row"><button type="button" id="say">🔊 Escuchar</button><button class="primary">Guardar</button></div>
  <div id="web"></div><p id="msg"></p></form>`;
  const f = $('#f'); f.type.value = c.type;
  writer($('#wjp'), f.jp); writer($('#wrd'), f.reading);
  let autoR = !c.reading, autoA = c.accent == null || c.accent === '';
  function refresh() {
    const word = f.type.value === 'palabra';
    $('#pbox').hidden = !word; $('#cbox').hidden = word;
    const jp = f.jp.value.trim();
    const found = word ? lookup(jp) : [];
    if (autoR) f.reading.value = found[0]?.reading || (isKana(jp) ? jp : '');
    const rd = f.reading.value.trim();
    const hit = found.find(x => kata2hira(x.reading) === kata2hira(rd));
    if (autoA) f.accent.value = hit ? hit.accents[0] : '';
    let opts = '';
    if (found.length) opts = '<div class="row">' + found.flatMap(x => x.accents.map(a => `<button type="button" data-r="${esc(x.reading)}" data-a="${a}">${esc(x.reading)} [${a}]</button>`)).join('') + '</div>';
    $('#pitch').innerHTML = pitchHTML(rd, f.accent.value) + opts + (jp && word && !hit ? '<div class="mute">Esta palabra y lectura no están en el diccionario de acentos. Puedes escribir el número a mano.</div>' : '');
    $('#pitch').querySelectorAll('[data-a]').forEach(b => b.onclick = () => { f.reading.value = b.dataset.r; f.accent.value = b.dataset.a; autoR = autoA = false; refresh(); });
    $('#web').innerHTML = jp ? links(jp) : '';
  }
  f.jp.oninput = refresh; f.type.onchange = refresh;
  f.reading.oninput = () => { autoR = !f.reading.value; refresh(); };
  f.accent.oninput = () => { autoA = !f.accent.value; refresh(); };
  $('#say').onclick = () => speak(f.reading.value || f.jp.value);
  f.onsubmit = e => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(f)); for (const k in d) d[k] = d[k].trim();
    if (d.type === 'palabra') d.blank = ''; else d.accent = '';
    if (d.blank && !d.jp.includes(d.blank)) { $('#msg').innerHTML = '<span class="bad">La parte a completar no aparece en la oración.</span>'; return; }
    if (!c.id && live().some(x => x.jp === d.jp && x.meaning === d.meaning)) { $('#msg').innerHTML = '<span class="bad">Esa tarjeta ya existe.</span>'; return; }
    if (c.id) Object.assign(c, d, { updated: Date.now() });
    else cards.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2,6), ...d, box:0, hits:0, misses:0, updated: Date.now() });
    save(); autoSync();
    if (c.id) return go('cards');
    addView(); $('#msg').innerHTML = `<span class="ok">Guardada: ${esc(d.jp)}</span>`;
  };
  refresh();
}

// ---------- tarjetas ----------
function cardsView() {
  view.innerHTML = `<h2>Tarjetas (${live().length})</h2><input id="q" placeholder="Buscar por japonés, lectura, español o etiqueta"><div id="list"></div>`;
  const draw = () => {
    const q = $('#q').value.toLowerCase();
    const l = live().filter(c => [c.jp,c.reading,c.meaning,c.tags].join(' ').toLowerCase().includes(q)).sort((a,b) => b.updated - a.updated);
    $('#list').innerHTML = l.slice(0,100).map(c => `<div class="card" data-id="${c.id}"><div class="jp" lang="ja">${esc(c.jp)}</div><div>${esc(c.meaning)}</div>
      <div class="mute">${esc(c.reading)} ${c.tags ? '· '+esc(c.tags) : ''} · aciertos ${c.hits||0}, fallos ${c.misses||0}</div>
      ${c.type==='palabra' ? pitchHTML(c.reading, c.accent) : ''}${c.notes ? `<p>${esc(c.notes)}</p>` : ''}
      <div class="row"><button data-x="say">🔊</button><button data-x="edit">Editar</button><button data-x="del">Borrar</button></div></div>`).join('')
      || '<p class="mute">No hay tarjetas. Añade la primera.</p>';
    if (l.length > 100) $('#list').innerHTML += '<p class="mute">Se muestran 100. Usa la búsqueda para ver el resto.</p>';
  };
  $('#q').oninput = draw;
  $('#list').onclick = e => {
    const x = e.target.dataset.x; if (!x) return;
    const c = cards.find(c => c.id === e.target.closest('[data-id]').dataset.id);
    if (x === 'say') speak(c.reading || c.jp);
    if (x === 'edit') addView(c.id);
    if (x === 'del' && confirm('¿Borrar ' + c.jp + '?')) { c.deleted = true; c.updated = Date.now(); save(); autoSync(); cardsView(); }
  };
  draw();
}

// ---------- estudiar ----------
const MODES = {
  write: ['Español → escribir en japonés', c => true],
  meaning: ['Japonés → significado', c => true],
  listen: ['Escuchar → escribir', c => true],
  reading: ['Japonés → lectura en kana', c => c.reading && c.reading !== c.jp],
  cloze: ['Completar la oración', c => c.blank],
  pitch: ['Acento tonal', c => c.type === 'palabra' && c.reading && c.accent !== '' && c.accent != null],
  mix: ['Mezcla aleatoria', c => true]
};
function studyView() {
  const tags = [...new Set(live().flatMap(c => (c.tags||'').split(',').map(t=>t.trim()).filter(Boolean)))];
  view.innerHTML = `<h2>Estudiar</h2>
  <label>Etiqueta</label><select id="tag"><option value="">Todo el banco</option>${tags.map(t=>`<option>${esc(t)}</option>`).join('')}</select>
  <label>Cantidad</label><select id="num"><option>10</option><option selected>20</option><option>50</option><option value="9999">Todas</option></select>
  <label><input type="checkbox" id="weak" checked style="width:auto"> Priorizar las que más fallo</label><div id="modes"></div>`;
  const pool = () => live().filter(c => !$('#tag').value || (c.tags||'').split(',').map(t=>t.trim()).includes($('#tag').value));
  const paint = () => {
    $('#modes').innerHTML = Object.entries(MODES).map(([k,[name,ok]]) => { const n = pool().filter(ok).length; return `<div class="row"><button data-m="${k}" ${n?'':'disabled style="opacity:.4"'}>${name} (${n})</button></div>`; }).join('');
    $('#modes').querySelectorAll('[data-m]').forEach(b => b.onclick = () => start(b.dataset.m));
  };
  function start(mode) {
    const weak = $('#weak').checked;
    // muestreo aleatorio ponderado: las cajas bajas salen más
    const q = pool().filter(MODES[mode][1]).map(c => [Math.pow(Math.random(), weak ? 1 + (c.box||0) : 1), c])
      .sort((a,b) => b[0]-a[0]).slice(0, Number($('#num').value)).map(x => x[1]);
    session(q, mode, 0, 0);
  }
  $('#tag').onchange = paint; paint();
}
function session(q, mode, i, good) {
  if (i >= q.length) {
    view.innerHTML = `<h2>Terminaste</h2><p class="big">${good} / ${q.length}</p><div class="row"><button class="primary" id="again">Volver</button></div>`;
    $('#again').onclick = studyView; autoSync(); return;
  }
  const c = q[i];
  let m = mode;
  if (m === 'mix') { const o = Object.keys(MODES).filter(k => k !== 'mix' && MODES[k][1](c)); m = o[Math.floor(Math.random()*o.length)]; }
  view.innerHTML = `<div class="mute">${i+1} de ${q.length} · ${MODES[m][0]}</div><div class="card" id="ask"></div><div id="work"></div><div id="ans"></div>`;
  const ask = $('#ask'), work = $('#work'), ans = $('#ans');
  const answer = (verdict) => { // verdict: true, false o null (lo decides tú)
    work.hidden = true;
    ans.innerHTML = `${verdict === true ? '<h2 class="ok">Correcto</h2>' : verdict === false ? '<h2 class="bad">Revisa</h2>' : ''}
    <div class="card"><div class="jp" lang="ja">${esc(c.jp)}</div><div class="mute">${esc(c.reading)}</div><div>${esc(c.meaning)}</div>
    ${c.type==='palabra' ? pitchHTML(c.reading, c.accent) : ''}<p>${esc(c.notes)}</p>${links(c.jp)}</div>
    <div class="row"><button id="hear">🔊 Escuchar</button></div>
    <div class="row"><button id="no">No la sabía</button><button id="yes" class="primary">La sabía</button></div>`;
    $('#hear').onclick = () => speak(c.reading || c.jp);
    const next = ok => {
      c.box = ok ? Math.min((c.box||0)+1, 5) : 0; c.hits = (c.hits||0) + ok; c.misses = (c.misses||0) + !ok; c.updated = Date.now();
      save(); session(q, mode, i+1, good + ok);
    };
    $('#yes').onclick = () => next(1); $('#no').onclick = () => next(0);
  };
  const clean = s => kata2hira(String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').normalize('NFC').replace(/[\s。、.,!?¿¡！？]/g,''));
  // respuesta tecleada o dibujada
  const typed = (accept, ph) => {
    work.innerHTML = `<input id="a" autocomplete="off" placeholder="${ph}"><div id="w"></div><div class="row"><button id="ok" class="primary">Comprobar</button></div>`;
    writer($('#w'), $('#a'));
    $('#ok').onclick = () => answer(accept.map(clean).includes(clean($('#a').value)));
  };
  // escritura carácter por carácter, con revisión de trazos
  const strokesQuiz = (target) => {
    const chars = [...target].filter(ch => Rec.has(ch));
    if (!chars.length) return typed([target], 'Escribe en japonés');
    let k = 0, allOk = true;
    work.innerHTML = `<div id="built" class="jp" lang="ja"></div><div class="mute" id="prog"></div><div id="slot"></div>
      <div class="row"><button id="u">Deshacer</button><button id="c">Borrar</button><button id="chk" class="primary">Revisar trazos</button></div><div id="fb"></div>
      <div class="row"><button id="kb">Usar teclado</button><button id="skip">No me acuerdo</button></div>`;
    const p = pad($('#slot'));
    const paintProg = () => { $('#prog').textContent = `Carácter ${k+1} de ${chars.length}`; $('#built').textContent = chars.slice(0,k).join(''); };
    paintProg();
    $('#u').onclick = () => p.undo(); $('#c').onclick = () => { p.clear(); $('#fb').innerHTML = ''; };
    $('#kb').onclick = () => typed([target, c.reading].filter(Boolean), 'Escribe en japonés');
    $('#skip').onclick = () => { ans.innerHTML = ''; answer(false); ans.insertAdjacentHTML('afterbegin', `<div>${chars.map(modelSVG).join('')}</div>`); animate(ans); };
    $('#chk').onclick = () => {
      if (!p.strokes.length) return;
      const ch = chars[k], r = Rec.check(p.strokes, ch);
      const advance = () => { k++; p.clear(); $('#fb').innerHTML = ''; if (k >= chars.length) answer(allOk); else paintProg(); };
      if (r.ok) { advance(); if (k < chars.length) $('#fb').innerHTML = `<p class="ok">${ch}: bien escrito.</p>`; return; }
      allOk = false;
      $('#fb').innerHTML = `<div class="card">${r.msgs.map(x=>`<div class="bad">${x}</div>`).join('')}${modelSVG(ch)}<div class="row"><button id="re">Repetir</button><button id="nx">Continuar</button></div></div>`;
      animate($('#fb'));
      $('#re').onclick = () => { p.clear(); $('#fb').innerHTML = ''; };
      $('#nx').onclick = advance;
    };
  };
  if (m === 'write') { ask.innerHTML = `<div class="big">${esc(c.meaning)}</div>`; strokesQuiz(c.jp); }
  if (m === 'listen') {
    ask.innerHTML = `<div class="row"><button id="pl">🔊 Reproducir</button></div>`;
    $('#pl').onclick = () => speak(c.reading || c.jp); speak(c.reading || c.jp); strokesQuiz(c.jp);
  }
  if (m === 'meaning') {
    ask.innerHTML = `<div class="big" lang="ja">${esc(c.jp)}</div>`;
    work.innerHTML = '<div class="row"><button id="show" class="primary">Mostrar respuesta</button></div>'; $('#show').onclick = () => answer(null);
  }
  if (m === 'reading') { ask.innerHTML = `<div class="big" lang="ja">${esc(c.jp)}</div>`; typed([c.reading], 'Lectura en kana'); }
  if (m === 'cloze') { ask.innerHTML = `<div class="jp" lang="ja">${esc(c.jp.replace(c.blank, '＿＿'))}</div><div>${esc(c.meaning)}</div>`; typed([c.blank], 'Lo que falta'); }
  if (m === 'pitch') {
    ask.innerHTML = `<div class="big" lang="ja">${esc(c.reading)}</div><div>¿Dónde cae el tono?</div>`;
    const n = moras(c.reading).length;
    work.innerHTML = [...Array(n+1).keys()].map(a => `<div class="row"><button data-a="${a}">${pitchHTML(c.reading, a).split('<div class="mute">')[0]} [${a}]</button></div>`).join('');
    work.querySelectorAll('button').forEach(b => b.onclick = () => answer(Number(b.dataset.a) === Number(c.accent)));
  }
}

// ---------- copia en Drive y archivos ----------
function merge(remote) {
  const map = new Map(cards.map(c => [c.id, c]));
  for (const r of remote) {
    if (!r || !r.id) continue;
    const l = map.get(r.id);
    if (!l || Number(r.updated) > Number(l.updated)) map.set(r.id, r);
  }
  cards = [...map.values()];
}
let syncing = false, pending = false;
async function sync() {
  if (!cfg.url) throw new Error('Falta la dirección de Drive en Ajustes.');
  if (syncing) { pending = true; return; }
  syncing = true; $('#status').textContent = 'Sincronizando…';
  try {
    const res = await fetch(cfg.url, { method:'POST', headers:{'Content-Type':'text/plain;charset=utf-8'}, body: JSON.stringify({ key: cfg.key, cards }) });
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || 'Respuesta no válida');
    merge(data.cards); save();
    $('#status').textContent = 'Guardado en Drive ✓';
  } catch (e) { $('#status').textContent = 'Pendiente de copiar a Drive'; throw e; }
  finally { syncing = false; if (pending) { pending = false; autoSync(); } }
}
function autoSync() { if (cfg.url && navigator.onLine) sync().catch(() => {}); }
function settingsView() {
  view.innerHTML = `<h2>Ajustes</h2>
  <div class="card"><b>Copia automática en Google Drive</b>
  <label>Dirección de la aplicación web (termina en /exec)</label><input id="url" value="${esc(cfg.url)}">
  <label>Clave</label><input id="key" type="password" value="${esc(cfg.key)}">
  <div class="row"><button id="sv" class="primary">Guardar y sincronizar</button></div><p id="m"></p></div>
  <div class="card"><b>Copia manual</b><div class="row"><button id="ex">Exportar archivo</button><button id="im">Importar archivo</button></div><input type="file" id="file" accept=".json" hidden></div>
  <p class="mute">Trazos: KanjiVG © Ulrich Apel, CC BY-SA 3.0. Acentos: Kanjium, CC BY-SA 4.0.</p>`;
  $('#sv').onclick = async () => {
    cfg = { url: $('#url').value.trim(), key: $('#key').value }; localStorage.setItem('cfg', JSON.stringify(cfg));
    try { await sync(); $('#m').innerHTML = '<span class="ok">Sincronizado.</span>'; }
    catch (e) { $('#m').innerHTML = `<span class="bad">No se pudo: ${esc(e.message)}</span>`; }
  };
  $('#ex').onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(cards)], {type:'application/json'}));
    a.download = 'mi-japones-' + new Date().toISOString().slice(0,10) + '.json'; a.click();
  };
  $('#im').onclick = () => $('#file').click();
  $('#file').onchange = async e => {
    try { const d = JSON.parse(await e.target.files[0].text()); if (!Array.isArray(d)) throw 0; merge(d); save(); autoSync(); alert('Importado. Tarjetas: ' + live().length); }
    catch { alert('El archivo no es una copia válida.'); }
  };
}

// ---------- arranque ----------
function go(name) {
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.go === name));
  ({ add: () => addView(), study: studyView, cards: cardsView, settings: settingsView })[name](); scrollTo(0,0);
}
(async () => {
  try {
    const [s, a] = await Promise.all(['strokes.json','accents.json'].map(u => fetch(u).then(r => { if (!r.ok) throw 0; return r.json(); })));
    Rec.init(s); ACC = a;
  } catch { view.innerHTML = '<p class="bad">No se pudieron cargar los datos. Abre la app con internet una vez.</p>'; return; }
  document.querySelectorAll('nav button').forEach(b => b.onclick = () => go(b.dataset.go));
  go('add');
  navigator.storage?.persist?.();
  addEventListener('online', autoSync); autoSync();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
})();
