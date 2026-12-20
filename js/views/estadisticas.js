// Estadísticas mensuales de visitantes: las cifras del apartado 4 del informe.
import { MESES } from '../schema.js';
import { calcular, textoInforme, pct } from '../stats.js';
import { exportarEstadisticos, exportarAnio } from '../excel.js';
import { h, cabecera, selectorMes, fmt, toast, cargarXLSX, descargar, vacio, tabla } from '../ui.js';

// Lista de barras horizontales: una sola serie, así que un solo color; el valor y el % van siempre escritos.
// Las filas a 0 se atenúan: siguen ahí (el informe las pide) pero no compiten con las que tienen datos.
function listaBarras(filas, total, unidad = 'personas') {
  const max = Math.max(1, ...filas.map((f) => f.n));
  return h('div', { class: 'barras' }, filas.map((f) => h('div', { class: `barra-fila${f.n ? '' : ' cero'}`, title: `${f.etiqueta}: ${fmt(f.n)} ${unidad} (${pct(f.n, total)})` },
      h('span', { class: 'barra-etiqueta' }, f.etiqueta),
      h('span', { class: 'barra-pista' }, f.n ? h('span', { class: 'barra', style: `width:${(f.n / max) * 100}%` }) : null),
      h('span', { class: 'barra-valor' }, fmt(f.n)),
      h('span', { class: 'barra-pct' }, pct(f.n, total)))));
}

function barras(titulo, filas, total, nota) {
  return h('section', { class: 'tarjeta' }, h('h2', {}, titulo), listaBarras(filas, total), nota ? h('p', { class: 'nota' }, nota) : null);
}

// Un bloque temático: título y sus tarjetas en dos columnas de la misma altura.
const grupo = (titulo, ...tarjetas) => h('section', { class: 'grupo' }, h('h2', { class: 'grupo-titulo' }, titulo), h('div', { class: 'grupo-rejilla' }, tarjetas.filter(Boolean)));

// Variación frente al mes anterior, en texto (sin color: no es un estado bueno ni malo).
function variacion(actual, anterior, nombreAnterior) {
  if (!anterior) return `sin datos de ${nombreAnterior.toLowerCase()}`;
  const v = Math.round(((actual - anterior) / anterior) * 100);
  const signo = v > 0 ? `▲ +${v}%` : v < 0 ? `▼ −${-v}%` : 'igual';
  return `${signo} frente a ${nombreAnterior.toLowerCase()} (${fmt(anterior)})`;
}

const deCodigo = (g) => g.filas.map((f) => ({ etiqueta: f.etiqueta, n: f.n })).concat(g.sinDato ? [{ etiqueta: 'Sin dato', n: g.sinDato }] : []);
const deLista = (l) => l.map((f) => ({ etiqueta: f.nombre, n: f.n }));

const dato = (etiqueta, valor, detalle, clase = '') => h('div', { class: `dato ${clase}` }, h('span', { class: 'dato-etiqueta' }, etiqueta), h('span', { class: 'dato-valor' }, valor), detalle ? h('span', { class: 'dato-detalle' }, detalle) : null);

// Incidencias del mes (también se enseña aunque no haya visitantes).
function tarjetaIncidencias(ctx, inc) {
  const plural = (n, p) => `${fmt(n)} ${p}${n === 1 ? '' : 's'}`;
  return h('section', { class: 'tarjeta' }, h('h2', {}, 'Incidencias', h('span', { class: 'contador' }, fmt(inc.total))),
    inc.total ? [
      h('p', {}, `${plural(inc.sinCumplimiento, 'incidencia')} sin seguir el cumplimiento · ${plural(inc.sinFoto, 'incidencia')} sin foto.`),
      h('div', { class: 'subgrupo' }, h('h3', {}, 'Dónde'), listaBarras(inc.lugares.map((l) => ({ etiqueta: l.nombre, n: l.n })), inc.total, 'incidencias')),
    ] : vacio('Sin incidencias este mes.'),
    h('div', { class: 'acciones' }, h('button', { class: 'btn', type: 'button', onclick: () => ctx.ir('incidencias') }, 'Ver las incidencias')));
}

