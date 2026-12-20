// Datos Estadísticos: una cabecera de día con el nombre pero sin la fecha (se olvidó escribirla) no hace que sus
// registros se sumen al día anterior: se toma el siguiente día con ese nombre dentro del mes.
// Uso: node tests/importar-fechas.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { importarEstadisticos } from '../js/excel.js';

const XLSX = createRequire(import.meta.url)('../vendor/xlsx.full.min.js');
const cab = ['DÍA SEMANA', 'FECHA', 'M/T', 'HORA', 'CONTACTO', 'VISITANTES', 'EDAD', 'PROCEDENCIA', 'TIPO', 'CATEGORIA', 'CONOCIDO', 'OBSERVACIONES'];
const fila = (dia, fecha, n) => [dia, fecha, 'M', '10:30', 'P', n, 'G', 'MOLINA', 'R', 'L', 'Y', ''];
const ws = XLSX.utils.aoa_to_sheet([
  cab,
  fila('MARTES', '15/12/2026', 36), fila('', '', 2),
  fila('MIÉRCOLES', '', 27), fila('', '', 4), // sin fecha: es el 16
  fila('JUEVES', '17/12/2026', 20),
  fila('LUNES', '', 3), // sin fecha y el siguiente lunes (21) es del mes: el 21
]);
const r = importarEstadisticos(XLSX, { SheetNames: ['DICIEMBRE'], Sheets: { DICIEMBRE: ws } }, 2026);
const porDia = {}; for (const x of r.registros) porDia[x.fecha] = (porDia[x.fecha] || 0) + x.visitantes;
assert.deepEqual(porDia, { '2026-12-15': 38, '2026-12-16': 31, '2026-12-17': 20, '2026-12-21': 3 });
assert.equal(r.avisos.filter((a) => a.includes('sin fecha; se toma')).length, 2, 'y lo avisa');

// Al principio de la hoja, sin ningún día antes: el primero del mes con ese nombre.
const ws2 = XLSX.utils.aoa_to_sheet([cab, fila('MIÉRCOLES', '', 5), fila('JUEVES', '', 1)]);
const r2 = importarEstadisticos(XLSX, { SheetNames: ['DICIEMBRE'], Sheets: { DICIEMBRE: ws2 } }, 2026);
assert.deepEqual(r2.registros.map((x) => x.fecha), ['2026-12-02', '2026-12-03']);

// Si el siguiente día con ese nombre ya es del mes que viene, no se inventa: se avisa.
const ws3 = XLSX.utils.aoa_to_sheet([cab, fila('MARTES', '29/12/2026', 5), fila('LUNES', '', 1)]);
const r3 = importarEstadisticos(XLSX, { SheetNames: ['DICIEMBRE'], Sheets: { DICIEMBRE: ws3 } }, 2026);
assert.deepEqual(r3.registros.map((x) => x.fecha), ['2026-12-29', '2026-12-29']);
assert.ok(r3.avisos.some((a) => a.includes('no se sabe qué día es')));

console.log('Fechas de Datos Estadísticos: todo correcto.');
