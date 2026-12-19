// Configuración de la aplicación.
// Mientras clientId y spreadsheetId estén vacíos, la app funciona en «modo local»
// (los datos se guardan solo en el navegador). Ver README.md para conectarla con Drive.
export const CONFIG = {
  // ID de cliente OAuth de Google Cloud (tipo «Aplicación web»). No es un secreto.
  clientId: '',
  // ID de la hoja de cálculo de Drive que hace de base de datos (lo que va entre /d/ y /edit en su URL).
  spreadsheetId: '',
  nombre: 'MUDEM',
  // Personas que aparecen como sugerencia en Planning y Reservas (se añaden solas las que ya estén en los datos).
  equipo: ['CRISTINA', 'MARÍA', 'JUANJO'],
};

const CLAVE = 'mudem.config';

// Lo guardado desde la pantalla de Ajustes tiene prioridad sobre este archivo, también si se dejó vacío a propósito
// (así «Usar solo en este navegador» funciona aunque config.js tenga los ID puestos).
export function leerConfig() {
  let local = {};
  try { local = JSON.parse(localStorage.getItem(CLAVE) || '{}'); } catch { /* sin almacenamiento */ }
  return { ...CONFIG, ...Object.fromEntries(Object.entries(local).filter(([k, v]) => k in CONFIG && v != null)) };
}

export function guardarConfig(cambios) {
  let local = {};
  try { local = JSON.parse(localStorage.getItem(CLAVE) || '{}'); } catch { /* */ }
  localStorage.setItem(CLAVE, JSON.stringify({ ...local, ...cambios }));
}
