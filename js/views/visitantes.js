// Registro diario de visitantes (sustituye a la hoja «Datos Estadísticos»).
import { CODIGOS, ESPACIOS_INFO, MESES, hoyISO, sumarDias, fechaLarga, turnoDeHora, pad, num, partes, varios, claveMes } from '../schema.js';
import { espaciosDelMes, extrasDelMes, nombreDeCodigo, sinEspacioPorObservaciones, anadirEspacio, quitarEspacio, visitasCon } from '../espacios.js';
import { pct } from '../stats.js';
import { SUGERENCIAS, tipoSugerido } from '../geo.js';
import { h, formulario, tabla, cabecera, vacio, modal, confirmar, intentar, fmt } from '../ui.js';

const OBS = ['MUS', 'INFO MUS', 'INFO MOLINA', 'INFO AUDITORIO'];
const ahora = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
// En los botones se ve el código que ya usáis (P, TLF…) y, al lado, lo que significa.
// Estos se ven solo por su nombre: su código no le dice nada a quien lo lee.
const SOLO_NOMBRE = new Set(ESPACIOS_INFO);
const BASE_ESPACIO = new Set(CODIGOS.espacio.map(([c]) => c));
// Los espacios extra del mes se ven por su nombre.
const opciones = (campo, lista = CODIGOS[campo]) => lista.map(([c, t]) => [c, c === t ? c : SOLO_NOMBRE.has(c) || !BASE_ESPACIO.has(c) && campo === 'espacio' ? t : `${c} · ${t}`, t]);
const nombreEspacio = (c, espacios) => (BASE_ESPACIO.has(c) && !SOLO_NOMBRE.has(c) ? c : nombreDeCodigo(c, espacios));

// En una entrada nueva no se piden hora ni turno: se ponen solos al guardar (solo se ven al editar).
function campos(v = {}, { nuevo, espacios = CODIGOS.espacio } = {}) {
  return [
    // Mismo orden que las columnas de la ficha de Datos Estadísticos, de izquierda a derecha en una rejilla de 4 columnas.
    nuevo ? null : { k: 'turno', etiqueta: 'Turno', tipo: 'botones', opciones: [['M', 'Mañana'], ['T', 'Tarde']], ancho: 1, inicial: turnoDeHora(v.hora || ahora()) },
    nuevo ? null : { k: 'hora', etiqueta: 'Hora', tipo: 'time', ancho: 1, inicial: ahora(), obligatorio: true },
    { k: 'contacto', etiqueta: 'Vía de contacto', tipo: 'botones', opciones: opciones('contacto'), ancho: 2, inicial: 'P', obligatorio: true },
    { k: 'visitantes', etiqueta: 'Nº visitantes', tipo: 'number', min: 1, max: 999, paso: 1, entero: true, ancho: nuevo ? 2 : 1, inicial: 1, obligatorio: true },
    { k: 'edad', etiqueta: 'Edad', tipo: 'botones', opciones: opciones('edad'), ancho: nuevo ? 4 : 3, obligatorio: true },
    { k: 'procedencia', etiqueta: 'Procedencia', lista: SUGERENCIAS, ancho: 2, inicial: 'MOLINA', obligatorio: true },
    { k: 'tipo', etiqueta: 'Tipo de visitante', tipo: 'botones', opciones: opciones('tipo'), ancho: 2, inicial: 'R', obligatorio: true },
    { k: 'categoria', etiqueta: 'Servicio', tipo: 'botones', opciones: opciones('categoria'), ancho: 2, obligatorio: true },
    { k: 'conocido', etiqueta: '¿Cómo ha conocido el centro?', tipo: 'botones', opciones: opciones('conocido'), ancho: 2, obligatorio: true },
    { k: 'espacio', etiqueta: 'Espacio (puede ser más de uno)', tipo: 'casillas', opciones: opciones('espacio', espacios), ancho: 4, inicial: 'MUS', obligatorio: true },
    { k: 'observaciones', etiqueta: 'Observaciones', lista: OBS, ancho: 4 },
  ].filter(Boolean);
}

// Formulario con sus automatismos: el turno sigue a la hora y el tipo de visitante a la procedencia.
function formVisitante(valores, opciones) {
  const f = formulario(campos(valores, opciones), valores);
  f.el.classList.add('form-ancha');
  f.control('hora')?.addEventListener('change', () => { const v = f.control('hora').value; if (v) f.poner('turno', turnoDeHora(v)); });
  const proc = f.control('procedencia');
  proc.addEventListener('change', () => { proc.value = proc.value.toUpperCase(); const t = tipoSugerido(proc.value); if (t) f.poner('tipo', t); });
  proc.addEventListener('focus', () => proc.select());
  return f;
}

const limpiar = (v) => ({ ...v, procedencia: v.procedencia.toUpperCase() });

