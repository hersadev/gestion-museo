// Pegar en Visitantes filas copiadas del Excel de Datos Estadísticos: se copien desde la columna que se copien, con
// la fecha solo en la primera fila de cada día, con los «Total día» y con lo que hay a la derecha de la tabla.
// Uso: node tests/pegar.mjs
import assert from 'node:assert/strict';
import { analizarPegado, columnaInicial, leerTabla } from '../js/pegar.js';

const T = (...filas) => filas.map((f) => f.join('\t')).join('\r\n') + '\r\n';
const dia = '2026-04-20';

// Así sale al copiar las filas enteras de la hoja de abril (columnas A a N): fecha solo en la primera fila del día,
// subtotales con el número y nada más, y el resumen de la derecha (MARTES 148…).
const enteras = T(
  ['DÍA SEMANA', 'FECHA', 'M/T', 'HORA', 'CONTACTO (P, Tlf y E)', 'Nº VISITANTES', ' EDADES   (<30, 30-45, 46-65, >65, F, G y D)', 'PROCEDENCIA', 'TIPO VISITANTE (T, V, R y 2ªR)', 'CATEGORÍA (L, VG e I)', '¿Cómo ha conocido el centro? (P, A, W, OT, Y y O)', 'Observaciones', '', ''],
  ['JUEVES', '2/04/2026', 'M', '12:00', 'P', '3', 'F', 'MOLINA', 'R', 'I', 'O', 'INFO MUS', '', ''],
  ['', '', 'M', '12:25', 'TLF', '1', 'D', 'MOLINA', 'R', 'I', 'O', 'INFO MUS', '', ''],
  ['', '', 'M', '13:00', 'P', '3', 'F', 'MOLINA', 'R', 'VG', 'P', 'METEORITO', '', ''],
  ['', '', '', '', '', '7', '', '', '', '', '', '', '', ''],
  ['SÁBADO', '4/04/2026', 'M', '11:25', 'P', '2', 'F', 'MOLINA', 'R', 'I', 'A', 'INFO MUS', 'MARTES', '148'],
  ['', '', 'T', '18:44', 'P', '3', 'G', 'MOLINA', 'R', 'I', 'O', 'INFO MUS', 'JUEVES', '41'],
  ['', '', '', '', '', '5', '', '', '', '', '', '', 'VIERNES', '57'],
  ['MIÉRCOLES', '8//04/2026', 'M', '13:06', 'E', '1', 'D', 'TORRES COTILLAS', 'V', 'I', 'W', 'INFO MUS', '', ''],
  ['', '', 'M', '13:35', 'P', '2', '30-45', 'BARCELONA', 'T', 'VG', 'A', 'METEORITO', 'VG', '83'],
  ['VIERNES', '10/04/2026', 'M', '10:30', 'P', '36', 'G', 'MOLINA', 'R', 'VG', 'O', 'TALLER Y METEORITO', 'TLF', '14'],
  ['', '', 'T', '17.43', 'TF', '2', '45-65', 'MURCIA', 'V', 'L', 'Y', '', '', ''],
  ['', '', '', '', '', '38', '', '', '', '', '', '', '', ''],
);
const r = analizarPegado(enteras, { dia, espacioDefecto: 'MUS' });
assert.equal(r.error, '');
assert.equal(r.filas.length, 9, 'ni la cabecera ni los «Total día»');
assert.deepEqual(r.registrar.map((x) => x.fecha), ['2026-04-02', '2026-04-02', '2026-04-02', '2026-04-04', '2026-04-04', '2026-04-08', '2026-04-08', '2026-04-10', '2026-04-10'],
  'cada fila con la fecha de la primera de su día');
