// Dos ordenadores con la app abierta contra la misma hoja de Drive (imitada en memoria, ver hoja-falsa.mjs).
// Comprueba que lo que apunta uno le sale al otro y que, cuando los dos tocan lo mismo a la vez,
// no se pierde ni se duplica nada. Las carreras se fuerzan reteniendo una petición de un ordenador
// mientras el otro hace la suya.
// Uso: node tests/dos-ordenadores.mjs
import assert from 'node:assert/strict';
import { hojaFalsa, conexion } from './hoja-falsa.mjs';
import { ScriptHoja, AdaptadorSheets } from '../js/sheets.js';
import { Almacen } from '../js/store.js';
import * as planning from '../js/views/planning.js';
import { sincronizar } from '../js/views/talleres.js';
import { asegurarEquipo } from '../js/equipo.js';

ScriptHoja.espera = 1;

const ordenador = () => new Almacen(new AdaptadorSheets(conexion()));
const vis = (n, extra = {}) => ({ fecha: '2026-11-14', turno: 'M', hora: '10:00', contacto: 'P', visitantes: n, edad: 'D', procedencia: 'MOLINA', tipo: 'R', categoria: 'L', conocido: 'Y', ...extra });
// Lo que hay de verdad en la hoja, leído por un tercer ordenador recién abierto.
const enLaHoja = async (col) => { const c = ordenador(); await c.cargar(); return c.lista(col); };
const cifras = (l) => l.map((r) => r.visitantes).sort((a, b) => a - b);

async function dos(opciones) {
  const f = hojaFalsa({}, opciones);
  globalThis.fetch = f.fetch;
  const A = ordenador(), B = ordenador();
  await A.cargar(); await B.cargar();
  return { f, A, B };
}

const pruebas = [];
const prueba = (nombre, fn) => pruebas.push([nombre, fn]);

prueba('lo que apunta A le sale a B al actualizar', async () => {
  const { A, B } = await dos();
  await A.crear('visitantes', vis(3));
  await B.cargar();
  assert.deepEqual(cifras(B.lista('visitantes')), [3]);
});

prueba('altas a la vez en los dos: no se pisan', async () => {
  const { A, B } = await dos();
  await Promise.all([A.crearVarios('visitantes', [1, 2, 3].map((n) => vis(n))), B.crearVarios('visitantes', [4, 5, 6].map((n) => vis(n)))]);
  assert.deepEqual(cifras(await enLaHoja('visitantes')), [1, 2, 3, 4, 5, 6]);
});

prueba('cada uno cambia un campo distinto del mismo registro: se quedan los dos cambios', async () => {
  const { A, B } = await dos();
  const r = await A.crear('visitantes', vis(2));
  await B.cargar();
  await A.actualizar('visitantes', r.id, { visitantes: 5 });
  await B.actualizar('visitantes', r.id, { observaciones: 'GRUPO' }); // B no ha visto el 5
  const [x] = await enLaHoja('visitantes');
  assert.equal(x.visitantes, 5, 'el cambio de A sigue');
  assert.equal(x.observaciones, 'GRUPO', 'el cambio de B también');
});

prueba('A borra una fila mientras B guarda un cambio en otra: B no escribe en la fila equivocada', async () => {
  const { f, A, B } = await dos();
  const [r1, , r3] = await A.crearVarios('visitantes', [1, 2, 3, 4].map((n) => vis(n)));
  await B.cargar();
  const espera = f.retener((m, ruta) => ruta === 'mudem:porId'); // la escritura de B
  const pB = B.actualizar('visitantes', r3.id, { visitantes: 30 });
  await espera.llegada;
  await A.borrar('visitantes', r1.id);
  espera.soltar(); await pB;
  assert.deepEqual(cifras(await enLaHoja('visitantes')), [2, 4, 30]);
});

prueba('los dos borran a la vez filas distintas: se borran esas y ninguna más', async () => {
  const { f, A, B } = await dos();
  const [r1, , r3] = await A.crearVarios('visitantes', [1, 2, 3, 4].map((n) => vis(n)));
  await B.cargar();
  const espera = f.retener((m, ruta) => ruta === 'mudem:porId');
  const pB = B.borrar('visitantes', r3.id);
  await espera.llegada;
  await A.borrar('visitantes', r1.id);
  espera.soltar(); await pB;
  assert.deepEqual(cifras(await enLaHoja('visitantes')), [2, 4]);
});

