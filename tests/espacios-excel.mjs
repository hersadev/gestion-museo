// Datos Estadísticos: el espacio de cada visita sale de lo escrito en observaciones. El belén es la exposición
// temporal; lo que no dice a qué espacio fue se queda sin espacio.
// Uso: node tests/espacios-excel.mjs
import assert from 'node:assert/strict';
import { espaciosDeTexto } from '../js/excel.js';

const casos = {
  'MUS': 'MUS', 'MUSEO': 'MUS', 'MUS. CARTEL MOROS Y CRISTIANOS': 'MUS', 'VISITA TEATRALIZADA': 'MUS', 'MURALLA DESDE HALL': 'MUS',
  'BELÉN': 'EXP', 'Belén': 'EXP', 'INAUGURACIÓN BELÉN': 'EXP', 'EXPO TEMPORAL': 'EXP', 'EXPO TMPORAL': 'EXP', 'EXPO GASTROLATA': 'EXP',
  'MUS Y BELÉN': 'MUS, EXP', 'MUSEO Y BELÉN': 'MUS, EXP', 'MUSEO BELÉN Y METEORITO': 'MUS, EXP, MET', 'MUS Y EXP TEMPORAL': 'MUS, EXP',
  'METEORITO': 'MET', 'MUS Y METORITO': 'MUS, MET', 'EXPO TEMPORAL YMETEORITO': 'EXP, MET', 'ESCAPE ROOM METEORITO': 'MET',
  'TALLER': 'TAL', 'MUS+TALLER': 'MUS, TAL', 'TALLER + METEORITO': 'MET, TAL', 'TALLER FAMILIAR': 'TAL',
  'INFO MUS': 'IMUS', 'INFOMUS': 'IMUS', 'INFO METEORITO': 'IMUS', 'INFO BELÉN': 'IEXP', 'INFO EXPO TEMPORAL': 'IEXP',
  'INFO AUDITORIO': '', 'INDO AUDITORIO': '', 'INFO CONCEJALÍA': '', 'INFO MOLINA': '', 'CUENTACUENTOS': '', 'ESCAPE BOX': '', '': '',
};
for (const [texto, esperado] of Object.entries(casos)) assert.equal(espaciosDeTexto(texto), esperado, JSON.stringify(texto));
console.log('Espacios desde las observaciones del Excel: todo correcto.');
