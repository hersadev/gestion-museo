// Lectura de las plantillas Excel que se usaban hasta ahora (Datos Estadísticos, Reservas, Auditorio, Planning)
// y exportación de la hoja mensual de datos estadísticos con el formato de siempre.
// Recibe la librería SheetJS como parámetro para poder usarse igual en el navegador y en las pruebas.
import { CODIGOS, MESES, DIAS, iso, pad, partes, diaSemana, sumarDias, nuevoId, num, turnoDeHora, claveMes, fechaValida } from './schema.js';
import { normaliza } from './geo.js';

const txt = (c) => (c && c.v != null ? String(c.v).trim() : '');
const esFormula = (c) => !!(c && c.f);

function lector(XLSX, ws) {
  const rango = XLSX.utils.decode_range(ws['!ref'] || 'A1');
  return {
    filas: rango.e.r + 1, cols: rango.e.c + 1,
    celda: (f, c) => ws[XLSX.utils.encode_cell({ r: f, c })],
    // Número de serie de Excel → partes de fecha/hora, sin pasar por zonas horarias.
    serie: (v) => XLSX.SSF.parse_date_code(v),
  };
}

function mesDeNombre(nombre) {
  const n = normaliza(nombre);
  return MESES.findIndex((m) => n.includes(normaliza(m))) + 1;
}

// Fecha escrita como número de serie o como texto («8//04/2026», «11//06/26»).
function leerFecha(L, c, anioDef) {
  if (!c || c.v == null || c.v === '') return '';
  if (typeof c.v === 'number') { const p = L.serie(c.v); return p && p.y > 2000 ? iso(p.y, p.m, p.d) : ''; }
  const n = String(c.v).split(/\D+/).filter(Boolean).map(Number);
  if (n.length < 2) return '';
  let [d, m, y] = n;
  y = y == null ? anioDef : y < 100 ? 2000 + y : y;
  const f = m >= 1 && m <= 12 && d >= 1 ? iso(y, m, d) : '';
  return fechaValida(f) ? f : '';
}

// Hora como fracción de día o como texto («17.43», «18:4»). Devuelve 'HH:MM' o ''.
function leerHora(L, c) {
  if (!c || c.v == null || c.v === '') return '';
  if (typeof c.v === 'number') {
    if (c.v >= 1) return ''; // una fecha completa en la columna de hora: dato erróneo
    const p = L.serie(c.v); return `${pad(p.H)}:${pad(p.M)}`;
  }
  const n = String(c.v).split(/\D+/).filter(Boolean).map(Number);
  if (!n.length || n[0] > 23 || (n[1] || 0) > 59) return String(c.v).trim();
  return `${pad(n[0])}:${pad(n[1] || 0)}`;
}

// Lo mismo a partir del texto que se ve en la celda (al copiar filas del Excel y pegarlas en la app).
export const fechaDeTexto = (texto, anioDef) => leerFecha(null, { v: String(texto ?? '').trim() }, anioDef);
export const horaDeTexto = (texto) => { const t = leerHora(null, { v: String(texto ?? '').trim() }); return /^\d\d:\d\d$/.test(t) ? t : ''; };

export const EDAD_ERRATAS = { '45-65': '46-65', '46-55': '46-65', '46-64': '46-65', '35-45': '30-45', '3-45': '30-45', '<18': '<30', '65': '>65' };

export function codigo(campo, valor, aviso) {
  let v = String(valor ?? '').trim().toUpperCase();
  if (!v) return '';
  if (campo === 'edad') v = EDAD_ERRATAS[v] || v;
  if (campo === 'tipo' && /^2.?R$/.test(v)) v = '2ªR';
  const ok = CODIGOS[campo].find(([c]) => c.toUpperCase() === v);
  if (ok) return ok[0];
  aviso(`${campo} «${valor}» no reconocido (se deja vacío)`);
  return '';
}

