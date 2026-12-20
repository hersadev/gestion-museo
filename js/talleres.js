// Talleres: lo que no depende de la pantalla. Qué es un taller, quién vino, si el participante repite y el texto
// de los talleres del mes para el informe (apartado 2.1, «Planificación del mes vigente»).
import { MESES, claveMes, fechaCorta, iso, num } from './schema.js';
import { pct } from './stats.js';

export const esTaller = (r) => r.tipo === 'TALLER' || num(r.plazas) > 0;

// Escolares (normalmente sin acompañante) o familiares (con acompañante). Los talleres de antes no lo tienen
// apuntado: se deduce de si vienen acompañados.
export const PUBLICOS = [['escolar', 'Escolar'], ['familiar', 'Familiar']];
export const publicoDe = (t) => (t.publico === 'escolar' || t.publico === 'familiar' ? t.publico : t.acompanados === 'si' ? 'familiar' : 'escolar');

// Si el participante ya había venido a algún taller (inscritos.repite): no = primera vez, si = repite.
export const VECES = [['no', 'Primera vez'], ['si', 'Repite']];
// La edad de los participantes y si repiten se piden en los talleres desde enero de 2027 (en los de antes ni se
// exigen ni se echan en falta, y el informe de esos meses sale como siempre).
export const PIDE_EDADES_DESDE = '2027-01-01';
export const pideEdades = (t) => String(t.fecha) >= PIDE_EDADES_DESDE;

export const acompanantes = (i) => String(i.acompanantes || '').split('|').map((s) => s.trim()).filter(Boolean);
// Personas de una inscripción: el participante y sus acompañantes (las listas antiguas usan niños + adultos).
export const personas = (i) => num(i.ninos) + num(i.adultos) || 1;
// si / no / '' (sin marcar). Las listas antiguas solo tienen el nº de asistentes.
export const asistencia = (i) => i.presentado || (i.asistentes === '' ? '' : num(i.asistentes) > 0 ? 'si' : 'no');
// Inscripción hecha desde la pantalla de Talleres (lleva procedencia o la marca de asistencia). Las antiguas, apuntadas
// en Reservas con niños/adultos/asistentes, ya se contaron en su día: no crean registros en Visitantes.
export const deLaLista = (i) => !!(i.presentado || i.procedencia);
// Personas que vinieron de una inscripción: las de la lista nueva por su marca; las antiguas por su nº de asistentes.
export const personasQueVinieron = (i) => (i.presentado ? (i.presentado === 'si' ? personas(i) : 0) : num(i.asistentes));

// Nombre para comparar: sin tildes, mayúsculas ni espacios de más («José  Pérez» = «jose perez»).
export const nombreClave = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/**
 * Talleres anteriores a los que vino alguien con ese nombre (los más recientes primero): sirve para proponer «Repite»
 * al inscribirle. Solo cuentan los talleres de antes de `fecha`, no cancelados, en los que se marcó que vino.
 * Es solo una pista: dos personas pueden llamarse igual, y quien vino antes de que hubiera listas no sale.
 */
export function vinoAntes({ reservas = [], inscritos = [] }, nombre, fecha, sinContar = '') {
  const clave = nombreClave(nombre);
  if (!clave) return [];
  const porId = new Map(reservas.map((r) => [r.id, r]));
  return inscritos
    .filter((i) => i.id !== sinContar && nombreClave(i.nombre) === clave && asistencia(i) === 'si')
    .map((i) => porId.get(i.reservaId))
    .filter((t) => t && esTaller(t) && t.estado !== 'cancelada' && t.fecha < fecha)
    .sort((a, b) => b.fecha.localeCompare(a.fecha));
}

// Edades y primera vez / repite de las inscripciones que vinieron.
function perfil(vinieron) {
  const edades = new Map();
  for (const i of vinieron) if (i.edad !== '' && i.edad != null) edades.set(num(i.edad), (edades.get(num(i.edad)) || 0) + 1);
  return {
    participantes: vinieron.length,
    edades: [...edades.entries()].sort((a, b) => a[0] - b[0]).map(([edad, n]) => ({ edad, n })),
    sinEdad: vinieron.filter((i) => i.edad === '' || i.edad == null).length,
    primera: vinieron.filter((i) => i.repite === 'no').length,
    repiten: vinieron.filter((i) => i.repite === 'si').length,
    sinVez: vinieron.filter((i) => i.repite !== 'si' && i.repite !== 'no').length,
  };
}

/**
 * Talleres del mes (no cancelados) con sus asistentes, edades y quién repite, agrupados como en el informe:
 * talleres escolares, talleres familiares y, aparte, cada tipo de actividad con plazas (escape room…).
 */
