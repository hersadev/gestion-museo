// Un año entero en el museo con dos ordenadores (A y B) a la vez contra la misma hoja: visitantes de los doce
// meses, reservas, talleres con lista, auditorio, planning e incidencias; cambios cruzados, borrados mientras el
// otro edita y carreras de verdad (las dos cosas a la vez, no una detrás de otra). Al final, un tercer ordenador
// recién abierto comprueba que en la hoja está exactamente lo que se hizo, que las estadísticas cuadran, que la
// hoja Excel del mes sale bien y (contra Google) que las pestañas «… por mes» enseñan los mismos totales.
//
// Uso:
//   node tests/ano-completo.mjs                               contra la imitación de la API (hoja-falsa.mjs)
//   SCRIPT=<…/exec> CLAVE=<clave> node tests/ano-completo.mjs       contra una hoja de Google de verdad, por su script
//   SCRIPT=<…/exec> CLAVE=<clave> node tests/ano-completo.mjs --limpiar   quita de esa hoja lo que creó la prueba
//   SCRIPT=<…/exec> CLAVE=<clave> node tests/ano-completo.mjs --vistas    solo abre la app y comprueba las pestañas «… por mes»
// Todo lo que crea lleva un id que empieza por «prueba-» (o, en Planning, una nota «PRUEBA …»), para poder quitarlo.
import { createRequire } from 'node:module';
import { hojaFalsa, conexion } from './hoja-falsa.mjs';
import { ScriptHoja, AdaptadorSheets } from '../js/sheets.js';
import { Almacen } from '../js/store.js';
import { COLECCIONES, MESES, iso, diasDelMes, diaSemana, turnoDeHora, claveMes, normalizar, num } from '../js/schema.js';
import { calcular, textoInforme } from '../js/stats.js';
import { guardarDia, marcarFestivo, esFestivo, guardarNota, notaDelMes } from '../js/views/planning.js';
import { asegurarEquipo, claveNombre } from '../js/equipo.js';
import { exportarEstadisticos } from '../js/excel.js';
import { VISTAS, BORRADO } from '../js/vistas.js';
import { CONFIG } from '../js/config.js';
// Cada ordenador con su propia copia del módulo de talleres (tiene una cola interna que en dos ordenadores
// de verdad no se comparte).
const talleresA = await import('../js/views/talleres.js?pc=A');
const talleresB = await import('../js/views/talleres.js?pc=B');

const XLSX = createRequire(import.meta.url)('../vendor/xlsx.full.min.js');
const REAL = !!(process.env.SCRIPT && process.env.CLAVE);
const PRE = 'prueba-';
const ANIO = 2026;
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- conexión ----------
let peticiones = 0, falsa = null;
if (REAL) {
  ScriptHoja.espera = 3000;
  // Google admite 60 lecturas y 60 escrituras por minuto y persona: una petición cada 1,1 s, en orden de llegada.
  const fetchReal = globalThis.fetch;
  let cola = Promise.resolve(), ultima = 0;
  globalThis.fetch = (url, op) => {
    const turno = cola.then(async () => { const e = ultima + 1100 - Date.now(); if (e > 0) await dormir(e); ultima = Date.now(); });
    cola = turno; peticiones++;
    return turno.then(() => fetchReal(url, op));
  };
} else {
  ScriptHoja.espera = 1;
  // Como la deja «Crear una hoja de cálculo nueva»: las pestañas de datos con su cabecera.
  falsa = hojaFalsa(Object.fromEntries(Object.values(COLECCIONES).map((d) => [d.hoja, [[...d.campos]]])), { locale: 'es_ES' });
  globalThis.fetch = (u, o) => { peticiones++; return falsa.fetch(u, o); };
}
const nueva = () => (REAL ? new ScriptHoja(process.env.SCRIPT, process.env.CLAVE) : conexion());
// Vigía: los registros de Visitantes que vienen de un taller (con origen) solo los crea «pasar lista», en la fase de
// talleres. Si aparece uno en otra fase, se apunta como fallo con la traza de quién lo creó.
let faseActual = '';
const ordenador = () => {
  const ad = new AdaptadorSheets(nueva()), crear = ad.crear.bind(ad);
  ad.crear = (col, regs) => {
    if (col === 'visitantes' && regs.some((r) => r.origen) && !faseActual.startsWith('Talleres')) {
      fallos.push(`se crean visitantes de taller fuera de la fase de talleres (${faseActual})`);
      console.log(`    ✗ se crean visitantes de taller en «${faseActual}»: ${regs.map((r) => `${r.id} ← ${r.origen}`).join(', ')}\n${new Error().stack}`);
    }
    return crear(col, regs);
  };
  return new Almacen(ad);
};
const api = (ruta, op) => nueva().api(ruta, op);

// ---------- informe ----------
const fallos = [];
let comprobaciones = 0;
const comprobar = (cond, msg) => { comprobaciones++; if (!cond) { fallos.push(msg); console.log(`    ✗ ${msg}`); } return !!cond; };
const igual = (a, b, msg) => comprobar(JSON.stringify(a) === JSON.stringify(b), `${msg}\n        esperado: ${JSON.stringify(b)?.slice(0, 300)}\n        hay:      ${JSON.stringify(a)?.slice(0, 300)}`);
const SOLO_VISTAS = process.argv.includes('--vistas');
async function fase(nombre, fn) {
  if (SOLO_VISTAS && !nombre.startsWith('Pestañas')) return;
  const t0 = Date.now(), f0 = fallos.length;
  faseActual = nombre;
  console.log(`\n▸ ${nombre}`);
  try { await fn(); } catch (e) { fallos.push(`${nombre}: ${e.message}`); console.log(`    ✗ se ha parado con un error: ${e.stack}`); }
  console.log(`    ${fallos.length === f0 ? '✓ bien' : `✗ ${fallos.length - f0} fallo(s)`} · ${((Date.now() - t0) / 1000).toFixed(1)} s · ${peticiones} peticiones en total`);
}

