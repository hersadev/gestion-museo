// Espacios extra de un mes: solo existen en su mes (como opción y en las estadísticas), se ponen solos a las visitas
// cuyas observaciones los nombran, se pueden añadir y quitar desde dos ordenadores y se aplican al importar.
// Uso: node tests/espacios-mes.mjs
import assert from 'node:assert/strict';
import { codigoEspacio, extrasDelMes, espaciosDelMes, conExtras, anadirEspacio, quitarEspacio, sinEspacioPorObservaciones, nombreDeCodigo } from '../js/espacios.js';
import { calcular } from '../js/stats.js';
import { ScriptHoja, AdaptadorSheets } from '../js/sheets.js';
import { Almacen } from '../js/store.js';
import { COLECCIONES, CODIGOS } from '../js/schema.js';
import { hojaFalsa, conexion } from './hoja-falsa.mjs';

ScriptHoja.espera = 1;

// 1. Códigos y listas.
assert.equal(codigoEspacio('Escape box'), 'ESCAPE_BOX');
assert.equal(codigoEspacio('  Cuentacuentos  (niños) '), 'CUENTACUENTOS_NINOS');
const lista = [
  { id: 'b', fecha: '2026-11-01', codigo: 'ESCAPE_BOX', nombre: 'Escape box' },
  { id: 'a', fecha: '2026-11-01', codigo: 'ESCAPE_BOX', nombre: 'Escape box' }, // el otro ordenador lo añadió a la vez
  { id: 'c', fecha: '2026-11-01', codigo: 'CUENTACUENTOS', nombre: 'Cuentacuentos' },
  { id: 'd', fecha: '2026-06-01', codigo: 'GYMKHANA', nombre: 'Gymkhana' },
];
assert.deepEqual(extrasDelMes(lista, '2026-11').map((e) => e.codigo), ['ESCAPE_BOX', 'CUENTACUENTOS'], 'sin repetir');
assert.deepEqual(espaciosDelMes(lista, '2026-12'), CODIGOS.espacio, 'un mes sin extras: solo los de siempre');
assert.equal(espaciosDelMes(lista, '2026-11').length, CODIGOS.espacio.length + 2);
assert.equal(nombreDeCodigo('ESCAPE_BOX', espaciosDelMes(lista, '2026-11')), 'Escape box');
assert.equal(nombreDeCodigo('OTRO_SITIO', []), 'OTRO SITIO', 'uno que ya no existe se ve por su código');

// 2. Se ponen a las visitas de su mes que los nombran (también junto a otro espacio), y a ninguna más.
const vis = [
  { id: '1', fecha: '2026-11-05', visitantes: 4, observaciones: 'ESCAPE BOX', espacio: '' },
  { id: '2', fecha: '2026-11-06', visitantes: 2, observaciones: 'ESCAPE BOX Y MUS', espacio: 'MUS' },
  { id: '3', fecha: '2026-11-07', visitantes: 9, observaciones: 'MUS', espacio: 'MUS' },
  { id: '4', fecha: '2026-06-10', visitantes: 5, observaciones: 'ESCAPE BOX', espacio: '' }, // junio no lo tiene
  { id: '5', fecha: '2026-11-08', visitantes: 3, observaciones: 'INFO AUDITORIO', espacio: '' },
];
const con = conExtras(vis, lista);
assert.deepEqual(con.map((v) => v.espacio), ['ESCAPE_BOX', 'MUS, ESCAPE_BOX', 'MUS', '', '']);
assert.equal(con[2], vis[2], 'las que no cambian son las mismas');

// 3. Estadísticas: el extra sale solo en su mes.
const s11 = calcular({ visitantes: con, espaciosMes: lista }, 2026, 11), s6 = calcular({ visitantes: con, espaciosMes: lista }, 2026, 6);
const fila = (s, c) => s.espacios.filas.find((f) => f.codigo === c);
assert.equal(fila(s11, 'ESCAPE_BOX').n, 6);
assert.equal(fila(s11, 'ESCAPE_BOX').etiqueta, 'Escape box');
assert.equal(fila(s11, 'CUENTACUENTOS').n, 0, 'sale aunque este mes nadie haya ido');
assert.equal(fila(s6, 'ESCAPE_BOX'), undefined, 'en junio no sale');
assert.equal(s11.espacios.sinDato, 3);

// 4. Propuestas: lo que pone en observaciones en las visitas del mes sin espacio.
assert.deepEqual(sinEspacioPorObservaciones(vis, '2026-11').map((g) => [g.texto, g.personas]), [['ESCAPE BOX', 4], ['INFO AUDITORIO', 3]]);

// 5. Con la hoja y dos ordenadores.
{
  const f = hojaFalsa(Object.fromEntries(Object.values(COLECCIONES).map((d) => [d.hoja, [[...d.campos]]])));
  globalThis.fetch = f.fetch;
  const nuevo = async () => { const a = new Almacen(new AdaptadorSheets(conexion())); await a.cargar(); return a; };
  const A = await nuevo();
  await A.crearVarios('visitantes', vis.map((v) => ({ ...v, id: `v${v.id}` })));
  const B = await nuevo();
  // Los dos lo añaden a la vez: sale una vez y las visitas lo llevan una vez.
  await Promise.all([anadirEspacio(A, '2026-11', 'Escape box'), anadirEspacio(B, '2026-11', 'escape  BOX')]);
  let C = await nuevo();
  assert.deepEqual(extrasDelMes(C.lista('espaciosMes'), '2026-11').map((e) => e.codigo), ['ESCAPE_BOX']);
  assert.deepEqual(C.lista('visitantes').map((v) => v.espacio), ['ESCAPE_BOX', 'MUS, ESCAPE_BOX', 'MUS', '', '']);
  // Uno de los de siempre no se puede añadir como extra.
  await assert.rejects(anadirEspacio(A, '2026-11', 'Museo'), /de siempre/);
  await assert.rejects(anadirEspacio(A, '2026-11', ' '), /nombre/);
  // Quitarlo lo desmarca de las visitas (las del otro espacio se quedan con él).
  await quitarEspacio(B, '2026-11', 'ESCAPE_BOX');
  C = await nuevo();
  assert.deepEqual(extrasDelMes(C.lista('espaciosMes'), '2026-11'), []);
  assert.deepEqual(C.lista('visitantes').map((v) => v.espacio), ['', 'MUS', 'MUS', '', '']);
}

console.log('Espacios extra del mes: todo correcto.');
