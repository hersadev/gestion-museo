// Ajustes: conexión con Google Drive, importación de las plantillas Excel y copias de seguridad.
import { COLECCIONES, MESES, claveMes, hoyISO, partes, num, fechaValida } from '../schema.js';
import { leerConfig, guardarConfig, olvidarConfig, ERROR_CONFIG } from '../config.js';
import { detectar, IMPORTADORES } from '../excel.js';
import { h, cabecera, formulario, modal, toast, intentar, cargarXLSX, descargar, confirmar, fmt } from '../ui.js';
import { espacioLocal } from '../store.js';
import { equipo, asegurarEquipo, siguienteColor, normNombre, claveNombre, colorValido, conColor, PALETA } from '../equipo.js';

const NOMBRES = { visitantes: 'Datos estadísticos (visitantes)', reservas: 'Reservas', auditorio: 'Auditorio', planning: 'Planning' };
const mesTexto = (clave) => `${MESES[Number(clave.slice(5)) - 1].toLowerCase()} ${clave.slice(0, 4)}`;

// Al importar un mes se sustituye lo que hubiera de ese mes, salvo lo que solo existe en la app:
// los talleres y reservas con lista de inscritos, y los visitantes que apuntó un taller al pasar lista.
function seConserva(ctx, tipo) {
  if (tipo === 'reservas') {
    const conLista = new Set(ctx.almacen.lista('inscritos').map((i) => i.reservaId));
    return (r) => num(r.plazas) > 0 || conLista.has(r.id);
  }
  if (tipo === 'visitantes') return (v) => !!v.origen;
  return () => false;
}
// Para no meter dos veces lo mismo: si el Excel trae un registro igual a uno que se conserva, se descarta el del Excel.
const CLAVE_DUP = {
  reservas: (r) => [r.fecha, String(r.actividad).trim().toUpperCase()].join('|'),
  visitantes: (v) => [v.fecha, v.hora, num(v.visitantes), String(v.procedencia).trim().toUpperCase(), String(v.observaciones).trim().toUpperCase()].join('|'),
};
function combinar(ctx, l) {
  const conservar = seConserva(ctx, l.tipo);
  const actuales = ctx.almacen.lista(l.tipo);
  const resto = actuales.filter((x) => !l.meses.includes(claveMes(x.fecha)) || conservar(x));
  const clave = CLAVE_DUP[l.tipo];
  const ya = clave ? new Set(resto.filter((x) => l.meses.includes(claveMes(x.fecha))).map(clave)) : new Set();
  const nuevos = clave ? l.registros.filter((x) => !ya.has(clave(x))) : l.registros;
  return { lista: resto.concat(nuevos), conservados: resto.length - actuales.filter((x) => !l.meses.includes(claveMes(x.fecha))).length, repetidos: l.registros.length - nuevos.length };
}

