// Configuración de la aplicación.
// Mientras no haya dirección del script y clave, la app funciona en «modo local» (los datos se guardan solo en el
// navegador). Ver README.md para conectarla con la hoja de Drive.
export const CONFIG = {
  // Dirección del script de la hoja (la que termina en /exec) y su clave. Son secretas: no se escriben aquí (este
  // archivo es público en GitHub) sino en Ajustes, una vez en cada navegador.
  script: '',
  clave: '',
  nombre: 'MUDEM',
  // Personas que aparecen como sugerencia en Planning y Reservas (se añaden solas las que ya estén en los datos).
  equipo: ['CRISTINA', 'MARÍA', 'JUANJO'],
  // Tema de la pantalla en este navegador: 'auto' (el del sistema), 'claro' u 'oscuro'. Se cambia en Ajustes.
  tema: 'auto',
};

const CLAVE = 'mudem.config';

// Lo guardado desde la pantalla de Ajustes tiene prioridad sobre este archivo, también si se dejó vacío a propósito.
// Lo que se guardó con versiones anteriores y ya no se usa (el ID de cliente de Google y el de la hoja) se ignora.
export function leerConfig() {
  let local = {};
  try { local = JSON.parse(localStorage.getItem(CLAVE) || '{}'); } catch { /* sin almacenamiento */ }
  return { ...CONFIG, ...Object.fromEntries(Object.entries(local).filter(([k, v]) => k in CONFIG && v != null)) };
}

// Devuelve false si el navegador no deja guardar (modo privado, almacenamiento lleno o bloqueado).
export function guardarConfig(cambios) {
  let local = {};
  try { local = JSON.parse(localStorage.getItem(CLAVE) || '{}'); } catch { /* */ }
  try { localStorage.setItem(CLAVE, JSON.stringify({ ...local, ...cambios })); return true; } catch { return false; }
}

export const ERROR_CONFIG = 'Este navegador no deja guardar la configuración (¿ventana privada o almacenamiento bloqueado?). Prueba en una ventana normal.';

export function olvidarConfig() { try { localStorage.removeItem(CLAVE); return true; } catch { return false; } }

export const TEMAS = [['auto', 'Automático', 'El mismo que el ordenador'], ['claro', 'Claro'], ['oscuro', 'Oscuro']];

// Cambia el tema de la página al momento (js/tema.js lo pone al cargar).
export function aplicarTema(tema) {
  if (tema === 'claro' || tema === 'oscuro') document.documentElement.dataset.tema = tema;
  else delete document.documentElement.dataset.tema;
  globalThis.mudemColorBarra?.(tema);
}