prueba('A borra un registro y B (sin saberlo) lo edita: B recibe un aviso y deja de verlo', async () => {
  const { A, B } = await dos();
  const r = await A.crear('visitantes', vis(1));
  await B.cargar();
  await A.borrar('visitantes', r.id);
  await assert.rejects(B.actualizar('visitantes', r.id, { visitantes: 9 }), /ya no está/);
  assert.equal(B.lista('visitantes').length, 0, 'B ya no lo enseña');
  assert.equal((await enLaHoja('visitantes')).length, 0, 'y no resucita en la hoja');
});

prueba('planning: los dos guardan el mismo día: queda lo del último, sin turnos repetidos', async () => {
  assert.ok(planning.guardarDia, 'planning.js exporta guardarDia');
  const { A, B } = await dos();
  const fecha = '2026-12-01';
  await A.crear('planning', { fecha, turno: 'M', persona: 'MARÍA', horas: 3 });
  await B.cargar();
  await planning.guardarDia(A, fecha, [{ turno: 'M', persona: 'CRISTINA', horas: 3 }]);
  await planning.guardarDia(B, fecha, [{ turno: 'M', persona: 'JUANJO', horas: 3 }]); // B aún veía a MARÍA
  assert.deepEqual((await enLaHoja('planning')).filter((p) => p.fecha === fecha).map((p) => p.persona), ['JUANJO']);
});

// Lo que queda de un día: los nombres de las personas (en orden).
const delDia = async (fecha) => (await enLaHoja('planning')).filter((p) => p.fecha === fecha).map((p) => p.persona).sort();
const turnos = (...personas) => personas.map((persona) => ({ turno: 'M', persona, horas: 3 }));

prueba('planning: los dos guardan el mismo día exactamente a la vez: queda una de las dos versiones, entera', async () => {
  for (let k = 0; k < 10; k++) {
    const { A, B } = await dos();
    const fecha = '2026-12-02';
    await A.crear('planning', { fecha, turno: 'M', persona: 'VIEJO', horas: 3 });
    await B.cargar();
    await Promise.all([planning.guardarDia(A, fecha, turnos('ANA', 'ABEL')), planning.guardarDia(B, fecha, turnos('BEA', 'BRUNO', 'BLAS'))]);
    assert.ok([['ABEL', 'ANA'], ['BEA', 'BLAS', 'BRUNO']].map(JSON.stringify).includes(JSON.stringify(await delDia(fecha))), `queda una versión entera (hay ${await delDia(fecha)})`);
  }
});

prueba('planning: A relee el día cuando B ya ha guardado el suyo: los dos se quedan con la misma versión', async () => {
  const { f, A, B } = await dos();
  const fecha = '2026-12-03';
  // La relectura de A después de escribir sus turnos (su segunda lectura) espera a que B haya terminado del todo.
  let lecturas = 0;
  const espera = f.retener((m, ruta) => ruta === '/values:batchGet' && ++lecturas === 2);
  const pA = planning.guardarDia(A, fecha, turnos('ANA'));
  await espera.llegada;
  await planning.guardarDia(B, fecha, turnos('BEA')); // B es posterior: gana
  espera.soltar(); await pA;
  assert.deepEqual(await delDia(fecha), ['BEA']);
});

prueba('planning: B escribe sus turnos cuando A ya ha releído: no se queda con los de los dos', async () => {
  const { f, A, B } = await dos();
  const fecha = '2026-12-04';
  // B empieza después (su versión es la más reciente), pero su envío de turnos llega cuando A ya ha terminado:
  // A no los ha visto y se queda con los suyos; al releer, B quita los de A.
  const espera = f.retener((m, ruta, cuerpo) => ruta.endsWith(':append') && JSON.stringify(cuerpo).includes('BEA'));
  const pA = planning.guardarDia(A, fecha, turnos('ANA'));
  await new Promise((r) => setTimeout(r, 2));
  const pB = planning.guardarDia(B, fecha, turnos('BEA'));
  await espera.llegada; await pA;
  assert.deepEqual(await delDia(fecha), ['ANA'], 'mientras tanto, el día tiene lo de A');
  espera.soltar(); await pB;
  assert.deepEqual(await delDia(fecha), ['BEA']);
});

prueba('planning: uno vacía el día mientras el otro lo rellena: queda una de las dos cosas, nunca mezcla', async () => {
  for (let k = 0; k < 10; k++) {
    const { A, B } = await dos();
    const fecha = '2026-12-05';
    await A.crear('planning', { fecha, turno: 'M', persona: 'VIEJO', horas: 3 });
    await B.cargar();
    await Promise.all([planning.guardarDia(A, fecha, []), planning.guardarDia(B, fecha, turnos('BEA', 'BRUNO'))]);
    const hay = await delDia(fecha);
    assert.ok(['[]', '["BEA","BRUNO"]'].includes(JSON.stringify(hay)), `vacío o lo de B (hay ${hay})`);
  }
});

