// Excel del año de Estadísticas: una hoja por mes, igual que la hoja del mes, solo con lo de ese año,
// y que la app lo vuelve a importar tal cual (como los Excel de Datos Estadísticos de siempre).
// Uso: node tests/excel-anio.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { exportarEstadisticos, exportarAnio, detectar, IMPORTADORES } from '../js/excel.js';
import { MESES, iso, diasDelMes, claveMes } from '../js/schema.js';

const XLSX = createRequire(import.meta.url)('../vendor/xlsx.full.min.js');
const ida = (wb) => XLSX.read(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
const filas = (ws) => XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });

// Visitantes de 2026 (salvo agosto, que se queda vacío) y algunos de 2025 y 2027 que no deben salir.
const vis = [];
let n = 0;
for (let m = 1; m <= 12; m++) {
  if (m === 8) continue;
  for (let d = 1; d <= diasDelMes(2026, m); d += 3) {
    vis.push({ id: `v${++n}`, fecha: iso(2026, m, d), turno: d % 2 ? 'M' : 'T', hora: d % 2 ? '10:15' : '17:40', contacto: 'P', visitantes: (d % 5) + 1,
      edad: 'D', procedencia: 'MOLINA DE SEGURA', tipo: 'R', categoria: 'L', conocido: 'Y', observaciones: d === 1 ? 'GRUPO' : '' });
  }
}
vis.push({ ...vis[0], id: 'otro1', fecha: '2025-12-31' }, { ...vis[0], id: 'otro2', fecha: '2027-01-01' });
const de2026 = vis.filter((v) => v.fecha.startsWith('2026-'));

const wb = ida(exportarAnio(XLSX, vis, 2026));
assert.deepEqual(wb.SheetNames, MESES.map((m) => m.toUpperCase()), 'una hoja por mes, de enero a diciembre');

MESES.forEach((nombre, i) => {
  const mes = ida(exportarEstadisticos(XLSX, vis, 2026, i + 1));
  assert.deepEqual(filas(wb.Sheets[nombre.toUpperCase()]), filas(mes.Sheets[mes.SheetNames[0]]), `${nombre}: igual que la hoja del mes`);
});
const agosto = filas(wb.Sheets.AGOSTO);
assert.equal(agosto.length, 2, 'un mes sin visitantes: la cabecera y el total');
assert.equal(agosto[1][4], 'TOTAL MES');
assert.ok(!filas(wb.Sheets.DICIEMBRE).some((f) => f[1] === '31/12/2025') && !filas(wb.Sheets.ENERO).some((f) => f[1] === '01/01/2027'), 'no entra nada de otros años');

// Se vuelve a importar como un Excel de Datos Estadísticos y salen los mismos visitantes.
assert.equal(detectar(XLSX, wb), 'visitantes', 'se reconoce como Datos Estadísticos');
const r = IMPORTADORES.visitantes(XLSX, wb, 2026);
assert.deepEqual(r.avisos, [], 'sin avisos al importarlo');
const clave = (v) => [v.fecha, v.turno, v.hora, v.contacto, v.visitantes, v.edad, v.procedencia, v.tipo, v.categoria, v.conocido, v.observaciones].join('|');
assert.deepEqual(r.registros.map(clave).sort(), de2026.map(clave).sort(), 'los mismos registros');
for (let m = 1; m <= 12; m++) {
  const k = iso(2026, m, 1).slice(0, 7), suma = (l) => l.filter((v) => claveMes(v.fecha) === k).reduce((s, v) => s + v.visitantes, 0);
  assert.equal(suma(r.registros), suma(de2026), `${MESES[m - 1]}: mismas personas`);
}

console.log(`Excel del año: todo correcto (${de2026.length} registros en 12 hojas, y se vuelve a importar igual).`);