// ---------- Datos Estadísticos ----------
// El Excel no tiene columna de espacio: se apunta en observaciones, escrito de muchas formas («MUS», «MUS Y BELÉN»,
// «EXPO TEMPORAL», «TALLER + METEORITO», «INFO MUS»…). El belén es la exposición temporal. Lo que no dice a qué
// espacio fue (información del auditorio o de la concejalía, cuentacuentos, escape room…) se queda sin espacio.
export function espaciosDeTexto(texto) {
  const t = ` ${normaliza(texto).replace(/[^A-Z0-9]+/g, ' ').trim()} `;
  if (!t.trim()) return '';
  if (/^ (INFO|INDO|INF)/.test(t)) { // solo vino a preguntar
    if (/EXPO|EXP |TEMPORAL|BELEN/.test(t)) return 'IEXP';
    if (/MUS|METEOR/.test(t)) return 'IMUS';
    return '';
  }
  const l = [];
  if (/ MUS | MUSEO |MURALLA|TEATRALIZADA/.test(t)) l.push('MUS');
  if (/EXPO|EXP |T[E]?MPORAL|BELEN/.test(t)) l.push('EXP');
  if (/METE?ORITO/.test(t)) l.push('MET');
  if (/TALLER/.test(t)) l.push('TAL');
  return l.join(', ');
}

// Número de cada día de la semana (0 = domingo), por su nombre sin tildes.
const NUM_DIA = Object.fromEntries(DIAS.map((d, i) => [normaliza(d), i]));

export function importarEstadisticos(XLSX, wb, anioDef) {
  const registros = [], avisos = [], totales = [];
  for (const nombre of wb.SheetNames) {
    const L = lector(XLSX, wb.Sheets[nombre]);
    const mesHoja = mesDeNombre(nombre);
    let fecha = '', totalHoja = null, suma = 0;
    for (let f = 1; f < L.filas; f++) {
      const c = (i) => L.celda(f, i);
      let nueva = leerFecha(L, c(1), anioDef);
      if (nueva && mesHoja && partes(nueva).m !== mesHoja) {
        // Fecha tecleada con el mes equivocado (p. ej. 09/04 en la hoja de mayo): manda el mes de la hoja.
        const corregida = iso(partes(nueva).y, mesHoja, partes(nueva).d);
        avisos.push(`${nombre}, fila ${f + 1}: la fecha ${nueva} no es de ${nombre}; se importa como ${corregida}`);
        nueva = corregida;
      }
      // El nombre del día sin su fecha (se olvidó escribirla): es el siguiente día con ese nombre, dentro del mes.
      // Si no, sus registros se sumarían al día anterior.
      const nombreDia = normaliza(txt(c(0)));
      if (!nueva && nombreDia in NUM_DIA && mesHoja) {
        const anio = fecha ? partes(fecha).y : anioDef;
        const desde = fecha && partes(fecha).m === mesHoja ? fecha : sumarDias(iso(anio, mesHoja, 1), -1);
        const cand = Array.from({ length: 7 }, (_, i) => sumarDias(desde, i + 1)).find((x) => diaSemana(x) === NUM_DIA[nombreDia]);
        if (cand && partes(cand).m === mesHoja) {
          nueva = cand;
          avisos.push(`${nombre}, fila ${f + 1}: «${txt(c(0))}» sin fecha; se toma el ${partes(cand).d} (el siguiente ${txt(c(0)).toLowerCase()} del mes)`);
        } else avisos.push(`${nombre}, fila ${f + 1}: «${txt(c(0))}» sin fecha y no se sabe qué día es; sus registros van con el día anterior`);
      }
      if (nueva) fecha = nueva;
      const F = c(5);
      if (esFormula(F)) { if (typeof F.v === 'number') totalHoja = F.v; continue; } // subtotales del día y total del mes
      const datos = [4, 6, 7, 8, 9, 10].some((i) => txt(c(i)));
      if (!datos) continue;
      const aviso = (m) => avisos.push(`${nombre}, fila ${f + 1}: ${m}`);
      if (!fecha) { aviso('registro sin fecha, omitido'); continue; }
      let visitantes = F && typeof F.v === 'number' ? F.v : 0;
      if (!visitantes) aviso(`nº de visitantes «${txt(F)}» no válido (se cuenta 0)`);
      const hora = leerHora(L, c(3));
      let turno = txt(c(2)).toUpperCase();
      if (turno !== 'M' && turno !== 'T') turno = /^\d\d:\d\d$/.test(hora) ? turnoDeHora(hora) : 'M';
      let contacto = txt(c(4)).toUpperCase();
      if (contacto === 'TF' || contacto === 'T') contacto = 'TLF';
      registros.push({
        id: nuevoId(), fecha, turno, hora,
        contacto: codigo('contacto', contacto, aviso), visitantes,
        edad: codigo('edad', txt(c(6)), aviso), procedencia: txt(c(7)).toUpperCase().replace(/\s+/g, ' '),
        tipo: codigo('tipo', txt(c(8)), aviso), categoria: codigo('categoria', txt(c(9)), aviso),
        conocido: codigo('conocido', txt(c(10)), aviso), observaciones: txt(c(11)), espacio: espaciosDeTexto(txt(c(11))),
      });
      suma += visitantes;
    }
    totales.push({ hoja: nombre, importado: suma, enExcel: totalHoja });
  }
  return { registros, avisos, totales };
}

