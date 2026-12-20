// Estadísticas mensuales de visitantes: las mismas cifras que pide el apartado 4 del informe mensual.
import { CODIGOS, ESPACIOS_INFO, MESES, DIAS, claveMes, diaSemana, num, iso, turnoDeHora, varios } from './schema.js';
import { clasificar } from './geo.js';
import { espaciosDelMes } from './espacios.js';

export const pct = (n, total, dec = 1) => (total ? ((n / total) * 100).toFixed(dec).replace('.', ',').replace(/,0+$/, '') : '0') + '%';

const ordenar = (mapa) => [...mapa.entries()].map(([nombre, n]) => ({ nombre, n })).sort((a, b) => b.n - a.n || a.nombre.localeCompare(b.nombre, 'es'));
const sumar = (mapa, clave, n) => mapa.set(clave, (mapa.get(clave) || 0) + n);

function porCodigo(regs, campo) {
  const mapa = new Map();
  for (const r of regs) sumar(mapa, String(r[campo] || '').toUpperCase(), num(r.visitantes));
  const filas = CODIGOS[campo].map(([codigo, etiqueta]) => ({ codigo, etiqueta, n: mapa.get(codigo.toUpperCase()) || 0 }));
  const conocidos = filas.reduce((s, f) => s + f.n, 0);
  const total = regs.reduce((s, r) => s + num(r.visitantes), 0);
  return { filas, sinDato: total - conocidos };
}

// Visitantes por espacio (los de siempre y los extra del mes). Quien va a varios cuenta en cada uno, así que aquí
// las sumas pueden pasar del total.
function porEspacio(regs, espacios) {
  const personas = (l) => l.reduce((s, r) => s + num(r.visitantes), 0);
  const filas = espacios.map(([codigo, etiqueta]) => ({ codigo, etiqueta, n: personas(regs.filter((r) => varios(r.espacio).includes(codigo))) }));
  return {
    filas,
    sinDato: personas(regs.filter((r) => !varios(r.espacio).length)),
    repartidos: regs.some((r) => varios(r.espacio).length > 1),
    // Quien solo ha venido a preguntar: todos sus espacios son de información.
    soloInfo: personas(regs.filter((r) => { const l = varios(r.espacio); return l.length && l.every((c) => ESPACIOS_INFO.includes(c)); })),
  };
}

// Incidencias del mes: cuántas, cuántas sin seguir el cumplimiento o sin foto, y dónde.
function deIncidencias(lista) {
  const lugares = new Map();
  for (const r of lista) sumar(lugares, String(r.lugar || '').trim() || '(sin lugar)', 1);
  return { total: lista.length, sinCumplimiento: lista.filter((r) => r.cumplimiento === 'no').length, sinFoto: lista.filter((r) => r.foto === 'no').length, lugares: ordenar(lugares) };
}

export function calcular({ visitantes = [], reservas = [], auditorio = [], incidencias = [], espaciosMes = [] }, anio, mes) {
  const clave = iso(anio, mes, 1).slice(0, 7);
  const regs = visitantes.filter((r) => claveMes(r.fecha) === clave && num(r.visitantes) > 0);
  const total = regs.reduce((s, r) => s + num(r.visitantes), 0);

  const municipios = new Map(), provincias = new Map(), paises = new Map(), sinClasificar = new Map();
  let molina = 0;
  for (const r of regs) {
    const n = num(r.visitantes);
    const { ambito, nombre } = clasificar(r.procedencia);
    if (ambito === 'molina') molina += n;
    else if (ambito === 'region') sumar(municipios, nombre, n);
    else if (ambito === 'provincia') sumar(provincias, nombre, n);
    else if (ambito === 'extranjero') sumar(paises, nombre, n);
    else sumar(sinClasificar, nombre || '(vacío)', n);
  }
  const tot = (m) => [...m.values()].reduce((s, n) => s + n, 0);
  const restoRegion = tot(municipios), otrasProvincias = tot(provincias), extranjeros = tot(paises);
  const region = molina + restoRegion;
  const espanoles = region + otrasProvincias;

  const semana = Array(7).fill(0);
  const turnos = { M: 0, T: 0 };
  const dias = new Map();
  for (const r of regs) {
    const n = num(r.visitantes);
    semana[diaSemana(r.fecha)] += n;
    const t = /^[MT]$/.test(r.turno) ? r.turno : r.hora ? turnoDeHora(r.hora) : 'M';
    turnos[t] += n;
    sumar(dias, r.fecha, n);
  }
  // Lunes a domingo; el lunes (día de cierre) solo aparece si tuvo visitantes.
  const diasSemana = [1, 2, 3, 4, 5, 6, 0].map((d) => ({ dia: DIAS[d], n: semana[d] })).filter((d) => d.dia !== 'Lunes' || d.n > 0);

  const resMes = reservas.filter((r) => claveMes(r.fecha) === clave && r.estado !== 'cancelada');
  const vgConReserva = resMes.reduce((s, r) => s + num(r.reales), 0);
  const centros = [...new Set(resMes.map((r) => String(r.centro || '').trim()).filter(Boolean))];

  const audMes = auditorio.filter((r) => claveMes(r.fecha) === clave && r.estado !== 'cancelado');
  const totalAuditorio = audMes.reduce((s, r) => s + num(r.asistentes), 0);

  const categoria = porCodigo(regs, 'categoria');
  return {
    anio, mes, nombreMes: MESES[mes - 1], total, registros: regs.length,
    espanoles, extranjeros,
    contacto: porCodigo(regs, 'contacto'), edad: porCodigo(regs, 'edad'), conocido: porCodigo(regs, 'conocido'),
    tipo: porCodigo(regs, 'tipo'), categoria, espacios: porEspacio(regs, espaciosDelMes(espaciosMes, clave)),
    incidencias: deIncidencias(incidencias.filter((r) => claveMes(r.fecha) === clave)),
    region, molina, restoRegion, municipios: ordenar(municipios),
    otrasProvincias, provincias: ordenar(provincias), paises: ordenar(paises),
    sinClasificar: ordenar(sinClasificar), sinClasificarTotal: tot(sinClasificar),
    diasSemana, turnos,
    dias: [...dias.entries()].sort().map(([fecha, n]) => ({ fecha, n })),
    visitasGuiadas: categoria.filas[0].n, vgConReserva, centros,
    eventosAuditorio: audMes.length, totalAuditorio, totalEdificio: total + totalAuditorio,
  };
}