assert.equal(r.registrar.reduce((s, x) => s + x.visitantes, 0), 53, 'los visitantes de cada fila');
const ult = r.filas.at(-1).reg;
assert.deepEqual([ult.hora, ult.turno, ult.contacto, ult.edad, ult.espacio], ['17:43', 'T', 'TLF', '46-65', 'MUS'], 'hora con punto, TF, errata de edad y el espacio elegido (sin observaciones)');
assert.deepEqual(r.registrar.map((x) => x.espacio), ['IMUS', 'IMUS', 'MET', 'IMUS', 'IMUS', 'IMUS', 'MET', 'TAL, MET', 'MUS'], 'el espacio sale de las observaciones');
assert.ok(r.registrar.every((x) => x.observaciones === ''), 'y las observaciones no se pegan');
assert.deepEqual(r.espaciosNuevos, []);
assert.equal(r.registrar[5].procedencia, 'TORRES COTILLAS');
assert.ok(r.filas.every((f) => !f.error && !f.repetida));

// Copiado desde «M/T» (sin día ni fecha): todo va al día elegido.
const desdeTurno = T(['M', '11:00', 'P', '4', 'F', 'MOLINA', 'R', 'L', 'Y', 'MUS'], ['T', '17:10', 'E', '2', '>65', 'ALEMANIA', '', 'VG', 'W', '']);
assert.equal(columnaInicial(leerTabla(desdeTurno)), 2);
const r2 = analizarPegado(desdeTurno, { dia, espacioDefecto: 'MUS' });
assert.deepEqual(r2.registrar.map((x) => [x.fecha, x.hora, x.visitantes, x.tipo]), [[dia, '11:00', 4, 'R'], [dia, '17:10', 2, 'T']], 'el tipo vacío sale de la procedencia');

// Copiado desde «Contacto», una sola fila y sin salto de línea final.
const desdeContacto = 'P\t2\tF\tMOLINA\tR\tI\tY\tINFO MUS';
assert.equal(columnaInicial(leerTabla(desdeContacto)), 4);
const r3 = analizarPegado(desdeContacto, { dia });
assert.deepEqual(r3.registrar.map((x) => [x.contacto, x.visitantes, x.edad, x.espacio, x.hora, x.turno]), [['P', 2, 'F', 'IMUS', '', 'M']]);
assert.ok(r3.filas[0].avisos.includes('sin hora'));

// Lo que no es de la hoja se dice, no se registra.
assert.ok(analizarPegado('hola\tqué tal\nesto no\tes la hoja', { dia }).error);
assert.equal(analizarPegado('', { dia }).filas.length, 0);

// Una fila sin nº de visitantes no se registra; un código que no existe se deja vacío y se avisa.
const malas = analizarPegado(T(['M', '11:00', 'P', '', 'F', 'MOLINA', 'R', 'L', 'Y', ''], ['M', '11:30', 'P', '3', 'XX', 'MOLINA', 'R', 'L', 'Y', '']), { dia });
assert.ok(malas.filas[0].error);
assert.equal(malas.registrar.length, 1);
assert.equal(malas.registrar[0].edad, '');
assert.ok(malas.filas[1].avisos.some((a) => a.includes('XX')));

// Lo que no es ningún espacio de ese mes es un espacio nuevo: se crea como espacio extra del mes de la fila.
const info = analizarPegado(T(['M', '11:00', 'P', '1', 'D', 'MOLINA', 'R', 'I', 'O', 'INFO AUDITORIO'], ['M', '11:10', 'P', '3', 'G', 'MOLINA', 'R', 'L', 'O', 'MUS Y CUENTACUENTOS'],
  ['M', '11:20', 'P', '2', 'G', 'MOLINA', 'R', 'L', 'O', 'cuentacuentos'], ['M', '11:30', 'P', '2', 'G', 'MOLINA', 'R', 'L', 'O', 'AUDITORIO']), { dia, espacioDefecto: 'MUS' });