export function talleresDelMes({ reservas = [], inscritos = [] }, anio, mes) {
  const clave = iso(anio, mes, 1).slice(0, 7);
  const lista = reservas.filter((r) => esTaller(r) && claveMes(r.fecha) === clave && r.estado !== 'cancelada')
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || String(a.hora).localeCompare(String(b.hora)));
  const talleres = lista.map((t) => {
    const ins = inscritos.filter((i) => i.reservaId === t.id);
    const vinieron = ins.filter((i) => asistencia(i) === 'si');
    const deLista = ins.reduce((s, i) => s + personasQueVinieron(i), 0);
    return {
      taller: t, inscritos: ins.length, vinieron, pide: pideEdades(t),
      // Los talleres sin lista (p. ej. los importados) solo tienen el total apuntado a mano.
      asistentes: t.reales === '' ? deLista : num(t.reales),
      acompanantes: vinieron.reduce((s, i) => s + personas(i) - 1, 0),
      sinMarcar: ins.filter((i) => !asistencia(i)).length,
      ...perfil(vinieron),
    };
  });
  const grupoDe = (t) => (!t.tipo || t.tipo === 'TALLER' ? publicoDe(t) : t.tipo);
  const grupos = [];
  for (const x of talleres) {
    const g = grupoDe(x.taller);
    let grupo = grupos.find((y) => y.clave === g);
    if (!grupo) grupos.push(grupo = { clave: g, talleres: [] });
    grupo.talleres.push(x);
  }
  // Primero los escolares, luego los familiares y después las demás actividades, en el orden en que aparecen.
  const orden = (g) => { const i = PUBLICOS.findIndex(([p]) => p === g.clave); return i < 0 ? PUBLICOS.length : i; };
  grupos.sort((a, b) => orden(a) - orden(b));
  // Las edades y si repiten del mes, solo de los talleres en los que se piden.
  const conEdades = talleres.filter((x) => x.pide);
  return {
    anio, mes, nombreMes: MESES[mes - 1], grupos, talleres,
    asistentes: talleres.reduce((s, x) => s + x.asistentes, 0),
    conLista: talleres.reduce((s, x) => s + x.vinieron.length, 0),
    pide: conEdades.length > 0,
    ...perfil(conEdades.flatMap((x) => x.vinieron)),
  };
}

const anios = (n) => `${n} ${n === 1 ? 'año' : 'años'}`;
export const textoEdades = (p) => {
  if (!p.edades.length) return 'sin datos';
  const l = p.edades.map(({ edad, n }) => `${anios(edad)}: ${n}`).join('; ');
  return p.sinEdad ? `${l} (sin edad apuntada: ${p.sinEdad})` : l;
};
const textoVeces = (p) => {
  if (!p.participantes || p.sinVez === p.participantes) return 'sin datos';
  const l = `primera vez: ${p.primera} (${pct(p.primera, p.participantes)}); repiten: ${p.repiten} (${pct(p.repiten, p.participantes)})`;
  return p.sinVez ? `${l}; sin dato: ${p.sinVez}` : l;
};
const tituloGrupo = (g, MES) => (g.clave === 'escolar' ? `TALLERES ESCOLARES ${MES}` : g.clave === 'familiar' ? `TALLERES FAMILIARES ${MES}` : `${g.clave} ${MES}`);

// Texto de los talleres del mes con la estructura del informe, más las edades y si repiten (en los talleres en que se
// piden), y un resumen al final.
export function textoTalleres(r) {
  const MES = r.nombreMes.toUpperCase();
  const L = [];
  for (const g of r.grupos) {
    L.push(tituloGrupo(g, MES));
    g.talleres.forEach((x, n) => {
      const t = x.taller;
      if (n) L.push('');
      L.push(`Fecha: ${fechaCorta(t.fecha)}`);
      L.push(`Número total asistentes: ${x.asistentes}${x.acompanantes ? ` (${x.participantes} participantes y ${x.acompanantes} acompañantes)` : ''}`);
      L.push(`Temática: ${t.actividad || ''}`);
      if (t.descripcion) L.push(`${g.clave === 'escolar' || g.clave === 'familiar' ? 'Desarrollo del taller' : 'Desarrollo de la actividad'}: ${t.descripcion}`);
      if (x.pide) {
        L.push(`Edades de los participantes: ${textoEdades(x)}`);
        L.push(`Participantes que vienen por primera vez o repiten: ${textoVeces(x)}`);
      }
    });
    L.push('');
  }
  if (!r.talleres.length) L.push(`No hay talleres en ${r.nombreMes.toLowerCase()} de ${r.anio}.`);
  else {
    const n = r.talleres.length;
    L.push(`RESUMEN DE TALLERES ${MES} ${r.anio}`);
    L.push(`${n} ${n === 1 ? 'taller' : 'talleres'} · ${r.asistentes} asistentes · ${r.conLista} participantes con lista`);
    if (r.pide) {
      L.push(`Edades de los participantes: ${textoEdades(r)}`);
      L.push(`Participantes que vienen por primera vez o repiten: ${textoVeces(r)}`);
    }
  }
  return L.join('\n');
}
