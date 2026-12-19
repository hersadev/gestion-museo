// Registro diario de visitantes (sustituye a la hoja «Datos Estadísticos»).
import { CODIGOS, hoyISO, sumarDias, fechaLarga, turnoDeHora, pad, num, partes } from '../schema.js';
import { SUGERENCIAS, tipoSugerido } from '../geo.js';
import { h, formulario, tabla, cabecera, vacio, modal, confirmar, intentar, fmt } from '../ui.js';

const OBS = ['MUS', 'INFO MUS', 'INFO MOLINA', 'INFO AUDITORIO'];
const ahora = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
// En los botones se ve el código que ya usáis (P, TLF…) y, al lado, lo que significa.
const opciones = (campo) => CODIGOS[campo].map(([c, t]) => [c, c === t ? c : `${c} · ${t}`, t]);

function campos(v = {}) {
  return [
    { k: 'visitantes', etiqueta: 'Nº visitantes', tipo: 'number', min: 1, paso: 1, ancho: 1, inicial: 1, obligatorio: true },
    { k: 'hora', etiqueta: 'Hora', tipo: 'time', ancho: 1, inicial: ahora(), obligatorio: true },
    { k: 'turno', etiqueta: 'Turno', tipo: 'botones', opciones: [['M', 'Mañana'], ['T', 'Tarde']], ancho: 2, inicial: turnoDeHora(v.hora || ahora()) },
    { k: 'contacto', etiqueta: 'Vía de contacto', tipo: 'botones', opciones: opciones('contacto'), ancho: 4, inicial: 'P', obligatorio: true },
    { k: 'edad', etiqueta: 'Edad', tipo: 'botones', opciones: opciones('edad'), ancho: 4, obligatorio: true },
    { k: 'procedencia', etiqueta: 'Procedencia', lista: SUGERENCIAS, ancho: 2, inicial: 'MOLINA', obligatorio: true },
    { k: 'tipo', etiqueta: 'Tipo de visitante', tipo: 'botones', opciones: opciones('tipo'), ancho: 4, inicial: 'R', obligatorio: true },
    { k: 'categoria', etiqueta: 'Servicio', tipo: 'botones', opciones: opciones('categoria'), ancho: 4, obligatorio: true },
    { k: 'conocido', etiqueta: '¿Cómo ha conocido el centro?', tipo: 'botones', opciones: opciones('conocido'), ancho: 4, obligatorio: true },
    { k: 'observaciones', etiqueta: 'Observaciones', lista: OBS, ancho: 4 },
  ];
}

// Formulario con sus automatismos: el turno sigue a la hora y el tipo de visitante a la procedencia.
function formVisitante(valores) {
  const f = formulario(campos(valores), valores);
  f.control('hora').addEventListener('change', () => { const v = f.control('hora').value; if (v) f.poner('turno', turnoDeHora(v)); });
  const proc = f.control('procedencia');
  proc.addEventListener('change', () => { proc.value = proc.value.toUpperCase(); const t = tipoSugerido(proc.value); if (t) f.poner('tipo', t); });
  proc.addEventListener('focus', () => proc.select());
  return f;
}

const limpiar = (v) => ({ ...v, procedencia: v.procedencia.toUpperCase() });

