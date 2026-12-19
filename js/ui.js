// Utilidades de interfaz: creación de elementos, ventanas, avisos y formularios.
import { MESES, varios } from './schema.js';

/** h('div', {class:'x', onclick: fn}, hijo1, 'texto', [más hijos]) */
export function h(tag, attrs, ...hijos) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    // Por CSSOM y no como atributo: la política de seguridad (CSP) de index.html no admite estilos en línea.
    else if (k === 'style') el.style.cssText = v;
    else if (k === 'value') el.value = v;
    else if (k === 'checked' || k === 'disabled' || k === 'selected') el[k] = !!v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...hijos.flat(Infinity).filter((x) => x != null && x !== false));
  return el;
}

export const fmt = (n) => Number(n || 0).toLocaleString('es-ES', { maximumFractionDigits: 1, useGrouping: 'always' });

export function toast(mensaje, tipo = 'ok') {
  let caja = document.querySelector('.toasts');
  if (!caja) { caja = h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' }); document.body.append(caja); }
  const t = h('div', { class: `toast ${tipo}` }, mensaje);
  caja.append(t);
  setTimeout(() => t.remove(), tipo === 'error' ? 8000 : 3000);
}

/** Ejecuta una acción que guarda datos y muestra el error si falla. Devuelve true si fue bien. */
export async function intentar(accion, mensajeOk) {
  try { await accion(); if (mensajeOk) toast(mensajeOk); return true; }
  catch (e) {
    if (e.name === 'SesionCaducada') document.dispatchEvent(new CustomEvent('sesion-caducada'));
    toast(`No se ha guardado: ${e.message}`, 'error');
    console.error(e);
    return false;
  }
}

export function modal({ titulo, contenido, acciones = [], ancho }) {
  const dlg = h('dialog', { class: 'modal', style: ancho ? `max-width:${ancho}px` : null });
  const cerrar = () => { dlg.close(); dlg.remove(); };
  dlg.append(
    h('header', {}, h('h2', {}, titulo), h('button', { class: 'icono', type: 'button', 'aria-label': 'Cerrar', onclick: cerrar }, '✕')),
    h('div', { class: 'modal-cuerpo' }, contenido),
    acciones.length ? h('footer', {}, acciones) : null,
  );
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); cerrar(); });
  document.body.append(dlg);
  dlg.showModal();
  return { cerrar, el: dlg };
}

export function confirmar(mensaje, textoSi = 'Eliminar') {
  return new Promise((resolver) => {
    const m = modal({
      titulo: 'Confirmar', ancho: 420, contenido: h('p', {}, mensaje),
      acciones: [
        h('button', { type: 'button', class: 'btn', onclick: () => { m.cerrar(); resolver(false); } }, 'Cancelar'),
        h('button', { type: 'button', class: 'btn peligro', onclick: () => { m.cerrar(); resolver(true); } }, textoSi),
      ],
    });
    m.el.addEventListener('close', () => resolver(false));
  });
}

let nForm = 0;
/**
 * Formulario a partir de una lista de campos:
 *   { k, etiqueta, tipo: 'text'|'number'|'date'|'time'|'email'|'tel'|'textarea'|'select'|'botones'|'casillas', opciones: [[valor, texto]], lista: [...], ancho: 1..4, min, max, entero, obligatorio }
 * Devuelve { el, leer(), poner(k, v), control(k), validar() }.
 */
export function formulario(campos, valores = {}) {
  const idForm = `f${++nForm}`;
  const controles = {};
  const el = h('div', { class: 'form' });
  for (const c of campos) {
    const id = `${idForm}-${c.k}`, v = valores[c.k] ?? c.inicial ?? '';
    let control, cuerpo;
    if (c.tipo === 'botones') {
      control = h('div', { class: 'segmentos', role: 'radiogroup', 'aria-labelledby': `${id}-l` },
        c.opciones.map(([valor, texto, pista]) => h('label', { title: pista || texto },
          h('input', { type: 'radio', name: id, value: valor, checked: String(v) === String(valor) }), h('span', {}, texto))));
      control.leer = () => control.querySelector('input:checked')?.value ?? '';
      control.poner = (x) => control.querySelectorAll('input').forEach((i) => { i.checked = i.value === String(x); });
      cuerpo = [h('span', { class: 'etiqueta', id: `${id}-l` }, c.etiqueta), control];
    } else if (c.tipo === 'casillas') {
      // Como «botones», pero se pueden marcar varios. Se lee y se guarda como «A, B».
      const marcados = varios(v);
      control = h('div', { class: 'segmentos', role: 'group', 'aria-labelledby': `${id}-l` },
        c.opciones.map(([valor, texto, pista]) => h('label', { title: pista || texto },
          h('input', { type: 'checkbox', name: id, value: valor, checked: marcados.includes(String(valor).toUpperCase()) }), h('span', {}, texto))));
      control.leer = () => [...control.querySelectorAll('input:checked')].map((i) => i.value).join(', ');
      control.poner = (x) => { const l = varios(x); control.querySelectorAll('input').forEach((i) => { i.checked = l.includes(i.value.toUpperCase()); }); };
      cuerpo = [h('span', { class: 'etiqueta', id: `${id}-l` }, c.etiqueta), control];
    } else {
      if (c.tipo === 'select') control = h('select', { id }, c.opciones.map(([valor, texto]) => h('option', { value: valor, selected: String(v) === String(valor) }, texto)));
      else if (c.tipo === 'textarea') control = h('textarea', { id, rows: c.filas || 2 }, String(v));
      else {
        control = h('input', { id, type: c.tipo || 'text', value: v, min: c.min, max: c.max, step: c.paso, placeholder: c.ayuda, inputmode: c.tipo === 'number' ? 'decimal' : null, autocomplete: 'off' });
        if (c.lista) {
          control.setAttribute('list', `${id}-d`);
          el.append(h('datalist', { id: `${id}-d` }, c.lista.map((o) => h('option', { value: o }))));
        }
      }
      control.leer = () => (c.tipo === 'number' ? (control.value === '' ? '' : Number(control.value)) : control.value.trim());
      control.poner = (x) => { control.value = x ?? ''; };
      cuerpo = [h('label', { class: 'etiqueta', for: id }, c.etiqueta), control];
    }
    controles[c.k] = control;
    el.append(h('div', { class: `campo ancho-${c.ancho || 2}` }, cuerpo));
  }
  return {
    el,
    control: (k) => controles[k],
    poner: (k, v) => controles[k].poner(v),
    leer: () => Object.fromEntries(campos.map((c) => [c.k, controles[c.k].leer()])),
    // Devuelve el texto del error o '' si todo está relleno y los números están dentro de sus límites.
    validar() {
      const faltan = campos.filter((c) => c.obligatorio && controles[c.k].leer() === '').map((c) => c.etiqueta);
      if (faltan.length) return `Falta: ${faltan.join(', ')}`;
      for (const c of campos.filter((x) => x.tipo === 'number')) {
        const v = controles[c.k].leer();
        if (v === '') continue;
        if (!Number.isFinite(v)) return `${c.etiqueta}: escribe un número`;
        if (c.entero && !Number.isInteger(v)) return `${c.etiqueta}: tiene que ser un número entero`;
        if (c.min != null && v < c.min) return `${c.etiqueta}: como mínimo ${c.min}`;
        if (c.max != null && v > c.max) return `${c.etiqueta}: como máximo ${c.max}`;
      }
      return '';
    },
  };
}