async function importar(ctx, archivos) {
  let XLSX;
  try { XLSX = await cargarXLSX(); } catch (e) { return toast(e.message, 'error'); }
  const lotes = [];
  for (const archivo of archivos) {
    try {
      const wb = XLSX.read(new Uint8Array(await archivo.arrayBuffer()), { type: 'array' });
      const tipo = detectar(XLSX, wb);
      if (!tipo) { lotes.push({ archivo: archivo.name, error: 'No se reconoce como ninguna de las cuatro plantillas' }); continue; }
      const r = IMPORTADORES[tipo](XLSX, wb, partes(hoyISO()).y);
      const meses = [...new Set(r.registros.map((x) => claveMes(x.fecha)))].sort();
      const conservar = seConserva(ctx, tipo);
      const delMes = ctx.almacen.lista(tipo).filter((x) => meses.includes(claveMes(x.fecha)));
      lotes.push({ archivo: archivo.name, tipo, meses, existentes: delMes.filter((x) => !conservar(x)).length, conservados: delMes.filter(conservar).length, ...r });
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
        l.conservados ? h('p', { class: 'nota' }, `Se conservan ${fmt(l.conservados)} ${l.tipo === 'visitantes' ? 'registros apuntados por los talleres' : 'talleres y reservas con lista de inscritos'} de esos meses (si el Excel trae alguno igual, no se duplica).`) : null,
        (l.totales || []).some((t) => t.enExcel != null && t.enExcel !== t.importado) ? h('details', {}, h('summary', {}, 'Meses cuyo total no coincide con el del Excel'),
          h('ul', {}, l.totales.filter((t) => t.enExcel != null && t.enExcel !== t.importado).map((t) => h('li', {}, `${t.hoja}: las filas suman ${fmt(t.importado)} y la celda de total del Excel dice ${fmt(t.enExcel)} (algún subtotal de la hoja no abarca todas sus filas).`)))) : null,
        l.avisos.length ? h('details', {}, h('summary', {}, `${l.avisos.length} avisos al leer el archivo`), h('ul', {}, l.avisos.map((a) => h('li', {}, a)))) : null,
        l.tipo === 'reservas' ? h('p', { class: 'nota' }, 'Las listas de inscritos que hay debajo de cada tabla no se importan (cada mes tienen un formato distinto).') : null,
      ])),
    acciones: [
      h('button', { class: 'btn', type: 'button', onclick: () => m.cerrar() }, 'Cancelar'),
      validos.length ? h('button', { class: 'btn primario', type: 'button', onclick: async () => {
        m.cerrar();
        let repetidos = 0;
        const ok = await intentar(() => ctx.almacen.lote(async () => {
          // Con lo último de la hoja: lo que haya apuntado otro ordenador en otros meses se conserva.
          await ctx.almacen.refrescar([...new Set(validos.map((l) => l.tipo).concat('inscritos'))]);
          for (const l of validos) {
            const c = combinar(ctx, l);
            repetidos += c.repetidos;
            await ctx.almacen.reemplazar(l.tipo, c.lista);
          }
        }), 'Importación terminada');
        if (ok && repetidos) toast(`${fmt(repetidos)} registros del Excel ya estaban en la app y no se han duplicado`);
        if (ok) ctx.redibujar();
      } }, 'Importar') : null,
    ],
  });
}

// --- copias de seguridad ---
const MAX_COPIA = 25 * 1024 * 1024; // 25 MB: muy por encima de lo que ocupan años de datos
const MAX_TEXTO = 5000;

/**
 * Comprueba una copia antes de restaurarla. Acepta el formato actual ({ app: 'mudem', datos }) y el antiguo
 * (las colecciones en la raíz). Los registros que no valen se descartan y se cuentan, para avisar antes de seguir.
 */
export function validarCopia(json) {
  if (!json || typeof json !== 'object' || Array.isArray(json)) return { error: 'El archivo no es una copia de seguridad de la app' };
  const raiz = json.app === 'mudem' && json.datos && typeof json.datos === 'object' ? json.datos : json;
  const cols = Object.keys(COLECCIONES).filter((c) => c in raiz);
  if (!cols.length) return { error: 'El archivo no es una copia de seguridad de la app' };
  const datos = {}, descartes = [];
  for (const col of cols) {
    if (!Array.isArray(raiz[col])) return { error: `En la copia, «${col}» no es una lista de registros` };
    const def = COLECCIONES[col], ids = new Set();
    datos[col] = [];
    raiz[col].forEach((r, i) => {
      const mal = (motivo) => descartes.push(`${col} nº ${i + 1}: ${motivo}`);
      if (!r || typeof r !== 'object' || Array.isArray(r)) return mal('no es un registro');
      const id = String(r.id ?? '').trim();
      if (!id || id.length > 64) return mal('sin id');
      if (ids.has(id)) return mal('id repetido');
      if (def.campos.includes('fecha') && !fechaValida(r.fecha)) return mal(`fecha «${String(r.fecha ?? '').slice(0, 20)}» no válida`);
      for (const c of def.campos) {
        const v = r[c];
        if (v != null && typeof v === 'object') return mal(`el campo ${c} no es un valor simple`);
        if (def.numericos.includes(c) && v !== '' && v != null && !Number.isFinite(Number(v))) return mal(`${c} no es un número`);
        if (typeof v === 'string' && v.length > MAX_TEXTO) return mal(`${c} demasiado largo`);
      }
      ids.add(id);
      datos[col].push({ ...r, id });
    });
  }
  return { datos, cols, descartes };
}