// Texto del apartado 4 del informe, con la misma estructura que la plantilla que se envía cada mes.
export function textoInforme(s) {
  const MES = s.nombreMes.toUpperCase(), mes = s.nombreMes.toLowerCase(), T = s.total;
  const L = [];
  const lista = (filas, total = T) => filas.forEach((f) => L.push(`${f.etiqueta.toUpperCase()}: ${f.n} personas (${pct(f.n, total)})`));
  const detalle = (filas) => filas.forEach((f) => L.push(`${f.nombre}: ${f.n}`));

  L.push('4. ESTADÍSTICAS', '', '4.1. ESTADÍSTICAS VISITANTES', `ESTADÍSTICAS MUDEM DEL MES DE ${MES} ${s.anio}`, '', 'TOTAL VISITANTES');
  L.push(`De los ${T} visitantes al centro este mes de ${mes}, un ${pct(s.espanoles, T)} han sido visitantes españoles y un ${pct(s.extranjeros, T)} han sido visitantes extranjeros.`);
  L.push(`ESPAÑOLES: ${s.espanoles}`, `EXTRANJEROS: ${s.extranjeros}`);
  if (s.sinClasificarTotal) L.push(`SIN CLASIFICAR: ${s.sinClasificarTotal}`);
  L.push('', 'VÍA DE CONTACTO'); lista(s.contacto.filas);
  L.push('', 'EDAD DEL VISITANTE'); lista(s.edad.filas);
  L.push('', 'CÓMO EL VISITANTE HA CONOCIDO EL CENTRO'); lista(s.conocido.filas);

  L.push('', '4.2. PERFIL DE LOS VISITANTES', '');
  L.push(`ESPAÑOLES POR PROVINCIAS: ${s.espanoles} personas (${pct(s.espanoles, T)} del total de visitantes)`);
  L.push(`R. de Murcia: ${s.region} personas (${pct(s.region, T)})`, `Resto de las provincias: ${s.otrasProvincias} personas (${pct(s.otrasProvincias, T)})`);
  detalle(s.provincias);
  L.push(`Del total de los visitantes (${T} pax), el ${pct(s.region, T)} son regionales y el ${pct(s.otrasProvincias, T)} de otras provincias.`);
  L.push(`Del total de los españoles (${s.espanoles} pax): ${pct(s.region, s.espanoles)} son regionales y el ${pct(s.otrasProvincias, s.espanoles)} de otras provincias.`);
  L.push('', `EXTRANJEROS POR PAÍSES: ${s.extranjeros} personas (${pct(s.extranjeros, T)} del total de visitantes)`);
  detalle(s.paises);
  L.push('', `VISITANTES REGIONALES ${s.region} (${pct(s.region, T)} del total de visitantes)`);
  L.push(`Molina: ${s.molina} (${pct(s.molina, T)})`, `Resto de la Región: ${s.restoRegion} (${pct(s.restoRegion, T)})`);
  detalle(s.municipios);
  L.push(`Del total de los visitantes (${T} pax), ${pct(s.molina, T)} son de Molina y el ${pct(s.restoRegion, T)} de otros municipios.`);
  L.push(`Del total de los españoles (${s.espanoles} pax): ${pct(s.molina, s.espanoles)} son de Molina y el ${pct(s.restoRegion, s.espanoles)} de otros municipios.`);
  L.push('', 'TIPO DE VISITANTE'); lista(s.tipo.filas);

  L.push('', `4.3. CONCERTACIONES DE VISITAS ${MES} ${s.anio}`, '', 'SERVICIO PRESTADO'); lista(s.categoria.filas);
  const vg = s.visitasGuiadas;
  L.push(`Del total de visitas guiadas (${vg} visitantes con VG), ${s.vgConReserva} personas con reserva (${pct(s.vgConReserva, T)} del total de visitantes – ${pct(s.vgConReserva, vg)} del total de visitas guiadas).`);
  L.push('', 'VISITAS GUIADAS A CENTROS EDUCATIVOS Y ASOCIACIONES:');
  (s.centros.length ? s.centros : ['(ninguna)']).forEach((c) => L.push(`- ${c}`));
  L.push('', 'ASISTENCIA DE VISITANTES POR DÍAS DE LA SEMANA');
  s.diasSemana.forEach((d) => L.push(`${d.dia}: ${d.n} (${pct(d.n, T)})`));
  L.push(`Total mes: ${T} (100%)`);
  L.push('', 'ASISTENCIA DE VISITANTES POR TURNOS', `MAÑANAS: ${s.turnos.M} personas (${pct(s.turnos.M, T)})`, `TARDES: ${s.turnos.T} personas (${pct(s.turnos.T, T)})`);
  L.push('', '4.4. TOTAL VISITANTES', '');
  L.push(`N.º TOTAL DE VISITANTES AUDITORIO VIRGINIA MARTÍNEZ EN ${MES}: ${s.totalAuditorio}`, `N.º TOTAL DE VISITANTES EDIFICIO MUDEM EN ${MES}: ${s.totalEdificio}`);
  return L.join('\n');
}
