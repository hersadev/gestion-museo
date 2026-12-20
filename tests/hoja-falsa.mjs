// Imitación en memoria de la API de Google Sheets (solo lo que usa js/sheets.js). La comparten todos los
// «ordenadores» de una prueba, como la hoja de Drive real.
//   const falsa = hojaFalsa({ Auditorio: [['id', …], …] }); globalThis.fetch = falsa.fetch;
//   const p = falsa.retener((metodo, ruta, cuerpo) => …); await p.llegada; … ; p.soltar();
//   hojaFalsa({}, { locale: 'es_ES' }): como Google en una hoja en español, una fórmula con comas entre los argumentos
//   da «#ERROR!» y una regla de formato condicional con comas se rechaza (400).
// retener() deja en espera la primera petición que cumpla la condición, para forzar que dos ordenadores se crucen.
import assert from 'node:assert/strict';

const indiceColumna = (letras) => [...letras].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
const vacia = (v) => v === '' || v == null;

// Una coma fuera de un texto o del nombre de una pestaña: separador de argumentos.
const comaFuera = (f) => { let c = ''; for (const ch of String(f)) { if (c) { if (ch === c) c = ''; } else if (ch === '"' || ch === "'") c = ch; else if (ch === ',') return true; } return false; };

export function hojaFalsa(inicial = {}, { locale = 'en_US' } = {}) {
  const puntoYComa = new Intl.NumberFormat(locale.replace(/_/g, '-')).format(1.5).includes(',');
  const malSeparada = (f) => puntoYComa && comaFuera(f);
  const hojas = new Map(); // título → { id, filas: [[…]] }
  let sigId = 1;
  const peticiones = [], esperas = [];
  for (const [titulo, filas] of Object.entries(inicial)) hojas.set(titulo, { id: sigId++, filas });

  const parseRango = (r) => {
    const m = decodeURIComponent(r).match(/^'(.+)'(?:!([A-Z]+)(\d+)?(?::([A-Z]+)?(\d+)?)?)?$/);
    return { hoja: hojas.get(m[1]), col: m[2] ? indiceColumna(m[2]) : 0, fila: m[3] ? Number(m[3]) - 1 : 0 };
  };
  const escribir = (h, f0, c0, valores) => valores.forEach((fila, i) => { const dest = (h.filas[f0 + i] ||= []); fila.forEach((v, j) => { if (v !== null) dest[c0 + j] = v; }); });
  const recortar = (fila) => { const x = Array.from(fila || [], (v) => v ?? ''); while (x.length && vacia(x.at(-1))) x.pop(); return x; };
  const recortarTodo = (filas) => { const l = filas.map(recortar); while (l.length && !l.at(-1).length) l.pop(); return l; };
  const porId = (id) => [...hojas.values()].find((h) => h.id === id);

  function responder(u, ruta, metodo, cuerpo) {
    const ok = (j) => ({ ok: true, status: 200, json: async () => j });
    if (ruta === '' && metodo === 'GET') return ok({ properties: { title: 'BD', locale }, sheets: [...hojas].map(([title, h]) => ({ properties: { sheetId: h.id, title }, ...(h.formato?.includes('addProtectedRange') ? { protectedRanges: [{ protectedRangeId: h.id }] } : {}) })) });
    // Como Google: si una petición del lote falla, no se aplica ninguna.
    const copia = ruta === ':batchUpdate' ? structuredClone([...hojas]) : null;
    if (ruta === ':batchUpdate') try {
      const replies = cuerpo.requests.map((q) => {
        if (q.addSheet) {
          // Como Google: no puede haber dos pestañas con el mismo nombre.
          if (hojas.has(q.addSheet.properties.title)) throw Object.assign(new Error('ya existe'), { status: 400 });
          const h = { id: sigId++, filas: [], propiedades: q.addSheet.properties, formato: [] };
          hojas.set(q.addSheet.properties.title, h); return { addSheet: { properties: { sheetId: h.id } } };
        }
        if (q.deleteDimension) { const r = q.deleteDimension.range; porId(r.sheetId).filas.splice(r.startIndex, r.endIndex - r.startIndex); return {}; }
        if (q.updateCells) {
          const r = q.updateCells.range, h = porId(r.sheetId);
          if (!q.updateCells.rows) { h.filas.length = Math.min(h.filas.length, r.startRowIndex); return {}; }
          // Una fórmula se guarda tal cual (la hoja falsa no la calcula).
          // Como Google: una fórmula con los separadores que no son los del idioma de la hoja se guarda, pero da #ERROR!.
          q.updateCells.rows.forEach((f, i) => f.values.forEach((v, j) => { const u = v.userEnteredValue; (h.filas[r.startRowIndex + i] ||= [])[r.startColumnIndex + j] = u.formulaValue != null && malSeparada(u.formulaValue) ? '#ERROR!' : u.formulaValue ?? u.stringValue ?? u.numberValue; }));
          return {};
        }
        // Formato: no cambia los valores; se apunta para poder comprobarlo.
        const formato = ['repeatCell', 'updateDimensionProperties', 'addConditionalFormatRule', 'addProtectedRange'].find((k) => q[k]);
        if (q.addConditionalFormatRule?.rule.booleanRule.condition.values.some((v) => malSeparada(v.userEnteredValue))) throw Object.assign(new Error('Invalid ConditionValue.userEnteredValue'), { status: 400 });
        if (formato) { const r = q[formato].range || q[formato].rule?.ranges[0] || q[formato].protectedRange?.range; porId(r.sheetId).formato.push(formato); return {}; }
        if (q.deleteDuplicates) {
          // Como Google: sin columnas de comparación se compara la fila entera, sin distinguir mayúsculas.
          const r = q.deleteDuplicates.range, h = porId(r.sheetId);
          assert.equal(q.deleteDuplicates.comparisonColumns, undefined, 'se compara la fila entera');
          const vistas = new Set(); let quitadas = 0;
          h.filas = h.filas.filter((f, i) => {
            if (i < r.startRowIndex) return true;
            const k = JSON.stringify(recortar(f).map((v) => String(v).toLowerCase()));
            if (vistas.has(k)) { quitadas++; return false; }
            vistas.add(k); return true;
          });
          return { deleteDuplicates: { duplicatesRemovedCount: quitadas } };
        }
        throw new Error('petición no imitada: ' + Object.keys(q));
      });
      return ok({ replies });
    } catch (e) {
      if (!e.status) throw e;
      hojas.clear(); for (const [k, v] of copia) hojas.set(k, v);
      return { ok: false, status: e.status, json: async () => ({ error: { message: e.message } }) };
    }
    if (ruta === '/values:batchGet') return ok({ valueRanges: u.searchParams.getAll('ranges').map((r) => ({ values: recortarTodo(parseRango(encodeURIComponent(r)).hoja.filas) })) });
    if (ruta === '/values:batchUpdate') { for (const d of cuerpo.data) { const r = parseRango(encodeURIComponent(d.range)); escribir(r.hoja, r.fila, r.col, d.values); } return ok({}); }
    const m = ruta.match(/^\/values\/([^:]+)(:append)?$/);
    if (m) {
      const r = parseRango(m[1]);
      if (m[2]) {
        // Como Google: la «tabla» acaba en la primera fila vacía; con INSERT_ROWS se insertan filas ahí, sin pisar lo de debajo.
        let fin = 0; while (fin < r.hoja.filas.length && (r.hoja.filas[fin] || []).some((v) => !vacia(v))) fin++;
        if (u.searchParams.get('insertDataOption') === 'INSERT_ROWS') r.hoja.filas.splice(fin, 0, ...cuerpo.values.map(() => []));
        escribir(r.hoja, fin, 0, cuerpo.values); return ok({});
      }
      if (metodo === 'PUT') { escribir(r.hoja, r.fila, r.col, cuerpo.values); return ok({}); }
      return ok({ values: r.hoja.filas.map((f) => (vacia(f?.[r.col]) ? [] : [f[r.col]])) });
    }
    throw new Error('ruta no imitada: ' + ruta);
  }

  async function fetch(url, op = {}) {
    const u = new URL(url), ruta = u.pathname.replace(/^\/v4\/spreadsheets\/[^/:]+/, ''), cuerpo = op.body ? JSON.parse(op.body) : null, metodo = op.method || 'GET';
    peticiones.push(`${metodo} ${ruta}`);
    assert.equal(op.headers.Authorization, 'Bearer tok');
    const e = esperas.find((x) => !x.usada && x.cuando(metodo, ruta, cuerpo));
    if (e) {
      e.usada = true;
      // leerAntes: la respuesta es la de la hoja tal como estaba al llegar la petición, aunque se entregue más tarde.
      const r = e.leerAntes ? responder(u, ruta, metodo, cuerpo) : null;
      e.llego(); await e.puerta;
      if (r) return r;
    }
    // Google contesta cuando la petición ya está aplicada: lo que llega después ve el resultado.
    return responder(u, ruta, metodo, cuerpo);
  }

  function retener(cuando, { leerAntes = false } = {}) {
    const e = { cuando, leerAntes, usada: false };
    e.llegada = new Promise((r) => { e.llego = r; });
    e.puerta = new Promise((r) => { e.soltar = r; });
    esperas.push(e);
    return e;
  }

  return { hojas, peticiones, fetch, retener, filas: (titulo) => hojas.get(titulo).filas };
}

// Un token válido para que el adaptador crea que hay sesión.
export function conSesion() {
  globalThis.sessionStorage = { getItem: () => JSON.stringify({ valor: 'tok', caduca: Date.now() + 3.6e6 }), setItem() {}, removeItem() {} };
}
