// Imitación en memoria de la API de Google Sheets (solo lo que usa js/sheets.js). La comparten todos los
// «ordenadores» de una prueba, como la hoja de Drive real.
// Delante va el script de la hoja de verdad (servidor/mudem.gs), con lo de Apps Script imitado: la app le habla como
// a la dirección /exec y él llama a la API, así que la prueba pasa también por su comprobación de la clave y de las
// operaciones permitidas.
//   const falsa = hojaFalsa({ Auditorio: [['id', …], …] }); globalThis.fetch = falsa.fetch;
//   new AdaptadorSheets(conexion())        (la dirección y la clave del script imitado)
//   const p = falsa.retener((metodo, ruta, cuerpo) => …); await p.llegada; … ; p.soltar();
//   hojaFalsa({}, { locale: 'es_ES' }): como Google en una hoja en español, una fórmula con comas entre los argumentos
//   da «#ERROR!» y una regla de formato condicional con comas se rechaza (400).
// retener() deja en espera la primera petición que cumpla la condición, para forzar que dos ordenadores se crucen.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { ScriptHoja } from '../js/sheets.js';

export const URL_SCRIPT = 'https://script.google.com/macros/s/prueba/exec', CLAVE = 'clave';
export const conexion = (clave = CLAVE) => new ScriptHoja(URL_SCRIPT, clave);
const CODIGO = readFileSync(new URL('../servidor/mudem.gs', import.meta.url), 'utf8');

// Lo que contesta el script por fetch: siempre 200, con el status y el cuerpo de Google dentro.
export const respuestaScript = (status, cuerpo = {}) => ({ ok: true, status: 200, json: async () => ({ status, cuerpo }) });

// El script en un contexto con lo de Apps Script que usa. responder(url, metodo, cuerpo) hace de la API de Sheets.
export function script(responder, { clave = CLAVE } = {}) {
  const propiedades = new Map(clave ? [['CLAVE', clave]] : []);
  // El cerrojo del script: aquí cada petición se contesta entera de una vez, así que solo se apunta cuándo se coge.
  const cerrojo = { cogido: false, veces: 0, libre: true };
  const ctx = vm.createContext({
    LockService: { getScriptLock: () => ({
      tryLock: () => { if (cerrojo.cogido || !cerrojo.libre) return false; cerrojo.cogido = true; cerrojo.veces++; return true; },
      releaseLock: () => { cerrojo.cogido = false; },
    }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => propiedades.get(k) ?? null, setProperty: (k, v) => propiedades.set(k, v) }) },
    ScriptApp: { getOAuthToken: () => 'tok' },
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getId: () => 'ID' }) },
    Utilities: { getUuid: () => crypto.randomUUID() },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (texto) => ({ texto, setMimeType() { return this; } }) },
    UrlFetchApp: { fetch(url, op) {
      assert.equal(op.headers.Authorization, 'Bearer tok');
      assert.ok(url.startsWith('https://sheets.googleapis.com/v4/spreadsheets/ID'), url);
      const r = responder(url, op.method.toUpperCase(), op.payload ? JSON.parse(op.payload) : null);
      return { getResponseCode: () => r.status, getContentText: () => JSON.stringify(r.datos) };
    } },
  });
  vm.runInContext(CODIGO, ctx, { filename: 'mudem.gs' });
  return {
    propiedades, cerrojo,
    // Lo que contestaría la dirección /exec a un POST con este texto.
    post: (texto) => JSON.parse(ctx.doPost({ postData: { contents: texto } }).texto),
    get: () => JSON.parse(ctx.doGet().texto),
  };
}

const indiceColumna = (letras) => [...letras].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
const vacia = (v) => v === '' || v == null;

// Una coma fuera de un texto o del nombre de una pestaña: separador de argumentos.
const comaFuera = (f) => { let c = ''; for (const ch of String(f)) { if (c) { if (ch === c) c = ''; } else if (ch === '"' || ch === "'") c = ch; else if (ch === ',') return true; } return false; };

// scriptAntiguo: como el script de antes de «mudem:porId», que no la conoce y la rechaza.
export function hojaFalsa(inicial = {}, { locale = 'en_US', scriptAntiguo = false } = {}) {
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
  // Como Google: una fila vacía en medio sale como [] (map se saltaría los huecos y saldrían como null).
  const recortarTodo = (filas) => { const l = Array.from(filas, recortar); while (l.length && !l.at(-1).length) l.pop(); return l; };
  const porId = (id) => [...hojas.values()].find((h) => h.id === id);

  function responder(u, ruta, metodo, cuerpo) {
    const ok = (datos) => ({ status: 200, datos });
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
      return { status: e.status, datos: { error: { message: e.message } } };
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

  const gs = script((url, metodo, cuerpo) => { const u = new URL(url); return responder(u, u.pathname.replace(/^\/v4\/spreadsheets\/ID/, ''), metodo, cuerpo); });

  // La dirección /exec del script: la app manda { clave, ruta, metodo, params, cuerpo } en texto plano.
  async function fetch(url, op = {}) {
    assert.equal(url, URL_SCRIPT);
    assert.equal(op.method, 'POST');
    assert.match(op.headers['Content-Type'], /^text\/plain/, 'en texto plano, para que no haya consulta previa de CORS');
    const p = JSON.parse(op.body), metodo = p.metodo || 'GET', ruta = p.ruta, cuerpo = p.cuerpo ?? null;
    peticiones.push(`${metodo} ${ruta}`);
    const contestar = () => {
      if (gs.cerrojo.cogido) throw new Error('el cerrojo se ha quedado cogido');
      const r = scriptAntiguo && ruta === 'mudem:porId' ? { status: 400, cuerpo: { error: { message: `Operación no permitida: ${metodo} ${ruta}` } } } : gs.post(op.body); return { ok: true, status: 200, json: async () => r }; };
    const e = esperas.find((x) => !x.usada && x.cuando(metodo, ruta, cuerpo));
    if (e) {
      e.usada = true;
      // leerAntes: la respuesta es la de la hoja tal como estaba al llegar la petición, aunque se entregue más tarde.
      const r = e.leerAntes ? contestar() : null;
      e.llego(); await e.puerta;
      if (r) return r;
    }
    // Google contesta cuando la petición ya está aplicada: lo que llega después ve el resultado.
    return contestar();
  }

  function retener(cuando, { leerAntes = false } = {}) {
    const e = { cuando, leerAntes, usada: false };
    e.llegada = new Promise((r) => { e.llego = r; });
    e.puerta = new Promise((r) => { e.soltar = r; });
    esperas.push(e);
    return e;
  }

  return { hojas, peticiones, fetch, retener, cerrojo: gs.cerrojo, filas: (titulo) => hojas.get(titulo).filas };
}

