// Incidencias: qué ha pasado, qué día, quién la ha detectado y dónde, si se ha seguido el cumplimiento
// y si se ha hecho foto.
import { CODIGOS, DIAS, claveMes, iso, diaSemana, partes, hoyISO } from '../schema.js';
import { h, formulario, tabla, cabecera, vacio, modal, confirmar, intentar, selectorMes } from '../ui.js';
import { nombresEquipo, nombreCanonico, persona } from '../equipo.js';

export const SI_NO = [['si', 'Sí'], ['no', 'No']];

const unicos = (l) => [...new Set(l.map((x) => String(x || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
// Sugerencias de lugar: los espacios del museo y los lugares que ya se han usado.
const lugares = (ctx) => unicos([...CODIGOS.espacio.map(([, t]) => t), ...ctx.almacen.lista('incidencias').map((i) => i.lugar)]);

function editar(ctx, inc) {
  const nueva = !inc.id;
  const f = formulario([
    { k: 'fecha', etiqueta: 'Día', tipo: 'date', ancho: 1, obligatorio: true },
    { k: 'detecta', etiqueta: 'Detectada por', lista: nombresEquipo(ctx), ancho: 1, obligatorio: true },
    { k: 'lugar', etiqueta: 'Dónde', lista: lugares(ctx), ancho: 2, obligatorio: true, ayuda: 'Sala, espacio, zona…' },
    { k: 'descripcion', etiqueta: 'Qué ha pasado', tipo: 'textarea', filas: 3, ancho: 4, obligatorio: true },
    { k: 'cumplimiento', etiqueta: '¿Se ha seguido el cumplimiento?', tipo: 'botones', opciones: SI_NO, ancho: 2, obligatorio: true },
    { k: 'foto', etiqueta: '¿Se ha hecho foto?', tipo: 'botones', opciones: SI_NO, ancho: 2, obligatorio: true },
  ], inc);
  const err = h('p', { class: 'error', role: 'alert' });
  const m = modal({
    titulo: nueva ? 'Nueva incidencia' : 'Editar incidencia', ancho: 640, contenido: [f.el, err],
    acciones: [
      nueva ? null : h('button', { class: 'btn peligro izquierda', type: 'button', onclick: async () => { if (await confirmar('¿Eliminar esta incidencia?')) { m.cerrar(); intentar(() => ctx.almacen.borrar('incidencias', inc.id), 'Incidencia eliminada'); } } }, 'Eliminar'),
      h('button', { class: 'btn', type: 'button', onclick: () => m.cerrar() }, 'Cancelar'),
      h('button', { class: 'btn primario', type: 'button', onclick: async () => {
        err.textContent = f.validar();
        if (err.textContent) return;
        const v = f.leer();
        v.detecta = nombreCanonico(ctx, v.detecta); // mismo nombre que en el equipo (MARIA → MARÍA)
        m.cerrar();
        const ok = await intentar(() => (nueva ? ctx.almacen.crear('incidencias', v) : ctx.almacen.actualizar('incidencias', inc.id, v)), nueva ? 'Incidencia registrada' : 'Cambios guardados');
        if (ok) { const p = partes(v.fecha); ctx.estado.anio = p.y; ctx.estado.mes = p.m; ctx.redibujar(); }
      } }, 'Guardar'),
    ],
  });
}

const siNo = (v, malo) => (v === 'si' ? h('span', { class: `etq${malo === 'si' ? ' aviso' : ' ok'}` }, 'Sí') : v === 'no' ? h('span', { class: `etq${malo === 'no' ? ' aviso' : ''}` }, 'No') : '');
const plural = (n, palabra) => `${n} ${palabra}${n === 1 ? '' : 's'}`;

export function render(ctx) {
  const { almacen, estado } = ctx;
  const clave = iso(estado.anio, estado.mes, 1).slice(0, 7), hoy = hoyISO();
  // La más reciente arriba.
  const lista = almacen.lista('incidencias').filter((r) => claveMes(r.fecha) === clave).sort((a, b) => b.fecha.localeCompare(a.fecha));
  const sinCumplir = lista.filter((r) => r.cumplimiento === 'no').length, sinFoto = lista.filter((r) => r.foto === 'no').length;
  return h('div', { class: 'vista' },
    cabecera('Incidencias', selectorMes(estado, ctx.redibujar),
      h('button', { class: 'btn primario', type: 'button', onclick: () => editar(ctx, { fecha: claveMes(hoy) === clave ? hoy : iso(estado.anio, estado.mes, 1) }) }, 'Nueva incidencia')),
    lista.length ? tabla([
      { t: 'Día', v: (r) => `${DIAS[diaSemana(r.fecha)].slice(0, 3)} ${partes(r.fecha).d}` },
      { t: 'Detectada por', v: (r) => (r.detecta ? persona(ctx, r.detecta) : '') },
      { t: 'Dónde', v: (r) => r.lugar },
      { t: 'Qué ha pasado', v: (r) => r.descripcion, clase: 'largo' },
      { t: 'Cumplimiento', v: (r) => siNo(r.cumplimiento, 'no') },
      { t: 'Foto', v: (r) => siNo(r.foto, 'no') },
    ], lista, { alPulsar: (r) => editar(ctx, r), pie: [{ v: plural(lista.length, 'incidencia'), cols: 4 }, { v: sinCumplir ? `${sinCumplir} sin cumplir` : '' }, { v: sinFoto ? `${sinFoto} sin foto` : '' }] })
      : vacio('No hay incidencias este mes.'));
}