const dato = (etiqueta, valor, detalle, clase = '') => h('div', { class: `dato ${clase}` }, h('span', { class: 'dato-etiqueta' }, etiqueta), h('span', { class: 'dato-valor' }, valor), detalle ? h('span', { class: 'dato-detalle' }, detalle) : null);

// Visitantes del día por espacio (los de siempre y los extra del mes). Quien va a varios cuenta en cada uno, así
// que la suma puede pasar del total.
function desglose(delDia, total, espacios) {
  const n = (codigo) => delDia.filter((r) => varios(r.espacio).includes(codigo)).reduce((s, r) => s + num(r.visitantes), 0);
  const sinEspacio = delDia.filter((r) => !varios(r.espacio).length).reduce((s, r) => s + num(r.visitantes), 0);
  const repartidos = delDia.some((r) => varios(r.espacio).length > 1);
  return h('section', { class: 'desglose', 'aria-label': 'Visitantes del día por espacio' },
    h('div', { class: 'datos espacios' },
      dato('Total del día', fmt(total), `${fmt(delDia.length)} ${delDia.length === 1 ? 'registro' : 'registros'}`, 'total'),
      espacios.map(([codigo, nombre]) => { const v = n(codigo); return dato(nombre, fmt(v), total ? pct(v, total, 0) : null, BASE_ESPACIO.has(codigo) ? '' : 'extra'); }),
      sinEspacio ? dato('Sin espacio', fmt(sinEspacio), 'registros antiguos o importados') : null),
    repartidos ? h('p', { class: 'nota' }, 'Quien ha ido a varios espacios cuenta en cada uno, por eso la suma de los espacios puede pasar del total.') : null);
}