export function render(ctx) {
  const { almacen, estado } = ctx;
  const datos = { visitantes: almacen.lista('visitantes'), reservas: almacen.lista('reservas'), auditorio: almacen.lista('auditorio'), incidencias: almacen.lista('incidencias'), espaciosMes: almacen.lista('espaciosMes') };
  const s = calcular(datos, estado.anio, estado.mes);
  const T = s.total;
  const ant = estado.mes === 1 ? { anio: estado.anio - 1, mes: 12 } : { anio: estado.anio, mes: estado.mes - 1 };
  const sAnt = calcular(datos, ant.anio, ant.mes);

  const copiar = async () => {
    const texto = textoInforme(s);
    try { await navigator.clipboard.writeText(texto); toast('Texto del informe copiado: pégalo en el documento'); }
    catch { ctx.mostrarTexto('Texto para el informe', texto); }
  };
  const bajarExcel = async (nombre, crear) => {
    try {
      const XLSX = await cargarXLSX();
      descargar(nombre, XLSX.write(crear(XLSX), { type: 'array', bookType: 'xlsx' }), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    } catch (e) { toast(e.message, 'error'); }
  };
  const excel = () => bajarExcel(`Datos Estadísticos ${s.nombreMes} ${s.anio}.xlsx`, (XLSX) => exportarEstadisticos(XLSX, datos.visitantes, s.anio, s.mes));
  const excelAnio = () => bajarExcel(`Datos Estadísticos ${s.anio}.xlsx`, (XLSX) => exportarAnio(XLSX, datos.visitantes, s.anio));
  const hayEnElAnio = datos.visitantes.some((v) => String(v.fecha).startsWith(`${s.anio}-`));

  const cab = cabecera('Estadísticas de visitantes',
    selectorMes(estado, ctx.redibujar),
    h('button', { class: 'btn', type: 'button', onclick: () => window.print() }, 'Imprimir'),
    h('button', { class: 'btn', type: 'button', onclick: excel, disabled: !T }, 'Hoja Excel del mes'),
    h('button', { class: 'btn', type: 'button', onclick: excelAnio, disabled: !hayEnElAnio }, 'Excel del año'),
    h('button', { class: 'btn primario', type: 'button', onclick: copiar, disabled: !T }, 'Copiar texto para el informe'));

  // Resumen del año: una fila por mes
  const anual = MESES.map((nombre, i) => ({ nombre, mes: i + 1, s: calcular(datos, estado.anio, i + 1) })).filter((m) => m.s.total || m.s.totalAuditorio || m.s.incidencias.total);
  const resumenAnual = h('section', { class: 'tarjeta' }, h('h2', {}, 'Mes a mes', h('span', { class: 'contador' }, 'pulsa un mes para verlo')),
    anual.length ? tabla([
      { t: 'Mes', v: (m) => m.nombre },
      { t: 'Visitantes museo', v: (m) => fmt(m.s.total), clase: 'num' },
      { t: 'Visitas guiadas', v: (m) => fmt(m.s.visitasGuiadas), clase: 'num' },
      { t: 'Auditorio', v: (m) => fmt(m.s.totalAuditorio), clase: 'num' },
      { t: 'Total edificio', v: (m) => fmt(m.s.totalEdificio), clase: 'num' },
      { t: 'Incidencias', v: (m) => fmt(m.s.incidencias.total), clase: 'num' },
    ], anual, {
      claseFila: (m) => (m.mes === estado.mes ? 'actual' : null),
      alPulsar: (m) => { estado.mes = m.mes; ctx.redibujar(); },
      pie: [{ v: 'Total' }, ...['total', 'visitasGuiadas', 'totalAuditorio', 'totalEdificio'].map((k) => ({ v: fmt(anual.reduce((a, m) => a + m.s[k], 0)), clase: 'num' })),
        { v: fmt(anual.reduce((a, m) => a + m.s.incidencias.total, 0)), clase: 'num' }],
    }) : vacio('No hay datos de este año.'));

  if (!T) {
    return h('div', { class: 'vista' }, cab,
      vacio(`No hay visitantes registrados en ${s.nombreMes.toLowerCase()} de ${s.anio}.`),
      s.incidencias.total ? tarjetaIncidencias(ctx, s.incidencias) : null, resumenAnual);
  }

  const desglose = [['Resto de la Región, por municipio', s.municipios], ['Otras provincias', s.provincias], ['Extranjeros, por país', s.paises]].filter(([, l]) => l.length);
  return h('div', { class: 'vista' }, cab,
    h('div', { class: 'datos' },
      dato('Visitantes del museo', fmt(T), `${fmt(s.registros)} registros · ${variacion(T, sAnt.total, MESES[ant.mes - 1])}`, 'principal'),
      dato('Visitas guiadas', fmt(s.visitasGuiadas), `${fmt(s.vgConReserva)} con reserva`),
      dato('Auditorio', fmt(s.totalAuditorio), `${s.eventosAuditorio} ${s.eventosAuditorio === 1 ? 'acto' : 'actos'}`),
      dato('Total edificio', fmt(s.totalEdificio), 'museo + auditorio')),
    s.sinClasificarTotal ? h('p', { class: 'aviso' }, `Hay ${fmt(s.sinClasificarTotal)} visitantes con una procedencia que no se reconoce (${s.sinClasificar.map((x) => x.nombre).join(', ')}). Corrígela en Visitantes para que cuenten como españoles o extranjeros.`) : null,
    grupo('Perfil del visitante',
      barras('Edad', deCodigo(s.edad), T),
      barras('Tipo de visitante', deCodigo(s.tipo), T)),
    grupo('Procedencia',
      barras('De dónde vienen', [{ etiqueta: 'Molina de Segura', n: s.molina }, { etiqueta: 'Resto de la Región', n: s.restoRegion }, { etiqueta: 'Otras provincias', n: s.otrasProvincias }, { etiqueta: 'Extranjeros', n: s.extranjeros }], T,
        `Españoles: ${fmt(s.espanoles)} (${pct(s.espanoles, T)}) · Extranjeros: ${fmt(s.extranjeros)} (${pct(s.extranjeros, T)})`),
      h('section', { class: 'tarjeta' }, h('h2', {}, 'Detalle fuera de Molina'),
        desglose.length ? desglose.map(([t, l]) => h('div', { class: 'subgrupo' }, h('h3', {}, t), listaBarras(deLista(l), T))) : vacio('Todos los visitantes son de Molina de Segura.'))),
    grupo('Espacios e incidencias',
      barras('Espacios', deCodigo(s.espacios), T, [
        s.espacios.soloInfo ? `${fmt(s.espacios.soloInfo)} ${s.espacios.soloInfo === 1 ? 'persona solo vino' : 'personas solo vinieron'} a preguntar (${pct(s.espacios.soloInfo, T)}).` : '',
        s.espacios.repartidos ? 'Quien ha ido a varios espacios cuenta en cada uno: la suma puede pasar del total.' : ''].filter(Boolean).join(' ') || null),
      tarjetaIncidencias(ctx, s.incidencias)),
    grupo('Cómo llegan al museo',
      barras('Cómo han conocido el centro', deCodigo(s.conocido), T),
      barras('Vía de contacto', deCodigo(s.contacto), T)),
    grupo('Cuándo vienen',
      barras('Días de la semana', s.diasSemana.map((d) => ({ etiqueta: d.dia, n: d.n })), T),
      barras('Turno', [{ etiqueta: 'Mañanas', n: s.turnos.M }, { etiqueta: 'Tardes', n: s.turnos.T }], T)),
    grupo('Servicio y grupos',
      barras('Servicio prestado', deCodigo(s.categoria), T, `De ${fmt(s.visitasGuiadas)} visitantes con visita guiada, ${fmt(s.vgConReserva)} vinieron con reserva (${pct(s.vgConReserva, s.visitasGuiadas)}).`),
      h('section', { class: 'tarjeta' }, h('h2', {}, 'Centros educativos y asociaciones', h('span', { class: 'contador' }, fmt(s.centros.length))),
        s.centros.length ? h('ul', { class: 'lista-simple' }, s.centros.map((c) => h('li', {}, c))) : vacio('Sin reservas de centros este mes.'))),
    h('section', { class: 'grupo' }, h('h2', { class: 'grupo-titulo' }, `Año ${estado.anio}`), resumenAnual));
}
