// Talleres en el informe del mes: asistentes, edades de los participantes y si vienen por primera vez o repiten,
// y la pista de «Repite» al inscribir a alguien que ya vino a un taller anterior.
// Uso: node tests/talleres-informe.mjs
import assert from 'node:assert/strict';
import { talleresDelMes, textoTalleres, vinoAntes, nombreClave, pideEdades } from '../js/talleres.js';

const reservas = [
  { id: 'esc', tipo: 'TALLER', publico: 'escolar', fecha: '2027-01-13', hora: '10:30', actividad: 'ESCRITURA MEDIEVAL', descripcion: 'Nombres con tipografía gótica', plazas: 30, reales: 3 },
  { id: 'fam', tipo: 'TALLER', acompanados: 'si', fecha: '2027-01-28', hora: '11:00', actividad: 'TORRES MÁGICAS', descripcion: 'Lapiceros con forma de torre', plazas: 10, reales: 5 },
  { id: 'esc', tipo: 'TALLER', fecha: '2027-01-01', estado: 'cancelada', actividad: 'CANCELADO', plazas: 5, reales: '' },
  { id: 'esc', tipo: 'ESCAPE ROOM', fecha: '2027-01-21', actividad: 'El Meteorito', plazas: 20, reales: 17 },
  { id: 'oct', tipo: 'TALLER', acompanados: 'si', fecha: '2026-12-10', actividad: 'MÁSCARAS', plazas: 10, reales: 2 },
  { id: 'dic', tipo: 'TALLER', fecha: '2027-02-05', actividad: 'NAVIDAD', plazas: 10, reales: '' },
].map((r, n) => ({ estado: 'confirmada', publico: '', acompanados: 'no', descripcion: '', hora: '', ...r, id: `${r.id}${n}` }));
const [esc, fam, , escape, oct, dic] = reservas;
const ins = (reservaId, nombre, presentado, edad, repite, adultos = 0) => ({ id: `${reservaId}-${nombre}`, reservaId, nombre, presentado, edad, repite, ninos: 1, adultos, procedencia: 'MOLINA', asistentes: '' });
const inscritos = [
  ins(esc.id, 'Ana', 'si', 7, 'no'), ins(esc.id, 'Luis', 'si', 7, 'si'), ins(esc.id, 'Eva', 'si', 8, 'no'), ins(esc.id, 'Iván', 'no', 8, 'no'),
  ins(fam.id, 'Hugo', 'si', 5, 'si', 1), ins(fam.id, 'Sara', 'si', '', '', 1), ins(fam.id, 'Leo', '', 6, 'no', 1),
  ins(oct.id, 'José  Pérez', 'si', 6, 'no', 1), ins(oct.id, 'Marta', 'no', 6, 'no', 1),
  ins(dic.id, 'Jose Perez', 'si', 6, 'si'),
];

const r = talleresDelMes({ reservas, inscritos }, 2027, 1);
assert.equal(r.talleres.length, 3, 'los de enero, sin el cancelado');
assert.deepEqual(r.grupos.map((g) => g.clave), ['escolar', 'familiar', 'ESCAPE ROOM'], 'escolares, familiares y luego las demás actividades');