export function render(ctx) {
  const { almacen, estado } = ctx;
  // Sin día elegido se trabaja en «hoy» (también si la pestaña sigue abierta al cambiar de día).
  const dia = estado.dia || hoyISO();
  const delDia = almacen.lista('visitantes').filter((r) => r.fecha === dia).sort((a, b) => String(a.hora).localeCompare(String(b.hora)));
  const total = delDia.reduce((s, r) => s + num(r.visitantes), 0);
  const irA = (f) => { if (!f) return; estado.dia = f === hoyISO() ? null : f; const p = partes(f); estado.anio = p.y; estado.mes = p.m; ctx.redibujar(); };
  const mes = claveMes(dia), nombreMes = `${MESES[partes(dia).m - 1].toLowerCase()} de ${partes(dia).y}`;
  const espacios = espaciosDelMes(almacen.lista('espaciosMes'), mes);
  const espaciosDe = (fecha) => espaciosDelMes(almacen.lista('espaciosMes'), claveMes(fecha));

  // --- nueva entrada: la hora y el turno son los del momento de guardar ---
  // Si se apunta en otro día (una entrada olvidada), la hora del momento no vale: se pide hora y turno.
  const nueva = () => {
    const esHoy = dia === hoyISO();
    const f = formVisitante(esHoy ? {} : { hora: '' }, { nuevo: esHoy, espacios });
    const error = h('p', { class: 'error', role: 'alert' });
    const momento = h('p', { class: esHoy ? 'nota' : 'aviso' });
    const pintarMomento = () => { const t = ahora(); momento.textContent = `Hora ${t} · turno de ${turnoDeHora(t) === 'M' ? 'mañana' : 'tarde'} (se ponen solos al registrar)`; };
    let reloj = null;
    if (esHoy) { pintarMomento(); reloj = setInterval(pintarMomento, 15000); }
    else momento.textContent = `Vas a registrar una visita del ${fechaLarga(dia).toLowerCase()}, no de hoy: pon la hora a la que vino.`;
    const guardar = () => {
      const v = limpiar(f.leer());
      error.textContent = f.validar();
      if (error.textContent) return;
      const hora = esHoy ? ahora() : v.hora;
      const turno = esHoy ? turnoDeHora(hora) : v.turno;
      m.cerrar();
      intentar(() => almacen.crear('visitantes', { ...v, hora, turno, fecha: dia }), `Registrado: ${v.visitantes} ${v.visitantes === 1 ? 'visitante' : 'visitantes'} a las ${hora}`);
    };
    const m = modal({
      titulo: `Nueva entrada · ${fechaLarga(dia)}`, ancho: 1040,
      contenido: [momento, f.el, error],
      acciones: [
        h('button', { class: 'btn', type: 'button', onclick: () => m.cerrar() }, 'Cancelar'),
        h('button', { class: 'btn primario', type: 'button', onclick: guardar }, 'Registrar'),
      ],
    });
    m.el.addEventListener('close', () => { if (reloj) clearInterval(reloj); });
  };

  // --- lista del día ---
  const editar = (r) => {
    const fe = formVisitante(r, { espacios: espaciosDe(r.fecha) });
    const fecha = h('input', { type: 'date', value: r.fecha, id: 'ed-fecha' });
    const err = h('p', { class: 'error', role: 'alert' });
    const m = modal({
      titulo: 'Editar registro', ancho: 1040,
      contenido: [r.origen ? h('p', { class: 'aviso' }, 'Este registro lo creó un taller al pasar lista. Si cambias la asistencia o los datos del taller en Talleres, se vuelve a escribir.') : null,
        h('div', { class: 'form form-ancha' }, h('div', { class: 'campo ancho-1' }, h('label', { class: 'etiqueta', for: 'ed-fecha' }, 'Fecha'), fecha)), fe.el, err],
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
      { t: 'M/T', v: (r) => r.turno },
      { t: 'Hora', v: (r) => r.hora },
      { t: 'Cont.', v: (r) => r.contacto },
      { t: 'Nº', v: (r) => fmt(r.visitantes), clase: 'num' },
      { t: 'Edad', v: (r) => r.edad },
      { t: 'Procedencia', v: (r) => r.procedencia, clase: 'largo' },
      { t: 'Tipo', v: (r) => r.tipo },
      { t: 'Serv.', v: (r) => r.categoria },
      { t: 'Espacio', v: (r) => varios(r.espacio).map((c) => nombreEspacio(c, espacios)).join(' · ') },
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
      h('button', { class: 'btn', type: 'button', onclick: () => { const p = partes(dia); estado.anio = p.y; estado.mes = p.m; ctx.ir('estadisticas'); } }, 'Estadísticas del mes'),
      h('button', { class: 'btn primario', type: 'button', onclick: nueva }, '+ Nueva entrada')),
    h('p', { class: 'subtitulo' }, fechaLarga(dia)),
    desglose(delDia, total, espacios),
    lista,
    tarjetaEspaciosMes(ctx, mes, nombreMes));
}

// Espacios extra del mes: se añaden y se quitan aquí. Debajo, lo que pone en observaciones en las visitas del mes que
// no tienen espacio (p. ej. las importadas del Excel), para convertirlo en espacio con un botón.
function tarjetaEspaciosMes(ctx, mes, nombreMes) {
  const { almacen } = ctx;
  const extras = extrasDelMes(almacen.lista('espaciosMes'), mes);
  const sugeridos = sinEspacioPorObservaciones(almacen.lista('visitantes'), mes).slice(0, 12);
  const nombre = h('input', { 'aria-label': 'Nombre del espacio', placeholder: 'Escape box, cuentacuentos…', maxlength: 40 });
  const anadir = (texto) => intentar(() => anadirEspacio(almacen, mes, texto), `«${texto.trim()}» añadido a ${nombreMes}`);
  const quitar = async (e) => {
    const n = visitasCon(almacen.lista('visitantes'), mes, e.codigo).length;
    if (!await confirmar(`¿Quitar «${e.nombre}» de los espacios de ${nombreMes}?${n ? ` Se desmarcará en las ${fmt(n)} visitas que lo tienen.` : ''}`, 'Quitar')) return;
    intentar(() => quitarEspacio(almacen, mes, e.codigo), `«${e.nombre}» quitado`);
  };
  return h('section', { class: 'tarjeta estrecha espacios-mes' },
    h('h2', {}, `Espacios extra de ${nombreMes}`),
    h('p', { class: 'nota' }, 'Solo para este mes: salen como opción al registrar visitas de este mes y en sus estadísticas. Si un mes no tiene, no sale nada.'),
    extras.length ? h('ul', { class: 'lista-etiquetas' }, extras.map((e) => h('li', { class: 'etq' }, e.nombre,
      h('button', { class: 'icono', type: 'button', 'aria-label': `Quitar ${e.nombre}`, onclick: () => quitar(e) }, '✕')))) : null,
    h('form', { class: 'fila-alta', onsubmit: (ev) => { ev.preventDefault(); if (nombre.value.trim()) anadir(nombre.value); } },
      nombre, h('button', { class: 'btn', type: 'submit' }, 'Añadir espacio')),
    sugeridos.length ? h('div', { class: 'sugeridos' },
      h('h3', {}, 'Visitas de este mes sin espacio'),
      h('p', { class: 'nota' }, 'Lo que pone en sus observaciones. Pulsa uno para añadirlo como espacio del mes: esas visitas pasan a contar en él.'),
      h('ul', { class: 'lista-simple' }, sugeridos.map((g) => h('li', {},
        h('button', { class: 'btn pequeno', type: 'button', onclick: () => anadir(g.texto) }, `+ ${g.texto}`),
        ` ${fmt(g.personas)} ${g.personas === 1 ? 'persona' : 'personas'} · ${fmt(g.registros)} ${g.registros === 1 ? 'registro' : 'registros'}`)))) : null);
}
