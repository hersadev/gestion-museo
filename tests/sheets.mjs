// Prueba el adaptador de Google Sheets contra una imitación en memoria de la API (no contra Google de verdad):
// comprueba que las peticiones que hace la app dejan la hoja como se espera.
// Uso: node tests/sheets.mjs
import assert from 'node:assert/strict';
import { Google, AdaptadorSheets } from '../js/sheets.js';
import { Almacen } from '../js/store.js';
import { COLECCIONES } from '../js/schema.js';

// --- hoja de cálculo falsa ---
const hojas = new Map(); // título → { id, filas: [[…]] }
let sigId = 1; const peticiones = [];
// Una pestaña que ya existía, con una columna extra añadida a mano y una fila en blanco en medio.
hojas.set('Auditorio', { id: sigId++, filas: [['id', 'fecha', 'actividad', 'MI NOTA'], ['a1', '2026-01-09', 'Ensayo', 'no tocar'], [], ['a2', '2026-01-10', 'Charla', 'tampoco']] });

const parseRango = (r) => { const m = decodeURIComponent(r).match(/^'(.+)'(?:!([A-Z]+)(\d+)?(?::([A-Z]+)?(\d+)?)?)?$/); return { hoja: hojas.get(m[1]), col: m[2] ? m[2].charCodeAt(0) - 65 : 0, fila: m[3] ? Number(m[3]) - 1 : 0, soloCol: !!m[2] && !m[3] && m[4] === m[2] }; };
const escribir = (h, f0, c0, valores) => valores.forEach((fila, i) => { const dest = (h.filas[f0 + i] ||= []); fila.forEach((v, j) => { if (v !== null) dest[c0 + j] = v; }); });
const recortar = (filas) => { const l = filas.map((f) => { const x = [...f]; while (x.length && (x.at(-1) === '' || x.at(-1) == null)) x.pop(); return Array.from(x, (v) => v ?? ''); }); while (l.length && !l.at(-1).length) l.pop(); return l; };

globalThis.sessionStorage = { getItem: () => JSON.stringify({ valor: 'tok', caduca: Date.now() + 3.6e6 }), setItem() {}, removeItem() {} };
globalThis.fetch = async (url, op = {}) => {
  const u = new URL(url), ruta = u.pathname.replace('/v4/spreadsheets/ID', ''), cuerpo = op.body ? JSON.parse(op.body) : null, metodo = op.method || 'GET';
  peticiones.push(`${metodo} ${ruta}`);
  assert.equal(op.headers.Authorization, 'Bearer tok');
  const ok = (j) => ({ ok: true, status: 200, json: async () => j });
  if (ruta === '' && metodo === 'GET') return ok({ properties: { title: 'BD' }, sheets: [...hojas].map(([title, h]) => ({ properties: { sheetId: h.id, title } })) });
  if (ruta === ':batchUpdate') {
    const replies = cuerpo.requests.map((q) => {
      if (q.addSheet) { const h = { id: sigId++, filas: [] }; hojas.set(q.addSheet.properties.title, h); return { addSheet: { properties: { sheetId: h.id } } }; }
      const porId = (id) => [...hojas.values()].find((h) => h.id === id);
      if (q.deleteDimension) { const r = q.deleteDimension.range; porId(r.sheetId).filas.splice(r.startIndex, r.endIndex - r.startIndex); return {}; }
      if (q.updateCells) { const r = q.updateCells.range; porId(r.sheetId).filas.length = Math.min(porId(r.sheetId).filas.length, r.startRowIndex); return {}; }
      throw new Error('petición no imitada');
    });
    return ok({ replies });
  }
  if (ruta === '/values:batchGet') return ok({ valueRanges: u.searchParams.getAll('ranges').map((r) => ({ values: recortar(parseRango(encodeURIComponent(r)).hoja.filas) })) });
  if (ruta === '/values:batchUpdate') { for (const d of cuerpo.data) { const r = parseRango(encodeURIComponent(d.range)); escribir(r.hoja, r.fila, r.col, d.values); } return ok({}); }
  const m = ruta.match(/^\/values\/([^:]+)(:append)?$/);
  if (m) {
    const r = parseRango(m[1]);
    if (m[2]) {
      // Como Google: la «tabla» acaba en la primera fila vacía; con INSERT_ROWS se insertan filas ahí, sin pisar lo de debajo.
      let fin = 0; while (fin < r.hoja.filas.length && (r.hoja.filas[fin] || []).some((v) => v !== '' && v != null)) fin++;
      if (u.searchParams.get('insertDataOption') === 'INSERT_ROWS') r.hoja.filas.splice(fin, 0, ...cuerpo.values.map(() => []));
      escribir(r.hoja, fin, 0, cuerpo.values); return ok({});
    }
    if (metodo === 'PUT') { escribir(r.hoja, r.fila, r.col, cuerpo.values); return ok({}); }
    return ok({ values: r.hoja.filas.map((f) => (f[r.col] == null || f[r.col] === '' ? [] : [f[r.col]])) });
  }
  throw new Error('ruta no imitada: ' + ruta);
};

