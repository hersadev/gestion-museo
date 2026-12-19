// Prueba el adaptador de Google Sheets contra una imitación en memoria de la API (no contra Google de verdad):
// comprueba que las peticiones que hace la app dejan la hoja como se espera.
// Uso: node tests/sheets.mjs
import assert from 'node:assert/strict';
import { Google, AdaptadorSheets } from '../js/sheets.js';
Google.espera = 1; // reintentos sin esperar de verdad
import { Almacen } from '../js/store.js';
import { COLECCIONES } from '../js/schema.js';
import { hojaFalsa, conSesion } from './hoja-falsa.mjs';

// --- hoja de cálculo falsa ---
// Una pestaña que ya existía, con una columna extra añadida a mano y una fila en blanco en medio.
const falsa = hojaFalsa({ Auditorio: [['id', 'fecha', 'actividad', 'MI NOTA'], ['a1', '2026-01-09', 'Ensayo', 'no tocar'], [], ['a2', '2026-01-10', 'Charla', 'tampoco']] });
const { hojas, peticiones } = falsa;
conSesion();
globalThis.fetch = falsa.fetch;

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
assert.deepEqual(hojas.get('Visitantes').filas[1].filter(Boolean), ['(borrado)'], 'borrar vacía la fila y la marca, sin quitarla');
assert.equal(hojas.get('Visitantes').filas[2][7], 'MURCIA', 'y no toca la de debajo');
await almacen.actualizar('auditorio', 'a1', {}); // sin campos que cambiar: no escribe nada
await almacen.borrar('auditorio', 'a1');
assert.equal(hojas.get('Auditorio').filas[1][3], '', 'al borrar se vacían también las columnas añadidas a mano');
await assert.rejects(almacen.actualizar('visitantes', almacen.lista('visitantes')[0].id.replace(/.$/, '_'), {}), /ya no existe/);

await almacen.reemplazar('planning', [{ fecha: '2026-11-14', turno: 'M', persona: 'MARÍA', horas: 2.5 }, { fecha: '2026-11-14', turno: 'T', persona: 'JUANJO', horas: 2.5 }]);
await almacen.reemplazar('planning', [{ fecha: '2026-11-15', turno: 'M', persona: 'JUANJO', horas: 2.5 }]);
const leerPlanning = async () => { const x = new Almacen(new AdaptadorSheets(new Google('cliente'), 'ID')); await x.cargar(); return x.lista('planning').map((p) => `${p.fecha} ${p.persona}`); };
assert.deepEqual(await leerPlanning(), ['2026-11-15 JUANJO'], 'reemplazar deja solo lo nuevo');
assert.ok(hojas.get('Planning').filas.length <= 3, 'y limpia las filas borradas');

// Si Google falla, el cambio se deshace en la app
const real = globalThis.fetch;
globalThis.fetch = async () => ({ ok: false, status: 500, json: async () => ({ error: { message: 'fallo' } }) });
await assert.rejects(almacen.crear('visitantes', { fecha: '2026-11-14', visitantes: 9 }), /fallo/);
assert.equal(almacen.lista('visitantes').length, 1, 'deshace el cambio si no se pudo guardar');
globalThis.fetch = async () => ({ ok: false, status: 401, json: async () => ({}) });
await assert.rejects(almacen.borrar('visitantes', almacen.lista('visitantes')[0].id), { name: 'SesionCaducada' });
globalThis.fetch = real;

// Varias escrituras a la vez: van en cola y cada una encuentra su fila
const [x1, x2, x3] = await almacen.crearVarios('visitantes', [1, 2, 3].map((n) => ({ fecha: '2026-11-16', visitantes: n })));
await Promise.all([almacen.borrar('visitantes', x1.id), almacen.actualizar('visitantes', x3.id, { visitantes: 30 }), almacen.borrar('visitantes', x2.id)]);
const visH = () => hojas.get('Visitantes').filas.slice(1);
assert.deepEqual(visH().filter((f) => f[1] === '2026-11-16').map((f) => f[5]), [30], 'escrituras simultáneas: borra las dos filas buenas y actualiza la tercera');

// Lotes: varios borrados y actualizaciones en un solo envío
const otros = await almacen.crearVarios('visitantes', [4, 5, 6, 7].map((n) => ({ fecha: '2026-11-17', visitantes: n })));
let antes = peticiones.length;
await almacen.borrarVarios('visitantes', [otros[0].id, otros[2].id]);
assert.equal(peticiones.slice(antes).filter((p) => p.includes('batchUpdate')).length, 1, 'borrarVarios: un solo envío');
assert.deepEqual(visH().filter((f) => f[1] === '2026-11-17').map((f) => f[5]), [5, 7], 'borrarVarios quita las filas correctas');
antes = peticiones.length;
await almacen.actualizarVarios('visitantes', [{ id: otros[1].id, cambios: { visitantes: 50 } }, { id: otros[3].id, cambios: { visitantes: 70 } }]);
assert.equal(peticiones.slice(antes).filter((p) => p.includes('values:batchUpdate')).length, 1, 'actualizarVarios: un solo envío');
assert.deepEqual(visH().filter((f) => f[1] === '2026-11-17').map((f) => f[5]), [50, 70]);

