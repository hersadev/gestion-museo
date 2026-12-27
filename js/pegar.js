// Filas copiadas del Excel de Datos Estadísticos y pegadas en Visitantes.
// Al copiar, Excel (y Google Sheets) deja en el portapapeles el texto de las celdas: una línea por fila y un tabulador
// entre columnas. Las columnas son las de la hoja (DÍA SEMANA, FECHA, M/T, HORA, CONTACTO, Nº, EDAD, PROCEDENCIA,
// TIPO, CATEGORÍA, CONOCIDO, OBSERVACIONES), pero se puede haber copiado desde cualquiera de ellas: se averigua desde
// cuál mirando qué encaja en cada una. Los códigos se leen igual que al importar la plantilla (mismas erratas).
// El día y la fecha solo están en la primera fila de cada día: las de debajo son del mismo día. Las filas de
// «Total día» (solo el número) se saltan.
import { DIAS, partes, diaSemana, sumarDias, turnoDeHora, varios } from './schema.js';
import { normaliza, clasificar, tipoSugerido } from './geo.js';
import { codigo, espaciosDeTexto, fechaDeTexto, horaDeTexto, EDAD_ERRATAS } from './excel.js';
import { conExtras } from './espacios.js';

// Columnas de la hoja, de la A a la L.
const COLUMNAS = ['diaSemana', 'fecha', 'turno', 'hora', 'contacto', 'visitantes', 'edad', 'procedencia', 'tipo', 'categoria', 'conocido', 'observaciones'];
const NUM_DIA = Object.fromEntries(DIAS.map((d, i) => [normaliza(d), i]));
const CONTACTO = { TF: 'TLF', T: 'TLF' };
const esCodigo = (campo) => (s) => codigo(campo, campo === 'contacto' ? CONTACTO[s] || s : s, () => {}) !== '';

// ¿Encaja este texto en esa columna? 1 sí · -1 no · 0 da igual (texto libre).
const ENCAJA = {
  diaSemana: (s) => (normaliza(s) in NUM_DIA ? 1 : -1),
  fecha: (s) => (/^\d{4}-\d\d-\d\d$/.test(s) || fechaDeTexto(s, 2000) ? 1 : -1),
  turno: (s) => (/^[MT]$/i.test(s) ? 1 : -1),
  hora: (s) => (/^\d{1,2}[:.]\d{2}([:.]\d{2})?$/.test(s) ? 1 : -1),
  contacto: (s) => (esCodigo('contacto')(s) ? 1 : -1),
  visitantes: (s) => (/^\d+$/.test(s) ? 1 : -1),
  edad: (s) => (esCodigo('edad')(s) || s in EDAD_ERRATAS ? 1 : -1),
  procedencia: (s) => (clasificar(s).ambito !== 'desconocido' ? 1 : /^[\d\s:.,/-]+$/.test(s) ? -1 : 0),
  tipo: (s) => (esCodigo('tipo')(s) || /^2.?R$/i.test(s) ? 1 : -1),
  categoria: (s) => (esCodigo('categoria')(s) ? 1 : -1),
  conocido: (s) => (esCodigo('conocido')(s) ? 1 : -1),
  observaciones: () => 0,
};

/** Texto del portapapeles → filas de celdas. Entiende las celdas entre comillas (las que llevan saltos de línea). */
export function leerTabla(texto) {
  const filas = [];
  let fila = [], celda = '', i = 0, comillas = false;
  const s = String(texto ?? '').replace(/\r\n?/g, '\n');
  for (; i < s.length; i++) {
    const c = s[i];
    if (comillas) {
      if (c === '"' && s[i + 1] === '"') { celda += '"'; i++; } else if (c === '"') comillas = false; else celda += c;
    } else if (c === '"' && celda === '') comillas = true;
    else if (c === '\t') { fila.push(celda); celda = ''; } else if (c === '\n') { fila.push(celda); filas.push(fila); fila = []; celda = ''; } else celda += c;
  }
  if (celda !== '' || fila.length) { fila.push(celda); filas.push(fila); }
  return filas.map((f) => f.map((x) => x.trim())).filter((f) => f.some(Boolean));
}

// La fila de títulos de la hoja: varias celdas con nombres de columna (una sola podría ser una observación).
const esCabecera = (f) => f.filter((x) => /^(DIA SEMANA|FECHA|M\/T|HORA|CONTACTO|N. VISITANTES|EDAD|PROCEDENCIA|TIPO VISITANTE|CATEGORIA|.COMO HA CONOCIDO|OBSERVACIONES)/.test(normaliza(x))).length >= 3;
const esTotal = (f) => f.some((x) => /^TOTAL/.test(normaliza(x)));

/** Desde qué columna de la hoja (0 = A) empieza lo copiado: la que hace encajar más celdas. -1 si no se sabe. */
export function columnaInicial(filas) {
  let mejor = -1, puntos = 0;
  for (let ini = 0; ini < COLUMNAS.length; ini++) {
    // Tiene que quedar dentro el nº de visitantes: sin él no hay nada que contar.
    if (ini > COLUMNAS.indexOf('visitantes') || filas.every((f) => f.length <= COLUMNAS.indexOf('visitantes') - ini)) continue;
    let p = 0;
    for (const f of filas) f.forEach((x, j) => { const col = COLUMNAS[ini + j]; if (x && col) p += ENCAJA[col](x); });
    if (mejor < 0 || p > puntos) { mejor = ini; puntos = p; }
  }
  return puntos > 0 ? mejor : -1;
}

// Lo que identifica una visita para no apuntarla dos veces si se pega lo mismo otra vez.
const huella = (r) => ['fecha', 'hora', 'contacto', 'visitantes', 'edad', 'procedencia', 'tipo', 'categoria', 'conocido', 'observaciones'].map((k) => String(r[k] ?? '').trim().toUpperCase()).join('|');

