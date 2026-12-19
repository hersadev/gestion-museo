// Estadísticas mensuales de visitantes: las cifras del apartado 4 del informe.
import { MESES } from '../schema.js';
import { calcular, textoInforme, pct } from '../stats.js';
import { exportarEstadisticos } from '../excel.js';
import { h, cabecera, selectorMes, fmt, toast, cargarXLSX, descargar, vacio, tabla } from '../ui.js';

// Lista de barras horizontales: una sola serie, así que un solo color; el valor y el % van siempre escritos.
function barras(titulo, filas, total, nota) {
  const max = Math.max(1, ...filas.map((f) => f.n));
  return h('section', { class: 'tarjeta' },
    h('h2', {}, titulo),
    h('div', { class: 'barras' }, filas.map((f) => h('div', { class: 'barra-fila', title: `${f.etiqueta}: ${fmt(f.n)} personas (${pct(f.n, total)})` },
      h('span', { class: 'barra-etiqueta' }, f.etiqueta),
      h('span', { class: 'barra-pista' }, f.n ? h('span', { class: 'barra', style: `width:${(f.n / max) * 100}%` }) : null),
      h('span', { class: 'barra-valor' }, fmt(f.n)),
      h('span', { class: 'barra-pct' }, pct(f.n, total))))),
    nota ? h('p', { class: 'nota' }, nota) : null);
}

const deCodigo = (g) => g.filas.map((f) => ({ etiqueta: f.etiqueta, n: f.n })).concat(g.sinDato ? [{ etiqueta: 'Sin dato', n: g.sinDato }] : []);
const deLista = (l) => l.map((f) => ({ etiqueta: f.nombre, n: f.n }));

const dato = (etiqueta, valor, detalle) => h('div', { class: 'dato' }, h('span', { class: 'dato-etiqueta' }, etiqueta), h('span', { class: 'dato-valor' }, valor), detalle ? h('span', { class: 'dato-detalle' }, detalle) : null);

export function render(ctx) {
  const { almacen, estado } = ctx;
  const datos = { visitantes: almacen.lista('visitantes'), reservas: almacen.lista('reservas'), auditorio: almacen.lista('auditorio') };
  const s = calcular(datos, estado.anio, estado.mes);
  const T = s.total;

  const copiar = async () => {
    const texto = textoInforme(s);
    try { await navigator.clipboard.writeText(texto); toast('Texto del informe copiado: pégalo en el documento'); }
    catch { ctx.mostrarTexto('Texto para el informe', texto); }
  };
  const excel = async () => {
    try {
      const XLSX = await cargarXLSX();
      const wb = exportarEstadisticos(XLSX, datos.visitantes, s.anio, s.mes);
      descargar(`Datos Estadísticos ${s.nombreMes} ${s.anio}.xlsx`, XLSX.write(wb, { type: 'array', bookType: 'xlsx' }), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    } catch (e) { toast(e.message, 'error'); }
  };

  const cab = cabecera('Estadísticas de visitantes',
    selectorMes(estado, ctx.redibujar),
    h('button', { class: 'btn', type: 'button', onclick: () => window.print() }, 'Imprimir'),
    h('button', { class: 'btn', type: 'button', onclick: excel, disabled: !T }, 'Hoja Excel del mes'),
    h('button', { class: 'btn primario', type: 'button', onclick: copiar, disabled: !T }, 'Copiar texto para el informe'));

  // Resumen del año: una fila por mes
  const anual = MESES.map((nombre, i) => ({ nombre, mes: i + 1, s: calcular(datos, estado.anio, i + 1) })).filter((m) => m.s.total || m.s.totalAuditorio);
  const resumenAnual = h('section', { class: 'tarjeta' }, h('h2', {}, `Resumen ${estado.anio}`),
    anual.length ? tabla([
      { t: 'Mes', v: (m) => m.nombre },
      { t: 'Visitantes museo', v: (m) => fmt(m.s.total), clase: 'num' },
      { t: 'Visitas guiadas', v: (m) => fmt(m.s.visitasGuiadas), clase: 'num' },
      { t: 'Auditorio', v: (m) => fmt(m.s.totalAuditorio), clase: 'num' },
      { t: 'Total edificio', v: (m) => fmt(m.s.totalEdificio), clase: 'num' },
    ], anual, {
      alPulsar: (m) => { estado.mes = m.mes; ctx.redibujar(); },
      pie: [{ v: 'Total' }, ...['total', 'visitasGuiadas', 'totalAuditorio', 'totalEdificio'].map((k) => ({ v: fmt(anual.reduce((a, m) => a + m.s[k], 0)), clase: 'num' }))],
    }) : vacio('No hay datos de este año.'));

  if (!T) {
    return h('div', { class: 'vista' }, cab,
      vacio(`No hay visitantes registrados en ${s.nombreMes.toLowerCase()} de ${s.anio}.`), resumenAnual);
  }

  return h('div', { class: 'vista' }, cab,
    h('div', { class: 'datos' },
      dato('Visitantes del museo', fmt(T), `${fmt(s.registros)} registros`),
      dato('Españoles / extranjeros', `${fmt(s.espanoles)} / ${fmt(s.extranjeros)}`, `${pct(s.espanoles, T)} · ${pct(s.extranjeros, T)}`),
      dato('Visitas guiadas', fmt(s.visitasGuiadas), `${fmt(s.vgConReserva)} con reserva`),
      dato('Auditorio', fmt(s.totalAuditorio), `${s.eventosAuditorio} actos`),
      dato('Total edificio', fmt(s.totalEdificio), 'museo + auditorio')),
    s.sinClasificarTotal ? h('p', { class: 'aviso' }, `Hay ${fmt(s.sinClasificarTotal)} visitantes con una procedencia que no se reconoce (${s.sinClasificar.map((x) => x.nombre).join(', ')}). Corrígela en Visitantes para que cuenten como españoles o extranjeros.`) : null,
    h('div', { class: 'rejilla' },
      barras('Vía de contacto', deCodigo(s.contacto), T),
      barras('Edad del visitante', deCodigo(s.edad), T),
      barras('Cómo ha conocido el centro', deCodigo(s.conocido), T),
      barras('Tipo de visitante', deCodigo(s.tipo), T),
      barras('Servicio prestado', deCodigo(s.categoria), T, `De ${fmt(s.visitasGuiadas)} visitantes con visita guiada, ${fmt(s.vgConReserva)} con reserva (${pct(s.vgConReserva, s.visitasGuiadas)}).`),
      barras('Turno', [{ etiqueta: 'Mañanas', n: s.turnos.M }, { etiqueta: 'Tardes', n: s.turnos.T }], T),
      barras('Días de la semana', s.diasSemana.map((d) => ({ etiqueta: d.dia, n: d.n })), T),
      barras('Procedencia', [{ etiqueta: 'Molina de Segura', n: s.molina }, { etiqueta: 'Resto de la Región', n: s.restoRegion }, { etiqueta: 'Otras provincias', n: s.otrasProvincias }, { etiqueta: 'Extranjeros', n: s.extranjeros }], T),
      s.municipios.length ? barras('Resto de la Región, por municipio', deLista(s.municipios), T) : null,
      s.provincias.length ? barras('Otras provincias', deLista(s.provincias), T) : null,
      s.paises.length ? barras('Extranjeros, por país', deLista(s.paises), T) : null,
      h('section', { class: 'tarjeta' }, h('h2', {}, 'Centros educativos y asociaciones'),
        s.centros.length ? h('ul', { class: 'lista-simple' }, s.centros.map((c) => h('li', {}, c))) : vacio('Sin reservas de centros este mes.'))),
    resumenAnual);
}
