// Pestañas de lectura («Visitantes por mes», …): que la app las cree al abrirse, que sus fórmulas lean las
// columnas correctas de la pestaña de datos y que nunca estorben a la app.
// La hoja falsa no calcula fórmulas: lo que salga en pantalla solo se puede ver en una hoja de Google de verdad.
// Uso: node tests/vistas.mjs
import assert from 'node:assert/strict';
import { hojaFalsa, conSesion } from './hoja-falsa.mjs';
import { Google, AdaptadorSheets } from '../js/sheets.js';
import { Almacen } from '../js/store.js';
import { VISTAS, formulaVista } from '../js/vistas.js';
import { COLECCIONES } from '../js/schema.js';

Google.espera = 1;
conSesion();
const ordenador = () => new Almacen(new AdaptadorSheets(new Google('cliente'), 'ID'));
const NOMBRES = VISTAS.map((v) => v.hoja);

// Paréntesis y comillas cuadrados, sin «;» de fuera de un texto (la API quiere la sintaxis en inglés, con comas).
function revisar(f, quien) {
  let nivel = 0, enTexto = false, sinCerrar = false;
  for (const ch of f) {
    if (ch === '"') enTexto = !enTexto;
    else if (!enTexto) { if (ch === '(') nivel++; if (ch === ')') nivel--; if (nivel < 0) sinCerrar = true; assert.notEqual(ch, ';', `${quien}: «;» en la fórmula`); }
  }
  assert.ok(!enTexto, `${quien}: comillas sin cerrar`);
  assert.ok(nivel === 0 && !sinCerrar, `${quien}: paréntesis descuadrados`);
  // Los nombres de LET no pueden parecer celdas (A1, AB12) ni llamarse como funciones de una letra (T, N).
  for (const [, nombre] of f.matchAll(/(?:LET\(|, )([a-z_]+\d*), (?![^(]*\))/g)) {
    assert.ok(!/^[a-z]{1,3}\d+$/i.test(nombre) && !['t', 'n'].includes(nombre), `${quien}: nombre «${nombre}»`);
  }
}

// 1. Hoja nueva: al abrir la app se crean las cuatro pestañas, delante, con su formato y su fórmula.
{
  const f = hojaFalsa(); globalThis.fetch = f.fetch;
  const a = ordenador();
  await a.cargar({ limpiar: true, vistas: true });
  for (const v of VISTAS) {
    const h = f.hojas.get(v.hoja);
    assert.ok(h, `crea «${v.hoja}»`);
    assert.equal(h.propiedades.index, VISTAS.indexOf(v), 'va delante de las de datos');
    assert.deepEqual(h.formato.sort(), ['addConditionalFormatRule', 'addProtectedRange', 'repeatCell', 'repeatCell', 'updateDimensionProperties'], `formato de «${v.hoja}»`);
    const formula = h.filas[0][0];
    assert.match(formula, /^=ARRAYFORMULA\(LET\(/, `fórmula en A1 de «${v.hoja}»`);
    revisar(formula, v.hoja);
  }
  // Lo que se lee de la hoja son solo las pestañas de datos.
  await a.crear('visitantes', { fecha: '2026-12-19', hora: '10:00', visitantes: 2 });
  const leidas = f.peticiones.length;
  await a.cargar();
  assert.equal(f.peticiones.length - leidas, 2, 'una actualización normal no toca las pestañas de lectura');
  assert.deepEqual(a.lista('visitantes').map((r) => r.visitantes), [2]);

  // 2. Al volver a abrirla: no se repiten pestañas, solo se reescriben las fórmulas (una petición).
  const antes = f.peticiones.length, pestanas = f.hojas.size;
  await ordenador().cargar({ vistas: true });
  assert.equal(f.hojas.size, pestanas, 'no repite pestañas');
  assert.deepEqual(f.peticiones.slice(antes).filter((p) => p.includes('batchUpdate')), ['POST :batchUpdate'], 'solo escribe las fórmulas');

  // 3. Si alguien borra una de lectura en Drive, vuelve a salir al abrir la app.
  f.hojas.delete('Planning por mes');
  await ordenador().cargar({ vistas: true });
  assert.ok(f.hojas.get('Planning por mes')?.filas[0]?.[0], 'la vuelve a crear');
}

// 4. Las fórmulas siguen a las columnas de verdad de cada pestaña, aunque estén en otro orden o haya columnas añadidas.
{
  const f = hojaFalsa({ Auditorio: [['id', 'fecha', 'actividad', 'MI NOTA'], ['a1', '2026-01-09', 'Ensayo', 'x']] });
  globalThis.fetch = f.fetch;
  await ordenador().cargar({ vistas: true });
  const formula = f.hojas.get('Auditorio por mes').filas[0][0];
  // Cabecera tras la carga: id, fecha, actividad, MI NOTA, turno, hora, asistentes, estado.
  assert.match(formula, /r_actividad, 'Auditorio'!C2:C/);
  assert.match(formula, /r_asistentes, 'Auditorio'!G2:G/);
  assert.ok(!formula.includes('MI NOTA'), 'las columnas añadidas a mano no salen');
  // Una pestaña de datos con columnas más allá de la Z (la hora queda en la 33.ª: AG).
  const cab = [...COLECCIONES.reservas.campos.slice(0, 2), ...Array.from({ length: 30 }, (_, i) => `extra${i}`), ...COLECCIONES.reservas.campos.slice(2)];
  assert.match(formulaVista(VISTAS[1], cab), /r_hora, 'Reservas'!AG2:AG/);
}

// 5. Si Google no deja crear las pestañas de lectura (p. ej. las está creando a la vez el otro ordenador), la app abre igual.
{
  const f = hojaFalsa(); globalThis.fetch = f.fetch;
  const real = f.fetch;
  globalThis.fetch = async (url, op = {}) => (op.body?.includes('Visitantes por mes') ? { ok: false, status: 400, json: async () => ({ error: { message: 'ya existe' } }) } : real(url, op));
  const aviso = console.warn; let avisos = 0; console.warn = () => { avisos++; };
  const a = ordenador();
  await a.cargar({ vistas: true });
  console.warn = aviso;
  assert.equal(avisos, 1, 'solo deja un aviso en la consola');
  assert.ok(!NOMBRES.some((n) => f.hojas.has(n)), 'no ha creado nada a medias');
  await a.crear('visitantes', { fecha: '2026-12-19', visitantes: 1 });
  assert.equal(a.lista('visitantes').length, 1, 'y se puede trabajar');
}

console.log(`Pestañas de lectura: todo correcto (${NOMBRES.join(', ')}).`);
