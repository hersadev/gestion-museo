// Pestañas de lectura de la hoja de Drive («Visitantes por mes», …): para quien abra la hoja en Drive y quiera
// leer los datos ordenados, sin pasar por la app. Cada una es una sola fórmula en A1 que lee la pestaña de datos:
// no copia ni mueve filas, así que no interfiere con lo que escribe la app. Meses del más reciente al más antiguo;
// cada mes con una fila de título y sus totales, y los días en orden. Los códigos se ven con su nombre.
// La app las crea si faltan y vuelve a escribir sus fórmulas cada vez que se abre (así siguen a las columnas).
// Las fórmulas se escriben con los nombres de función en inglés (la API los acepta en cualquier idioma) y con comas;
// pero Google las lee con los separadores del idioma de la hoja: en las que escriben los decimales con coma
// (es_ES, la que crea la app) los argumentos van con «;» y con comas da «Formula parse error». Ver paraLaHoja.
import { COLECCIONES, CODIGOS, MESES } from './schema.js';

export const BORRADO = '(borrado)';

/** true si la hoja (por su idioma, p. ej. «es_ES») separa los argumentos de las fórmulas con «;»: las de coma decimal. */
export function usaPuntoYComa(locale) {
  try { return new Intl.NumberFormat(String(locale || 'en_US').replace(/_/g, '-')).format(1.5).includes(','); } catch { return false; }
}

/** La fórmula con los separadores de la hoja: las comas pasan a «;», salvo dentro de un texto o del nombre de una pestaña. */
export function paraLaHoja(formula, puntoYComa) {
  if (!puntoYComa) return formula;
  let fuera = '', comilla = '';
  for (const ch of formula) {
    if (comilla) { if (ch === comilla) comilla = ''; }
    else if (ch === '"' || ch === "'") comilla = ch;
    else if (ch === ',') { fuera += ';'; continue; }
    fuera += ch;
  }
  return fuera;
}

/** Letra de la columna i (0 → A, 26 → AA). */
export const letra = (i) => (i < 26 ? '' : String.fromCharCode(64 + Math.floor(i / 26))) + String.fromCharCode(65 + (i % 26));

const TURNOS = [['M', 'Mañana'], ['T', 'Tarde']];
const SI_NO = [['si', 'Sí'], ['no', 'No']];
// Cuántas filas del mes tienen ese valor en esa columna.
const cuantas = (columna, valor) => `SUM((${columna} = ${texto(valor)}) * 1)`;

// columnas: [título, campo, códigos?, varios códigos separados por comas?]. La primera siempre es la fecha.
// orden: campos por los que se ordena dentro de cada día. resumen(c): texto del título del mes; c(campo) es esa
// columna del mes (para SUM…) y «bloque» son todas sus filas.
export const VISTAS = [
  {
    hoja: 'Visitantes por mes', col: 'visitantes',
    columnas: [['Fecha', 'fecha'], ['Hora', 'hora'], ['Turno', 'turno', TURNOS], ['Personas', 'visitantes'], ['Contacto', 'contacto', CODIGOS.contacto],
      ['Edad', 'edad', CODIGOS.edad], ['Procedencia', 'procedencia'], ['Tipo', 'tipo', CODIGOS.tipo], ['Servicio', 'categoria', CODIGOS.categoria],
      ['Cómo nos conoció', 'conocido', CODIGOS.conocido], ['Espacio', 'espacio', CODIGOS.espacio, true], ['Observaciones', 'observaciones']],
    orden: ['hora'],
    resumen: (c) => `${plural(`SUM(${c('visitantes')})`, 'visitante')} & " · " & ${plural('ROWS(bloque)', 'registro')}`,
  },
  {
    hoja: 'Reservas por mes', col: 'reservas',
    columnas: [['Fecha', 'fecha'], ['Hora', 'hora'], ['Tipo', 'tipo'], ['Actividad', 'actividad'], ['Centro o grupo', 'centro'], ['Curso', 'curso'],
      ['Localidad', 'localidad'], ['Contacto', 'contacto'], ['Teléfono', 'telefono'], ['Email', 'email'], ['Plazas', 'plazas'], ['Previstos', 'previstos'],
      ['Asistentes', 'reales'], ['Atendió', 'atendio'], ['Guía', 'guia'], ['Idioma', 'idioma'], ['Estado', 'estado'], ['Observaciones', 'observaciones']],
    orden: ['hora', 'actividad'],
    resumen: (c) => `${plural('ROWS(bloque)', 'reserva')} & " · " & SUM(${c('previstos')}) & " previstos · " & SUM(${c('reales')}) & " asistentes"`,
  },
  {
    hoja: 'Auditorio por mes', col: 'auditorio',
    columnas: [['Fecha', 'fecha'], ['Turno', 'turno', TURNOS], ['Hora', 'hora'], ['Actividad', 'actividad'], ['Asistentes', 'asistentes'], ['Estado', 'estado']],
    orden: ['hora'],
    resumen: (c) => `${plural('ROWS(bloque)', 'acto')} & " · " & SUM(${c('asistentes')}) & " asistentes"`,
  },
  {
    hoja: 'Planning por mes', col: 'planning',
    columnas: [['Fecha', 'fecha'], ['Turno', 'turno', TURNOS], ['Persona', 'persona'], ['Horas', 'horas'], ['Nota', 'nota']],
    orden: ['turno', 'persona'],
    // Horas del mes y de cada persona (los días marcados como CERRADO no son de nadie).
    resumen: (c) => `LET(pers, ${c('persona')}, hs, ${c('horas')}, SUM(hs) & " h en total" & IFERROR(" · " & TEXTJOIN(" · ", TRUE, `
      + `MAP(UNIQUE(FILTER(pers, pers <> "", pers <> "CERRADO")), LAMBDA(quien, quien & " " & SUM(FILTER(hs, pers = quien)) & " h")))))`,
  },
  {
    hoja: 'Incidencias por mes', col: 'incidencias',
    columnas: [['Fecha', 'fecha'], ['Detectada por', 'detecta'], ['Dónde', 'lugar'], ['Qué ha pasado', 'descripcion'],
      ['¿Se siguió el cumplimiento?', 'cumplimiento', SI_NO], ['¿Se hizo foto?', 'foto', SI_NO]],
    orden: ['detecta'],
    resumen: (c) => `${plural('ROWS(bloque)', 'incidencia')} & " · " & ${cuantas(c('cumplimiento'), 'No')} & " sin cumplimiento · " & ${cuantas(c('foto'), 'No')} & " sin foto"`,
  },
];