assert.deepEqual(info.registrar.map((x) => x.espacio), ['INFO_AUDITORIO', 'MUS, CUENTACUENTOS', 'CUENTACUENTOS', 'AUD']);
assert.deepEqual(info.espaciosNuevos, [{ mes: '2026-04', codigo: 'INFO_AUDITORIO', nombre: 'Info auditorio' }, { mes: '2026-04', codigo: 'CUENTACUENTOS', nombre: 'Cuentacuentos' }], 'una vez cada uno');
assert.deepEqual(info.filas.map((f) => f.avisos), [[], [], [], []]);
// Si ya existe en ese mes no se crea otra vez; en otro mes, sí (cada espacio extra es de su mes).
const ya1 = [{ id: 'e', fecha: '2026-04-01', codigo: 'CUENTACUENTOS', nombre: 'Cuentacuentos' }];
assert.deepEqual(analizarPegado(T(['M', '11:20', 'P', '2', 'G', 'MOLINA', 'R', 'L', 'O', 'CUENTACUENTOS']), { dia, espaciosMes: ya1 }).espaciosNuevos, []);
assert.equal(analizarPegado(T(['M', '11:20', 'P', '2', 'G', 'MOLINA', 'R', 'L', 'O', 'CUENTACUENTOS']), { dia: '2026-05-04', espaciosMes: ya1 }).espaciosNuevos[0].mes, '2026-05');
// Una fila con error no crea espacios.
assert.deepEqual(analizarPegado(T(['M', '11:20', 'P', '', 'G', 'MOLINA', 'R', 'L', 'O', 'GYMKHANA']), { dia }).espaciosNuevos, []);

// Los espacios extra del mes que nombran las observaciones.
const extra = analizarPegado(T(['M', '11:00', 'P', '6', 'G', 'MOLINA', 'R', 'L', 'O', 'ESCAPE BOX']), { dia, espaciosMes: [{ id: 'a', fecha: '2026-04-01', codigo: 'ESCAPE_BOX', nombre: 'Escape box' }] });
assert.equal(extra.registrar[0].espacio, 'ESCAPE_BOX');

// Una observación con saltos de línea (Excel la pone entre comillas) no parte la fila.
const comillas = analizarPegado('M\t11:00\tP\t2\tF\tMOLINA\tR\tL\tY\t"MUS\nY ""BELÉN"""\r\n', { dia });
assert.equal(comillas.filas.length, 1);
assert.equal(comillas.registrar[0].observaciones, '');
assert.equal(comillas.registrar[0].espacio, 'MUS, EXP');

// Pegar dos veces lo mismo no lo apunta dos veces; dos filas iguales en el Excel son dos visitas.
const dos = T(['M', '11:00', 'P', '2', 'F', 'MOLINA', 'R', 'L', 'Y', 'MUS'], ['M', '11:00', 'P', '2', 'F', 'MOLINA', 'R', 'L', 'Y', 'MUS']);
const primera = analizarPegado(dos, { dia });
assert.equal(primera.registrar.length, 2);
const yaUna = analizarPegado(dos, { dia, existentes: [primera.registrar[0]] });
assert.deepEqual(yaUna.filas.map((f) => f.repetida), [true, false]);
assert.equal(analizarPegado(dos, { dia, existentes: primera.registrar }).registrar.length, 0);
assert.equal(analizarPegado(dos, { dia: '2026-04-21', existentes: primera.registrar }).registrar.length, 2, 'otro día no es la misma visita');

// Corregido en el Excel el nº de visitantes de una fila ya registrada: se cambia el nº de la que hay, no se apunta otra.
const ya = primera.registrar.map((x, i) => ({ ...x, id: `v${i}`, espacio: 'MUS' }));
const corregida = analizarPegado(T(['M', '11:00', 'P', '5', 'F', 'MOLINA', 'R', 'L', 'Y', 'MUS'], ['M', '11:00', 'P', '2', 'F', 'MOLINA', 'R', 'L', 'Y', 'MUS']), { dia, existentes: ya });
assert.deepEqual(corregida.filas.map((f) => [f.repetida, f.actualiza?.id ?? null, f.actualiza?.antes.visitantes ?? null]), [[false, 'v1', 2], [true, null, null]],
  'primero se casan las iguales del todo; la corregida, con la que queda');
