// Pega este código en Extensiones > Apps Script de una hoja de cálculo nueva.
const CLAVE = 'CAMBIA-ESTA-CLAVE';
const COLS = ['id','type','jp','reading','meaning','accent','blank','notes','tags','box','hits','misses','updated','deleted'];

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const data = JSON.parse(e.postData.contents);
    if (data.key !== CLAVE) return out({ ok: false, error: 'Clave incorrecta' });
    const sheet = hoja();
    const map = {};
    sheet.getDataRange().getValues().slice(1).forEach(r => {
      if (!r[0]) return;
      const c = {};
      COLS.forEach((k, i) => c[k] = String(r[i]));
      ['box','hits','misses','updated'].forEach(k => c[k] = Number(c[k]) || 0);
      c.deleted = c.deleted === 'true';
      map[c.id] = c;
    });
    (data.cards || []).forEach(c => {
      if (c.id && (!map[c.id] || c.updated > map[c.id].updated)) map[c.id] = c;
    });
    const cards = Object.values(map);
    const rows = [COLS].concat(cards.map(c => COLS.map(k => c[k] === undefined ? '' : String(c[k]))));
    sheet.clearContents();
    sheet.getRange(1, 1, rows.length, COLS.length).setNumberFormat('@').setValues(rows);
    return out({ ok: true, cards: cards });
  } finally {
    lock.releaseLock();
  }
}
// Si editas una celda en la PC, la tarjeta se marca como más reciente
function onEdit(e) {
  const s = e.range.getSheet(), fila = e.range.getRow();
  if (s.getName() !== 'Tarjetas' || fila < 2) return;
  for (let f = fila; f <= e.range.getLastRow(); f++) s.getRange(f, COLS.indexOf('updated') + 1).setValue(String(Date.now()));
}
function hoja() {
  const ss = SpreadsheetApp.getActive();
  return ss.getSheetByName('Tarjetas') || ss.insertSheet('Tarjetas');
}
function out(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