const texto = (s) => `"${String(s).replace(/"/g, '""')}"`;
const plural = (expr, palabra) => `LET(cuenta, ${expr}, cuenta & IF(cuenta = 1, ${texto(` ${palabra}`)}, ${texto(` ${palabra}s`)}))`;

/** La fórmula de A1 de una pestaña de lectura. cab: los nombres de columna de la pestaña de datos, en su orden. */
export function formulaVista(vista, cab) {
  const hoja = COLECCIONES[vista.col].hoja.replace(/'/g, "''");
  const columnas = vista.columnas.filter(([, campo]) => cab.includes(campo));
  const leidos = [...new Set(['id', 'fecha', ...columnas.map(([, c]) => c)])];
  const r = (c) => `r_${c.toLowerCase()}`;
  // En la tabla de cada mes: la columna 1 es el mes (aaaamm) y después van las de la vista.
  const n = (campo) => 2 + columnas.findIndex(([, c]) => c === campo);
  const col = (campo) => `CHOOSECOLS(bloque, ${n(campo)})`;
  const nombre = (x, codigos) => `SWITCH(${x}, ${codigos.map(([k, t]) => `${texto(k)}, ${texto(t)}`).join(', ')}, ${x})`;
  const valor = ([, campo, codigos, varios]) => {
    if (campo === 'fecha') return 'dia';
    // Una hora escrita a mano en la hoja es un número (fracción del día); la de la app, texto «HH:MM».
    if (campo === 'hora') return `IF(ISNUMBER(${r(campo)}), TEXT(${r(campo)}, "hh:mm"), ${r(campo)})`;
    if (!codigos) return r(campo);
    if (varios) return `MAP(${r(campo)}, LAMBDA(cod, IF(cod = "", "", TEXTJOIN(", ", TRUE, MAP(SPLIT(cod, ", |"), LAMBDA(parte, ${nombre('UPPER(parte)', codigos)}))))))`;
    return `MAP(${r(campo)}, LAMBDA(cod, ${nombre('cod', codigos)}))`;
  };
  const orden = ['fecha', ...vista.orden].filter((c) => columnas.some(([, x]) => x === c)).map((c) => `${n(c)}, TRUE`).join(', ');
  const meses = MESES.map(texto).join(', ');
  return `=ARRAYFORMULA(LET(${leidos.map((c) => `${r(c)}, '${hoja}'!${letra(cab.indexOf(c))}2:${letra(cab.indexOf(c))}`).join(', ')}, `
    // La fecha de la app es texto «AAAA-MM-DD»; una escrita a mano en la hoja, un número de fecha.
    + `dia, IF(ISNUMBER(r_fecha), INT(r_fecha), IFERROR(DATE(VALUE(LEFT(r_fecha, 4)), VALUE(MID(r_fecha, 6, 2)), VALUE(MID(r_fecha, 9, 2))))), `
    + `vale, (r_id <> "") * (r_id <> ${texto(BORRADO)}) * (r_fecha <> "") * ISNUMBER(dia), `
    + `IF(SUM(vale) = 0, "Todavía no hay registros.", LET(`
    + `tabla, FILTER(HSTACK(YEAR(dia) * 100 + MONTH(dia), ${columnas.map(valor).join(', ')}), vale), `
    + `meses, SORT(UNIQUE(CHOOSECOLS(tabla, 1)), 1, FALSE), `
    // Cabecera y, por cada mes: una fila en blanco, el título con los totales y sus filas (sin la columna del mes;
    // Google Sheets no tiene DROP). VSTACK rellena con #N/A lo que falta a la derecha del título; IFNA lo deja en
    // blanco (solo eso: un error de verdad tiene que verse, no quedar en blanco).
    + `IFNA(REDUCE(HSTACK(${columnas.map(([t]) => texto(t)).join(', ')}), meses, LAMBDA(acum, mes_n, LET(`
    + `bloque, SORT(FILTER(tabla, CHOOSECOLS(tabla, 1) = mes_n), ${orden}), `
    + `VSTACK(acum, "", CHOOSE(MOD(mes_n, 100), ${meses}) & " " & INT(mes_n / 100) & " · " & ${vista.resumen(col)}, `
    + `CHOOSECOLS(bloque, ${columnas.map((_, i) => i + 2).join(', ')}))))))))))`;
}

// Las funciones de Google Sheets que usan estas fórmulas (comprobadas en una hoja de verdad). Otras que existen en
// Excel, como DROP o TAKE, en Google dan «Unknown function»: tests/vistas.mjs no deja usar ninguna fuera de esta lista.
export const FUNCIONES = ['AND', 'ARRAYFORMULA', 'CHOOSE', 'CHOOSECOLS', 'DATE', 'FILTER', 'HSTACK', 'IF', 'IFERROR', 'IFNA', 'INT', 'ISNUMBER', 'ISTEXT',
  'LAMBDA', 'LEFT', 'LET', 'MAP', 'MID', 'MOD', 'MONTH', 'REDUCE', 'ROWS', 'SORT', 'SPLIT', 'SUM', 'SWITCH', 'TEXT', 'TEXTJOIN', 'UNIQUE', 'UPPER', 'VALUE', 'VSTACK', 'YEAR'];

const AZUL = { red: 0.85, green: 0.91, blue: 0.99 }, GRIS = { red: 0.93, green: 0.93, blue: 0.93 }, PESTANA = { red: 0.15, green: 0.49, blue: 0.88 };

/** Propiedades de la pestaña al crearla (va delante de las de datos, en el orden de VISTAS). */
export const propiedadesVista = (vista) => ({ title: vista.hoja, index: VISTAS.indexOf(vista), tabColorStyle: { rgbColor: PESTANA }, gridProperties: { frozenRowCount: 1 } });

/** Formato de una pestaña de lectura recién creada: cabecera, fechas, títulos de mes y aviso al editarla. */
export function formatoVista(sheetId, puntoYComa = false) {
  return [
    { repeatCell: { range: { sheetId, startRowIndex: 0, endRowIndex: 1 }, cell: { userEnteredFormat: { textFormat: { bold: true }, backgroundColorStyle: { rgbColor: GRIS } } }, fields: 'userEnteredFormat(textFormat,backgroundColorStyle)' } },
    { repeatCell: { range: { sheetId, startRowIndex: 1, startColumnIndex: 0, endColumnIndex: 1 }, cell: { userEnteredFormat: { numberFormat: { type: 'DATE', pattern: 'ddd dd/mm/yyyy' } } }, fields: 'userEnteredFormat.numberFormat' } },
    { updateDimensionProperties: { range: { sheetId, dimension: 'COLUMNS', startIndex: 0, endIndex: 1 }, properties: { pixelSize: 140 }, fields: 'pixelSize' } },
    // Las filas de título de cada mes son las que tienen texto (no una fecha) en la columna A.
    { addConditionalFormatRule: { index: 0, rule: { ranges: [{ sheetId, startRowIndex: 1 }], booleanRule: {
      condition: { type: 'CUSTOM_FORMULA', values: [{ userEnteredValue: paraLaHoja('=AND(ISTEXT($A2), $A2 <> "")', puntoYComa) }] },
      format: { textFormat: { bold: true }, backgroundColorStyle: { rgbColor: AZUL } } } } } },
    { addProtectedRange: { protectedRange: { range: { sheetId }, warningOnly: true, description: 'Pestaña de solo lectura: la rellena la app con los datos de las otras pestañas. Los cambios se hacen desde la app.' } } },
  ];
}