export function render(ctx) {
  const { almacen, estado } = ctx;
  const dia = estado.dia;
  const delDia = almacen.lista('visitantes').filter((r) => r.fecha === dia).sort((a, b) => String(a.hora).localeCompare(String(b.hora)));
  const total = delDia.reduce((s, r) => s + num(r.visitantes), 0);
  const irA = (f) => { if (!f) return; estado.dia = f; const p = partes(f); estado.anio = p.y; estado.mes = p.m; ctx.redibujar(); };

  // --- alta rápida ---
  const f = formVisitante({});
  const error = h('p', { class: 'error', role: 'alert' });
  const guardar = async (e) => {
    e.preventDefault();
    const v = limpiar(f.leer());
    error.textContent = f.validar() || (v.visitantes < 1 ? 'El nº de visitantes debe ser 1 o más' : '');
    if (error.textContent) return;
    await intentar(() => almacen.crear('visitantes', { ...v, fecha: dia }), `Registrado: ${v.visitantes} ${v.visitantes === 1 ? 'visitante' : 'visitantes'}`);
  };
  const alta = h('form', { class: 'tarjeta', onsubmit: guardar },
    h('h2', {}, 'Nuevo registro'), f.el, error,
    h('div', { class: 'acciones' }, h('button', { class: 'btn primario', type: 'submit' }, 'Registrar')));

  // --- lista del día ---
  const editar = (r) => {
    const fe = formVisitante(r);
    const fecha = h('input', { type: 'date', value: r.fecha, id: 'ed-fecha' });
    const err = h('p', { class: 'error', role: 'alert' });
    const m = modal({
      titulo: 'Editar registro', ancho: 640,
      contenido: [h('div', { class: 'form' }, h('div', { class: 'campo ancho-2' }, h('label', { class: 'etiqueta', for: 'ed-fecha' }, 'Fecha'), fecha)), fe.el, err],
      acciones: [
        h('button', { class: 'btn peligro izquierda', type: 'button', onclick: async () => { if (await confirmar('¿Eliminar este registro de visitantes?')) { m.cerrar(); intentar(() => almacen.borrar('visitantes', r.id), 'Registro eliminado'); } } }, 'Eliminar'),
        h('button', { class: 'btn', type: 'button', onclick: () => m.cerrar() }, 'Cancelar'),
        h('button', { class: 'btn primario', type: 'button', onclick: () => {
          err.textContent = fe.validar() || (!fecha.value ? 'Falta: Fecha' : '');
          if (err.textContent) return;
          m.cerrar(); intentar(() => almacen.actualizar('visitantes', r.id, { ...limpiar(fe.leer()), fecha: fecha.value }), 'Cambios guardados');
        } }, 'Guardar'),
      ],
    });
  };
  const lista = h('section', { class: 'tarjeta' },
    h('h2', {}, `Registros del día`, h('span', { class: 'contador' }, `${fmt(total)} visitantes`)),
    delDia.length ? tabla([
      { t: 'Hora', v: (r) => r.hora },
      { t: 'M/T', v: (r) => r.turno },
      { t: 'Nº', v: (r) => fmt(r.visitantes), clase: 'num' },
      { t: 'Cont.', v: (r) => r.contacto },
      { t: 'Edad', v: (r) => r.edad },
      { t: 'Procedencia', v: (r) => r.procedencia, clase: 'largo' },
      { t: 'Tipo', v: (r) => r.tipo },
      { t: 'Serv.', v: (r) => r.categoria },
      { t: 'Conoc.', v: (r) => r.conocido },
      { t: 'Observaciones', v: (r) => r.observaciones, clase: 'largo' },
    ], delDia, { alPulsar: editar }) : vacio('Todavía no hay registros este día.'));

  return h('div', { class: 'vista' },
    cabecera('Visitantes',
      h('div', { class: 'selector-mes' },
        h('button', { class: 'icono', type: 'button', 'aria-label': 'Día anterior', onclick: () => irA(sumarDias(dia, -1)) }, '‹'),
        h('input', { type: 'date', value: dia, 'aria-label': 'Día', onchange: (e) => irA(e.target.value) }),
        h('button', { class: 'icono', type: 'button', 'aria-label': 'Día siguiente', onclick: () => irA(sumarDias(dia, 1)) }, '›')),
      dia !== hoyISO() ? h('button', { class: 'btn', type: 'button', onclick: () => irA(hoyISO()) }, 'Hoy') : null,
      h('button', { class: 'btn primario', type: 'button', onclick: () => { const p = partes(dia); estado.anio = p.y; estado.mes = p.m; ctx.ir('estadisticas'); } }, 'Estadísticas del mes')),
    h('p', { class: 'subtitulo' }, fechaLarga(dia)),
    h('div', { class: 'dos-columnas' }, alta, lista));
}