prueba('taller: los dos pasan lista del mismo inscrito: un solo registro en Visitantes', async () => {
  const { A, B } = await dos();
  const t = await A.crear('reservas', { fecha: '2026-01-10', hora: '11:00', tipo: 'TALLER', actividad: 'Barro', plazas: 10, acompanados: 'no', estado: 'confirmada' });
  const i = await A.crear('inscritos', { reservaId: t.id, nombre: 'ANA', procedencia: 'MOLINA', presentado: '' });
  await B.cargar();
  await A.actualizar('inscritos', i.id, { presentado: 'si' }); await sincronizar(A, t.id);
  await B.actualizar('inscritos', i.id, { presentado: 'si' }); await sincronizar(B, t.id);
  assert.equal((await enLaHoja('visitantes')).filter((v) => v.origen === i.id).length, 1);
});

prueba('taller: si ya había un registro repetido de un inscrito, pasar lista lo arregla', async () => {
  const { A } = await dos();
  const t = await A.crear('reservas', { fecha: '2026-01-10', hora: '11:00', tipo: 'TALLER', actividad: 'Barro', plazas: 10, acompanados: 'no', estado: 'confirmada' });
  const i = await A.crear('inscritos', { reservaId: t.id, nombre: 'ANA', procedencia: 'MOLINA', presentado: 'si' });
  await A.crearVarios('visitantes', [vis(1, { fecha: '2026-01-10', origen: i.id }), vis(1, { fecha: '2026-01-10', origen: i.id })]);
  await sincronizar(A, t.id);
  assert.equal((await enLaHoja('visitantes')).filter((v) => v.origen === i.id).length, 1);
});

prueba('equipo: los dos lo guardan por primera vez a la vez: no sale repetido', async () => {
  const { A, B } = await dos();
  const cfg = { equipo: ['CRISTINA', 'MARÍA', 'JUANJO'] };
  await asegurarEquipo({ almacen: A, cfg });
  await asegurarEquipo({ almacen: B, cfg }); // B lo abrió con el equipo vacío
  assert.deepEqual((await enLaHoja('equipo')).map((p) => p.nombre).sort(), ['CRISTINA', 'JUANJO', 'MARÍA']);
});

prueba('equipo: los dos lo guardan por primera vez exactamente a la vez: no sale repetido', async () => {
  for (let k = 0; k < 10; k++) {
    const { A, B } = await dos();
    const cfg = { equipo: ['CRISTINA', 'MARÍA', 'JUANJO'] };
    await Promise.all([asegurarEquipo({ almacen: A, cfg }), asegurarEquipo({ almacen: B, cfg })]);
    assert.deepEqual((await enLaHoja('equipo')).map((p) => p.nombre).sort(), ['CRISTINA', 'JUANJO', 'MARÍA']);
    await A.cargar(); await B.cargar();
    assert.equal(A.lista('equipo').length, 3, 'A ve tres'); assert.equal(B.lista('equipo').length, 3, 'B ve tres');
  }
});

prueba('importar en A no borra lo que B acaba de apuntar en otro mes', async () => {
  const { A, B } = await dos();
  await A.crearVarios('visitantes', [vis(1, { fecha: '2026-10-01' }), vis(2, { fecha: '2026-11-01' })]);
  await B.cargar();
  await B.crear('visitantes', vis(7, { fecha: '2026-12-19' })); // A no lo ha visto
  // Como el importador: lo de otros meses + lo nuevo de noviembre.
  await A.reemplazar('visitantes', A.lista('visitantes').filter((v) => !v.fecha.startsWith('2026-11')).concat([vis(20, { fecha: '2026-11-02' })]));
  assert.deepEqual(cifras(await enLaHoja('visitantes')), [1, 7, 20]);
});

prueba('si se apunta algo mientras se están leyendo los datos, no desaparece de la pantalla', async () => {
  const { f, A } = await dos();
  const espera = f.retener((m, ruta) => ruta === '/values:batchGet', { leerAntes: true });
  const p = A.cargar();
  await espera.llegada;
  await A.crear('visitantes', vis(7));
  espera.soltar(); await p;
  assert.deepEqual(cifras(A.lista('visitantes')), [7]);
});

prueba('lo borrado se limpia de la hoja al abrir la app, sin tocar lo demás', async () => {
  const { f, A } = await dos();
  const rs = await A.crearVarios('visitantes', [1, 2, 3, 4, 5].map((n) => vis(n)));
  await A.borrarVarios('visitantes', [rs[0].id, rs[2].id]);
  await A.borrar('visitantes', rs[4].id);
  const nuevo = ordenador(); await nuevo.cargar({ limpiar: true });
  assert.deepEqual(cifras(nuevo.lista('visitantes')), [2, 4]);
  assert.ok(f.filas('Visitantes').length <= 4, `quedan como mucho la cabecera, 2 filas y una fila borrada (hay ${f.filas('Visitantes').length})`);
  assert.deepEqual(cifras(await enLaHoja('visitantes')), [2, 4]);
});

