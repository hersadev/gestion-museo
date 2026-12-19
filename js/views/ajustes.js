// Ajustes: conexión con Google Drive, importación de las plantillas Excel y copias de seguridad.
import { COLECCIONES, MESES, claveMes, hoyISO, partes } from '../schema.js';
import { leerConfig, guardarConfig } from '../config.js';
import { detectar, IMPORTADORES } from '../excel.js';
import { h, cabecera, formulario, modal, toast, intentar, cargarXLSX, descargar, confirmar, fmt } from '../ui.js';
import { equipo, asegurarEquipo, siguienteColor, normNombre, PALETA } from '../equipo.js';

const NOMBRES = { visitantes: 'Datos estadísticos (visitantes)', reservas: 'Reservas', auditorio: 'Auditorio', planning: 'Planning' };
const mesTexto = (clave) => `${MESES[Number(clave.slice(5)) - 1].toLowerCase()} ${clave.slice(0, 4)}`;

async function importar(ctx, archivos) {
  let XLSX;
  try { XLSX = await cargarXLSX(); } catch (e) { return toast(e.message, 'error'); }
  const lotes = [];
  for (const archivo of archivos) {
    try {
      const wb = XLSX.read(await archivo.arrayBuffer());
      const tipo = detectar(XLSX, wb);
      if (!tipo) { lotes.push({ archivo: archivo.name, error: 'No se reconoce como ninguna de las cuatro plantillas' }); continue; }
      const r = IMPORTADORES[tipo](XLSX, wb, partes(hoyISO()).y);
      const meses = [...new Set(r.registros.map((x) => claveMes(x.fecha)))].sort();
      const existentes = ctx.almacen.lista(tipo).filter((x) => meses.includes(claveMes(x.fecha))).length;
      lotes.push({ archivo: archivo.name, tipo, meses, existentes, ...r });
    } catch (e) { lotes.push({ archivo: archivo.name, error: `No se pudo leer: ${e.message}` }); }
  }
  const validos = lotes.filter((l) => !l.error && l.registros.length);
  const m = modal({
    titulo: 'Importar plantillas Excel', ancho: 720,
    contenido: lotes.map((l) => h('section', { class: 'importe' },
      h('h3', {}, l.archivo),
      l.error ? h('p', { class: 'error' }, l.error) : [
        h('p', {}, h('strong', {}, NOMBRES[l.tipo]), `: ${fmt(l.registros.length)} registros de ${l.meses.length} meses (${l.meses.length ? `${mesTexto(l.meses[0])} a ${mesTexto(l.meses.at(-1))}` : '—'}).`),
        l.existentes ? h('p', { class: 'aviso' }, `Ya hay ${fmt(l.existentes)} registros de esos meses en la aplicación: se sustituirán por los del Excel.`) : null,
        (l.totales || []).some((t) => t.enExcel != null && t.enExcel !== t.importado) ? h('details', {}, h('summary', {}, 'Meses cuyo total no coincide con el del Excel'),
          h('ul', {}, l.totales.filter((t) => t.enExcel != null && t.enExcel !== t.importado).map((t) => h('li', {}, `${t.hoja}: las filas suman ${fmt(t.importado)} y la celda de total del Excel dice ${fmt(t.enExcel)} (algún subtotal de la hoja no abarca todas sus filas).`)))) : null,
        l.avisos.length ? h('details', {}, h('summary', {}, `${l.avisos.length} avisos al leer el archivo`), h('ul', {}, l.avisos.map((a) => h('li', {}, a)))) : null,
        l.tipo === 'reservas' ? h('p', { class: 'nota' }, 'Las listas de inscritos que hay debajo de cada tabla no se importan (cada mes tienen un formato distinto).') : null,
      ])),
    acciones: [
      h('button', { class: 'btn', type: 'button', onclick: () => m.cerrar() }, 'Cancelar'),
      validos.length ? h('button', { class: 'btn primario', type: 'button', onclick: async () => {
        m.cerrar();
        const ok = await intentar(async () => {
          for (const l of validos) {
            const resto = ctx.almacen.lista(l.tipo).filter((x) => !l.meses.includes(claveMes(x.fecha)));
            await ctx.almacen.reemplazar(l.tipo, resto.concat(l.registros));
          }
        }, 'Importación terminada');
        if (ok) ctx.redibujar();
      } }, 'Importar') : null,
    ],
  });
}