// ---------- Reservas ----------
const CAB_RESERVAS = [
  ['fecha', /^FECHA/], ['tipo', /^VISITA/], ['descrip', /^DESCRIP/], ['actividad', /^ACTIVIDAD/], ['centro', /CENTRO/], ['curso', /^CURSO/],
  ['hora', /^HORA/], ['localidad', /^LOCALIDAD/], ['contacto', /^PERSONA/], ['email', /MAIL/], ['telefono', /^TELEFONO/],
  ['previstos', /PREVISTO/], ['reales', /REALES/], ['atendio', /^ATENCION/], ['guia', /^QUIEN/], ['idioma', /^IDIOMA/], ['observaciones', /^OBSERV/],
];

export function importarReservas(XLSX, wb, anioDef) {
  const registros = [], avisos = [];
  for (const nombre of wb.SheetNames) {
    const L = lector(XLSX, wb.Sheets[nombre]);
    const mes = mesDeNombre(nombre);
    if (!mes) { avisos.push(`Hoja «${nombre}»: no se reconoce el mes, omitida`); continue; }
    // Cabecera: la fila que contiene «FECHA»; las columnas se localizan por nombre porque cambian de sitio entre hojas.
    let fCab = -1; const col = {}; let titulo = '';
    for (let f = 0; f < Math.min(5, L.filas) && fCab < 0; f++) {
      for (let c = 0; c < L.cols; c++) {
        const t = normaliza(txt(L.celda(f, c)));
        if (/20\d\d/.test(t)) titulo = t;
        if (t === 'FECHA') fCab = f;
      }
    }
    if (fCab < 0) { avisos.push(`Hoja «${nombre}»: no se encuentra la cabecera, omitida`); continue; }
    for (let c = 0; c < L.cols; c++) {
      const t = normaliza(txt(L.celda(fCab, c)));
      const def = t && CAB_RESERVAS.find(([k, re]) => re.test(t) && !(k in col));
      if (def) col[def[0]] = c;
    }
    const anio = Number((titulo.match(/20\d\d/) || [])[0]) || anioDef;
    let dia = 0, prev = null;
    for (let f = fCab + 1; f < L.filas; f++) {
      const c = (k) => (k in col ? L.celda(f, col[k]) : undefined);
      if (esFormula(c('previstos')) || esFormula(c('reales'))) break; // fila de totales: debajo están las listas de inscritos
      const d = parseInt(txt(c('fecha')), 10);
      if (d >= 1 && d <= 31) { dia = d; prev = null; }
      const v = (k) => txt(c(k));
      const numero = (k) => { const x = c(k); return x && typeof x.v === 'number' ? x.v : ''; };
      if (!['tipo', 'descrip', 'actividad', 'centro', 'curso', 'previstos', 'reales'].some((k) => v(k))) continue;
      if (!dia) { avisos.push(`${nombre}, fila ${f + 1}: reserva sin día, omitida`); continue; }
      const obs = v('observaciones');
      const r = {
        id: nuevoId(), fecha: iso(anio, mes, dia), hora: leerHora(L, c('hora')),
        tipo: v('tipo').toUpperCase(), actividad: [v('descrip'), v('actividad')].filter(Boolean).join(' · '),
        centro: v('centro'), curso: v('curso'), localidad: v('localidad'), contacto: v('contacto'), email: v('email'),
        telefono: v('telefono').replace(/\.0$/, ''), previstos: numero('previstos'), reales: numero('reales'),
        atendio: v('atendio'), guia: v('guia'), idioma: v('idioma'),
        estado: /CANCEL|POSPUEST|ANULAD/i.test(obs) ? 'cancelada' : 'confirmada', observaciones: obs,
      };
      // Segunda línea del mismo grupo (otro curso del mismo colegio): hereda lo que no se repite.
      if (!r.tipo && prev) for (const k of ['tipo', 'actividad', 'centro', 'localidad', 'contacto', 'email', 'telefono']) if (!r[k]) r[k] = prev[k];
      registros.push(r); prev = r;
    }
  }
  return { registros, avisos };
}