// Al abrir la app se quitan las filas borradas y las de debajo suben. Si eso pasara entre que B busca la fila de un
// registro y escribe en ella, el cambio caería en el registro de al lado. Con el script de ahora, buscar y escribir
// van en una petición con el cerrojo cogido; con uno de antes, la app no quita filas borradas.
const conFilasBorradasArriba = async (opciones) => {
  const d = await dos(opciones);
  const rs = await d.A.crearVarios('visitantes', [1, 2, 3, 4, 5].map((n) => vis(n, { observaciones: `REGISTRO ${n}` })));
  await d.A.borrarVarios('visitantes', [rs[0].id, rs[1].id]); // dos «(borrado)» arriba: al abrir la app se quitan
  await d.B.cargar();
  return { ...d, rs };
};
const comoQueda = async () => (await enLaHoja('visitantes')).map((r) => `${r.observaciones}=${r.visitantes}`).sort();
const abrirLaApp = async () => { const c = ordenador(); await c.cargar({ limpiar: true }); };

for (const [nombre, opciones] of [['script de ahora', {}], ['script de antes', { scriptAntiguo: true }]]) {
  prueba(`${nombre}: B corrige un registro justo cuando otro ordenador abre la app: el cambio va a su registro`, async () => {
    const { f, B, rs } = await conFilasBorradasArriba(opciones);
    // Se retiene la escritura de B (con el script de antes, ya sabida la fila) y mientras tanto se abre la app.
    const espera = f.retener((m, ruta) => ruta === (opciones.scriptAntiguo ? '/values:batchUpdate' : 'mudem:porId'));
    const p = B.actualizar('visitantes', rs[3].id, { visitantes: 40 });
    await espera.llegada; await abrirLaApp(); espera.soltar(); await p;
    assert.deepEqual(await comoQueda(), ['REGISTRO 3=3', 'REGISTRO 4=40', 'REGISTRO 5=5']);
  });
  prueba(`${nombre}: B borra un registro justo cuando otro ordenador abre la app: se borra ese y ninguno más`, async () => {
    const { f, B, rs } = await conFilasBorradasArriba(opciones);
    const espera = f.retener((m, ruta) => ruta === (opciones.scriptAntiguo ? '/values:batchUpdate' : 'mudem:porId'));
    const p = B.borrar('visitantes', rs[3].id);
    await espera.llegada; await abrirLaApp(); espera.soltar(); await p;
    assert.deepEqual(await comoQueda(), ['REGISTRO 3=3', 'REGISTRO 5=5']);
  });
}

prueba('script de ahora: al abrir la app se quitan las filas borradas, con el cerrojo cogido', async () => {
  const { f } = await conFilasBorradasArriba();
  const veces = f.cerrojo.veces;
  await abrirLaApp();
  assert.ok(f.filas('Visitantes').length <= 5, `quedan la cabecera, 3 filas y como mucho una borrada (hay ${f.filas('Visitantes').length})`);
  assert.equal(f.cerrojo.veces, veces + 1, 'quitarlas coge el cerrojo');
});

prueba('script de antes: la app lo nota, sigue guardando y no quita las filas borradas', async () => {
  const { f, A, B, rs } = await conFilasBorradasArriba({ scriptAntiguo: true });
  assert.equal(A.adaptador.scriptAntiguo, true, 'sabe que hay que actualizar el script');
  await B.actualizar('visitantes', rs[2].id, { visitantes: 30 });
  await B.borrar('visitantes', rs[4].id);
  const filas = f.filas('Visitantes').length;
  await abrirLaApp();
  assert.equal(f.filas('Visitantes').length, filas, 'al abrir no se quita ninguna fila');
  assert.deepEqual(await comoQueda(), ['REGISTRO 3=30', 'REGISTRO 4=4']);
});

let fallos = 0;
for (const [nombre, fn] of pruebas) {
  try { await fn(); console.log(`  ✓ ${nombre}`); }
  catch (e) { fallos++; console.log(`  ✗ ${nombre}\n      ${String(e.message).split('\n')[0]}`); }
}
console.log(fallos ? `\n${fallos} de ${pruebas.length} pruebas fallan.` : `\nDos ordenadores: las ${pruebas.length} pruebas van bien.`);
process.exit(fallos ? 1 : 0);
