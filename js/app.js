// Arranque de la aplicación: modo (local o Google), navegación y marco común.
import { leerConfig, guardarConfig, olvidarConfig, ERROR_CONFIG } from './config.js';
import { hoyISO, partes } from './schema.js';
import { Almacen, AdaptadorLocal } from './store.js';
import { Google, AdaptadorSheets } from './sheets.js';
import { h, toast, modal } from './ui.js';
import * as inicio from './views/inicio.js';
import * as visitantes from './views/visitantes.js';
import * as reservas from './views/reservas.js';
import * as talleres from './views/talleres.js';
import * as auditorio from './views/auditorio.js';
import * as planning from './views/planning.js';
import * as incidencias from './views/incidencias.js';
import * as estadisticas from './views/estadisticas.js';
import * as ajustes from './views/ajustes.js';

const VISTAS = [
  ['inicio', 'Inicio', inicio], ['visitantes', 'Visitantes', visitantes], ['estadisticas', 'Estadísticas', estadisticas],
  ['reservas', 'Reservas', reservas], ['talleres', 'Talleres', talleres], ['auditorio', 'Auditorio', auditorio], ['planning', 'Planning', planning], ['incidencias', 'Incidencias', incidencias], ['ajustes', 'Ajustes', ajustes],
];

const cfg = leerConfig();
const hoy = partes(hoyISO());
const raiz = document.getElementById('app');
let google = null, principal = null, indicador = null, aviso = null;

const ctx = {
  cfg, almacen: null, modo: 'local',
  estado: { anio: hoy.y, mes: hoy.m, dia: null }, // dia null = hoy
  ir: (ruta) => { if (location.hash === `#${ruta}`) redibujar(); else location.hash = ruta; },
  redibujar: () => redibujar(),
  mostrarTexto: (titulo, texto) => modal({ titulo, ancho: 720, contenido: h('textarea', { class: 'texto-largo', readonly: true, rows: 22 }, texto) }),
  // Inicia sesión con un ID de cliente (se usa desde Ajustes antes de que exista la hoja de cálculo).
  conectarGoogle: async (clientId) => { const g = new Google(clientId); await g.iniciarSesion(); return g; },
  // Cierra la sesión de Google en este navegador y retira el permiso.
  cerrarSesion: async () => { await google?.revocar(); location.reload(); },
  // Deja este navegador como recién estrenado: sin sesión, sin datos del modo local y sin configuración guardada.
  // La hoja de Drive no se toca.
  olvidarNavegador: async () => {
    await google?.revocar();
    const local = ctx.almacen?.adaptador instanceof AdaptadorLocal ? ctx.almacen.adaptador : new AdaptadorLocal();
    await local.borrarTodo();
    olvidarConfig();
    location.reload();
  },
};

const rutaActual = () => { const r = location.hash.slice(1); return VISTAS.some(([k]) => k === r) ? r : 'inicio'; };

// --- conservar el foco al redibujar ---
// Cada pantalla se vuelve a pintar entera cuando cambian los datos. Para que eso no saque a nadie del campo en el
// que está escribiendo, se recuerda qué control tenía el foco (por su «firma»: tipo, etiqueta, texto…), lo escrito
// y la posición del cursor, y se devuelven al control equivalente de la pantalla nueva.
const firma = (el) => [el.tagName, el.type || '', el.getAttribute('aria-label') || '', el.name || '', el.getAttribute('placeholder') || '',
  el.closest('.campo')?.querySelector('.etiqueta')?.textContent || '', el.tagName === 'BUTTON' || el.tagName === 'A' ? el.textContent.trim().slice(0, 40) : ''].join('|');
const esTexto = (el) => el.matches('textarea, input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]):not([type=color]):not([type=file])');