// --- prueba ---
const almacen = new Almacen(new AdaptadorSheets(new Google('cliente'), 'ID'));
await almacen.cargar();
assert.deepEqual([...hojas.keys()].sort(), Object.values(COLECCIONES).map((c) => c.hoja).sort(), 'crea las pestañas que faltan');
assert.deepEqual(hojas.get('Visitantes').filas[0].slice(0, 3), ['id', 'fecha', 'turno'], 'escribe las cabeceras');
assert.deepEqual(hojas.get('Auditorio').filas[0], ['id', 'fecha', 'actividad', 'MI NOTA', 'turno', 'hora', 'asistentes', 'estado'], 'añade los campos que faltan sin mover los existentes');
assert.equal(almacen.lista('auditorio').length, 2, 'lee las filas aunque haya una en blanco en medio');

const v = await almacen.crear('visitantes', { fecha: '2026-11-14', turno: 'M', hora: '10:05', contacto: 'P', visitantes: 3, edad: 'F', procedencia: 'MOLINA', tipo: 'R', categoria: 'L', conocido: 'Y' });
await almacen.crear('visitantes', { fecha: '2026-11-14', turno: 'T', hora: '17:00', contacto: 'TLF', visitantes: 1, edad: 'D', procedencia: 'MURCIA', tipo: 'V', categoria: 'I', conocido: 'W' });
assert.equal(hojas.get('Visitantes').filas.length, 3);
assert.equal(hojas.get('Visitantes').filas[1][5], 3, 'los números se guardan como números');

await almacen.actualizar('visitantes', v.id, { visitantes: 5 });
assert.equal(hojas.get('Visitantes').filas[1][5], 5);
assert.equal(hojas.get('Visitantes').filas[2][5], 1, 'no toca las demás filas');

await almacen.crear('auditorio', { fecha: '2026-11-20', actividad: 'Concierto', asistentes: 100 });
const aud = hojas.get('Auditorio').filas;
assert.equal(aud[1][0], 'a1');
assert.equal(aud.find((f) => f[0] === 'a2')[3], 'tampoco', 'añadir no pisa filas que estaban tras un hueco');
assert.equal(aud.filter((f) => f[2] === 'Concierto').length, 1);

await almacen.actualizar('auditorio', 'a2', { asistentes: 50 });
const a2 = hojas.get('Auditorio').filas.find((f) => f[0] === 'a2');
assert.equal(a2[6], 50); assert.equal(a2[3], 'tampoco', 'actualizar respeta las columnas añadidas a mano');

await almacen.borrar('visitantes', v.id);
assert.equal(hojas.get('Visitantes').filas.length, 2);
assert.equal(hojas.get('Visitantes').filas[1][7], 'MURCIA', 'borra la fila correcta');
await assert.rejects(almacen.actualizar('visitantes', almacen.lista('visitantes')[0].id.replace(/.$/, '_'), {}), /ya no existe/);

await almacen.reemplazar('planning', [{ fecha: '2026-11-14', turno: 'M', persona: 'MARÍA', horas: 2.5 }, { fecha: '2026-11-14', turno: 'T', persona: 'JUANJO', horas: 2.5 }]);
await almacen.reemplazar('planning', [{ fecha: '2026-11-15', turno: 'M', persona: 'JUANJO', horas: 2.5 }]);
assert.equal(hojas.get('Planning').filas.length, 2, 'reemplazar vacía antes de escribir');

// Si Google falla, el cambio se deshace en la app
const real = globalThis.fetch;
globalThis.fetch = async () => ({ ok: false, status: 500, json: async () => ({ error: { message: 'fallo' } }) });
await assert.rejects(almacen.crear('visitantes', { fecha: '2026-11-14', visitantes: 9 }), /fallo/);
assert.equal(almacen.lista('visitantes').length, 1, 'deshace el cambio si no se pudo guardar');
globalThis.fetch = async () => ({ ok: false, status: 401, json: async () => ({}) });
await assert.rejects(almacen.borrar('visitantes', almacen.lista('visitantes')[0].id), { name: 'SesionCaducada' });
globalThis.fetch = real;

// Una segunda carga lee lo mismo que hay en memoria
const otro = new Almacen(new AdaptadorSheets(new Google('cliente'), 'ID'));
await otro.cargar();
const porId = (l) => [...l].sort((a, b) => a.id.localeCompare(b.id)); // el orden de las filas puede variar; las pantallas ordenan por fecha
for (const c of ['visitantes', 'auditorio', 'planning']) assert.deepEqual(porId(otro.lista(c)), porId(almacen.lista(c)), `relectura de ${c}`);
console.log(`Adaptador de Sheets: todo correcto (${peticiones.length} peticiones imitadas).`);