// ---------- Auditorio ----------
export function importarAuditorio(XLSX, wb, anioDef) {
  const registros = [], avisos = [];
  for (const nombre of wb.SheetNames) {
    const L = lector(XLSX, wb.Sheets[nombre]);
    let fecha = '';
    for (let f = 2; f < L.filas; f++) {
      const c = (i) => L.celda(f, i);
      const nueva = leerFecha(L, c(1), anioDef);
      if (nueva) fecha = nueva;
      const actividad = txt(c(5));
      if (!actividad) continue;
      if (!fecha) { avisos.push(`${nombre}, fila ${f + 1}: evento sin fecha, omitido`); continue; }
      const E = c(4); let asistentes = '', estado = 'previsto';
      if (E && typeof E.v === 'number') { asistentes = E.v; estado = 'realizado'; }
      else if (/CANCEL/i.test(txt(E))) estado = 'cancelado';
      else if (txt(E)) avisos.push(`${nombre}, fila ${f + 1}: nº de asistentes «${txt(E)}» no válido`);
      let turno = normaliza(txt(c(2))).replace(/[^MT]/g, '');
      turno = turno === 'MT' ? 'M/T' : turno;
      registros.push({ id: nuevoId(), fecha, turno, hora: leerHora(L, c(3)), asistentes, actividad, estado });
    }
  }
  return { registros, avisos };
}

// ---------- Planning ----------
const RE_DIA = /^(LUNES|MARTES|MIERCOLES|JUEVES|VIERNES|SABADO|DOMINGO)\s*(\d+)$/;

// Relleno rojo (el de los festivos): rojo intenso, no el rosa de «CERRADO» ni el de las personas.
// Solo se ve si el Excel se ha leído con { cellStyles: true }.
export function esRojo(cel) {
  const rgb = String(cel?.s?.fgColor?.rgb || ''), p = cel?.s?.patternType;
  if (!/^([0-9A-F]{2})?[0-9A-F]{6}$/i.test(rgb) || !p || p === 'none') return false;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(rgb.slice(-6).slice(i, i + 2), 16));
  return r >= 200 && g <= 80 && b <= 80;
}