function recordarFoco(raiz) {
  const el = document.activeElement;
  if (!el || el === document.body || !raiz.contains(el)) return null;
  const f = firma(el), n = [...raiz.querySelectorAll(el.tagName)].filter((x) => firma(x) === f).indexOf(el);
  let sel = null;
  try { sel = el.selectionStart != null ? [el.selectionStart, el.selectionEnd, el.selectionDirection] : null; } catch { /* tipos sin cursor */ }
  return { f, tag: el.tagName, n, valor: esTexto(el) ? el.value : null, sel };
}

function devolverFoco(raiz, foco) {
  if (!foco) return;
  const el = [...raiz.querySelectorAll(foco.tag)].filter((x) => firma(x) === foco.f)[foco.n];
  if (!el) return;
  if (foco.valor != null && el.value !== foco.valor) el.value = foco.valor; // lo que se estaba escribiendo
  el.focus({ preventScroll: true });
  try { if (foco.sel) el.setSelectionRange(...foco.sel); } catch { /* */ }
}

let redibujoPendiente = 0;
// Los avisos del almacén llegan a ráfagas (varios guardados seguidos): se agrupan en un solo redibujo por fotograma.
function programarRedibujo() { if (!redibujoPendiente) redibujoPendiente = requestAnimationFrame(() => { redibujoPendiente = 0; redibujar(); }); }

function redibujar() {
  if (redibujoPendiente) { cancelAnimationFrame(redibujoPendiente); redibujoPendiente = 0; }
  if (!principal) return;
  const ruta = rutaActual();
  const [, titulo, vista] = VISTAS.find(([k]) => k === ruta);
  document.title = `${titulo} · ${cfg.nombre}`;
  document.querySelectorAll('.nav a').forEach((a) => a.toggleAttribute('aria-current', a.getAttribute('href') === `#${ruta}`));
  const foco = principal.dataset.ruta === ruta ? recordarFoco(principal) : null;
  principal.dataset.ruta = ruta;
  try { principal.replaceChildren(vista.render(ctx)); devolverFoco(principal, foco); }
  catch (e) { console.error(e); principal.replaceChildren(h('p', { class: 'error' }, `Error al mostrar la pantalla: ${e.message}`)); }
}

function pintarIndicador() {
  if (!indicador) return;
  const a = ctx.almacen;
  indicador.replaceChildren(...[
    ctx.modo === 'local'
      ? h('a', { class: 'etq aviso', href: '#ajustes', title: 'Los datos solo están en este navegador' }, 'Modo local')
      : h('span', { class: `etq ${a.pendientes ? 'aviso' : 'ok'}` }, a.pendientes ? 'Guardando…' : 'Guardado en Drive'),
    ctx.modo === 'google' ? h('button', { class: 'btn pequeno', type: 'button', title: 'Vuelve a leer la hoja de Drive ahora (también se hace sola cada minuto)', onclick: () => recargar(true) }, 'Actualizar') : null].filter(Boolean));
}

// silencioso: la relectura automática no molesta con avisos si falla (sin conexión, lo vuelve a intentar luego).
let releyendo = false;
async function recargar(avisar, silencioso = false) {
  if (releyendo) return;
  releyendo = true;
  try { await ctx.almacen.cargar(); if (avisar) toast('Datos actualizados'); }
  catch (e) { if (e.name === 'SesionCaducada') sesionCaducada(); else if (silencioso) console.warn(e); else toast(e.message, 'error'); }
  finally { releyendo = false; }
}

// Lo que apunta el otro ordenador sale solo: se relee la hoja cada minuto y al volver a la pestaña, siempre que no
// se esté haciendo nada (ninguna ventana abierta, nada pendiente de guardar y nadie escribiendo en un campo).
const CADA = 60_000;
const libre = () => ctx.modo === 'google' && principal && google.haySesion() && document.visibilityState === 'visible'
  && !document.querySelector('dialog[open]') && !ctx.almacen.pendientes && !document.activeElement?.matches?.('input, textarea, select');