assert.deepEqual(corregida.actualizar, [{ id: 'v1', cambios: { visitantes: 5 } }]);
assert.equal(corregida.registrar.length, 0);
// Si cambia algo más que el nº (otra hora), es otra visita.
assert.equal(analizarPegado(T(['M', '11:05', 'P', '5', 'F', 'MOLINA', 'R', 'L', 'Y', 'MUS']), { dia, existentes: ya }).registrar.length, 1);
// Las que apuntó un taller al pasar lista no se tocan.
const deTaller = analizarPegado(T(['M', '11:00', 'P', '5', 'F', 'MOLINA', 'R', 'L', 'Y', 'MUS']), { dia, existentes: [{ ...ya[0], origen: 'ins1' }] });
assert.deepEqual([deTaller.actualizar.length, deTaller.registrar.length], [0, 1]);

// Cuántas de las nuevas no tienen observaciones (para preguntar a qué espacio van); las corregidas conservan el suyo.
const sinObs = T(['M', '12:00', 'P', '1', 'D', 'MOLINA', 'R', 'L', 'Y', ''], ['M', '12:30', 'P', '1', 'D', 'MOLINA', 'R', 'L', 'Y', 'MUS'], ['M', '13:00', 'P', '4', 'D', 'MOLINA', 'R', 'L', 'Y', '']);
const regSinObs = { fecha: dia, turno: 'M', hora: '13:00', contacto: 'P', visitantes: 3, edad: 'D', procedencia: 'MOLINA', tipo: 'R', categoria: 'L', conocido: 'Y', observaciones: '', espacio: 'EXP', id: 'x' };
const so = analizarPegado(sinObs, { dia, existentes: [regSinObs], espacioDefecto: 'MET' });
assert.equal(so.sinEspacio, 1);
assert.deepEqual(so.registrar.map((x) => x.espacio), ['MET', 'MUS']);
assert.deepEqual(so.actualizar, [{ id: 'x', cambios: { visitantes: 4 } }], 'solo cambia el nº: el espacio se queda');
assert.equal(so.filas[2].reg.espacio, 'EXP', 'y se enseña el que tiene');
assert.equal(corregida.filas[1].reg.espacio, 'MUS', 'las repetidas, con el espacio que ya tienen');
assert.equal(analizarPegado(T(['M', '12:30', 'P', '1', 'D', 'MOLINA', 'R', 'L', 'Y', 'MUS']), { dia }).sinEspacio, 0);

// En el Excel se ha cambiado el espacio: se corrige el de la que hay (solo el espacio).
const cambiaEsp = analizarPegado(T(['M', '11:00', 'P', '2', 'F', 'MOLINA', 'R', 'L', 'Y', 'METEORITO']), { dia, existentes: [ya[0]] });
assert.deepEqual(cambiaEsp.actualizar, [{ id: 'v0', cambios: { espacio: 'MET' } }]);
assert.equal(cambiaEsp.registrar.length, 0);
// Las visitas importadas del Excel tienen el espacio en observaciones; al pegar la misma fila no se duplican.
const importada = { id: 'i1', fecha: dia, turno: 'M', hora: '12:00', contacto: 'P', visitantes: 3, edad: 'F', procedencia: 'MOLINA', tipo: 'R', categoria: 'I', conocido: 'O', observaciones: 'INFO MUS', espacio: 'IMUS', origen: '' };
const otraVez = analizarPegado(T(['M', '12:00', 'P', '3', 'F', 'MOLINA', 'R', 'I', 'O', 'INFO MUS']), { dia, existentes: [importada] });
assert.deepEqual([otraVez.filas[0].repetida, otraVez.registrar.length, otraVez.actualizar.length], [true, 0, 0]);

// El nombre del día sin la fecha: el siguiente día con ese nombre.
const sinFecha = analizarPegado(T(['LUNES', '20/04/2026', 'M', '10:00', 'P', '1', 'D', 'MOLINA', 'R', 'L', 'Y', ''], ['MIÉRCOLES', '', 'M', '10:00', 'P', '1', 'D', 'MOLINA', 'R', 'L', 'Y', '']), { dia });
assert.deepEqual(sinFecha.registrar.map((x) => x.fecha), ['2026-04-20', '2026-04-22']);

console.log('✓ pegar filas del Excel en Visitantes');