// ---------- azar con semilla (la prueba sale igual cada vez) ----------
let semilla = Number(process.env.SEMILLA || 20261220);
const azar = () => { semilla = (semilla + 0x6D2B79F5) | 0; let t = Math.imul(semilla ^ (semilla >>> 15), 1 | semilla); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const elige = (l) => l[Math.floor(azar() * l.length)];
const entre = (a, b) => a + Math.floor(azar() * (b - a + 1));
const baraja = (l) => { const x = [...l]; for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(azar() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; };
let contador = 0;
const nuevo = (col) => `${PRE}${col.slice(0, 3)}-${(++contador).toString(36)}`;
const hh = (h, m) => `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;

// Cuánto se hace: contra Google, menos (cada cambio son dos o tres peticiones y hay un límite por minuto).
const N = REAL
  ? { visitasMes: [18, 30], sueltas: 6, cruces: 8, borrados: 8, reservasMes: [1, 2], cruzarReservas: 4, incidenciasMes: [1, 2], cruzarIncidencias: 4, talleres: 3, inscritos: 4, diasPlanning: 2, carrerasPlanning: 2 }
  : { visitasMes: [50, 90], sueltas: 30, cruces: 60, borrados: 30, reservasMes: [2, 5], cruzarReservas: 20, incidenciasMes: [1, 5], cruzarIncidencias: 15, talleres: 5, inscritos: 8, diasPlanning: 10, carrerasPlanning: 6 };

// ---------- lo que tendría que haber en la hoja ----------
const modelo = Object.fromEntries(Object.keys(COLECCIONES).map((c) => [c, new Map()]));
const deLaPrueba = {
  visitantes: (r) => r.id.startsWith(PRE) || r.origen.startsWith(PRE),
  reservas: (r) => r.id.startsWith(PRE), inscritos: (r) => r.id.startsWith(PRE), auditorio: (r) => r.id.startsWith(PRE),
  incidencias: (r) => r.id.startsWith(PRE), planning: (r) => String(r.nota).startsWith('PRUEBA'), equipo: () => false,
  // Los festivos de la prueba van en 2031 y con el nombre «PRUEBA»: así nunca toca los festivos de verdad.
  festivos: (r) => String(r.nombre) === 'PRUEBA',
  notas: (r) => String(r.texto).startsWith('PRUEBA'),
  espaciosMes: (r) => String(r.nombre).startsWith('PRUEBA'),
};
async function alta(pc, col, regs) { const hechos = await pc.crearVarios(col, regs.map((r) => ({ id: nuevo(col), ...r }))); for (const r of hechos) modelo[col].set(r.id, r); return hechos; }
// Solo los campos que cambian, sobre lo que haya en el modelo (el otro ordenador puede haber cambiado otros).
async function cambio(pc, col, id, cambios) { await pc.actualizar(col, id, cambios); modelo[col].set(id, normalizar(col, { ...modelo[col].get(id), ...cambios, id })); }
async function baja(pc, col, ids) { await pc.borrarVarios(col, ids); for (const id of ids) modelo[col].delete(id); }

// ---------- datos de mentira, pero con la variedad de los de verdad ----------
const PROCEDENCIAS = ['MOLINA', 'MOLINA', 'MOLINA', 'MOLINA DE SEGURA', 'Murcia', 'MURCIA', 'CARTAGENA', 'Lorca', 'archena', 'Las Torres de Cotillas', 'Villanueva del Río Segura',
  'ALICANTE', 'Madrid', 'VALENCIA', 'ELCHE', 'Albacete', 'FRANCIA', 'REINO UNIDO', 'Alemania', 'eeuu', 'Países Bajos', 'Torre-Pacheco', 'MARTE', ''];
const ESPACIOS = ['MUS', 'MUS', 'MUS, EXP', 'MUS, EXP, MET', 'EXP', 'MET', 'MUS,MET', 'IMUS', 'IEXP', 'IMUS, IEXP', 'AUD', ''];
const OBSERVACIONES = ['', '', '', '', '', '', 'GRUPO', 'Con "comillas", y comas', '=SUMA(1;2)', '+34 968 000 000', '001', 'Niños: 3 · ñ á é í ó ú ü',
  'Línea 1\nLínea 2', "'apóstrofo", 'Emoji 🦖', '   espacios   ', '#REF!', '50%'];
const LUGARES = ['Sala del meteorito', 'Auditorio', 'Recepción', 'Exposición temporal', 'Aseos', 'Sala 2', 'Exterior'];
const EQUIPO = CONFIG.equipo;
const dias = (m) => Array.from({ length: diasDelMes(ANIO, m) }, (_, i) => iso(ANIO, m, i + 1));
const abiertos = (m) => dias(m).filter((f) => diaSemana(f) !== 1); // el lunes cierra

function visita(fecha, tarde) {
  const grupo = azar() < 0.06;
  const hora = azar() < 0.04 ? '' : tarde ? hh(entre(16, 19), entre(0, 59)) : hh(entre(9, 13), entre(0, 59));
  return {
    fecha, hora, turno: hora ? turnoDeHora(hora) : (tarde ? 'T' : 'M'), contacto: elige(['P', 'P', 'P', 'TLF', 'E']),
    visitantes: grupo ? entre(15, 45) : entre(1, 6), edad: grupo ? 'G' : elige(['<30', '30-45', '46-65', '>65', 'D', 'F']),
    procedencia: elige(PROCEDENCIAS), tipo: elige(['R', '2ªR', 'V', 'T']), categoria: grupo ? 'VG' : elige(['L', 'L', 'L', 'VG', 'I']),
    conocido: elige(['P', 'A', 'W', 'OT', 'Y', 'O']), observaciones: elige(OBSERVACIONES), origen: '', espacio: elige(ESPACIOS),
  };
}

const A = ordenador(), B = ordenador();
const visitasDeLaPrueba = () => [...modelo.visitantes.values()].filter((v) => !v.origen);

// =====================================================================================================
if (process.argv.includes('--limpiar')) {
  if (!REAL) { console.log('--limpiar solo tiene sentido contra una hoja de verdad (SCRIPT y CLAVE).'); process.exit(1); }
  const C = ordenador(); await C.cargar();
  for (const col of Object.keys(COLECCIONES)) {
    const ids = C.lista(col).filter(deLaPrueba[col]).map((r) => r.id);
    if (ids.length) await C.borrarVarios(col, ids);
    console.log(`${COLECCIONES[col].hoja}: ${ids.length} registros de la prueba quitados`);
  }
  // El equipo repetido (si dos ordenadores lo guardaron a la vez): se deja el primero de cada nombre.
  const vistos = new Set(), sobran = C.lista('equipo').filter((p) => { const k = claveNombre(p.nombre); if (vistos.has(k)) return true; vistos.add(k); return false; }).map((p) => p.id);
  if (sobran.length) { await C.borrarVarios('equipo', sobran); console.log(`Equipo: ${sobran.length} nombres repetidos quitados`); }
  await C.adaptador.limpiar(Object.keys(COLECCIONES));
  await ordenador().cargar({ limpiar: true, vistas: true });
  console.log('Hecho: la hoja está como antes de la prueba.');
  process.exit(0);
}

console.log(REAL ? "Contra la hoja de Google, por su script" : 'Contra la imitación de la API de Sheets');

await fase('Se abre la app en los dos ordenadores a la vez', async () => {
  await Promise.all([A.cargar({ limpiar: true, vistas: true }), B.cargar({ limpiar: true, vistas: true })]);
  const meta = await api('', { params: { fields: 'sheets.properties(title,index)' } });
  const titulos = meta.sheets.map((s) => s.properties.title);
  for (const v of VISTAS) igual(titulos.filter((t) => t === v.hoja).length, 1, `la pestaña «${v.hoja}» está una vez`);
  for (const def of Object.values(COLECCIONES)) igual(titulos.filter((t) => t === def.hoja).length, 1, `la pestaña «${def.hoja}» está una vez`);
  // La imitación no coloca las pestañas en el sitio pedido: ahí se comprueba lo que se pide.
  if (REAL) comprobar(titulos.slice(0, VISTAS.length).every((t) => VISTAS.some((v) => v.hoja === t)), `las pestañas de lectura van delante (orden: ${titulos.join(', ')})`);
  else for (const v of VISTAS) igual(falsa.hojas.get(v.hoja).propiedades.index, VISTAS.indexOf(v), `«${v.hoja}» se pide delante`);
});

await fase('Los dos guardan el equipo por primera vez exactamente a la vez', async () => {
  const yaHabia = A.lista('equipo').length;
  await Promise.all([asegurarEquipo({ almacen: A, cfg: CONFIG }), asegurarEquipo({ almacen: B, cfg: CONFIG })]);
  const C = ordenador(); await C.cargar();
  const nombres = C.lista('equipo').map((p) => claveNombre(p.nombre));
  if (yaHabia) console.log(`    (la hoja ya tenía equipo: ${nombres.join(', ')})`);
  comprobar(new Set(nombres).size === nombres.length, `el equipo no sale repetido (hay: ${nombres.join(', ')})`);
});

await fase('Visitantes de enero a diciembre: A apunta las mañanas y B las tardes, a la vez', async () => {
  for (let m = 1; m <= 12; m++) {
    const n = entre(...N.visitasMes), dA = [], dB = [];
    for (let i = 0; i < n; i++) (azar() < 0.55 ? dA : dB).push(i);
    const mañanas = dA.map(() => visita(elige(abiertos(m)), false)), tardes = dB.map(() => visita(elige(abiertos(m)), true));
    if (m === 6) mañanas.push(visita(dias(6).find((f) => diaSemana(f) === 1), false)); // alguien vino un lunes
    await Promise.all([alta(A, 'visitantes', mañanas), alta(B, 'visitantes', tardes)]);
  }
  // Y uno a uno, como en recepción: los dos apuntan a la vez.
  for (let i = 0; i < N.sueltas; i++) await Promise.all([alta(A, 'visitantes', [visita('2026-12-19', false)]), alta(B, 'visitantes', [visita('2026-12-19', true)])]);
  await B.cargar();
  igual(B.lista('visitantes').filter(deLaPrueba.visitantes).length, modelo.visitantes.size, 'B ve todo lo que han apuntado los dos');
});

await fase('Cambios cruzados: sobre los mismos registros, A cambia las personas y B (sin actualizar) las observaciones y el espacio', async () => {
  await A.cargar(); await B.cargar();
  const elegidos = baraja(visitasDeLaPrueba()).slice(0, N.cruces);
  for (const r of elegidos) {
    await Promise.all([
      cambio(A, 'visitantes', r.id, { visitantes: num(r.visitantes) + 10 }),
      cambio(B, 'visitantes', r.id, { observaciones: `REVISADO ${r.id}`, espacio: 'MUS, IEXP' }),
    ]);
  }
  const C = ordenador(); await C.cargar();
  const enHoja = new Map(C.lista('visitantes').map((v) => [v.id, v]));
  let bien = 0;
  for (const r of elegidos) {
    const x = enHoja.get(r.id);
    if (comprobar(x && x.visitantes === num(r.visitantes) + 10 && x.observaciones === `REVISADO ${r.id}` && x.espacio === 'MUS, IEXP', `se quedan los dos cambios en ${r.id} (hay ${JSON.stringify(x)})`)) bien++;
  }
  console.log(`    ${bien} de ${elegidos.length} registros con los dos cambios`);
});

await fase('Borrados mientras el otro edita', async () => {
  await A.cargar(); await B.cargar();
  const lista = baraja(visitasDeLaPrueba());
  const borrar = lista.slice(0, N.borrados).map((r) => r.id), editar = lista.slice(N.borrados, N.borrados + 5);
  // A borra un montón de filas mientras B cambia otras (que pueden quedar debajo de las borradas).
  await Promise.all([
    baja(A, 'visitantes', borrar),
    (async () => { for (const r of editar) await cambio(B, 'visitantes', r.id, { observaciones: 'EDITADO MIENTRAS SE BORRA' }); })(),
  ]);
  // B, que no se ha enterado, intenta cambiar uno de los borrados: aviso y deja de verlo.
  let aviso = '';
  try { await B.actualizar('visitantes', borrar[0], { visitantes: 99 }); } catch (e) { aviso = e.message; }
  comprobar(/ya no está/.test(aviso), `B recibe el aviso de que lo han borrado (recibe: «${aviso}»)`);
  comprobar(!B.lista('visitantes').some((v) => v.id === borrar[0]), 'B deja de enseñar el borrado');
  // Los dos borran a la vez el mismo registro y uno distinto cada uno.
  const [x, y, z] = baraja(visitasDeLaPrueba()).slice(0, 3).map((r) => r.id);
  await A.cargar(); await B.cargar();
  await Promise.all([baja(A, 'visitantes', [x, y]), baja(B, 'visitantes', [x, z])]);
});

await fase('Reservas de visitas guiadas todo el año; después A y B las completan a la vez', async () => {
  const deA = [], deB = [];
  for (let m = 1; m <= 12; m++) {
    for (let i = entre(...N.reservasMes); i > 0; i--) {
      const fecha = elige(abiertos(m)), futura = fecha > '2026-12-20', estado = futura ? elige(['confirmada', 'pendiente']) : elige(['confirmada', 'confirmada', 'confirmada', 'cancelada']);
      (azar() < 0.5 ? deA : deB).push({ fecha, hora: hh(entre(9, 12), elige([0, 30])), tipo: elige(['VISITA', 'VISITA', 'ESCAPE ROOM', 'VISITA TEATRALIZADA']),
        actividad: elige(['Visita general', 'Meteorito', 'Expo temporal']), centro: `IES PRUEBA ${entre(1, 9)}`, curso: elige(['1º ESO', '3º Primaria', 'Asociación']),
        localidad: elige(PROCEDENCIAS), contacto: 'Profesora', email: 'centro@example.com', telefono: elige(['968 12 34 56', '612345678', '0034612345678']),
        previstos: entre(10, 55), reales: futura || estado === 'cancelada' ? '' : entre(8, 55), atendio: elige(EQUIPO), guia: elige(EQUIPO), idioma: elige(['ES', 'EN']), estado,
        observaciones: elige(OBSERVACIONES) });
    }
  }
  await Promise.all([alta(A, 'reservas', deA), alta(B, 'reservas', deB)]);
  await A.cargar(); await B.cargar();
  for (const r of baraja([...modelo.reservas.values()]).slice(0, N.cruzarReservas)) {
    await Promise.all([cambio(A, 'reservas', r.id, { observaciones: 'LLAMAR ANTES' }), cambio(B, 'reservas', r.id, { reales: entre(5, 60), guia: EQUIPO[0] })]);
  }
});

await fase('Auditorio: actos de todo el año', async () => {
  const actos = [];
  for (let m = 1; m <= 12; m++) for (let i = entre(1, 3); i > 0; i--) {
    const hora = hh(elige([11, 18, 19, 20]), 0);
    actos.push({ fecha: elige(abiertos(m)), turno: turnoDeHora(hora), hora, asistentes: entre(20, 200), actividad: elige(['Concierto', 'Conferencia', 'Teatro "infantil"', 'Cine']), estado: azar() < 0.1 ? 'cancelado' : '' });
  }
  await alta(B, 'auditorio', actos);
});

await fase('Incidencias de todo el año; después A marca el cumplimiento y B la foto de las mismas, a la vez', async () => {
  const deA = [], deB = [];
  for (let m = 1; m <= 12; m++) for (let i = entre(...N.incidenciasMes); i > 0; i--) {
    (azar() < 0.5 ? deA : deB).push({ fecha: elige(abiertos(m)), detecta: elige(EQUIPO), lugar: elige(LUGARES), descripcion: elige(['Gotera en el techo', 'Luz fundida', 'Visitante tocó la vitrina', 'Puerta no cierra; avisado mantenimiento', 'Línea 1\nLínea 2']),
      cumplimiento: elige(['si', 'no']), foto: elige(['si', 'no']) });
  }
  await Promise.all([alta(A, 'incidencias', deA), alta(B, 'incidencias', deB)]);
  await A.cargar(); await B.cargar();
  for (const r of baraja([...modelo.incidencias.values()]).slice(0, N.cruzarIncidencias)) {
    await Promise.all([cambio(A, 'incidencias', r.id, { cumplimiento: 'si' }), cambio(B, 'incidencias', r.id, { foto: 'si' })]);
  }
});

const talleres = [];
await fase('Talleres: inscripciones desde los dos ordenadores y se pasa lista a la vez (con un inscrito marcado en los dos)', async () => {
  const fechas = ['2026-03-14', '2026-07-10', '2026-10-03', '2026-12-12', '2026-12-28'].slice(-N.talleres); // el último aún no ha llegado
  for (const [k, fecha] of fechas.entries()) {
    const familiar = k % 2 === 0;
    const [t] = await alta(A, 'reservas', [{ fecha, hora: '11:00', tipo: 'TALLER', actividad: `Taller prueba ${k + 1}`, descripcion: 'Barro y dinosaurios', plazas: 12,
      acompanados: familiar ? 'si' : 'no', maxAcompanantes: familiar ? 3 : '', estado: 'confirmada', previstos: '', reales: '' }]);
    const ins = Array.from({ length: N.inscritos }, (_, i) => {
      const acomp = familiar ? Array.from({ length: entre(0, 3) }, (_, j) => `ACOMPAÑANTE ${i}.${j}`) : [];
      return { reservaId: t.id, nombre: `NIÑO/A ${k}.${i}`, contacto: '600000000', procedencia: elige(['MOLINA', 'MURCIA', 'ALICANTE', 'FRANCIA']), notas: '',
        acompanantes: acomp.join(' | '), ninos: 1, adultos: acomp.length, presentado: '', asistentes: '' };
    });
    const mitad = Math.ceil(ins.length / 2);
    await Promise.all([alta(A, 'inscritos', ins.slice(0, mitad)), alta(B, 'inscritos', ins.slice(mitad))]);
    await Promise.all([talleresA.sincronizar(A, t.id), talleresB.sincronizar(B, t.id)]);
    talleres.push(t);
  }
  await A.cargar(); await B.cargar();
  // Pasar lista: A va por la primera mitad y B por la segunda; el primero lo marcan los dos.
  const marcar = async (pc, sinc, t, i, valor) => {
    const p = valor === 'si' ? num(i.ninos) + num(i.adultos) || 1 : 0;
    await cambio(pc, 'inscritos', i.id, { presentado: valor, asistentes: valor === 'si' ? p : 0 });
    await sinc(pc, t.id);
  };
  await Promise.all(talleres.map(async (t) => {
    const ins = [...modelo.inscritos.values()].filter((i) => i.reservaId === t.id);
    const valor = () => (azar() < 0.75 ? 'si' : 'no');
    const vA = ins.map(valor), vB = ins.map(valor);
    vB[0] = vA[0] = 'si';
    const mitad = Math.ceil(ins.length / 2);
    await Promise.all([
      (async () => { for (let j = 0; j < mitad; j++) await marcar(A, talleresA.sincronizar, t, ins[j], vA[j]); })(),
      (async () => { await marcar(B, talleresB.sincronizar, t, ins[0], 'si'); for (let j = mitad; j < ins.length; j++) await marcar(B, talleresB.sincronizar, t, ins[j], vB[j]); })(),
    ]);
  }));
  // Uno que estaba presente resulta que no vino: B lo corrige.
  const t0 = talleres[0], i0 = [...modelo.inscritos.values()].find((i) => i.reservaId === t0.id && i.presentado === 'si');
  if (i0) await marcar(B, talleresB.sincronizar, t0, i0, 'no');

  // Comprobación: un registro de Visitantes por cada inscripción presentada (en talleres ya pasados), ninguno más.
  const C = ordenador(); await C.cargar();
  for (const t of talleres) {
    const ins = C.lista('inscritos').filter((i) => i.reservaId === t.id), yaFue = t.fecha <= '2026-12-20';
    for (const i of ins) {
      const regs = C.lista('visitantes').filter((v) => v.origen === i.id), personas = num(i.ninos) + num(i.adultos) || 1;
      const debe = yaFue && i.presentado === 'si' ? 1 : 0;
      if (comprobar(regs.length === debe, `${t.actividad} (${t.fecha}), ${i.nombre} [${i.presentado}]: ${debe} registro(s) en Visitantes y hay ${regs.length}`) && debe) {
        const v = regs[0];
        comprobar(v.fecha === t.fecha && v.visitantes === personas && v.espacio === 'TAL' && v.hora === '11:00' && v.turno === 'M', `el registro de ${i.nombre} lleva la fecha, la hora, las ${personas} personas y el espacio Taller (${JSON.stringify(v)})`);
      }
    }
    const r = C.lista('reservas').find((x) => x.id === t.id);
    const previstos = ins.reduce((s, i) => s + (num(i.ninos) + num(i.adultos) || 1), 0);
    const reales = yaFue ? ins.filter((i) => i.presentado === 'si').reduce((s, i) => s + (num(i.ninos) + num(i.adultos) || 1), 0) : '';
    igual([r.previstos, r.reales], [previstos, reales], `${t.actividad}: previstos y asistentes de la reserva`);
  }
  // Lo que ha creado o cambiado «pasar lista» pasa a ser lo esperado (ya comprobado arriba).
  for (const v of C.lista('visitantes').filter((v) => v.origen.startsWith(PRE))) modelo.visitantes.set(v.id, v);
  for (const t of talleres) modelo.reservas.set(t.id, C.lista('reservas').find((x) => x.id === t.id));
});

const planEsperado = new Map(); // fecha → etiqueta de la versión que debe quedar ('' si cualquiera de las dos)
const turnosDe = (tag) => {
  if (tag.endsWith('cerrado')) return [{ turno: 'M', persona: 'CERRADO', horas: '', nota: `PRUEBA ${tag}` }];
  const [p1, p2, p3] = baraja(EQUIPO);
  const l = [{ turno: 'M', persona: p1, horas: 4, nota: `PRUEBA ${tag}` }, { turno: 'T', persona: p2, horas: 2.5, nota: `PRUEBA ${tag}` }];
  if (azar() < 0.4) l.push({ turno: 'M', persona: p3, horas: 3.5, nota: `PRUEBA ${tag}` });
  return l;
};
const guardados = new Map(); // etiqueta → turnos guardados
const guardar = (pc, fecha, tag) => { const t = turnosDe(tag); guardados.set(tag, t); return guardarDia(pc, fecha, t); };
await fase('Planning: cada uno rellena días distintos a la vez; luego los dos el mismo día (uno sin actualizar, y los dos exactamente a la vez)', async () => {
  for (let m = 1; m <= 12; m++) {
    const ds = baraja(abiertos(m)).slice(0, N.diasPlanning * 2);
    const mios = (pc, nombre, l) => (async () => { for (const [k, f] of l.entries()) { const tag = `${nombre}-${f}${k === 0 && m % 4 === 0 ? '-cerrado' : ''}`; await guardar(pc, f, tag); planEsperado.set(f, tag); } })();
    await Promise.all([mios(A, 'A', ds.slice(0, N.diasPlanning)), mios(B, 'B', ds.slice(N.diasPlanning))]);
  }
  // Mismo día, uno detrás de otro, B sin haber actualizado: queda lo de B.
  await A.cargar(); await B.cargar();
  const dia = '2026-12-15';
  await guardar(A, dia, `A-${dia}-primero`); await guardar(B, dia, `B-${dia}-ultimo`); planEsperado.set(dia, `B-${dia}-ultimo`);
  // Mismo día, los dos exactamente a la vez: tiene que quedar uno de los dos, entero, y no los dos mezclados.
  for (let k = 0; k < N.carrerasPlanning; k++) {
    const f = iso(ANIO, 11, 3 + k * 2 + (diaSemana(iso(ANIO, 11, 3 + k * 2)) === 1 ? 1 : 0));
    await Promise.all([guardar(A, f, `A-${f}-carrera`), guardar(B, f, `B-${f}-carrera`)]);
    planEsperado.set(f, '');
  }
  const C = ordenador(); await C.cargar();
  const porDia = new Map();
  for (const p of C.lista('planning').filter(deLaPrueba.planning)) { if (!porDia.has(p.fecha)) porDia.set(p.fecha, []); porDia.get(p.fecha).push(p); }
  let mezclados = 0;
  for (const [f, tag] of planEsperado) {
    const l = porDia.get(f) || [], tags = [...new Set(l.map((p) => p.nota.replace('PRUEBA ', '')))];
    const quien = tag || tags[0];
    const ok = tags.length === 1 && (!tag || tags[0] === tag) && l.length === guardados.get(quien)?.length;
    if (!ok && !tag) mezclados++;
    comprobar(ok, `planning del ${f}: tiene que quedar ${tag ? `«${tag}»` : 'una sola de las dos versiones'} entera; hay ${l.length} turno(s) de ${tags.join(' + ') || 'nadie'}`);
  }
  if (mezclados) console.log(`    → en ${mezclados} de ${N.carrerasPlanning} carreras de verdad el día quedó con los turnos de los dos ordenadores`);
  comprobar(porDia.size === planEsperado.size, `solo hay planning de prueba en los días guardados (${porDia.size} días, se guardaron ${planEsperado.size})`);
  // El planning no se compara después registro a registro (los ids los pone guardarDia): se toma lo que hay.
  for (const p of C.lista('planning').filter(deLaPrueba.planning)) modelo.planning.set(p.id, p);
});

// =====================================================================================================
let C;
await fase('Festivos y notas del mes (en 2031): los dos marcan el mismo día y escriben la misma nota a la vez', async () => {
  const dias = ['2031-01-06', '2031-03-19', '2031-12-08', '2031-12-25'];
  await A.refrescar(['festivos']); await B.refrescar(['festivos']);
  await Promise.all(dias.map((d) => marcarFestivo(A, d, true, 'PRUEBA')).concat(marcarFestivo(B, dias[0], true, 'PRUEBA')));
  await Promise.all([marcarFestivo(B, dias[1], false), marcarFestivo(A, '2031-05-01', true, 'PRUEBA')]);
  const X = ordenador(); await X.cargar();
  const esperados = ['2031-01-06', '2031-05-01', '2031-12-08', '2031-12-25'];
  igual(esperados.filter((d) => esFestivo(X, d)), esperados, 'festivos que quedan');
  comprobar(!esFestivo(X, dias[1]), 'el desmarcado ya no es festivo');
  // Lo que queda pasa a ser lo esperado (si los dos marcaron a la vez, puede estar dos veces).
  for (const f of X.lista('festivos').filter(deLaPrueba.festivos)) modelo.festivos.set(f.id, f);

  await A.refrescar(['notas']); await B.refrescar(['notas']);
  await Promise.all([guardarNota(A, '2031-12', 'PRUEBA de A\nsegunda línea'), guardarNota(B, '2031-12', 'PRUEBA de B'), guardarNota(B, '2031-11', 'PRUEBA noviembre')]);
  await guardarNota(A, '2031-10', 'PRUEBA octubre'); await guardarNota(B, '2031-10', 'PRUEBA octubre, cambiada');
  const Y = ordenador(); await Y.cargar();
  const de = (m) => Y.lista('notas').filter((n) => n.fecha.startsWith(m));
  comprobar(de('2031-12').length === 1 && ['PRUEBA de A\nsegunda línea', 'PRUEBA de B'].includes(notaDelMes(Y, '2031-12')), `diciembre: una sola nota, entera, de uno de los dos (${JSON.stringify(de('2031-12'))})`);
  igual([notaDelMes(Y, '2031-11'), notaDelMes(Y, '2031-10'), de('2031-10').length], ['PRUEBA noviembre', 'PRUEBA octubre, cambiada', 1], 'noviembre y octubre');
  for (const n of Y.lista('notas').filter(deLaPrueba.notas)) modelo.notas.set(n.id, n);
});

await fase('Un tercer ordenador abre la app: en la hoja está exactamente lo que se hizo', async () => {
  C = ordenador(); await C.cargar({ limpiar: true, vistas: true });
  const ordenado = (l) => [...l].sort((a, b) => a.id.localeCompare(b.id));
  for (const col of Object.keys(COLECCIONES)) {
    if (col === 'equipo') continue;
    const hay = ordenado(C.lista(col).filter(deLaPrueba[col])), debe = ordenado([...modelo[col].values()]);
    comprobar(hay.length === debe.length, `${col}: ${debe.length} registros esperados y hay ${hay.length}`);
    const mapa = new Map(hay.map((r) => [r.id, r]));
    let distintos = 0;
    for (const r of debe) {
      const x = mapa.get(r.id);
      if (JSON.stringify(x) !== JSON.stringify(r)) { if (++distintos <= 3) igual(x, r, `${col}: el registro ${r.id} está como se dejó`); }
    }
    if (distintos > 3) comprobar(false, `${col}: ${distintos} registros distintos en total`);
    console.log(`    ${col}: ${hay.length} registros, ${distintos ? `${distintos} distintos` : 'todos iguales'}`);
  }
  // Los textos raros llegan tal cual (no se convierten en fórmulas, números ni fechas).
  for (const o of OBSERVACIONES.filter(Boolean)) {
    const esperados = [...modelo.visitantes.values()].filter((v) => v.observaciones === o).length;
    if (esperados) igual(C.lista('visitantes').filter((v) => v.observaciones === o).length, esperados, `la observación ${JSON.stringify(o)} se guarda tal cual`);
  }
  // A y B, al actualizar, ven lo mismo que el tercero.
  await A.cargar(); await B.cargar();
  for (const col of Object.keys(COLECCIONES)) {
    igual(ordenado(A.lista(col)).map((r) => JSON.stringify(r)).join(), ordenado(C.lista(col)).map((r) => JSON.stringify(r)).join(), `A ve lo mismo que hay en la hoja (${col})`);
    igual(ordenado(B.lista(col)).map((r) => JSON.stringify(r)).join(), ordenado(C.lista(col)).map((r) => JSON.stringify(r)).join(), `B ve lo mismo que hay en la hoja (${col})`);
  }
});

await fase('La hoja queda limpia: cabeceras en su sitio, sin filas borradas ni en blanco de sobra', async () => {
  const r = await api('/values:batchGet', { params: { ranges: Object.values(COLECCIONES).map((d) => `'${d.hoja}'`), valueRenderOption: 'UNFORMATTED_VALUE' } });
  Object.values(COLECCIONES).forEach((def, i) => {
    const filas = r.valueRanges[i].values || [];
    igual((filas[0] || []).slice(0, def.campos.length), def.campos, `${def.hoja}: la cabecera son los campos de la app, en orden`);
    const idx = (filas[0] || []).indexOf('id');
    const borradas = filas.slice(1).filter((f) => f[idx] === BORRADO).length, blancas = filas.slice(1).filter((f) => !f.some((v) => v !== '' && v != null)).length;
    comprobar(borradas <= 1 && blancas <= 1, `${def.hoja}: como mucho una fila «(borrado)» y una en blanco al abrir (hay ${borradas} y ${blancas})`);
    const ids = filas.slice(1).map((f) => f[idx]).filter((x) => x && x !== BORRADO);
    comprobar(new Set(ids).size === ids.length, `${def.hoja}: ningún id repetido`);
  });
});

await fase('Estadísticas de cada mes: cuadran con lo apuntado y el texto del informe sale entero', async () => {
  const datosPrueba = (col) => C.lista(col).filter(deLaPrueba[col]);
  const d = { visitantes: datosPrueba('visitantes'), reservas: datosPrueba('reservas'), auditorio: datosPrueba('auditorio'), incidencias: datosPrueba('incidencias') };
  const m0 = { visitantes: [...modelo.visitantes.values()], reservas: [...modelo.reservas.values()], auditorio: [...modelo.auditorio.values()], incidencias: [...modelo.incidencias.values()] };
  let resumen = [];
  for (let m = 1; m <= 12; m++) {
    const s = calcular(d, ANIO, m), e = calcular(m0, ANIO, m);
    igual(s, e, `${MESES[m - 1]}: mismas estadísticas que con lo que se apuntó`);
    const delMes = m0.visitantes.filter((v) => claveMes(v.fecha) === iso(ANIO, m, 1).slice(0, 7));
    const total = delMes.reduce((x, v) => x + num(v.visitantes), 0);
    igual(s.total, total, `${MESES[m - 1]}: total de visitantes`);
    igual(s.registros, delMes.length, `${MESES[m - 1]}: nº de registros`);
    igual(s.turnos.M + s.turnos.T, total, `${MESES[m - 1]}: mañanas + tardes = total`);
    igual(s.diasSemana.reduce((x, y) => x + y.n, 0), total, `${MESES[m - 1]}: la suma por días de la semana = total`);
    igual(s.espanoles + s.extranjeros + s.sinClasificarTotal, total, `${MESES[m - 1]}: españoles + extranjeros + sin clasificar = total`);
    for (const k of ['contacto', 'edad', 'conocido', 'tipo', 'categoria']) igual(s[k].filas.reduce((x, f) => x + f.n, 0) + s[k].sinDato, total, `${MESES[m - 1]}: ${k} suma el total`);
    const conEspacio = delMes.filter((v) => v.espacio).reduce((x, v) => x + num(v.visitantes), 0);
    igual(s.espacios.sinDato, total - conEspacio, `${MESES[m - 1]}: visitantes sin espacio`);
    const inc = m0.incidencias.filter((v) => claveMes(v.fecha) === iso(ANIO, m, 1).slice(0, 7));
    igual([s.incidencias.total, s.incidencias.sinCumplimiento, s.incidencias.sinFoto], [inc.length, inc.filter((i) => i.cumplimiento === 'no').length, inc.filter((i) => i.foto === 'no').length], `${MESES[m - 1]}: incidencias`);
    const texto = textoInforme(s);
    comprobar(!/NaN|undefined|null|Infinity/.test(texto), `${MESES[m - 1]}: el texto del informe no tiene NaN/undefined`);
    resumen.push(`${MESES[m - 1].slice(0, 3)} ${s.total}`);
  }
  console.log(`    visitantes por mes: ${resumen.join(' · ')}`);
});

await fase('Hoja Excel del mes: un fila por registro, un total por día y las personas de cada mes', async () => {
  const vis = C.lista('visitantes').filter(deLaPrueba.visitantes);
  for (let m = 1; m <= 12; m++) {
    const wb = XLSX.read(XLSX.write(exportarEstadisticos(XLSX, vis, ANIO, m), { type: 'buffer', bookType: 'xlsx' }));
    const filas = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' });
    const delMes = vis.filter((v) => claveMes(v.fecha) === iso(ANIO, m, 1).slice(0, 7));
    const datos = filas.slice(1).filter((f) => !['Total día', 'TOTAL MES'].includes(f[4]));
    igual(datos.length, delMes.length, `${MESES[m - 1]}: filas de visitantes en el Excel`);
    igual(datos.reduce((x, f) => x + num(f[5]), 0), delMes.reduce((x, v) => x + num(v.visitantes), 0), `${MESES[m - 1]}: personas en el Excel`);
    igual(filas.filter((f) => f[4] === 'Total día').length, new Set(delMes.map((v) => v.fecha)).size, `${MESES[m - 1]}: un «Total día» por día con visitas`);
    igual(wb.SheetNames[0], MESES[m - 1].toUpperCase(), `${MESES[m - 1]}: nombre de la hoja`);
  }
});

await fase(REAL ? 'Pestañas «… por mes» en Google: sin errores y con los mismos totales que los datos' : 'Pestañas «… por mes»: tienen su fórmula (la imitación no calcula; esto solo se ve de verdad contra Google)', async () => {
  if (!REAL) {
    for (const v of VISTAS) comprobar(String(falsa.filas(v.hoja)?.[0]?.[0] || '').startsWith('=ARRAYFORMULA('), `«${v.hoja}» tiene su fórmula en A1, sin #ERROR!`);
    return;
  }
  if (!C) { C = ordenador(); await C.cargar({ limpiar: true, vistas: true }); }
  await dormir(3000); // que Google termine de recalcular
  const r = await api('/values:batchGet', { params: { ranges: VISTAS.map((v) => `'${v.hoja}'`), valueRenderOption: 'FORMATTED_VALUE' } });
  const valido = (x) => x.id && x.fecha;
  const n = (s) => Number(String(s).replace(/\./g, '').replace(',', '.'));
  VISTAS.forEach((v, i) => {
    const filas = r.valueRanges[i].values || [];
    const errores = filas.flat().filter((c) => /^#(ERROR|REF|N\/A|VALUE|NAME|DIV|NUM|NULL)/.test(String(c)) && !OBSERVACIONES.includes(c));
    comprobar(!errores.length, `«${v.hoja}»: sin celdas de error (hay ${errores.length}: ${[...new Set(errores)].slice(0, 3).join(', ')})`);
    // Sin ningún registro, la pestaña lo dice en vez de enseñar la cabecera.
    if (!C.lista(v.col).some(valido)) { igual(filas, [['Todavía no hay registros.']], `«${v.hoja}»: sin registros, lo dice`); return; }
    igual(filas[0], v.columnas.map(([t]) => t).filter((t, j) => C.adaptador.cab[v.col].includes(v.columnas[j][1])), `«${v.hoja}»: la cabecera`);
    // Títulos de mes y nº de filas de cada mes.
    const titulos = new Map(); let actual = null;
    for (const f of filas.slice(1)) {
      const a = String(f[0] || '');
      const t = a.match(new RegExp(`^(${MESES.join('|')}) (\\d{4}) · (.*)$`));
      if (t) { actual = { mes: MESES.indexOf(t[1]) + 1, anio: Number(t[2]), resumen: t[3], filas: [] }; titulos.set(`${t[2]}-${String(actual.mes).padStart(2, '0')}`, actual); }
      else if (a && actual) actual.filas.push(f);
    }
    const datos = C.lista(v.col).filter(valido);
    const meses = [...new Set(datos.map((x) => claveMes(x.fecha)))].sort().reverse();
    igual([...titulos.keys()], meses, `«${v.hoja}»: un título por mes, del más reciente al más antiguo`);
    for (const mes of meses) {
      const delMes = datos.filter((x) => claveMes(x.fecha) === mes), t = titulos.get(mes);
      if (!t) continue;
      igual(t.filas.length, delMes.length, `«${v.hoja}» ${mes}: una fila por registro`);
      const suma = (c) => delMes.reduce((s, x) => s + num(x[c]), 0);
      const nums = t.resumen.match(/-?[\d.,]+/g)?.map(n) || [];
      const esperado = {
        visitantes: [suma('visitantes'), delMes.length],
        reservas: [delMes.length, suma('previstos'), suma('reales')],
        auditorio: [delMes.length, suma('asistentes')],
        incidencias: [delMes.length, delMes.filter((x) => x.cumplimiento === 'no').length, delMes.filter((x) => x.foto === 'no').length],
        planning: [suma('horas')],
      }[v.col];
      igual(nums.slice(0, esperado.length), esperado, `«${v.hoja}» ${mes}: totales del título («${t.resumen}»)`);
      if (v.col === 'planning') {
        const por = new Map();
        for (const x of delMes) if (x.persona && x.persona !== 'CERRADO') por.set(x.persona, (por.get(x.persona) || 0) + num(x.horas));
        const leidas = new Map([...t.resumen.matchAll(/· ([^·]+?) ([\d.,]+) h/g)].map(([, p, h]) => [p, n(h)]));
        igual([...leidas].sort(), [...por].sort(), `«${v.hoja}» ${mes}: horas de cada persona`);
      }
      // Fechas en orden dentro del mes.
      const fechas = t.filas.map((f) => String(f[0]).replace(/^\D+/, '').split('/').reverse().join('-'));
      comprobar(fechas.every((f, k) => k === 0 || fechas[k - 1] <= f), `«${v.hoja}» ${mes}: los días en orden`);
    }
    // Los códigos salen con su nombre.
    if (v.col === 'visitantes') {
      const cols = filas[0];
      const contacto = new Set(filas.slice(1).map((f) => f[cols.indexOf('Contacto')]).filter(Boolean));
      comprobar([...contacto].every((c) => ['Presencial', 'Teléfono', 'Email'].includes(c)), `«${v.hoja}»: contacto con su nombre (${[...contacto].join(', ')})`);
      const esp = new Set(filas.slice(1).flatMap((f) => String(f[cols.indexOf('Espacio')] || '').split(', ')).filter(Boolean));
      comprobar([...esp].every((c) => ['Museo', 'Exposición temporal', 'Meteorito', 'Auditorio', 'Taller', 'Info MUS', 'Info Expo Temporal'].includes(c)), `«${v.hoja}»: espacios con su nombre (${[...esp].join(', ')})`);
    }
  });
});

console.log(`\n${comprobaciones} comprobaciones, ${peticiones} peticiones a ${REAL ? 'Google' : 'la imitación'}.`);
if (fallos.length) { console.log(`\n${fallos.length} FALLOS:`); for (const f of fallos) console.log(`  · ${f.split('\n')[0]}`); }
else console.log('Todo bien.');
process.exit(fallos.length ? 1 : 0);
