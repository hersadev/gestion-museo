// Comprueba el importador y las estadísticas contra las plantillas reales y las cifras del informe de abril de 2026.
// Uso: node tests/verificar.mjs [carpeta de plantillas] [-v]
import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { detectar, IMPORTADORES, exportarEstadisticos } from '../js/excel.js';
import { calcular, textoInforme } from '../js/stats.js';
import { clasificar } from '../js/geo.js';

const XLSX = createRequire(import.meta.url)('../vendor/xlsx.full.min.js');
const dir = process.argv.slice(2).find((a) => !a.startsWith('-')) || 'Pantillas';
const datos = { visitantes: [], reservas: [], auditorio: [], planning: [] };
const VERBOSO = process.argv.includes('-v');

for (const f of readdirSync(dir).filter((f) => f.endsWith('.xlsx'))) {
  const wb = XLSX.read(readFileSync(join(dir, f)));
  const tipo = detectar(XLSX, wb);
  assert.ok(tipo, `tipo no detectado: ${f}`);
  const r = IMPORTADORES[tipo](XLSX, wb, 2026);
  datos[tipo].push(...r.registros);
  console.log(`\n${f} → ${tipo}: ${r.registros.length} registros, ${r.avisos.length} avisos`);
  if (VERBOSO || r.avisos.length <= 12) r.avisos.forEach((a) => console.log('   aviso:', a)); else console.log('   (usa -v para ver los avisos)');
  for (const t of r.totales || []) {
    console.log(`   ${t.hoja.padEnd(11)} importado ${String(t.importado).padStart(5)} · total en el Excel ${t.enExcel}`);
  }
}

const s = calcular(datos, 2026, 4);
const cod = (g) => Object.fromEntries(s[g].filas.map((f) => [f.codigo, f.n]));
const lista = (l) => Object.fromEntries(l.map((f) => [f.nombre, f.n]));
const dato = {
  total: s.total, espanoles: s.espanoles, extranjeros: s.extranjeros, contacto: cod('contacto'), edad: cod('edad'), conocido: cod('conocido'),
  region: s.region, molina: s.molina, restoRegion: s.restoRegion, municipios: lista(s.municipios), otrasProvincias: s.otrasProvincias,
  provincias: lista(s.provincias), paises: lista(s.paises), tipo: cod('tipo'), categoria: cod('categoria'), vgConReserva: s.vgConReserva,
  semana: Object.fromEntries(s.diasSemana.map((d) => [d.dia, d.n])), turnos: s.turnos, auditorio: s.totalAuditorio, edificio: s.totalEdificio,
};
// Cifras del informe enviado en abril, con las correcciones que salen de sumar bien la hoja:
//  · el subtotal del miércoles 29 (fila 111) dejaba fuera un registro de 1 persona → 468 visitantes, no 467
//    (afecta a: teléfono, edad D, «ya lo conocía», Molina, residentes, información, miércoles y tardes);
//  · en el informe las edades sumaban 489 y los días de la semana 477: Familia son 48 (no 72), 46-65 son 31 (no 29)
//    y los sábados 94 (no 104).
const informe = {
  total: 468, espanoles: 463, extranjeros: 5, contacto: { P: 445, TLF: 15, E: 8 },
  edad: { '<30': 4, '30-45': 7, '46-65': 31, '>65': 19, D: 23, F: 48, G: 336 }, conocido: { P: 252, A: 25, W: 10, OT: 0, Y: 25, O: 156 },
  region: 451, molina: 442, restoRegion: 9, municipios: { Murcia: 6, Lorca: 2, 'Las Torres de Cotillas': 1 }, otrasProvincias: 12,
  provincias: { Barcelona: 4, Madrid: 4, Valencia: 4 }, paises: { Francia: 4, China: 1 }, tipo: { R: 442, '2ªR': 0, V: 9, T: 17 },
  categoria: { VG: 83, L: 229, I: 156 }, vgConReserva: 60,
  semana: { Martes: 148, 'Miércoles': 106, Jueves: 41, Viernes: 57, 'Sábado': 94, Domingo: 22 }, turnos: { M: 230, T: 238 }, auditorio: 2300, edificio: 2768,
};
console.log('\n=== ABRIL 2026: calculado frente al informe (corregido) ===');
let fallos = 0;
for (const k of Object.keys(informe)) {
  const a = JSON.stringify(dato[k]), b = JSON.stringify(informe[k]);
  let ok = true; try { assert.deepEqual(dato[k], informe[k]); } catch { ok = false; fallos++; }
  console.log(`${ok ? '  ok ' : ' DIF '} ${k.padEnd(16)} ${a}${ok ? '' : '   ← informe: ' + b}`);
}
console.log('sin clasificar:', JSON.stringify(s.sinClasificar));

// Procedencias de todo el año que no se saben clasificar
const raras = new Map();
for (const r of datos.visitantes) if (clasificar(r.procedencia).ambito === 'desconocido') raras.set(r.procedencia, (raras.get(r.procedencia) || 0) + 1);
console.log('\nProcedencias sin clasificar en todo el año:', JSON.stringify([...raras]));

// Exportación: el total de la hoja exportada debe volver a importarse igual
const wb2 = XLSX.read(XLSX.write(exportarEstadisticos(XLSX, datos.visitantes, 2026, 4), { type: 'buffer', bookType: 'xlsx' }));
const vuelta = IMPORTADORES.visitantes(XLSX, wb2, 2026);
console.log('\nExportar → reimportar abril:', vuelta.registros.reduce((a, r) => a + r.visitantes, 0), 'visitantes,', vuelta.avisos.length, 'avisos');

console.log('\nReservas por mes:', JSON.stringify(Object.entries(Object.groupBy(datos.reservas, (r) => r.fecha.slice(0, 7))).map(([m, l]) => [m, l.length])));
console.log('Auditorio por mes:', JSON.stringify(Object.entries(Object.groupBy(datos.auditorio, (r) => r.fecha.slice(0, 7))).map(([m, l]) => [m, l.length, l.reduce((a, r) => a + (r.asistentes || 0), 0)])));
const horas = {}; for (const p of datos.planning) if (p.fecha.startsWith('2026-10')) horas[p.persona] = (horas[p.persona] || 0) + (p.horas || 0);
console.log('Planning:', datos.planning.length, 'turnos · horas octubre:', JSON.stringify(horas));
console.log('Planning 20-oct:', JSON.stringify(datos.planning.filter((p) => p.fecha === '2026-10-20').map((p) => [p.turno, p.persona, p.horas])));
if (VERBOSO) console.log('\n' + textoInforme(s));
console.log(fallos ? `\n${fallos} DIFERENCIAS con el informe` : '\nTodo coincide con el informe de abril.');
process.exit(fallos ? 1 : 0);