const de = (t) => r.talleres.find((x) => x.taller.id === t.id);
const [xe, xf, xr] = [de(esc), de(fam), de(escape)];
assert.deepEqual(r.talleres.map((x) => x.taller.id), [esc.id, escape.id, fam.id], 'por fecha');
assert.equal(xe.participantes, 3, 'solo los que vinieron');
assert.deepEqual(xe.edades, [{ edad: 7, n: 2 }, { edad: 8, n: 1 }]);
assert.deepEqual([xe.primera, xe.repiten, xe.sinVez, xe.sinEdad], [2, 1, 0, 0]);
assert.equal(xf.asistentes, 5);
assert.equal(xf.acompanantes, 2, 'los acompañantes de los que vinieron');
assert.equal(xf.sinMarcar, 1, 'Leo está sin marcar');
assert.deepEqual([xf.sinEdad, xf.sinVez, xf.primera, xf.repiten], [1, 1, 0, 1]);
assert.equal(xr.participantes, 0, 'el escape room no tiene lista');
assert.equal(xr.asistentes, 17, 'pero sí su total');
assert.equal(r.asistentes, 3 + 5 + 17);
assert.deepEqual([r.participantes, r.primera, r.repiten, r.sinVez], [5, 2, 2, 1]);
assert.deepEqual(r.edades, [{ edad: 5, n: 1 }, { edad: 7, n: 2 }, { edad: 8, n: 1 }]);

const texto = textoTalleres(r);
for (const linea of [
  'TALLERES ESCOLARES ENERO',
  'Fecha: 13/01/2027',
  'Número total asistentes: 3',
  'Temática: ESCRITURA MEDIEVAL',
  'Desarrollo del taller: Nombres con tipografía gótica',
  'Edades de los participantes: 7 años: 2; 8 años: 1',
  'Participantes que vienen por primera vez o repiten: primera vez: 2 (66,7%); repiten: 1 (33,3%)',
  'TALLERES FAMILIARES ENERO',
  'Número total asistentes: 5 (2 participantes y 2 acompañantes)',
  'Edades de los participantes: 5 años: 1 (sin edad apuntada: 1)',
  'Participantes que vienen por primera vez o repiten: primera vez: 0 (0%); repiten: 1 (50%); sin dato: 1',
  'ESCAPE ROOM ENERO',
  'Edades de los participantes: sin datos',
  'RESUMEN DE TALLERES ENERO 2027',
  '3 talleres · 25 asistentes · 5 participantes con lista',
]) assert.ok(texto.split('\n').includes(linea), `falta en el texto: ${linea}\n\n${texto}`);
assert.ok(!texto.includes('CANCELADO'), 'sin talleres cancelados');
assert.match(textoTalleres(talleresDelMes({ reservas, inscritos }, 2026, 8)), /^No hay talleres en agosto de 2026\.$/);

// Pista de «Repite»: alguien con el mismo nombre (sin tildes ni espacios de más) vino a un taller anterior.
assert.equal(nombreClave('  José  PÉREZ '), 'jose perez');
const datos = { reservas, inscritos };
assert.deepEqual(vinoAntes(datos, 'jose perez', '2027-01-28').map((t) => t.id), [oct.id], 'vino a «Máscaras» en diciembre');
assert.deepEqual(vinoAntes(datos, 'Marta', '2027-01-28'), [], 'Marta se inscribió pero no vino');
assert.deepEqual(vinoAntes(datos, 'José Pérez', '2026-12-10'), [], 'solo cuentan los talleres de antes');
assert.deepEqual(vinoAntes(datos, 'Ana', '2027-03-01').map((t) => t.id), [esc.id]);
assert.deepEqual(vinoAntes(datos, 'Ana', '2027-03-01', `${esc.id}-Ana`), [], 'sin contar la propia inscripción al editarla');
assert.deepEqual(vinoAntes(datos, '', '2027-03-01'), []);

assert.ok(pideEdades(esc) && !pideEdades(oct), 'se piden desde enero de 2027');

// Los talleres de 2026: ni edades ni «repite» en el texto, como el informe de siempre.
const d = talleresDelMes({ reservas, inscritos }, 2026, 12);
assert.equal(d.pide, false);
const td = textoTalleres(d);
assert.ok(td.includes('TALLERES FAMILIARES DICIEMBRE') && td.includes('Número total asistentes: 2 (1 participantes y 1 acompañantes)'), td);
assert.ok(!/Edades|repiten/.test(td), `en 2026 no salen las edades ni si repiten:\n${td}`);
console.log('Talleres en el informe: todo correcto.');
