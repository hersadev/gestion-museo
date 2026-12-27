// Esquema de datos: cada colección es una pestaña de la hoja de cálculo de Drive.
// La primera fila de cada pestaña son estos nombres de campo.

export const COLECCIONES = {
  visitantes: {
    hoja: 'Visitantes',
    // origen: id del inscrito de un taller cuando el registro lo crea «pasar lista» (vacío en los demás)
    // espacio: a qué espacios ha ido (uno o varios códigos de CODIGOS.espacio, separados por comas)
    campos: ['id', 'fecha', 'turno', 'hora', 'contacto', 'visitantes', 'edad', 'procedencia', 'tipo', 'categoria', 'conocido', 'observaciones', 'origen', 'espacio'],
    numericos: ['visitantes'],
  },
  reservas: {
    hoja: 'Reservas',
    // Los talleres son reservas con plazas: descripción, límite, si vienen acompañados y cómo se apuntan en Visitantes (vis*).
    // publico: escolar / familiar (vacío en los talleres de antes: ver publicoDe en js/talleres.js).
    campos: ['id', 'fecha', 'hora', 'tipo', 'actividad', 'centro', 'curso', 'localidad', 'contacto', 'email', 'telefono', 'previstos', 'reales', 'atendio', 'guia', 'idioma', 'estado', 'observaciones',
      'descripcion', 'plazas', 'acompanados', 'maxAcompanantes', 'visEdad', 'visConocido', 'visCategoria', 'visContacto', 'publico'],
    numericos: ['previstos', 'reales', 'plazas', 'maxAcompanantes'],
  },
  inscritos: {
    hoja: 'Inscritos',
    // En los talleres: nombre = participante, acompanantes = nombres separados por «|», presentado = si / no,
    // edad = años del participante, repite = si (ya había venido a algún taller) / no (primera vez).
    campos: ['id', 'reservaId', 'nombre', 'ninos', 'adultos', 'contacto', 'asistentes', 'notas', 'acompanantes', 'procedencia', 'presentado', 'edad', 'repite'],
    numericos: ['ninos', 'adultos', 'asistentes', 'edad'],
  },
  auditorio: {
    hoja: 'Auditorio',
    campos: ['id', 'fecha', 'turno', 'hora', 'asistentes', 'actividad', 'estado'],
    numericos: ['asistentes'],
  },
  equipo: {
    hoja: 'Equipo',
    campos: ['id', 'nombre', 'color'],
    numericos: [],
  },
  planning: {
    hoja: 'Planning',
    campos: ['id', 'fecha', 'turno', 'persona', 'horas', 'nota'],
    numericos: ['horas'],
  },
  // Días de fiesta (en rojo en el Excel del planning): las horas de ese día cuentan para el plus por fiesta.
  festivos: {
    hoja: 'Festivos',
    campos: ['id', 'fecha', 'nombre'],
    numericos: [],
  },
  // Espacios que se añaden solo para un mes (un escape box, un cuentacuentos…): ver espacios.js.
  espaciosMes: {
    hoja: 'Espacios del mes',
    campos: ['id', 'fecha', 'codigo', 'nombre'],
    numericos: [],
  },
  // Notas del planning: una por mes (fecha: el día 1 del mes). Permisos, compensaciones de festivos, talleres…
  notas: {
    hoja: 'Notas',
    campos: ['id', 'fecha', 'texto'],
    numericos: [],
  },
  incidencias: {
    hoja: 'Incidencias',
    // detecta: quién la ha detectado · lugar: dónde · cumplimiento y foto: si / no
    campos: ['id', 'fecha', 'detecta', 'lugar', 'descripcion', 'cumplimiento', 'foto'],
    numericos: [],
  },
};