function sesionCaducada() {
  if (!aviso || aviso.firstChild) return;
  aviso.append(h('div', { class: 'barra-aviso', role: 'alert' }, 'La sesión de Google ha caducado. ',
    h('button', { class: 'btn pequeno', type: 'button', onclick: async () => {
      try { await google.iniciarSesion(); aviso.replaceChildren(); await recargar(false); } catch (e) { toast(e.message, 'error'); }
    } }, 'Reconectar')));
}

function marco() {
  principal = h('main', { id: 'principal' });
  indicador = h('div', { class: 'indicador' });
  aviso = h('div', {});
  raiz.replaceChildren(
    h('header', { class: 'superior' },
      h('div', { class: 'superior-dentro' },
        h('a', { class: 'marca', href: '#inicio' }, cfg.nombre, h('small', {}, 'Gestión del museo')),
        h('nav', { class: 'nav', 'aria-label': 'Secciones' }, VISTAS.map(([k, t]) => h('a', { href: `#${k}` }, t))),
        indicador)),
    h('div', { class: 'contenido' }, aviso, principal));
  pintarIndicador();
  redibujar();
}

// Pantalla a página completa (conectar, cargando, error).
function pantalla(...hijos) { principal = null; raiz.replaceChildren(h('div', { class: 'pantalla' }, h('div', { class: 'tarjeta' }, hijos))); }

const usarModoLocal = () => h('button', { class: 'btn', type: 'button', onclick: () => { if (!guardarConfig({ clientId: '', spreadsheetId: '' })) return toast(ERROR_CONFIG, 'error'); location.reload(); } }, 'Cambiar la configuración');

function pantallaConectar(error) {
  pantalla(h('h1', {}, cfg.nombre), h('p', {}, 'Inicia sesión con tu cuenta de Google para abrir los datos del museo.'),
    error ? h('p', { class: 'error', role: 'alert' }, error) : null,
    h('div', { class: 'acciones' }, usarModoLocal(),
      h('button', { class: 'btn primario', type: 'button', onclick: async () => {
        try { await google.iniciarSesion(); } catch (e) { return pantallaConectar(e.message); }
        cargar();
      } }, 'Conectar con Google')));
}

async function cargar() {
  pantalla(h('p', { class: 'cargando' }, 'Cargando datos…'));
  try { await ctx.almacen.cargar({ limpiar: true, vistas: true }); }
  catch (e) {
    if (e.name === 'SesionCaducada') return pantallaConectar();
    console.error(e);
    return pantalla(h('h1', {}, 'No se han podido cargar los datos'), h('p', { class: 'error' }, e.message),
      h('div', { class: 'acciones' }, usarModoLocal(), h('button', { class: 'btn primario', type: 'button', onclick: cargar }, 'Reintentar')));
  }
  marco();
}

function arrancar() {
  if (cfg.clientId && cfg.spreadsheetId) {
    ctx.modo = 'google';
    google = new Google(cfg.clientId);
    google.alCaducar = sesionCaducada;
    ctx.almacen = new Almacen(new AdaptadorSheets(google, cfg.spreadsheetId));
  } else {
    ctx.almacen = new Almacen(new AdaptadorLocal());
  }
  ctx.almacen.alCambiar((tipo) => { pintarIndicador(); if (tipo === 'datos') programarRedibujo(); });
  window.addEventListener('hashchange', redibujar);
  document.addEventListener('sesion-caducada', sesionCaducada);
  if (ctx.modo === 'google') {
    setInterval(() => { if (libre() && Date.now() - ctx.almacen.cargadoEn >= CADA - 1000) recargar(false, true); }, CADA / 4);
    document.addEventListener('visibilitychange', () => { if (libre() && Date.now() - ctx.almacen.cargadoEn > 15_000) recargar(false, true); });
  }
  if (ctx.modo === 'google' && !google.haySesion()) return pantallaConectar();
  google?.reanudar();
  cargar();
}

arrancar();