// Un día es festivo si su cabecera («JUEVES 1») está en rojo o si lo están sus celdas de la semana.
// Lo que haya escrito a la derecha del calendario (de la columna P en adelante) son las notas del mes.
const COL_NOTAS = 15;
// Nombres escritos de otra forma en algún Excel.
const ALIAS = { MARIA: 'MARÍA', 'JUANJO JOSÉ': 'JUANJO', 'JUANJO JOSE': 'JUANJO' };
export function importarPlanning(XLSX, wb, anioDef) {
  const registros = [], avisos = [], festivos = new Set(), notas = [];
  for (const nombre of wb.SheetNames) {
    const L = lector(XLSX, wb.Sheets[nombre]);
    const a1 = L.celda(0, 0);
    let anio = anioDef, mes = mesDeNombre(nombre);
    if (a1 && typeof a1.v === 'number') { const p = L.serie(a1.v); if (p && p.y > 2000) { anio = p.y; mes = p.m; } }
    if (!mes) { avisos.push(`Hoja «${nombre}»: no se reconoce el mes, omitida`); continue; }
    const lineas = [];
    for (let f = 0; f < L.filas; f++) for (let c = COL_NOTAS; c < L.cols; c++) {
      const cel = L.celda(f, c), t = String(cel?.w ?? cel?.v ?? '').trim();
      if (t) lineas.push(t);
    }
    if (lineas.length) notas.push({ id: nuevoId(), fecha: iso(anio, mes, 1), texto: lineas.join('\n') });
    let dias = {}, turno = 'M'; const vistos = new Set();
    for (let f = 1; f < L.filas; f++) {
      // ¿Fila de cabecera de semana («LUNES 5 | MARTES 6 | …»)?
      const cab = {};
      for (let c = 1; c < L.cols; c++) { const m = normaliza(txt(L.celda(f, c))).match(RE_DIA); if (m) cab[c] = Number(m[2]); }
      if (Object.keys(cab).length) {
        dias = cab; turno = 'M';
        for (const [c, dia] of Object.entries(cab)) if (esRojo(L.celda(f, Number(c)))) festivos.add(iso(anio, mes, dia));
        continue;
      }
      const et = normaliza(txt(L.celda(f, 0)));
      if (et.startsWith('MANANA')) turno = 'M'; else if (et.startsWith('TARDE')) turno = 'T';
      for (const [c, dia] of Object.entries(dias)) {
        if (esRojo(L.celda(f, Number(c))) || esRojo(L.celda(f, Number(c) + 1))) festivos.add(iso(anio, mes, dia));
        let persona = txt(L.celda(f, Number(c))).toUpperCase();
        if (!persona) continue;
        persona = ALIAS[persona] || persona;
        const fecha = iso(anio, mes, dia);
        const H = L.celda(f, Number(c) + 1);
        let horas = '', nota = '';
        if (H && typeof H.v === 'number') {
          // «2,5» aparece muchas veces guardado como fecha (2 de mayo): se recupera como día + mes/10.
          if (H.v > 1000) { const p = L.serie(H.v); horas = p.d + p.m / 10; } else horas = H.v;
        } else nota = txt(H);
        // Si la persona ya está en ese turno de mañana es que la etiqueta «tarde» falta en la plantilla.
        let t = turno;
        if (t === 'M' && vistos.has(`${fecha}M${persona}`)) t = 'T';
        vistos.add(`${fecha}${t}${persona}`);
        registros.push({ id: nuevoId(), fecha, turno: t, persona, horas: persona === 'CERRADO' ? '' : horas, nota });
      }
    }
  }
  return { registros, avisos, notas, festivos: [...festivos].sort().map((fecha) => ({ id: nuevoId(), fecha, nombre: '' })) };
}

// ---------- Detección del tipo de plantilla ----------
export function detectar(XLSX, wb) {
  const ws = wb.Sheets[wb.SheetNames[0]];
  const L = lector(XLSX, ws);
  let t = '';
  for (let f = 0; f < Math.min(3, L.filas); f++) for (let c = 0; c < Math.min(20, L.cols); c++) t += ' ' + normaliza(txt(L.celda(f, c)));
  if (/PROCEDENCIA/.test(t)) return 'visitantes';
  if (/NOMBRE DEL CENTRO|VISITAS GUIADAS/.test(t)) return 'reservas';
  if (/AUDITORIO/.test(t)) return 'auditorio';
  if (/\b(LUNES|MARTES|JUEVES|VIERNES|SABADO|DOMINGO)\b/.test(t)) return 'planning';
  return null;
}

