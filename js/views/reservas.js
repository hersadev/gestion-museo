// Reservas de visitas guiadas, talleres y actividades, con su lista de inscritos.
import { TIPOS_RESERVA, DIAS, claveMes, iso, diaSemana, partes, hoyISO, num, fechaLarga } from '../schema.js';
import { h, formulario, tabla, cabecera, vacio, modal, confirmar, intentar, selectorMes, fmt } from '../ui.js';
import { esTaller, abrirTaller } from './talleres.js';
import { nombresEquipo } from '../equipo.js';

const unicos = (l) => [...new Set(l.map((x) => String(x || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));

function campos(ctx) {
  const res = ctx.almacen.lista('reservas');
  const equipo = unicos([...nombresEquipo(ctx), ...res.map((r) => r.guia)]);
  return [
    { k: 'fecha', etiqueta: 'Fecha', tipo: 'date', ancho: 1, obligatorio: true },
    { k: 'hora', etiqueta: 'Hora de llegada', tipo: 'time', ancho: 1 },
    { k: 'tipo', etiqueta: 'Visita / taller', lista: unicos([...TIPOS_RESERVA, ...res.map((r) => r.tipo)]), ancho: 2, obligatorio: true },
    { k: 'actividad', etiqueta: 'Actividad / temática', lista: unicos(res.map((r) => r.actividad)), ancho: 2 },
    { k: 'centro', etiqueta: 'Centro o grupo', lista: unicos(res.map((r) => r.centro)), ancho: 2 },
    { k: 'curso', etiqueta: 'Curso', ancho: 1 },
    { k: 'localidad', etiqueta: 'Localidad', ancho: 1 },
    { k: 'idioma', etiqueta: 'Idioma', lista: ['cast', 'inglés', 'francés'], ancho: 1, inicial: 'cast' },
    { k: 'estado', etiqueta: 'Estado', tipo: 'select', opciones: [['confirmada', 'Confirmada'], ['pendiente', 'Pendiente'], ['cancelada', 'Cancelada']], ancho: 1, inicial: 'confirmada' },
    { k: 'contacto', etiqueta: 'Persona de contacto', ancho: 2 },
    { k: 'telefono', etiqueta: 'Teléfono', tipo: 'tel', ancho: 1 },
    { k: 'email', etiqueta: 'E-mail', tipo: 'email', ancho: 1 },
    { k: 'previstos', etiqueta: 'Participantes previstos', tipo: 'number', min: 0, entero: true, ancho: 1 },
    { k: 'reales', etiqueta: 'Participantes reales', tipo: 'number', min: 0, entero: true, ancho: 1 },
    { k: 'atendio', etiqueta: 'Atendió la reserva', lista: equipo, ancho: 1 },
    { k: 'guia', etiqueta: 'Quién hace la visita', lista: equipo, ancho: 1 },
    { k: 'observaciones', etiqueta: 'Observaciones', tipo: 'textarea', ancho: 4 },
  ];
}

// Lista de inscritos de una actividad abierta (taller familiar, escape room…).
function seccionInscritos(ctx, reserva, alCambiar) {
  const caja = h('div', {});
  const pintar = () => {
    const lista = ctx.almacen.lista('inscritos').filter((i) => i.reservaId === reserva.id);
    const suma = (k) => lista.reduce((s, i) => s + num(i[k]), 0);
    const f = formulario([
      { k: 'nombre', etiqueta: 'Nombre', ancho: 2, obligatorio: true },
      { k: 'ninos', etiqueta: 'Niños', tipo: 'number', min: 0, entero: true, ancho: 1 },
      { k: 'adultos', etiqueta: 'Adultos', tipo: 'number', min: 0, entero: true, ancho: 1 },
      { k: 'contacto', etiqueta: 'Teléfono o correo', ancho: 2 },
      { k: 'notas', etiqueta: 'Notas (edades…)', ancho: 2 },
    ]);
    const anadir = async () => {
      const e = f.validar();
      if (e) { f.control('nombre').setCustomValidity(e); f.control('nombre').reportValidity(); f.control('nombre').setCustomValidity(''); return; }
      if (await intentar(() => ctx.almacen.crear('inscritos', { ...f.leer(), reservaId: reserva.id }))) { pintar(); alCambiar(); }
    };
    const asistencia = (i) => h('input', { type: 'number', min: 0, class: 'mini', value: i.asistentes, 'aria-label': `Asistentes de ${i.nombre}`,
      onchange: (e) => {
        const x = e.target.value === '' ? '' : Number(e.target.value);
        if (x !== '' && !(Number.isInteger(x) && x >= 0)) { e.target.value = i.asistentes; return; }
        intentar(() => ctx.almacen.actualizar('inscritos', i.id, { asistentes: x })).then(() => { pintar(); alCambiar(); });
      } });
    const quitar = (i) => h('button', { class: 'icono', type: 'button', 'aria-label': `Quitar a ${i.nombre}`, onclick: async () => {
      if (await confirmar(`¿Quitar a ${i.nombre} de la lista?`, 'Quitar') && await intentar(() => ctx.almacen.borrar('inscritos', i.id))) { pintar(); alCambiar(); } } }, '✕');
    caja.replaceChildren(
      h('h3', {}, 'Inscritos', h('span', { class: 'contador' }, `${fmt(suma('ninos') + suma('adultos'))} plazas · ${fmt(suma('asistentes'))} asistentes`)),
      lista.length ? tabla([
        { t: 'Nombre', v: (i) => i.nombre, clase: 'largo' }, { t: 'Niños', v: (i) => i.ninos, clase: 'num' }, { t: 'Adultos', v: (i) => i.adultos, clase: 'num' },
        { t: 'Contacto', v: (i) => i.contacto }, { t: 'Notas', v: (i) => i.notas, clase: 'largo' }, { t: 'Asistieron', v: asistencia, clase: 'num' }, { t: '', v: quitar },
      ], lista) : vacio('Sin inscritos. Úsalo en talleres familiares, escape rooms y otras actividades con lista.'),
      f.el, h('div', { class: 'acciones' }, h('button', { class: 'btn', type: 'button', onclick: anadir }, 'Añadir inscrito')));
  };
  pintar();
  return caja;
}

function editar(ctx, reserva) {
  const nueva = !reserva.id;
  const f = formulario(campos(ctx), reserva);
  const err = h('p', { class: 'error', role: 'alert' });
  const guardar = async () => {
    err.textContent = f.validar();
    if (err.textContent) return;
    const v = { ...f.leer() }; v.tipo = v.tipo.toUpperCase();
    m.cerrar();
    const ok = await intentar(() => (nueva ? ctx.almacen.crear('reservas', v) : ctx.almacen.actualizar('reservas', reserva.id, v)), nueva ? 'Reserva creada' : 'Cambios guardados');
    if (ok) { const p = partes(v.fecha); ctx.estado.anio = p.y; ctx.estado.mes = p.m; ctx.redibujar(); }
  };
  const borrar = async () => {
    if (!await confirmar('¿Eliminar esta reserva y su lista de inscritos?')) return;
    m.cerrar();
    intentar(() => ctx.almacen.lote(async () => {
      await ctx.almacen.borrarVarios('inscritos', ctx.almacen.lista('inscritos').filter((x) => x.reservaId === reserva.id).map((i) => i.id));
      await ctx.almacen.borrar('reservas', reserva.id);
    }), 'Reserva eliminada');
  };
  const m = modal({
    titulo: nueva ? 'Nueva reserva' : `${reserva.tipo || 'Reserva'} · ${fechaLarga(reserva.fecha)}`, ancho: 760,
    contenido: [f.el, err, nueva ? h('p', { class: 'nota' }, 'Guarda la reserva para poder añadir la lista de inscritos.') : seccionInscritos(ctx, reserva, () => {})],
    acciones: [
      nueva ? null : h('button', { class: 'btn peligro izquierda', type: 'button', onclick: borrar }, 'Eliminar'),
      h('button', { class: 'btn', type: 'button', onclick: () => m.cerrar() }, 'Cancelar'),
      h('button', { class: 'btn primario', type: 'button', onclick: guardar }, 'Guardar'),
    ],
  });
}

export function render(ctx) {
  const { almacen, estado } = ctx;
  const clave = iso(estado.anio, estado.mes, 1).slice(0, 7), hoy = hoyISO();
  const lista = almacen.lista('reservas').filter((r) => claveMes(r.fecha) === clave).sort((a, b) => a.fecha.localeCompare(b.fecha) || String(a.hora).localeCompare(String(b.hora)));
  const activas = lista.filter((r) => r.estado !== 'cancelada');
  const inscritos = almacen.lista('inscritos');
  const plazas = (r) => inscritos.filter((i) => i.reservaId === r.id).reduce((s, i) => s + num(i.ninos) + num(i.adultos), 0);
  const estadoDe = (r) => {
    if (r.estado === 'cancelada') return h('span', { class: 'etq gris' }, 'Cancelada');
    if (r.estado === 'pendiente') return h('span', { class: 'etq aviso' }, 'Pendiente');
    if (r.fecha < hoy && r.reales === '') return h('span', { class: 'etq aviso' }, 'Falta asistencia');
    return r.fecha < hoy ? h('span', { class: 'etq' }, 'Realizada') : h('span', { class: 'etq ok' }, 'Confirmada');
  };

  return h('div', { class: 'vista' },
    cabecera('Reservas y actividades', selectorMes(estado, ctx.redibujar),
      h('button', { class: 'btn primario', type: 'button', onclick: () => editar(ctx, { fecha: claveMes(hoy) === clave ? hoy : iso(estado.anio, estado.mes, 1) }) }, 'Nueva reserva')),
    lista.length ? tabla([
      { t: 'Día', v: (r) => `${DIAS[diaSemana(r.fecha)].slice(0, 3)} ${partes(r.fecha).d}` },
      { t: 'Hora', v: (r) => r.hora },
      { t: 'Tipo', v: (r) => h('strong', {}, r.tipo) },
      { t: 'Actividad', v: (r) => r.actividad, clase: 'largo' },
      { t: 'Centro / grupo', v: (r) => [r.centro, r.curso].filter(Boolean).join(' · '), clase: 'largo' },
      { t: 'Previstos', v: (r) => (r.previstos === '' ? (plazas(r) || '') : fmt(r.previstos)), clase: 'num' },
      { t: 'Reales', v: (r) => (r.reales === '' ? '' : fmt(r.reales)), clase: 'num' },
      { t: 'Guía', v: (r) => r.guia },
      { t: 'Estado', v: estadoDe },
    ], lista, {
      alPulsar: (r) => (esTaller(r) ? abrirTaller(ctx, r) : editar(ctx, r)),
      pie: [{ v: `${activas.length} actividades`, cols: 5 }, { v: fmt(activas.reduce((s, r) => s + num(r.previstos), 0)), clase: 'num' }, { v: fmt(activas.reduce((s, r) => s + num(r.reales), 0)), clase: 'num' }, { v: '', cols: 2 }],
    }) : vacio('No hay reservas este mes.'),
    h('p', { class: 'nota' }, 'Los «participantes reales» de este mes son los que el informe cuenta como visitas guiadas con reserva.'));
}
