// Actos del Auditorio Virginia Martínez y su asistencia. Los actos no se programan aquí: cuando ya se han hecho, nos
// pasan el número de personas y se apunta el acto con ese número. Los «cancelados» solo vienen de los Excel antiguos.
import { DIAS, claveMes, iso, diaSemana, partes, hoyISO, num, turnoDeHora } from '../schema.js';
import { h, formulario, tabla, cabecera, vacio, modal, confirmar, intentar, selectorMes, fmt } from '../ui.js';

const TURNOS = { M: 'Mañana', T: 'Tarde', 'M/T': 'Mañana y tarde' };

function editar(ctx, acto) {
  const nuevo = !acto.id;
  const f = formulario([
    { k: 'fecha', etiqueta: 'Fecha', tipo: 'date', ancho: 1, obligatorio: true },
    { k: 'hora', etiqueta: 'Hora', ancho: 1, ayuda: '18:30' },
    { k: 'turno', etiqueta: 'Turno', tipo: 'botones', opciones: Object.entries(TURNOS), ancho: 2, inicial: 'T' },
    { k: 'actividad', etiqueta: 'Actividad', ancho: 4, obligatorio: true },
    { k: 'asistentes', etiqueta: 'Nº de personas', tipo: 'number', min: 0, entero: true, ancho: 2, obligatorio: true, ayuda: 'El que os pasan' },
  ], acto);
  const hora = f.control('hora');
  hora.addEventListener('change', () => { if (/^\d{1,2}:\d\d$/.test(hora.value.trim())) f.poner('turno', turnoDeHora(hora.value.trim().padStart(5, '0'))); });
  const err = h('p', { class: 'error', role: 'alert' });
  const m = modal({
    titulo: nuevo ? 'Apuntar acto del auditorio' : 'Editar acto', ancho: 640, contenido: [f.el, err],
    acciones: [
      nuevo ? null : h('button', { class: 'btn peligro izquierda', type: 'button', onclick: async () => { if (await confirmar('¿Eliminar este acto?')) { m.cerrar(); intentar(() => ctx.almacen.borrar('auditorio', acto.id), 'Acto eliminado'); } } }, 'Eliminar'),
      h('button', { class: 'btn', type: 'button', onclick: () => m.cerrar() }, 'Cancelar'),
      h('button', { class: 'btn primario', type: 'button', onclick: async () => {
        err.textContent = f.validar();
        if (err.textContent) return;
        const v = { ...f.leer(), estado: 'realizado' }; m.cerrar();
        const ok = await intentar(() => (nuevo ? ctx.almacen.crear('auditorio', v) : ctx.almacen.actualizar('auditorio', acto.id, v)), nuevo ? 'Acto creado' : 'Cambios guardados');
        if (ok) { const p = partes(v.fecha); ctx.estado.anio = p.y; ctx.estado.mes = p.m; ctx.redibujar(); }
      } }, 'Guardar'),
    ],
  });
}

export function render(ctx) {
  const { almacen, estado } = ctx;
  const clave = iso(estado.anio, estado.mes, 1).slice(0, 7), hoy = hoyISO();
  const lista = almacen.lista('auditorio').filter((r) => claveMes(r.fecha) === clave).sort((a, b) => a.fecha.localeCompare(b.fecha) || String(a.hora).localeCompare(String(b.hora)));
  const activos = lista.filter((r) => r.estado !== 'cancelado');
  const total = activos.reduce((s, r) => s + num(r.asistentes), 0);
  const personas = (r) => (r.estado === 'cancelado' ? h('span', { class: 'etq gris' }, 'Cancelado') : r.asistentes === '' ? '—' : fmt(r.asistentes));
  return h('div', { class: 'vista' },
    cabecera('Auditorio', selectorMes(estado, ctx.redibujar),
      h('button', { class: 'btn primario', type: 'button', onclick: () => editar(ctx, { fecha: claveMes(hoy) === clave ? hoy : iso(estado.anio, estado.mes, 1) }) }, 'Apuntar acto')),
    lista.length ? tabla([
      { t: 'Día', v: (r) => `${DIAS[diaSemana(r.fecha)].slice(0, 3)} ${partes(r.fecha).d}` },
      { t: 'Turno', v: (r) => r.turno },
      { t: 'Hora', v: (r) => r.hora },
      { t: 'Actividad', v: (r) => r.actividad, clase: 'largo' },
      { t: 'Personas', v: personas, clase: 'num' },
    ], lista, { alPulsar: (r) => editar(ctx, r), pie: [{ v: `${activos.length} ${activos.length === 1 ? 'acto' : 'actos'}`, cols: 4 }, { v: fmt(total), clase: 'num' }] })
      : vacio('No hay actos apuntados este mes. Cuando os pasen el número de un acto, apuntadlo con «Apuntar acto».'));
}