// Códigos de la hoja de Datos Estadísticos, en el orden en que aparecen en el informe.
export const CODIGOS = {
  contacto: [['P', 'Presencial'], ['TLF', 'Teléfono'], ['E', 'Email']],
  edad: [['<30', '<30'], ['30-45', '30-45'], ['46-65', '46-65'], ['>65', '>65'], ['D', 'Desconocido'], ['F', 'Familia'], ['G', 'Grupo']],
  tipo: [['R', 'Residentes'], ['2ªR', '2ª Residencia'], ['V', 'Visitantes'], ['T', 'Turistas']],
  categoria: [['VG', 'Visita guiada'], ['L', 'Visita libre'], ['I', 'Información']],
  conocido: [['P', 'Publicidad'], ['A', 'Amigos'], ['W', 'Web'], ['OT', 'Oficina de Turismo'], ['Y', 'Ya lo conocía'], ['O', 'Otros']],
  // No está en la hoja de Datos Estadísticos: una misma visita puede ir a varios espacios.
  // IMUS / IEXP: quien solo viene a preguntar, en el museo o en la exposición temporal.
  espacio: [['MUS', 'Museo'], ['EXP', 'Exposición temporal'], ['MET', 'Meteorito'], ['AUD', 'Auditorio'], ['TAL', 'Taller'],
    ['IMUS', 'Info MUS'], ['IEXP', 'Info Expo Temporal']],
};
// Los espacios de quien solo viene a preguntar.
export const ESPACIOS_INFO = ['IMUS', 'IEXP'];

// Lista de códigos de un campo de varios valores («MUS, EXP» → ['MUS', 'EXP']).
export const varios = (v) => String(v ?? '').toUpperCase().split(/[\s,|]+/).filter(Boolean);

export const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
export const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

export const TIPOS_RESERVA = ['VISITA', 'TALLER', 'ESCAPE ROOM', 'VISITA TEATRALIZADA', 'CUENTACUENTOS', 'GYMKHANA'];

// ---- utilidades de fecha (siempre cadenas 'AAAA-MM-DD', sin zonas horarias) ----
export const pad = (n) => String(n).padStart(2, '0');
export const iso = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
export const hoyISO = () => { const d = new Date(); return iso(d.getFullYear(), d.getMonth() + 1, d.getDate()); };
export const partes = (f) => { const [y, m, d] = String(f).split('-').map(Number); return { y, m, d }; };
export const diaSemana = (f) => { const { y, m, d } = partes(f); return new Date(y, m - 1, d).getDay(); };
export const diasDelMes = (y, m) => new Date(y, m, 0).getDate();
export const claveMes = (f) => String(f).slice(0, 7);
export const sumarDias = (f, n) => { const { y, m, d } = partes(f); const x = new Date(y, m - 1, d + n); return iso(x.getFullYear(), x.getMonth() + 1, x.getDate()); };
export const fechaLarga = (f) => { const { y, m, d } = partes(f); return `${DIAS[diaSemana(f)]} ${d} de ${MESES[m - 1].toLowerCase()} de ${y}`; };
export const fechaCorta = (f) => { const { y, m, d } = partes(f); return `${pad(d)}/${pad(m)}/${y}`; };
// true si es una fecha 'AAAA-MM-DD' que existe (el 31 de abril o el 29 de febrero de 2026, no).
export const fechaValida = (f) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(f ?? ''));
  if (!m) return false;
  const [y, mes, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  return y >= 1900 && y <= 2200 && mes >= 1 && mes <= 12 && d >= 1 && d <= diasDelMes(y, mes);
};
export const turnoDeHora = (hora) => (parseInt(String(hora).slice(0, 2), 10) < 15 ? 'M' : 'T');
// Turno de un registro: el apuntado; si no tiene, el de su hora; sin ninguno de los dos, mañana.
export const turnoDe = (r) => (/^[MT]$/.test(r.turno) ? r.turno : r.hora ? turnoDeHora(r.hora) : 'M');

export const num = (v) => { const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };

export const nuevoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

// Convierte un registro al tipo correcto de cada campo (lo que llega de Sheets puede venir como texto o número).
export function normalizar(col, reg) {
  const def = COLECCIONES[col];
  const out = {};
  for (const c of def.campos) {
    const v = reg[c];
    if (def.numericos.includes(c)) out[c] = v === '' || v == null ? '' : num(v);
    else out[c] = v == null ? '' : String(v);
  }
  return out;
}
