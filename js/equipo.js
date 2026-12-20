// Equipo del museo: nombres y color de cada persona (se usa en Planning y como sugerencia en Reservas y Talleres).
// Se guarda en la colección «equipo»; mientras esté vacía se usan los nombres de config.js con los colores por defecto.
import { h } from './ui.js';

// Paleta categórica por defecto: ocho tonos que se distinguen bien entre sí (también con daltonismo), en orden fijo.
export const PALETA = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];

export const normNombre = (s) => String(s || '').trim().replace(/\s+/g, ' ').toUpperCase();
// Para comparar: sin tildes (MARIA y MARÍA son la misma persona).
export const claveNombre = (s) => normNombre(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
// Solo se aceptan colores #rrggbb: lo que venga de la hoja no puede colar otra cosa en el estilo.
export const colorValido = (c) => /^#[0-9a-f]{6}$/i.test(String(c || ''));

export function equipo(ctx) {
  const guardado = ctx.almacen.lista('equipo');
  if (guardado.length) return guardado.map((p) => ({ ...p, nombre: normNombre(p.nombre), color: colorValido(p.color) ? p.color : '' }));
  return ctx.cfg.equipo.map((nombre, i) => ({ id: '', nombre: normNombre(nombre), color: PALETA[i % PALETA.length] }));
}

export const nombresEquipo = (ctx) => equipo(ctx).map((p) => p.nombre);

export const buscarPersona = (ctx, nombre) => { const k = claveNombre(nombre); return equipo(ctx).find((p) => claveNombre(p.nombre) === k); };

// Nombre tal como está en el equipo (con sus tildes); si no está, el escrito en mayúsculas.
export const nombreCanonico = (ctx, nombre) => buscarPersona(ctx, nombre)?.nombre || normNombre(nombre);

export const colorDe = (ctx, nombre) => buscarPersona(ctx, nombre)?.color || '';

/** Pone el color en la variable --c del elemento (sin pasar por el texto del atributo style). */
export function conColor(el, c) { if (colorValido(c)) el.style.setProperty('--c', c); return el; }

// Primer color de la paleta que nadie usa todavía (si están todos, el primero: se puede cambiar en Ajustes).
export function siguienteColor(ctx) {
  const usados = new Set(equipo(ctx).map((p) => String(p.color).toLowerCase()));
  return PALETA.find((c) => !usados.has(c)) || PALETA[0];
}

// La primera vez que se cambia algo, se guardan los nombres de config.js para que la lista sea la de la hoja.
// Si el otro ordenador lo guarda exactamente a la vez, cada nombre queda dos veces: después de guardar se relee y se
// deja de cada nombre el de id menor (el más antiguo). Los dos ordenadores quitan los mismos, así que siempre queda uno.
export async function asegurarEquipo(ctx) {
  if (ctx.almacen.lista('equipo').length) return;
  await ctx.almacen.refrescar(['equipo']).catch(() => {}); // a lo mejor ya lo ha guardado el otro ordenador
  if (ctx.almacen.lista('equipo').length) return;
  const base = equipo(ctx).map(({ nombre, color }) => ({ nombre, color }));
  if (!base.length) return;
  await ctx.almacen.crearVarios('equipo', base);
  await ctx.almacen.refrescar(['equipo']).catch(() => {});
  const vistos = new Set();
  const sobran = [...ctx.almacen.lista('equipo')].sort((a, b) => (a.id < b.id ? -1 : 1))
    .filter((p) => { const k = claveNombre(p.nombre); if (vistos.has(k)) return true; vistos.add(k); return false; }).map((p) => p.id);
  if (sobran.length) await ctx.almacen.borrarVarios('equipo', sobran);
}

/** Nombre de una persona con su color (una barra a la izquierda y un fondo suave; el texto sigue en el color normal). */
export const persona = (ctx, nombre, ...extra) => {
  const c = colorDe(ctx, nombre);
  return conColor(h('span', { class: `persona${c ? '' : ' sin-color'}` }, nombre, ...extra), c);
};
