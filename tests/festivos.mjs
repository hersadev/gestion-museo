// Festivos del planning: se leen del Excel (días en rojo), se marcan y desmarcan desde dos ordenadores a la vez y al
// importar solo se sustituyen los de los meses del Excel.
// Uso: node tests/festivos.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { importarPlanning, esRojo } from '../js/excel.js';
import { ScriptHoja, AdaptadorSheets } from '../js/sheets.js';
import { Almacen } from '../js/store.js';
import { COLECCIONES } from '../js/schema.js';
import { marcarFestivo, esFestivo } from '../js/views/planning.js';
import { combinarFestivos } from '../js/views/ajustes.js';
import { hojaFalsa, conexion } from './hoja-falsa.mjs';

const XLSX = createRequire(import.meta.url)('../vendor/xlsx.full.min.js');
ScriptHoja.espera = 1;

// 1. Lectura del Excel: como la plantilla del planning, con los colores que pone SheetJS al leer con cellStyles.
{
  const relleno = (rgb) => ({ patternType: 'solid', fgColor: { rgb }, bgColor: { rgb } });
  const ws = XLSX.utils.aoa_to_sheet([
    [46023], // 1/1/2026: la hoja es de enero de 2026
    ['', 'LUNES 5', '', 'MARTES 6', '', 'MIÉRCOLES 7', '', 'JUEVES 8', ''],
    ['mañana', 'CRISTINA', 4, 'CERRADO', '', 'MARÍA', 4, 'ALBA', 4],
    ['tarde', 'ALBA', 2.5, '', '', 'JUANJO', 2.5, 'CERRADO', ''],
  ]);
  ws.B2.s = relleno('000000');
  ws.D2.s = relleno('FF0000'); // cabecera roja: festivo
  ws.F2.s = relleno('000000');
  ws.F4.s = relleno('FF0000'); ws.G4.s = relleno('FF0000'); // celdas rojas bajo una cabecera negra: festivo también
  ws.B3.s = relleno('FF69B4'); // el rosa de una persona: no
  ws.H4.s = relleno('EA9999'); // el rosa de «CERRADO»: no
  ws.H3.s = relleno('FF9900'); // naranja: no
  const wb = { SheetNames: ['ENERO26'], Sheets: { ENERO26: ws } };
  const r = importarPlanning(XLSX, wb, 2026);
  assert.deepEqual(r.festivos.map((f) => f.fecha), ['2026-01-06', '2026-01-07']);
  assert.ok(r.festivos.every((f) => f.id && f.nombre === ''));
  assert.equal(r.registros.length, 7, 'los turnos se leen igual que antes');
  // Leído sin colores (p. ej. un Excel guardado por otro programa), simplemente no hay festivos.
  for (const c of Object.values(ws)) if (c && typeof c === 'object') delete c.s;
  assert.deepEqual(importarPlanning(XLSX, wb, 2026).festivos, []);
  assert.equal(esRojo({ s: { patternType: 'none', fgColor: { rgb: 'FF0000' } } }), false, 'sin relleno no cuenta');
  assert.equal(esRojo({ s: { patternType: 'solid', fgColor: { rgb: 'FFE00000' } } }), true, 'con canal alfa delante');
}

// 2. Dos ordenadores con la misma hoja.
const nuevo = (f) => { const a = new Almacen(new AdaptadorSheets(conexion())); return a.cargar().then(() => a); };
{
  const f = hojaFalsa(Object.fromEntries(Object.values(COLECCIONES).map((d) => [d.hoja, [[...d.campos]]])));
  globalThis.fetch = f.fetch;
  const [A, B] = [await nuevo(f), await nuevo(f)];
  // Los dos marcan el mismo día a la vez: es festivo (aunque quede apuntado dos veces).
  await Promise.all([marcarFestivo(A, '2026-12-08', true), marcarFestivo(B, '2026-12-08', true)]);
  const C = await nuevo(f);
  assert.ok(esFestivo(C, '2026-12-08'));
  // Uno lo marca otra vez sin haber actualizado: no se repite.
  const antes = C.lista('festivos').length;
  await marcarFestivo(A, '2026-12-08', true);
  await C.refrescar(['festivos']);
  assert.equal(C.lista('festivos').length, antes, 'marcar un festivo que ya está no lo repite');
  // B lo desmarca: deja de serlo del todo, aunque estuviera apuntado dos veces.
  await marcarFestivo(B, '2026-12-08', false);
  const D = await nuevo(f);
  assert.ok(!esFestivo(D, '2026-12-08'), 'desmarcar quita todas las marcas del día');
  // Marcar uno y desmarcar otro a la vez, días distintos: los dos cambios se quedan.
  await marcarFestivo(A, '2026-12-25', true);
  await Promise.all([marcarFestivo(A, '2026-12-06', true), marcarFestivo(B, '2026-12-25', false)]);
  const E = await nuevo(f);
  assert.deepEqual(E.lista('festivos').map((x) => x.fecha), ['2026-12-06']);
}

// 3. Importar: se sustituyen los festivos de los meses del Excel y los demás se quedan.
{
  const almacen = { lista: () => [{ id: 'a', fecha: '2026-01-06' }, { id: 'b', fecha: '2026-02-28' }, { id: 'c', fecha: '2027-01-01' }] };
  const l = { meses: ['2026-01'], festivos: [{ id: 'n1', fecha: '2026-01-01' }, { id: 'n2', fecha: '2026-03-19' }] };
  assert.deepEqual(combinarFestivos({ almacen }, l).map((f) => f.id), ['b', 'c', 'n1', 'n2'], 'enero y marzo, como en el Excel; febrero y 2027, como estaban');
}

console.log('Festivos: todo correcto.');