/** Selector de mes con flechas. estado = { anio, mes } (se modifica) */
export function selectorMes(estado, alCambiar) {
  const mover = (n) => {
    const d = new Date(estado.anio, estado.mes - 1 + n, 1);
    estado.anio = d.getFullYear(); estado.mes = d.getMonth() + 1; alCambiar();
  };
  return h('div', { class: 'selector-mes' },
    h('button', { class: 'icono', type: 'button', 'aria-label': 'Mes anterior', onclick: () => mover(-1) }, '‹'),
    h('strong', {}, `${MESES[estado.mes - 1]} ${estado.anio}`),
    h('button', { class: 'icono', type: 'button', 'aria-label': 'Mes siguiente', onclick: () => mover(1) }, '›'));
}

export const cabecera = (titulo, ...derecha) => h('div', { class: 'cabecera' }, h('h1', {}, titulo), h('div', { class: 'cabecera-acciones' }, derecha));

export const vacio = (texto) => h('p', { class: 'vacio' }, texto);

/** Tabla sencilla: columnas = [{ t: 'Título', v: (fila) => contenido, clase }]
 *  Con 6 columnas o más, en el móvil cada fila se muestra como una ficha (clase «largo»: ocupa toda la fila). */
export function tabla(columnas, filas, { alPulsar, pie, claseFila } = {}) {
  return h('div', { class: `tabla-caja${columnas.length >= 6 ? ' apilable' : ''}` }, h('table', {},
    h('thead', {}, h('tr', {}, columnas.map((c) => h('th', { class: c.clase }, c.t)))),
    h('tbody', {}, filas.map((f) => h('tr', { class: [alPulsar ? 'pulsable' : '', claseFila?.(f) || ''].join(' ').trim() || null, tabindex: alPulsar ? 0 : null, onclick: alPulsar ? () => alPulsar(f) : null, onkeydown: alPulsar ? (e) => { if (e.key === 'Enter') alPulsar(f); } : null },
      columnas.map((c) => h('td', { class: c.clase, 'data-etq': c.t || null }, c.v(f)))))),
    pie ? h('tfoot', {}, h('tr', {}, pieConEtiquetas(columnas, pie).map(([p, etq]) => h('td', { class: p?.clase, colspan: p?.cols, 'data-etq': etq }, p?.v ?? '')))) : null));
}

// Cada celda del pie lleva el título de la columna que tiene encima (si ocupa una sola), para la vista en fichas.
function pieConEtiquetas(columnas, pie) {
  let i = 0;
  return pie.map((p) => { const n = p?.cols || 1, etq = n === 1 && p?.clase === 'num' ? columnas[i]?.t || null : null; i += n; return [p, etq]; });
}

let xlsxCargando;
/** Carga la librería de Excel solo cuando hace falta (importar/exportar). */
export function cargarXLSX() {
  xlsxCargando ||= new Promise((ok, mal) => {
    if (window.XLSX) return ok(window.XLSX);
    const s = document.createElement('script');
    s.src = 'vendor/xlsx.full.min.js';
    s.onload = () => ok(window.XLSX); s.onerror = () => mal(new Error('No se pudo cargar la librería de Excel'));
    document.head.append(s);
  });
  return xlsxCargando;
}

export function descargar(nombre, contenido, tipo) {
  const url = URL.createObjectURL(new Blob([contenido], { type: tipo }));
  const a = h('a', { href: url, download: nombre });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