// Ningún importador deja pasar una fecha que no existe (un «31» en la hoja de abril, un 29/02 de un año no bisiesto…):
// el registro se omite y sale en los avisos para revisarlo en el Excel.
const sinFechasImposibles = (importar) => (...args) => {
  const r = importar(...args);
  const malas = r.registros.filter((x) => !fechaValida(x.fecha));
  if (malas.length) {
    r.avisos.push(...malas.map((x) => { const [y, m, d] = String(x.fecha).split('-'); return `la fecha ${d}/${m}/${y} no existe: registro omitido${x.actividad ? ` (${x.actividad})` : x.persona ? ` (${x.persona})` : ''}`; }));
    r.registros = r.registros.filter((x) => fechaValida(x.fecha));
  }
  return r;
};

export const IMPORTADORES = Object.fromEntries(Object.entries({ visitantes: importarEstadisticos, reservas: importarReservas, auditorio: importarAuditorio, planning: importarPlanning })
  .map(([k, f]) => [k, sinFechasImposibles(f)]));

// ---------- Exportación: hoja mensual de Datos Estadísticos ----------
export function exportarEstadisticos(XLSX, visitantes, anio, mes) {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, hojaDelMes(XLSX, visitantes, anio, mes), MESES[mes - 1].toUpperCase());
  return wb;
}

// El año entero, como el Excel de Datos Estadísticos de cada año: una hoja por mes (ENERO … DICIEMBRE), todas con
// el formato de la hoja mensual. Los meses sin visitantes salen con la cabecera y el total a 0.
export function exportarAnio(XLSX, visitantes, anio) {
  const wb = XLSX.utils.book_new();
  MESES.forEach((nombre, i) => XLSX.utils.book_append_sheet(wb, hojaDelMes(XLSX, visitantes, anio, i + 1), nombre.toUpperCase()));
  return wb;
}

function hojaDelMes(XLSX, visitantes, anio, mes) {
  const clave = iso(anio, mes, 1).slice(0, 7);
  const regs = visitantes.filter((r) => claveMes(r.fecha) === clave)
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || String(a.hora).localeCompare(String(b.hora)));
  const filas = [['DÍA SEMANA', 'FECHA', 'M/T', 'HORA', 'CONTACTO (P, Tlf y E)', 'Nº VISITANTES', 'EDADES (<30, 30-45, 46-65, >65, F, G y D)', 'PROCEDENCIA', 'TIPO VISITANTE (T, V, R y 2ªR)', 'CATEGORÍA (L, VG e I)', '¿Cómo ha conocido el centro? (P, A, W, OT, Y y O)', 'Observaciones']];
  const subtotales = [];
  let i = 0;
  while (i < regs.length) {
    const fecha = regs[i].fecha, ini = filas.length + 1;
    const { d, m, y } = partes(fecha);
    for (let primera = true; i < regs.length && regs[i].fecha === fecha; i++, primera = false) {
      const r = regs[i];
      filas.push([primera ? DIAS[diaSemana(fecha)].toUpperCase() : '', primera ? `${pad(d)}/${pad(m)}/${y}` : '', r.turno, r.hora, r.contacto, num(r.visitantes), r.edad, r.procedencia, r.tipo, r.categoria, r.conocido, r.observaciones]);
    }
    filas.push(['', '', '', '', 'Total día', { t: 'n', f: `SUM(F${ini}:F${filas.length})` }]);
    subtotales.push(`F${filas.length}`);
  }
  filas.push(['', '', '', '', 'TOTAL MES', { t: 'n', f: subtotales.length ? `SUM(${subtotales.join(',')})` : '0' }]);
  const ws = XLSX.utils.aoa_to_sheet(filas);
  ws['!cols'] = [12, 12, 5, 7, 10, 8, 10, 22, 8, 8, 10, 30].map((wch) => ({ wch }));
  return ws;
}
