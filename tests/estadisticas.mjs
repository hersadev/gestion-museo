// Cifras de Estadísticas que no salen en el informe: espacios e incidencias.
// Uso: node tests/estadisticas.mjs
import assert from 'node:assert/strict';
import { calcular } from '../js/stats.js';

const v = (n, espacio, fecha = '2026-12-05') => ({ fecha, hora: '10:00', visitantes: n, espacio, procedencia: 'MOLINA' });
const s = calcular({
  visitantes: [v(2, 'MUS'), v(3, 'MUS, EXP'), v(1, 'IMUS'), v(4, 'IEXP, IMUS'), v(5, ''), v(9, 'MUS', '2026-11-30')],
  incidencias: [
    { fecha: '2026-12-01', lugar: 'Sala del meteorito', cumplimiento: 'si', foto: 'no' },
    { fecha: '2026-12-02', lugar: 'Auditorio', cumplimiento: 'no', foto: 'no' },
    { fecha: '2026-12-09', lugar: ' Sala del meteorito ', cumplimiento: 'no', foto: 'si' },
    { fecha: '2026-11-20', lugar: 'Auditorio', cumplimiento: 'no', foto: 'no' },
  ],
}, 2026, 12);

const n = (c) => s.espacios.filas.find((f) => f.codigo === c).n;
assert.equal(s.total, 15, 'solo diciembre');
assert.deepEqual([n('MUS'), n('EXP'), n('IMUS'), n('IEXP'), n('MET')], [5, 3, 5, 4, 0], 'quien va a varios cuenta en cada uno');
assert.equal(s.espacios.sinDato, 5, 'sin espacio');
assert.equal(s.espacios.soloInfo, 5, 'solo a preguntar: los que solo tienen espacios de información');
assert.ok(s.espacios.repartidos);
assert.equal(s.espacios.filas.find((f) => f.codigo === 'IMUS').etiqueta, 'Info MUS');

assert.equal(s.incidencias.total, 3, 'incidencias del mes');
assert.equal(s.incidencias.sinCumplimiento, 2);
assert.equal(s.incidencias.sinFoto, 2);
assert.deepEqual(s.incidencias.lugares, [{ nombre: 'Sala del meteorito', n: 2 }, { nombre: 'Auditorio', n: 1 }], 'por lugar, el de más incidencias primero');
assert.equal(calcular({}, 2026, 12).incidencias.total, 0, 'sin datos no falla');

// Procedencias: cualquier país cuenta como extranjero; lo de España, como español.
const p = (procedencia, n = 1) => ({ fecha: '2026-12-05', hora: '10:00', visitantes: n, procedencia });
const g = calcular({ visitantes: [p('NAMIBIA', 2), p('Kenya'), p('VIETNAM'), p('GRANADA'), p('MOLINA'), p('ESPINARDO'), p('El Llano de Molina'), p('MURCAI')] }, 2026, 12);
assert.equal(g.extranjeros, 4, 'Namibia, Kenia y Vietnam son extranjeros');
assert.equal(g.espanoles, 4, 'Granada es la provincia, no el país');
assert.equal(g.molina, 2, 'una pedanía de Molina cuenta como Molina');
assert.deepEqual(g.municipios, [{ nombre: 'Murcia', n: 1 }], 'Espinardo es Murcia');
const c = calcular({ visitantes: [p('POZO ESTRECHO', 3), p('Santa Lucía'), p('PURIAS', 2), p('LA PALMA'), p('PALMA')] }, 2026, 12);
assert.deepEqual(c.municipios, [{ nombre: 'Cartagena', n: 5 }, { nombre: 'Lorca', n: 2 }], 'pedanías de Cartagena y Lorca');
assert.deepEqual(c.provincias, [{ nombre: 'Baleares', n: 1 }], 'Palma es Mallorca; La Palma, Cartagena');
assert.equal(c.extranjeros, 0, 'Santa Lucía es el barrio de Cartagena, no el país');
assert.deepEqual(g.sinClasificar, [{ nombre: 'MURCAI', n: 1 }], 'lo que no se reconoce sigue avisando');

console.log('Estadísticas de espacios, incidencias y procedencias: todo correcto.');
