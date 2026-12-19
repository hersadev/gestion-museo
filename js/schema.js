// Esquema de datos: cada colección es una pestaña de la hoja de cálculo de Drive.
// La primera fila de cada pestaña son estos nombres de campo.

export const COLECCIONES = {
  visitantes: {
    hoja: 'Visitantes',
    campos: ['id', 'fecha', 'turno', 'hora', 'contacto', 'visitantes', 'edad', 'procedencia', 'tipo', 'categoria', 'conocido', 'observaciones'],
    numericos: ['visitantes'],
  },
  reservas: {
    hoja: 'Reservas',
    campos: ['id', 'fecha', 'hora', 'tipo', 'actividad', 'centro', 'curso', 'localidad', 'contacto', 'email', 'telefono', 'previstos', 'reales', 'atendio', 'guia', 'idioma', 'estado', 'observaciones'],
    numericos: ['previstos', 'reales'],
  },
  inscritos: {
    hoja: 'Inscritos',
    campos: ['id', 'reservaId', 'nombre', 'ninos', 'adultos', 'contacto', 'asistentes', 'notas'],
    numericos: ['ninos', 'adultos', 'asistentes'],
  },
  auditorio: {
    hoja: 'Auditorio',
    campos: ['id', 'fecha', 'turno', 'hora', 'asistentes', 'actividad', 'estado'],
    numericos: ['asistentes'],
  },
  planning: {
    hoja: 'Planning',
    campos: ['id', 'fecha', 'turno', 'persona', 'horas', 'nota'],
    numericos: ['horas'],
  },
};

// Códigos de la hoja de Datos Estadísticos, en el orden en que aparecen en el informe.
export const CODIGOS = {
  contacto: [['P', 'Presencial'], ['TLF', 'Teléfono'], ['E', 'Email']],
  edad: [['<30', '<30'], ['30-45', '30-45'], ['46-65', '46-65'], ['>65', '>65'], ['D', 'Desconocido'], ['F', 'Familia'], ['G', 'Grupo']],
  tipo: [['R', 'Residentes'], ['2ªR', '2ª Residencia'], ['V', 'Visitantes'], ['T', 'Turistas']],
  categoria: [['VG', 'Visita guiada'], ['L', 'Visita libre'], ['I', 'Información']],
  conocido: [['P', 'Publicidad'], ['A', 'Amigos'], ['W', 'Web'], ['OT', 'Oficina de Turismo'], ['Y', 'Ya lo conocía'], ['O', 'Otros']],
};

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
export const turnoDeHora = (hora) => (parseInt(String(hora).slice(0, 2), 10) < 15 ? 'M' : 'T');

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
