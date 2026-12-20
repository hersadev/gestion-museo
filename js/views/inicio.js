// Portada: lo que hay hoy y en los próximos días.
import { MESES, DIAS, hoyISO, sumarDias, claveMes, diaSemana, partes, num, fechaLarga } from '../schema.js';
import { h, cabecera, fmt, vacio } from '../ui.js';
import { persona } from '../equipo.js';

const dato = (etiqueta, valor, detalle) => h('div', { class: 'dato' }, h('span', { class: 'dato-etiqueta' }, etiqueta), h('span', { class: 'dato-valor' }, valor), detalle ? h('span', { class: 'dato-detalle' }, detalle) : null);
const diaCorto = (f) => `${DIAS[diaSemana(f)].slice(0, 3)} ${partes(f).d}`;

export function render(ctx) {
  const { almacen } = ctx;
  const hoy = hoyISO(), limite = sumarDias(hoy, 7), mes = claveMes(hoy);
  const vis = almacen.lista('visitantes');
  const suma = (l, k) => l.reduce((s, r) => s + num(r[k]), 0);
  const proximas = (col, cancelado) => almacen.lista(col).filter((r) => r.fecha >= hoy && r.fecha <= limite && r.estado !== cancelado)
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || String(a.hora).localeCompare(String(b.hora)));
  const reservas = proximas('reservas', 'cancelada');
  // El auditorio no se programa (se apunta cuando nos pasan el número): sale lo apuntado este mes.
  const actos = almacen.lista('auditorio').filter((r) => claveMes(r.fecha) === mes && r.estado !== 'cancelado')
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || String(b.hora).localeCompare(String(a.hora)));
  const turnos = almacen.lista('planning').filter((p) => p.fecha === hoy && p.persona !== 'CERRADO');
  const equipo = (t) => { const l = turnos.filter((p) => p.turno === t); return l.length ? h('span', { class: 'personas' }, l.map((p) => persona(ctx, p.persona))) : '—'; };
  const sinAsistencia = almacen.lista('reservas').filter((r) => r.fecha < hoy && r.estado !== 'cancelada' && r.reales === '').length;

  const irADia = () => { ctx.estado.dia = null; ctx.ir('visitantes'); };
  const lista = (titulo, filas, pinta, ruta, nada) => h('section', { class: 'tarjeta' },
    h('h2', {}, titulo, h('a', { class: 'enlace', href: `#${ruta}` }, 'Ver todo')),
    filas.length ? h('ul', { class: 'agenda' }, filas.map((r) => h('li', {}, h('span', { class: 'agenda-dia' }, r.fecha === hoy ? 'Hoy' : diaCorto(r.fecha)), h('span', { class: 'agenda-hora' }, r.hora), h('span', {}, pinta(r))))) : vacio(nada));

  return h('div', { class: 'vista' },
    cabecera(ctx.cfg.nombre, h('button', { class: 'btn primario', type: 'button', onclick: irADia }, 'Registrar visitantes')),
    h('p', { class: 'subtitulo' }, fechaLarga(hoy)),
    h('div', { class: 'datos' },
      dato('Visitantes hoy', fmt(suma(vis.filter((r) => r.fecha === hoy), 'visitantes'))),
      dato(`Visitantes en ${MESES[partes(hoy).m - 1].toLowerCase()}`, fmt(suma(vis.filter((r) => claveMes(r.fecha) === mes), 'visitantes'))),
      dato('Hoy por la mañana', h('span', { class: 'dato-texto' }, equipo('M'))),
      dato('Hoy por la tarde', h('span', { class: 'dato-texto' }, equipo('T')))),
    sinAsistencia ? h('p', { class: 'aviso' }, `Hay ${sinAsistencia} ${sinAsistencia === 1 ? 'actividad pasada' : 'actividades pasadas'} sin la asistencia anotada en Reservas. Hace falta para las estadísticas del mes.`) : null,
    h('div', { class: 'rejilla' },
      lista('Reservas, próximos 7 días', reservas, (r) => [h('strong', {}, r.tipo), ' ', [r.actividad, r.centro, r.curso].filter(Boolean).join(' · '), r.previstos !== '' ? ` (${fmt(r.previstos)} pers.)` : ''], 'reservas', 'Sin reservas esta semana.'),
      lista(`Auditorio en ${MESES[partes(hoy).m - 1].toLowerCase()}`, actos, (r) => [r.actividad, r.asistentes !== '' ? ` (${fmt(r.asistentes)} pers.)` : ''], 'auditorio', 'Sin actos apuntados este mes.')));
}