/**
 * Analiza lo pegado.
 *   dia: el día elegido en Visitantes (para las filas sin fecha) · existentes: los visitantes ya registrados
 *   espaciosMes: la lista de espacios extra · espacioDefecto: el espacio de las filas que no dicen a cuál fueron
 * Devuelve { error, filas: [{ linea, reg, avisos, error, repetida }], registrar: [registros] }.
 */
export function analizarPegado(texto, { dia, existentes = [], espaciosMes = [], espacioDefecto = '' } = {}) {
  const todas = leerTabla(texto);
  if (!todas.length) return { error: '', filas: [], registrar: [] };
  const datos = todas.map((celdas, i) => ({ celdas, linea: i + 1 })).filter(({ celdas }) => !esCabecera(celdas));
  const ini = columnaInicial(datos.map((d) => d.celdas));
  if (ini < 0) return { error: 'No se reconocen las columnas de Datos Estadísticos. Copia las filas de la hoja, por lo menos de «Contacto» a «Cómo ha conocido el centro».', filas: [], registrar: [] };

  const anio = partes(dia).y;
  let fecha = '';
  const filas = [];
  for (const { celdas, linea } of datos) {
    const v = Object.fromEntries(COLUMNAS.map((k, i) => [k, i >= ini ? celdas[i - ini] ?? '' : '']));
    const avisos = [];
    const nueva = /^\d{4}-\d\d-\d\d$/.test(v.fecha) ? v.fecha : fechaDeTexto(v.fecha, anio);
    if (v.fecha && !nueva) avisos.push(`fecha «${v.fecha}» no válida`);
    if (nueva) fecha = nueva;
    else if (normaliza(v.diaSemana) in NUM_DIA) {
      // El nombre del día sin su fecha: el siguiente día con ese nombre (o el elegido, si es ese día de la semana).
      const n = NUM_DIA[normaliza(v.diaSemana)];
      if (fecha) fecha = Array.from({ length: 7 }, (_, i) => sumarDias(fecha, i + 1)).find((x) => diaSemana(x) === n);
      else if (diaSemana(dia) === n) fecha = dia;
      else avisos.push(`«${v.diaSemana}» sin fecha: va al día elegido`);
    }
    // Subtotal del día: solo el número, sin contacto, edad, procedencia…
    if (esTotal(celdas) || !['contacto', 'edad', 'procedencia', 'tipo', 'categoria', 'conocido'].some((k) => v[k])) continue;

    const aviso = (m) => avisos.push(m);
    const visitantes = /^\d+$/.test(v.visitantes) ? Number(v.visitantes) : 0;
    const hora = horaDeTexto(v.hora);
    if (v.hora && !hora) aviso(`hora «${v.hora}» no válida`);
    let turno = v.turno.toUpperCase();
    if (turno !== 'M' && turno !== 'T') turno = hora ? turnoDeHora(hora) : 'M';
    const contacto = v.contacto.toUpperCase();
    const procedencia = v.procedencia.toUpperCase().replace(/\s+/g, ' ');
    const reg = {
      fecha: fecha || dia, turno, hora,
      contacto: codigo('contacto', CONTACTO[contacto] || contacto, aviso), visitantes,
      edad: codigo('edad', v.edad, aviso), procedencia,
      tipo: codigo('tipo', v.tipo, aviso) || (v.tipo ? '' : tipoSugerido(procedencia)),
      categoria: codigo('categoria', v.categoria, aviso), conocido: codigo('conocido', v.conocido, aviso),
      observaciones: v.observaciones, espacio: espaciosDeTexto(v.observaciones),
    };
    for (const [k, t] of [['contacto', 'contacto'], ['edad', 'edad'], ['procedencia', 'procedencia'], ['tipo', 'tipo de visitante'], ['categoria', 'servicio'], ['conocido', 'cómo ha conocido el centro']]) {
      if (!v[k] && !reg[k]) aviso(`falta ${t}`);
    }
    if (!hora && !v.hora) aviso('sin hora');
    const error = !visitantes ? `nº de visitantes «${v.visitantes}» no válido` : '';
    filas.push({ linea, reg, avisos, error, repetida: false });
  }

  // Espacios: los que nombran las observaciones (también los extra del mes). Las filas sin observaciones van al
  // espacio elegido para ellas; las que tienen observaciones que no dicen a qué espacio fueron («INFO AUDITORIO»…) se
  // quedan sin espacio, como al importar la plantilla.
  const conEspacio = conExtras(filas.map((f) => f.reg), espaciosMes);
  filas.forEach((f, i) => {
    f.reg = conEspacio[i];
    if (varios(f.reg.espacio).length) return;
    if (!f.reg.observaciones && espacioDefecto) f.reg = { ...f.reg, espacio: espacioDefecto };
    else f.avisos.push('sin espacio');
  });

  // Lo que ya está registrado (p. ej. si se pega dos veces lo mismo) no se vuelve a apuntar. Se cuenta cuántas veces
  // está cada visita: dos filas iguales en el Excel son dos visitas si en la app solo hay una.
  const fechas = new Set(filas.map((f) => f.reg.fecha));
  const yaHay = new Map();
  for (const r of existentes) if (fechas.has(r.fecha)) { const k = huella(r); yaHay.set(k, (yaHay.get(k) || 0) + 1); }
  for (const f of filas) {
    if (f.error) continue;
    const k = huella(f.reg), n = yaHay.get(k) || 0;
    if (n) { f.repetida = true; yaHay.set(k, n - 1); }
  }
  return { error: '', filas, registrar: filas.filter((f) => !f.error && !f.repetida).map((f) => f.reg) };
}