// Un lote avisa a las pantallas una sola vez
let avisos = 0; const quitarOyente = almacen.alCambiar((t) => { if (t === 'datos') avisos++; });
await almacen.lote(async () => { await almacen.actualizar('visitantes', otros[1].id, { visitantes: 51 }); await almacen.actualizar('visitantes', otros[3].id, { visitantes: 71 }); });
assert.equal(avisos, 1, 'lote: un solo aviso'); quitarOyente();

// reemplazar añade antes de borrar: si añadir falla, la pestaña sigue como estaba
const plAntes = JSON.stringify(hojas.get('Planning').filas);
const real0 = globalThis.fetch;
globalThis.fetch = async (url, op = {}) => (String(url).includes(':append') ? { ok: false, status: 500, json: async () => ({ error: { message: 'fallo al escribir' } }) } : real0(url, op));
await assert.rejects(almacen.reemplazar('planning', [{ fecha: '2026-12-01', turno: 'M', persona: 'X', horas: 1 }]), /fallo al escribir/);
globalThis.fetch = real0;
assert.equal(JSON.stringify(hojas.get('Planning').filas), plAntes, 'reemplazar fallido no deja la pestaña vacía');
assert.equal(almacen.lista('planning').length, 1, 'y en la app sigue lo de antes');
await almacen.reemplazar('planning', []);
assert.deepEqual(await leerPlanning(), [], 'reemplazar con nada lo borra todo');
await almacen.reemplazar('planning', [{ fecha: '2026-11-15', turno: 'M', persona: 'JUANJO', horas: 2.5 }]);

// Si falla un cambio, se deshace solo ese (no los que se hicieron mientras tanto)
const yy = almacen.lista('visitantes').find((r) => r.id === x3.id);
let fallar = true;
globalThis.fetch = async (url, op = {}) => (fallar && op.method === 'POST' && String(url).includes(':append') ? { ok: false, status: 500, json: async () => ({ error: { message: 'fallo' } }) } : real0(url, op));
const p1 = almacen.crear('visitantes', { fecha: '2026-11-18', visitantes: 8 });
const p2 = almacen.actualizar('visitantes', yy.id, { observaciones: 'ok' });
await assert.rejects(p1, /fallo/); await p2; fallar = false;
globalThis.fetch = real0;
assert.equal(almacen.lista('visitantes').find((r) => r.id === yy.id).observaciones, 'ok', 'deshacer un alta no deshace otra actualización');
assert.ok(!almacen.lista('visitantes').some((r) => r.fecha === '2026-11-18'));

// Google pide esperar (429): se reintenta solo
let veces = 0;
globalThis.fetch = async (url, op = {}) => (op.method === 'POST' && veces++ < 2 ? { ok: false, status: 429, json: async () => ({}) } : real0(url, op));
await almacen.crear('auditorio', { fecha: '2026-11-21', actividad: 'Reintento', asistentes: 5 });
globalThis.fetch = real0;
assert.equal(veces, 3, 'dos 429 y a la tercera va');
assert.equal(hojas.get('Auditorio').filas.filter((f) => f[2] === 'Reintento').length, 1, 'y no se duplica');

// Fechas y horas escritas a mano en la hoja (números de serie) y filas duplicadas
hojas.get('Auditorio').filas.push(['a9', 46344, 'A mano', '', '', 0.4375, 10, ''], ['a9', 46344, 'A mano', '', '', 0.4375, 10, '']);
const leido = new Almacen(new AdaptadorSheets(new Google('cliente'), 'ID')); await leido.cargar();
const a9 = leido.lista('auditorio').filter((r) => r.id === 'a9');
assert.equal(a9.length, 1, 'una fila duplicada cuenta una vez');
assert.equal(a9[0].fecha, '2026-11-18', 'número de serie → fecha'); assert.equal(a9[0].hora, '10:30', 'fracción del día → hora');
hojas.get('Auditorio').filas.splice(-2);

// Una segunda carga lee lo mismo que hay en memoria
const otro = new Almacen(new AdaptadorSheets(new Google('cliente'), 'ID'));
await otro.cargar();
const porId = (l) => [...l].sort((a, b) => a.id.localeCompare(b.id)); // el orden de las filas puede variar; las pantallas ordenan por fecha
for (const c of ['visitantes', 'auditorio', 'planning']) assert.deepEqual(porId(otro.lista(c)), porId(almacen.lista(c)), `relectura de ${c}`);
console.log(`Adaptador de Sheets: todo correcto (${peticiones.length} peticiones imitadas).`);