// --- equipo: nombres y colores del planning ---
function tarjetaEquipo(ctx) {
  const { almacen } = ctx;
  const caja = h('section', { class: 'tarjeta' });
  const pintar = () => {
    const lista = equipo(ctx);
    const cambiarColor = (p, color) => !colorValido(color) ? toast('Ese color no es válido', 'error') : intentar(async () => {
      await asegurarEquipo(ctx);
      const reg = almacen.lista('equipo').find((x) => x.nombre === p.nombre);
      if (reg) await almacen.actualizar('equipo', reg.id, { color });
    }, `Color de ${p.nombre} guardado`).then(pintar);
    const quitar = async (p) => {
      if (lista.length <= 1) return toast('Tiene que quedar al menos una persona en el equipo', 'error');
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
        conColor(h('span', { class: `persona${p.color ? '' : ' sin-color'}` }, p.nombre), p.color),
        h('span', { class: 'equipo-muestras' }, PALETA.map((c) => conColor(h('button', { type: 'button', class: `muestra${c.toLowerCase() === String(p.color).toLowerCase() ? ' elegida' : ''}`, 'aria-label': `Poner el color ${c} a ${p.nombre}`, onclick: () => cambiarColor(p, c) }), c))),
        h('button', { class: 'btn pequeno peligro', type: 'button', disabled: lista.length <= 1, title: lista.length <= 1 ? 'Tiene que quedar al menos una persona' : null, onclick: () => quitar(p) }, 'Quitar'));
    });
    const nombre = h('input', { type: 'text', placeholder: 'Nombre', 'aria-label': 'Nombre de la persona', autocomplete: 'off' });
    let anadiendo = false; // Intro + clic, o dos Intros seguidos, no deben dar de alta dos veces
    const anadir = async () => {
      if (anadiendo) return;
      const n = normNombre(nombre.value);
      if (!n) return nombre.focus();
      const igual = equipo(ctx).find((p) => claveNombre(p.nombre) === claveNombre(n));
      if (igual) return toast(`${igual.nombre} ya está en el equipo`, 'error');
      const color = siguienteColor(ctx);
      anadiendo = true;
      try {
        if (await intentar(async () => { await asegurarEquipo(ctx); await almacen.crear('equipo', { nombre: n, color }); }, `${n} añadido al equipo`)) { pintar(); caja.querySelector('.equipo-alta input')?.focus(); }
      } finally { anadiendo = false; }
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
    if (!guardarConfig({ clientId: v.clientId, spreadsheetId: idDeEnlace(v.spreadsheetId) })) return toast(ERROR_CONFIG, 'error');
    location.reload();
  };
  const crearHoja = async () => {
    const clientId = f.leer().clientId;
    if (!clientId) return toast('Primero indica el ID de cliente de Google', 'error');
    try {
      const g = await ctx.conectarGoogle(clientId);
      const id = await g.crearBaseDeDatos(`${cfg.nombre} · Base de datos`);
      const guardada = guardarConfig({ clientId, spreadsheetId: id });
      modal({
        titulo: 'Hoja de cálculo creada', ancho: 560,
        contenido: [h('p', {}, 'Se ha creado en tu Drive la hoja «', h('strong', {}, `${cfg.nombre} · Base de datos`), '». Compártela (como editoras) con el resto del equipo.'),
          h('p', {}, 'Su ID es:'), h('pre', { class: 'codigo' }, id),
          h('p', {}, 'Escríbelo en ', h('code', {}, 'js/config.js'), ' para que la app lo use en todos los ordenadores.'),
          guardada ? null : h('p', { class: 'error' }, ERROR_CONFIG, ' Copia el ID antes de cerrar esta ventana.')],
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
  const copia = () => descargar(`copia-${cfg.nombre.toLowerCase()}-${hoyISO()}.json`,
    JSON.stringify({ app: 'mudem', version: 1, creada: new Date().toISOString(), datos: Object.fromEntries(Object.keys(COLECCIONES).map((c) => [c, almacen.lista(c)])) }, null, 1), 'application/json');
  const restaurar = h('input', { type: 'file', accept: '.json', hidden: true, onchange: async (e) => {
    const archivo = e.target.files[0]; e.target.value = '';
    if (!archivo) return;
    if (archivo.size > MAX_COPIA) return toast('El archivo es demasiado grande para ser una copia de la app', 'error');
    let json;
    try { json = JSON.parse(await archivo.text()); } catch { return toast('El archivo no es una copia de seguridad válida (no se puede leer)', 'error'); }
    const v = validarCopia(json);
    if (v.error) return toast(v.error, 'error');
    const { datos, cols, descartes } = v;
    const faltan = Object.keys(COLECCIONES).filter((c) => !cols.includes(c));
    const m = modal({
      titulo: 'Restaurar copia de seguridad', ancho: 600,
      contenido: [
        h('p', {}, 'Se sustituirán los datos actuales por los de la copia:'),
        h('ul', { class: 'lista-simple' }, cols.map((c) => h('li', {}, `${c}: ${fmt(datos[c].length)} registros (ahora hay ${fmt(almacen.lista(c).length)})`))),
        faltan.length ? h('p', { class: 'nota' }, `La copia no trae ${faltan.join(', ')}: eso se queda como está.`) : null,
        descartes.length ? h('details', { class: 'aviso' }, h('summary', {}, `${fmt(descartes.length)} registros de la copia no son válidos y no se restaurarán`),
          h('ul', {}, descartes.slice(0, 50).map((d) => h('li', {}, d)), descartes.length > 50 ? h('li', {}, `… y ${fmt(descartes.length - 50)} más`) : null)) : null,
        h('p', { class: 'aviso' }, 'Descarga antes una copia de lo que hay ahora si puedes necesitarlo.')],
      acciones: [
        h('button', { class: 'btn', type: 'button', onclick: () => m.cerrar() }, 'Cancelar'),
        h('button', { class: 'btn peligro', type: 'button', onclick: async () => {
          m.cerrar();
          if (await intentar(() => almacen.lote(async () => { await almacen.refrescar(cols); for (const c of cols) await almacen.reemplazar(c, datos[c]); }), 'Copia restaurada')) ctx.redibujar();
        } }, 'Restaurar')],
    });
  } });
  const seguridad = h('section', { class: 'tarjeta' },
    h('h2', {}, 'Copia de seguridad'),
    h('p', {}, 'Descarga todos los datos en un archivo, o recupera una copia anterior.'),
    restaurar,
    h('div', { class: 'acciones' },
      h('button', { class: 'btn', type: 'button', onclick: () => restaurar.click() }, 'Restaurar una copia…'),
      h('button', { class: 'btn primario', type: 'button', onclick: copia }, 'Descargar copia')));

  // --- este navegador: cerrar sesión, espacio usado y borrar lo guardado aquí ---
  const espacio = h('p', { class: 'nota' });
  if (!google) espacioLocal().then((e) => {
    if (!e || !e.total) return;
    const mb = (b) => (b / 1048576).toLocaleString('es-ES', { maximumFractionDigits: 1 });
    espacio.textContent = `Los datos ocupan ${mb(e.usado)} MB de los ${mb(e.total)} MB disponibles en este navegador.`;
    if (e.usado / e.total > 0.8) espacio.className = 'aviso';
  });
  const totalLocal = Object.keys(COLECCIONES).reduce((s, c) => s + almacen.lista(c).length, 0);
  const olvidar = async () => {
    const texto = google
      ? 'Se cerrará la sesión de Google y se borrará la configuración guardada en este navegador. Los datos de la hoja de Drive no se tocan.'
      : `Se borrarán los ${fmt(totalLocal)} registros guardados en este navegador y la configuración. No se pueden recuperar si no tienes una copia de seguridad.`;
    if (!await confirmar(`${texto} ¿Seguir?`, 'Borrar')) return;
    try { await ctx.olvidarNavegador(); } catch (e) { toast(`No se ha podido borrar: ${e.message}`, 'error'); }
  };
  const navegador = h('section', { class: 'tarjeta' },
    h('h2', {}, 'Este navegador'),
    h('p', {}, google
      ? 'Si usas un ordenador compartido, cierra la sesión al terminar: así nadie más puede abrir los datos desde aquí.'
      : 'En modo local los datos solo están en este navegador. Descarga copias de seguridad de vez en cuando.'),
    google ? null : espacio,
    h('div', { class: 'acciones' },
      h('button', { class: 'btn peligro', type: 'button', onclick: olvidar }, google ? 'Olvidar este navegador' : 'Borrar los datos de este navegador'),
      google ? h('button', { class: 'btn primario', type: 'button', onclick: () => ctx.cerrarSesion() }, 'Cerrar sesión de Google') : null));

  return h('div', { class: 'vista estrecha' }, cabecera('Ajustes'), tarjetaEquipo(ctx), conexion, importacion, seguridad, navegador);
}
