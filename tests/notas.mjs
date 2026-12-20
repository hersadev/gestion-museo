// Notas del mes del planning: se leen del Excel (lo escrito a la derecha del calendario), se guardan desde dos
// ordenadores a la vez sin que queden dos notas del mismo mes, y al importar solo se tocan los meses que traen notas.
// Uso: node tests/notas.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { importarPlanning } from '../js/excel.js';
import { ScriptHoja, AdaptadorSheets } from '../js/sheets.js';
import { Almacen } from '../js/store.js';
import { COLECCIONES } from '../js/schema.js';
import { guardarNota, notaDelMes } from '../js/views/planning.js';
import { combinarNotas } from '../js/views/ajustes.js';
import { hojaFalsa, conexion } from './hoja-falsa.mjs';

const XLSX = createRequire(import.meta.url)('../vendor/xlsx.full.min.js');
ScriptHoja.espera = 1;

// 1. Del Excel: lo que hay de la columna P en adelante, fila a fila, y los nombres escritos de otra forma.
{
  const filas = [
    [46023],
    ['', 'LUNES 5', '', 'MARTES 6', '', '', '', '', '', '', '', '', '', '', '', '', 'TALLERES'],
    ['mañana', 'JUANJO JOSÉ', 4, 'MARIA', 4, '', '', '', '', '', '', '', '', '', '', '', '15, 16 y 21', 'Cristina PNR 22'],
    ['tarde', 'CRISTINA', 2.5, '', '', '', '', '', '', '', '', '', '', '', '', '', '   '],
  ];
  const wb = { SheetNames: ['ENERO26', 'FEBRERO'], Sheets: { ENERO26: XLSX.utils.aoa_to_sheet(filas), FEBRERO: XLSX.utils.aoa_to_sheet([[46054], ['', 'LUNES 2']]) } };
  const r = importarPlanning(XLSX, wb, 2026);
  assert.deepEqual(r.notas.map(({ fecha, texto }) => ({ fecha, texto })), [{ fecha: '2026-01-01', texto: 'TALLERES\n15, 16 y 21\nCristina PNR 22' }], 'una nota por mes con notas; febrero no trae');
  assert.deepEqual(r.registros.map((p) => p.persona), ['JUANJO', 'MARÍA', 'CRISTINA'], 'JUANJO JOSÉ es JUANJO y MARIA es MARÍA');
}

// 2. Dos ordenadores con la misma hoja.
const nuevo = async () => { const a = new Almacen(new AdaptadorSheets(conexion())); await a.cargar(); return a; };
{
  const f = hojaFalsa(Object.fromEntries(Object.values(COLECCIONES).map((d) => [d.hoja, [[...d.campos]]])));
  globalThis.fetch = f.fetch;
  const [A, B] = [await nuevo(), await nuevo()];
  // Los dos escriben la nota de un mes que no tenía, a la vez: queda una sola, entera, de uno de los dos.
  await Promise.all([guardarNota(A, '2026-12', 'Cristina PNR 4'), guardarNota(B, '2026-12', 'TALLERES: jueves 3')]);
  let C = await nuevo();
  assert.equal(C.lista('notas').length, 1, 'una sola nota del mes');
  assert.ok(['Cristina PNR 4', 'TALLERES: jueves 3'].includes(notaDelMes(C, '2026-12')));
  // Los dos ven lo mismo al actualizar.
  await A.refrescar(['notas']); await B.refrescar(['notas']);
  assert.equal(notaDelMes(A, '2026-12'), notaDelMes(B, '2026-12'));
  // B la cambia sin haber actualizado después: se queda lo de B, y sigue habiendo una.
  await guardarNota(B, '2026-12', 'Cristina PNR 4\nTALLERES: jueves 3');
  C = await nuevo();
  assert.equal(notaDelMes(C, '2026-12'), 'Cristina PNR 4\nTALLERES: jueves 3', 'con saltos de línea');
  assert.equal(C.lista('notas').length, 1);
  // Notas de meses distintos a la vez: cada una en su mes.
  await Promise.all([guardarNota(A, '2027-01', 'enero'), guardarNota(B, '2027-02', 'febrero')]);
  C = await nuevo();
  assert.deepEqual(['2026-12', '2027-01', '2027-02'].map((m) => notaDelMes(C, m)), ['Cristina PNR 4\nTALLERES: jueves 3', 'enero', 'febrero']);
  // Vaciarla la borra.
  await guardarNota(A, '2027-01', '   ');
  C = await nuevo();
  assert.equal(notaDelMes(C, '2027-01'), '');
  assert.equal(C.lista('notas').length, 2);
}

// 3. Importar: los meses que traen notas en el Excel quedan como en el Excel; los demás, como estaban.
{
  const almacen = { lista: () => [{ id: 'a', fecha: '2026-01-01', texto: 'de la app, enero' }, { id: 'b', fecha: '2026-02-01', texto: 'de la app, febrero' }] };
  const l = { meses: ['2026-01', '2026-02'], notas: [{ id: 'n', fecha: '2026-01-01', texto: 'del Excel' }] };
  assert.deepEqual(combinarNotas({ almacen }, l).map((n) => n.id), ['b', 'n'], 'febrero no trae notas en el Excel: se conserva la de la app');
}

console.log('Notas del mes: todo correcto.');