// --- equipo: nombres y colores del planning ---
function tarjetaEquipo(ctx) {
  const { almacen } = ctx;
  const caja = h('section', { class: 'tarjeta' });
  const pintar = () => {
    const lista = equipo(ctx);
    const cambiarColor = (p, color) => intentar(async () => {
      await asegurarEquipo(ctx);
      const reg = almacen.lista('equipo').find((x) => x.nombre === p.nombre);
      if (reg) await almacen.actualizar('equipo', reg.id, { color });
    }, `Color de ${p.nombre} guardado`).then(pintar);
    const quitar = async (p) => {
      if (!await confirmar(`¿Quitar a ${p.nombre} del equipo? Sus turnos ya puestos en el planning se conservan, pero sin color.`, 'Quitar')) return;
      await intentar(async () => {
        await asegurarEquipo(ctx);
        const reg = almacen.lista('equipo').find((x) => x.nombre === p.nombre);
        if (reg) await almacen.borrar('equipo', reg.id);
      }, `${p.nombre} quitado del equipo`);
      pintar();
    };
    const filas = lista.map((p) => {
      const selector = h('input', { type: 'color', value: p.color || PALETA[0], 'aria-label': `Color de ${p.nombre}`, onchange: (e) => cambiarColor(p, e.target.value) });
      return h('li', { class: 'equipo-fila' },
        h('label', { class: 'equipo-color', title: 'Cambiar el color' }, selector),
        h('span', { class: 'persona', style: `--c:${p.color}` }, p.nombre),
        h('span', { class: 'equipo-muestras' }, PALETA.map((c) => h('button', { type: 'button', class: `muestra${c.toLowerCase() === String(p.color).toLowerCase() ? ' elegida' : ''}`, style: `--c:${c}`, 'aria-label': `Poner el color ${c} a ${p.nombre}`, onclick: () => cambiarColor(p, c) }))),
        h('button', { class: 'btn pequeno peligro', type: 'button', onclick: () => quitar(p) }, 'Quitar'));
    });
    const nombre = h('input', { type: 'text', placeholder: 'Nombre', 'aria-label': 'Nombre de la persona', autocomplete: 'off' });
    const anadir = async () => {
      const n = normNombre(nombre.value);
      if (!n) return nombre.focus();
      if (equipo(ctx).some((p) => p.nombre === n)) return toast(`${n} ya está en el equipo`, 'error');
      const color = siguienteColor(ctx);
      if (await intentar(async () => { await asegurarEquipo(ctx); await almacen.crear('equipo', { nombre: n, color }); }, `${n} añadido al equipo`)) { pintar(); caja.querySelector('.equipo-alta input')?.focus(); }
    };
    nombre.addEventListener('keydown', (e) => { if (e.key === 'Enter') anadir(); });
    caja.replaceChildren(
      h('h2', {}, 'Equipo', h('span', { class: 'contador' }, `${lista.length} ${lista.length === 1 ? 'persona' : 'personas'}`)),
      h('p', {}, 'Cada persona tiene un color para verla de un vistazo en el planning. Toca un color para cambiarlo o el cuadro de la izquierda para elegir cualquier otro.'),
      lista.length ? h('ul', { class: 'equipo-lista' }, filas) : h('p', { class: 'vacio' }, 'No hay nadie en el equipo.'),
      h('div', { class: 'equipo-alta' }, nombre, h('button', { class: 'btn primario', type: 'button', onclick: anadir }, 'Añadir persona')));
  };
  pintar();
  return caja;
}

export function render(ctx) {
  const { almacen } = ctx;
  const cfg = leerConfig();
  const google = ctx.modo === 'google';

  // --- conexión ---
  const f = formulario([
    { k: 'clientId', etiqueta: 'ID de cliente de Google (OAuth)', ancho: 4, ayuda: '1234567890-abc….apps.googleusercontent.com' },
    { k: 'spreadsheetId', etiqueta: 'ID o enlace de la hoja de cálculo', ancho: 4, ayuda: 'https://docs.google.com/spreadsheets/d/…' },
  ], cfg);
  const idDeEnlace = (v) => (v.match(/\/d\/([\w-]{20,})/) || [, v])[1].trim();
  const guardar = () => {
    const v = f.leer();
    guardarConfig({ clientId: v.clientId, spreadsheetId: idDeEnlace(v.spreadsheetId) });
    location.reload();
  };
  const crearHoja = async () => {
    const clientId = f.leer().clientId;
    if (!clientId) return toast('Primero indica el ID de cliente de Google', 'error');
    try {
      const g = await ctx.conectarGoogle(clientId);
      const id = await g.crearBaseDeDatos(`${cfg.nombre} · Base de datos`);
      guardarConfig({ clientId, spreadsheetId: id });
      modal({
        titulo: 'Hoja de cálculo creada', ancho: 560,
        contenido: [h('p', {}, 'Se ha creado en tu Drive la hoja «', h('strong', {}, `${cfg.nombre} · Base de datos`), '». Compártela (como editoras) con el resto del equipo.'),
          h('p', {}, 'Su ID es:'), h('pre', { class: 'codigo' }, id),
          h('p', {}, 'Escríbelo en ', h('code', {}, 'js/config.js'), ' para que la app lo use en todos los ordenadores.')],
        acciones: [h('button', { class: 'btn primario', type: 'button', onclick: () => location.reload() }, 'Continuar')],
      });
    } catch (e) { toast(e.message, 'error'); }
  };
  const conexion = h('section', { class: 'tarjeta' },
    h('h2', {}, 'Conexión con Google Drive'),
    h('p', { class: google ? 'estado-ok' : 'aviso' }, google
      ? ['Conectada a la hoja de cálculo ', h('a', { href: `https://docs.google.com/spreadsheets/d/${cfg.spreadsheetId}/edit`, target: '_blank', rel: 'noopener' }, almacen.adaptador.titulo || 'de Drive'), '. Todo el equipo ve los mismos datos.']
      : 'Modo local: los datos se guardan solo en este navegador y nadie más los ve. Para compartirlos, conecta la app con una hoja de cálculo de Drive (pasos en README.md).'),
    f.el,
    h('div', { class: 'acciones' },
      h('button', { class: 'btn', type: 'button', onclick: crearHoja }, 'Crear una hoja de cálculo nueva'),
      h('button', { class: 'btn primario', type: 'button', onclick: guardar }, 'Guardar y conectar')));

  // --- importar ---
  const selector = h('input', { type: 'file', accept: '.xlsx,.xls', multiple: true, hidden: true, onchange: (e) => { if (e.target.files.length) importar(ctx, [...e.target.files]); e.target.value = ''; } });
  const importacion = h('section', { class: 'tarjeta' },
    h('h2', {}, 'Importar las plantillas Excel'),
    h('p', {}, 'Carga aquí los Excel que usabais hasta ahora (Datos Estadísticos, Reservas, Auditorio y Planning). Puedes elegir los cuatro a la vez: la app reconoce cuál es cada uno y te enseña un resumen antes de guardar nada.'),
    h('ul', { class: 'lista-simple' }, Object.keys(NOMBRES).map((c) => h('li', {}, `${NOMBRES[c]}: ${fmt(almacen.lista(c).length)} registros guardados`))),
    selector, h('div', { class: 'acciones' }, h('button', { class: 'btn primario', type: 'button', onclick: () => selector.click() }, 'Elegir archivos Excel…')));

  // --- copia de seguridad ---
  const copia = () => descargar(`copia-${cfg.nombre.toLowerCase()}-${hoyISO()}.json`, JSON.stringify(Object.fromEntries(Object.keys(COLECCIONES).map((c) => [c, almacen.lista(c)])), null, 1), 'application/json');
  const restaurar = h('input', { type: 'file', accept: '.json', hidden: true, onchange: async (e) => {
    const archivo = e.target.files[0]; e.target.value = '';
    if (!archivo) return;
    let datos;
    try { datos = JSON.parse(await archivo.text()); } catch { return toast('El archivo no es una copia de seguridad válida', 'error'); }
    const cols = Object.keys(COLECCIONES).filter((c) => Array.isArray(datos[c]));
    if (!cols.length) return toast('El archivo no es una copia de seguridad válida', 'error');
    if (!await confirmar(`Se sustituirán TODOS los datos actuales por los de la copia (${cols.map((c) => `${datos[c].length} de ${c}`).join(', ')}). ¿Continuar?`, 'Restaurar')) return;
    if (await intentar(async () => { for (const c of cols) await almacen.reemplazar(c, datos[c]); }, 'Copia restaurada')) ctx.redibujar();
  } });
  const seguridad = h('section', { class: 'tarjeta' },
    h('h2', {}, 'Copia de seguridad'),
    h('p', {}, 'Descarga todos los datos en un archivo, o recupera una copia anterior.'),
    restaurar,
    h('div', { class: 'acciones' },
      h('button', { class: 'btn', type: 'button', onclick: () => restaurar.click() }, 'Restaurar una copia…'),
      h('button', { class: 'btn primario', type: 'button', onclick: copia }, 'Descargar copia')));

  return h('div', { class: 'vista estrecha' }, cabecera('Ajustes'), tarjetaEquipo(ctx), conexion, importacion, seguridad);
}
