// Registro diario de visitantes (sustituye a la hoja «Datos Estadísticos»).
import { CODIGOS, ESPACIOS_INFO, MESES, hoyISO, sumarDias, fechaLarga, fechaCorta, turnoDeHora, turnoDe, pad, num, partes, varios, claveMes } from '../schema.js';
import { espaciosDelMes, extrasDelMes, nombreDeCodigo, sinEspacioPorObservaciones, anadirEspacio, quitarEspacio, visitasCon } from '../espacios.js';
import { pct } from '../stats.js';
import { SUGERENCIAS, tipoSugerido } from '../geo.js';
import { analizarPegado } from '../pegar.js';
import { h, formulario, tabla, cabecera, vacio, modal, confirmar, intentar, fmt, toast } from '../ui.js';

const OBS = ['MUS', 'INFO MUS', 'INFO MOLINA', 'INFO AUDITORIO'];
const ahora = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
// En los botones se ve el código que ya usáis (P, TLF…) y, al lado, lo que significa.
// Estos se ven solo por su nombre: su código no le dice nada a quien lo lee.
const SOLO_NOMBRE = new Set(ESPACIOS_INFO);
const BASE_ESPACIO = new Set(CODIGOS.espacio.map(([c]) => c));
// Los espacios extra del mes se ven por su nombre.
const opciones = (campo, lista = CODIGOS[campo]) => lista.map(([c, t]) => [c, c === t ? c : SOLO_NOMBRE.has(c) || !BASE_ESPACIO.has(c) && campo === 'espacio' ? t : `${c} · ${t}`, t]);
const nombreEspacio = (c, espacios) => (BASE_ESPACIO.has(c) && !SOLO_NOMBRE.has(c) ? c : nombreDeCodigo(c, espacios));

// En una entrada nueva no se piden hora ni turno: se ponen solos al guardar (solo se ven al editar).
function campos(v = {}, { nuevo, espacios = CODIGOS.espacio } = {}) {
  return [
    // Mismo orden que las columnas de la ficha de Datos Estadísticos, de izquierda a derecha en una rejilla de 4 columnas.
    nuevo ? null : { k: 'turno', etiqueta: 'Turno', tipo: 'botones', opciones: [['M', 'Mañana'], ['T', 'Tarde']], ancho: 1, inicial: turnoDeHora(v.hora || ahora()) },
    nuevo ? null : { k: 'hora', etiqueta: 'Hora', tipo: 'time', ancho: 1, inicial: ahora(), obligatorio: true },
    { k: 'contacto', etiqueta: 'Vía de contacto', tipo: 'botones', opciones: opciones('contacto'), ancho: 2, inicial: 'P', obligatorio: true },
    { k: 'visitantes', etiqueta: 'Nº visitantes', tipo: 'number', min: 1, max: 999, paso: 1, entero: true, ancho: nuevo ? 2 : 1, obligatorio: true },
    { k: 'edad', etiqueta: 'Edad', tipo: 'botones', opciones: opciones('edad'), ancho: nuevo ? 4 : 3, obligatorio: true },
    { k: 'procedencia', etiqueta: 'Procedencia', lista: SUGERENCIAS, ancho: 2, inicial: 'MOLINA', obligatorio: true },
    { k: 'tipo', etiqueta: 'Tipo de visitante', tipo: 'botones', opciones: opciones('tipo'), ancho: 2, inicial: 'R', obligatorio: true },
    { k: 'categoria', etiqueta: 'Servicio', tipo: 'botones', opciones: opciones('categoria'), ancho: 2, obligatorio: true },
    { k: 'conocido', etiqueta: '¿Cómo ha conocido el centro?', tipo: 'botones', opciones: opciones('conocido'), ancho: 2, obligatorio: true },
    { k: 'espacio', etiqueta: 'Espacio (puede ser más de uno)', tipo: 'casillas', opciones: opciones('espacio', espacios), ancho: 4, inicial: 'MUS', obligatorio: true },
    { k: 'observaciones', etiqueta: 'Observaciones', lista: OBS, ancho: 4 },
  ].filter(Boolean);
}

// Formulario con sus automatismos: el turno sigue a la hora y el tipo de visitante a la procedencia.
function formVisitante(valores, opciones) {
  const f = formulario(campos(valores, opciones), valores);
  f.el.classList.add('form-ancha');
  f.control('hora')?.addEventListener('change', () => { const v = f.control('hora').value; if (v) f.poner('turno', turnoDeHora(v)); });
  const proc = f.control('procedencia');
  proc.addEventListener('change', () => { proc.value = proc.value.toUpperCase(); const t = tipoSugerido(proc.value); if (t) f.poner('tipo', t); });
  proc.addEventListener('focus', () => proc.select());
  return f;
}

const limpiar = (v) => ({ ...v, procedencia: v.procedencia.toUpperCase() });

const dato = (etiqueta, valor, detalle, clase = '', extra = null) => h('div', { class: `dato ${clase}` }, h('span', { class: 'dato-etiqueta' }, etiqueta), h('span', { class: 'dato-valor' }, valor), detalle ? h('span', { class: 'dato-detalle' }, detalle) : null, extra);

// Auditorio y Taller no llevan el reparto por turnos: tienen su propia hora. El total del día sí lo lleva, con todos.
const SIN_TURNOS = new Set(['AUD', 'TAL']);
const NS = 'http://www.w3.org/2000/svg';
const iconoReloj = () => {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('aria-hidden', 'true');
  const circulo = document.createElementNS(NS, 'circle');
  for (const [k, v] of [['cx', 8], ['cy', 8], ['r', 6.25]]) circulo.setAttribute(k, v);
  const agujas = document.createElementNS(NS, 'path');
  agujas.setAttribute('d', 'M8 4.5V8l2.5 1.5');
  svg.append(circulo, agujas);
  return svg;
};
// Icono de la casilla: al pasar el ratón (o al tocarlo en el móvil) dice cuántos fueron por la mañana y cuántos por la tarde.
function porTurnos(nombre, { M, T }) {
  const total = M + T;
  const fila = (t, n) => [h('span', {}, t), h('span', { class: 'num' }, fmt(n)), h('span', { class: 'turnos-pct' }, pct(n, total, 0))];
  return h('span', { class: 'turnos no-imprimir' },
    h('button', { class: 'turnos-icono', type: 'button', 'aria-label': `${nombre}: ${fmt(M)} por la mañana y ${fmt(T)} por la tarde`,
      // Safari no da el foco a un botón al tocarlo: sin esto, en el iPhone no se abriría.
      onclick: (e) => e.currentTarget.focus() }, iconoReloj()),
    h('span', { class: 'turnos-caja', 'aria-hidden': 'true' },
      h('span', { class: 'turnos-titulo' }, 'Por turnos'), fila('Mañana', M), fila('Tarde', T)));
}

// Visitantes del día por espacio (los de siempre y los extra del mes). Quien va a varios cuenta en cada uno, así
// que la suma puede pasar del total.
function desglose(delDia, total, espacios) {
  const reparto = (lista) => lista.reduce((s, r) => { s[turnoDe(r)] += num(r.visitantes); return s; }, { M: 0, T: 0 });
  const turnos = (codigo) => reparto(delDia.filter((r) => varios(r.espacio).includes(codigo)));
  const sinEspacio = delDia.filter((r) => !varios(r.espacio).length).reduce((s, r) => s + num(r.visitantes), 0);
  const repartidos = delDia.some((r) => varios(r.espacio).length > 1);
  return h('section', { class: 'desglose', 'aria-label': 'Visitantes del día por espacio' },
    h('div', { class: 'datos espacios' },
      dato('Total del día', fmt(total), `${fmt(delDia.length)} ${delDia.length === 1 ? 'registro' : 'registros'}`, 'total', total ? porTurnos('Total del día', reparto(delDia)) : null),
      espacios.map(([codigo, nombre]) => {
        const t = turnos(codigo), v = t.M + t.T;
        return dato(nombre, fmt(v), total ? pct(v, total, 0) : null, BASE_ESPACIO.has(codigo) ? '' : 'extra', v && !SIN_TURNOS.has(codigo) ? porTurnos(nombre, t) : null);
      }),
      sinEspacio ? dato('Sin espacio', fmt(sinEspacio), 'registros antiguos o importados') : null),
    repartidos ? h('p', { class: 'nota' }, 'Quien ha ido a varios espacios cuenta en cada uno, por eso la suma de los espacios puede pasar del total.') : null);
}

// Pegar con ⌘V / Ctrl+V en la pantalla de Visitantes (sin estar escribiendo en un campo) abre «Pegar del Excel» con lo
// copiado. abrirPegar y pantalla son los de la última vez que se pintó la pantalla.
let abrirPegar = null, pantalla = null;

// Botones flotantes: cuando, al bajar, los de la cabecera dejan de verse, «Pegar del Excel» y «+ Nueva entrada» salen
// abajo, siempre a mano. Se recuerda si estaban a la vista para que al redibujar (cada guardado, cada relectura) no
// vuelvan a aparecer con su animación.
let observador = null, flotanVisibles = false;
function flotantes(boton, ...botones) {
  const caja = h('div', { class: `flotantes no-imprimir${flotanVisibles ? ' visible' : ''}`, role: 'group', 'aria-label': 'Registrar visitantes' }, botones);
  observador?.disconnect();
  // La barra de arriba es fija: un botón tapado por ella tampoco se ve.
  const barra = document.querySelector('.superior')?.offsetHeight || 0;
  observador = new IntersectionObserver(([e]) => { if (!boton.isConnected) return; flotanVisibles = !e.isIntersecting; caja.classList.toggle('visible', flotanVisibles); }, { rootMargin: `-${barra}px 0px 0px 0px` });
  observador.observe(boton);
  return caja;
}
document.addEventListener('paste', (e) => {
  if (!pantalla?.isConnected || document.querySelector('dialog[open]') || e.target?.closest?.('input, textarea, select, [contenteditable]')) return;
  const texto = e.clipboardData?.getData('text/plain') || '';
  if (!texto.includes('\t')) return; // una sola celda o algo que no es una tabla
  e.preventDefault();
  abrirPegar(texto);
});

export function render(ctx) {
  const { almacen, estado } = ctx;
  // Sin día elegido se trabaja en «hoy» (también si la pestaña sigue abierta al cambiar de día).
  const dia = estado.dia || hoyISO();
  const delDia = almacen.lista('visitantes').filter((r) => r.fecha === dia).sort((a, b) => String(a.hora).localeCompare(String(b.hora)));
  const total = delDia.reduce((s, r) => s + num(r.visitantes), 0);
  const irA = (f) => { if (!f) return; estado.dia = f === hoyISO() ? null : f; const p = partes(f); estado.anio = p.y; estado.mes = p.m; ctx.redibujar(); };
  const mes = claveMes(dia), nombreMes = `${MESES[partes(dia).m - 1].toLowerCase()} de ${partes(dia).y}`;
  const espacios = espaciosDelMes(almacen.lista('espaciosMes'), mes);
  const espaciosDe = (fecha) => espaciosDelMes(almacen.lista('espaciosMes'), claveMes(fecha));

  // --- nueva entrada: la hora y el turno son los del momento de guardar ---
  // Si se apunta en otro día (una entrada olvidada), la hora del momento no vale: se pide hora y turno.
  const nueva = () => {
    const esHoy = dia === hoyISO();
    const f = formVisitante(esHoy ? {} : { hora: '' }, { nuevo: esHoy, espacios });
    const error = h('p', { class: 'error', role: 'alert' });
    const momento = h('p', { class: esHoy ? 'nota' : 'aviso' });
    const pintarMomento = () => { const t = ahora(); momento.textContent = `Hora ${t} · turno de ${turnoDeHora(t) === 'M' ? 'mañana' : 'tarde'} (se ponen solos al registrar)`; };
    let reloj = null;
    if (esHoy) { pintarMomento(); reloj = setInterval(pintarMomento, 15000); }
    else momento.textContent = `Vas a registrar una visita del ${fechaLarga(dia).toLowerCase()}, no de hoy: pon la hora a la que vino.`;
    const guardar = () => {
      const v = limpiar(f.leer());
      error.textContent = f.validar();
      if (error.textContent) return;
      const hora = esHoy ? ahora() : v.hora;
      const turno = esHoy ? turnoDeHora(hora) : v.turno;
      m.cerrar();
      intentar(() => almacen.crear('visitantes', { ...v, hora, turno, fecha: dia }), `Registrado: ${v.visitantes} ${v.visitantes === 1 ? 'visitante' : 'visitantes'} a las ${hora}`);
    };
    const m = modal({
      titulo: `Nueva entrada · ${fechaLarga(dia)}`, ancho: 1040,
      contenido: [momento, f.el, error],
      acciones: [
        h('button', { class: 'btn', type: 'button', onclick: () => m.cerrar() }, 'Cancelar'),
        h('button', { class: 'btn primario', type: 'button', onclick: guardar }, 'Registrar'),
      ],
    });
    m.el.addEventListener('close', () => { if (reloj) clearInterval(reloj); });
  };

  // --- pegar filas copiadas del Excel de Datos Estadísticos ---
  // Las filas nuevas se registran; las que ya están, no se repiten, y las que solo cambian en el nº de visitantes o en
  // el espacio (corregidas en el Excel) corrigen la que hay. Lo que pone en Observaciones en el Excel es el espacio:
  // si es uno que ese mes no existe, se crea como espacio extra del mes.
  const pegar = (textoInicial = '') => {
    const area = h('textarea', { class: 'texto-largo pegar-area', rows: 5, 'aria-label': 'Filas copiadas del Excel', spellcheck: 'false',
      placeholder: 'Pega aquí las filas copiadas del Excel (⌘V o Ctrl+V)' }, textoInicial);
    // A qué espacio van las filas nuevas que en el Excel no tienen nada en Observaciones: solo se pregunta si hay alguna.
    const fEsp = formulario([{ k: 'espacio', etiqueta: 'Espacio', tipo: 'casillas', opciones: opciones('espacio', espacios), ancho: 4, inicial: 'MUS' }]);
    fEsp.el.classList.add('form-ancha');
    const etiquetaEsp = fEsp.el.querySelector('.etiqueta');
    const resultado = h('div', { class: 'pegar-resultado' });
    const analizar = (texto, espacioDefecto) => analizarPegado(texto, { dia, existentes: almacen.lista('visitantes'), espaciosMes: almacen.lista('espaciosMes'), espacioDefecto });
    const plural = (n, uno, varios) => `${fmt(n)} ${n === 1 ? uno : varios}`;
    const registrar = () => {
      const texto = area.value, espacioDefecto = fEsp.leer().espacio;
      m.cerrar();
      intentar(async () => {
        // Por si el otro ordenador acaba de apuntar o cambiar algo de esto: se compara con lo último.
        await almacen.refrescar(['visitantes', 'espaciosMes']).catch(() => {});
        let r = analizar(texto, espacioDefecto);
        if (!r.registrar.length && !r.actualizar.length) return toast('No ha cambiado nada: esas filas ya estaban registradas');
        // Primero los espacios nuevos (como al añadirlos en «Espacios extra»); luego, ya con ellos, las visitas.
        const creados = r.espaciosNuevos;
        for (const e of creados) await anadirEspacio(almacen, e.mes, e.nombre);
        if (creados.length) r = analizar(texto, espacioDefecto);
        const repetidas = r.filas.filter((f) => f.repetida).length;
        await almacen.lote(async () => {
          if (r.registrar.length) await almacen.crearVarios('visitantes', r.registrar);
          if (r.actualizar.length) await almacen.actualizarVarios('visitantes', r.actualizar);
        });
        toast([r.registrar.length ? `Registradas ${plural(r.registrar.length, 'fila', 'filas')}` : '',
          r.actualizar.length ? `${plural(r.actualizar.length, 'corregida', 'corregidas')}` : '',
          creados.length ? `${plural(creados.length, 'espacio nuevo', 'espacios nuevos')}: ${creados.map((e) => e.nombre).join(', ')}` : '',
          repetidas ? `${fmt(repetidas)} ya estaban` : ''].filter(Boolean).join(' · '));
        // Si todo es de otro día, se va a ese día para verlo.
        const fechas = [...new Set(r.filas.filter((f) => !f.error && !f.repetida).map((f) => f.reg.fecha))];
        if (fechas.length === 1 && fechas[0] !== dia) irA(fechas[0]);
      });
    };
    const boton = h('button', { class: 'btn primario', type: 'button', onclick: registrar }, 'Registrar');
    const pintar = () => {
      const r = analizar(area.value, fEsp.leer().espacio);
      const n = r.registrar.length, c = r.actualizar.length;
      const repetidas = r.filas.filter((f) => f.repetida).length, conError = r.filas.filter((f) => f.error).length;
      const conAviso = r.filas.filter((f) => !f.error && !f.repetida && !f.actualiza && f.avisos.length).length;
      const fechas = [...new Set(r.filas.filter((f) => !f.error && !f.repetida).map((f) => f.reg.fecha))].sort();
      fEsp.el.style.display = r.sinEspacio ? '' : 'none';
      etiquetaEsp.textContent = r.sinEspacio === 1 ? '1 fila nueva no tiene nada en Observaciones y no dice a qué espacio fue: ¿a cuál la apunto?'
        : `${fmt(r.sinEspacio)} filas nuevas no tienen nada en Observaciones y no dicen a qué espacio fueron: ¿a cuál las apunto?`;
      const nombreDe = (c, fecha) => r.espaciosNuevos.find((e) => e.codigo === c && e.mes === claveMes(fecha))?.nombre ?? nombreEspacio(c, espaciosDe(fecha));
      const espaciosTexto = (lista, fecha) => varios(lista).map((x) => nombreDe(x, fecha)).join(' · ') || 'ninguno';
      const variosMeses = new Set(r.espaciosNuevos.map((e) => e.mes)).size > 1;
      boton.disabled = !n && !c;
      boton.textContent = n && c ? `Registrar ${fmt(n)} y corregir ${fmt(c)}` : n ? `Registrar ${plural(n, 'fila', 'filas')}` : c ? `Corregir ${plural(c, 'fila', 'filas')}` : 'Registrar';
      resultado.replaceChildren(...[
        r.error ? h('p', { class: 'error', role: 'alert' }, r.error) : null,
        !r.error && area.value.trim() && !r.filas.length ? h('p', { class: 'aviso' }, 'No hay ninguna fila con visitantes en lo pegado.') : null,
        r.filas.length ? h('p', { class: 'pegar-resumen' },
          h('strong', {}, n || c ? [n ? plural(n, 'fila nueva', 'filas nuevas') : '', c ? plural(c, 'fila corregida', 'filas corregidas') : ''].filter(Boolean).join(' · ') : 'Nada nuevo que registrar'),
          fechas.length === 1 ? ` · ${fechaLarga(fechas[0]).toLowerCase()}` : fechas.length ? ` · ${fmt(fechas.length)} días, del ${fechaCorta(fechas[0])} al ${fechaCorta(fechas.at(-1))}` : '',
          c ? h('span', { class: 'etq ok' }, `${plural(c, 'ya registrada', 'ya registradas')} con cambios: se corrigen`) : null,
          r.espaciosNuevos.length ? h('span', { class: 'etq ok' }, `${r.espaciosNuevos.length === 1 ? 'Se crea el espacio' : 'Se crean los espacios'} `,
            r.espaciosNuevos.map((e) => `${e.nombre}${variosMeses ? ` (${MESES[partes(`${e.mes}-01`).m - 1].toLowerCase()})` : ''}`).join(', ')) : null,
          repetidas ? h('span', { class: 'etq' }, `${fmt(repetidas)} ya registradas: no se repiten`) : null,
          conError ? h('span', { class: 'etq error' }, `${fmt(conError)} sin nº de visitantes: no se registran`) : null,
          conAviso ? h('span', { class: 'etq aviso' }, `${fmt(conAviso)} con avisos: revísalas`) : null) : null,
        r.filas.length ? tabla([
          { t: 'Fecha', v: (f) => fechaCorta(f.reg.fecha).slice(0, 5) },
          { t: 'M/T', v: (f) => f.reg.turno },
          { t: 'Hora', v: (f) => f.reg.hora },
          { t: 'Cont.', v: (f) => f.reg.contacto },
          { t: 'Nº', v: (f) => ('visitantes' in (f.actualiza?.cambios || {}) ? h('span', { class: 'cambio' }, `${fmt(f.actualiza.antes.visitantes)} → ${fmt(f.reg.visitantes)}`) : f.reg.visitantes ? fmt(f.reg.visitantes) : ''), clase: 'num' },
          { t: 'Edad', v: (f) => f.reg.edad },
          { t: 'Procedencia', v: (f) => f.reg.procedencia, clase: 'largo' },
          { t: 'Tipo', v: (f) => f.reg.tipo },
          { t: 'Serv.', v: (f) => f.reg.categoria },
          { t: 'Conoc.', v: (f) => f.reg.conocido },
          { t: 'Espacio', v: (f) => ('espacio' in (f.actualiza?.cambios || {}) ? h('span', { class: 'cambio' }, `${espaciosTexto(f.actualiza.antes.espacio, f.reg.fecha)} → ${espaciosTexto(f.reg.espacio, f.reg.fecha)}`)
            : varios(f.reg.espacio).map((x) => nombreDe(x, f.reg.fecha)).join(' · ')) },
          { t: 'Revisar', v: (f) => (f.error ? `${f.error}: no se registra`
            : f.repetida ? 'Ya está registrada: no se repite'
              : f.actualiza ? `Ya está registrada: se corrige ${[
                'visitantes' in f.actualiza.cambios ? `el nº (tenía ${fmt(f.actualiza.antes.visitantes)})` : '',
                'espacio' in f.actualiza.cambios ? `el espacio (tenía ${espaciosTexto(f.actualiza.antes.espacio, f.reg.fecha)})` : ''].filter(Boolean).join(' y ')}`
                : f.avisos.join(' · ')), clase: 'largo estado' },
        ], r.filas, { claseFila: (f) => (f.error ? 'fila-error' : f.repetida ? 'fila-repetida' : f.actualiza ? 'fila-actualiza' : f.avisos.length ? 'fila-aviso' : null) }) : null,
      ].filter(Boolean));
    };
    area.addEventListener('input', pintar);
    fEsp.el.addEventListener('change', pintar);
    const m = modal({
      titulo: 'Pegar filas del Excel', ancho: 1200,
      contenido: [
        h('p', { class: 'nota' }, 'En el Excel de Datos Estadísticos, selecciona las filas (con el día y la fecha o desde cualquier otra columna), cópialas y pégalas aquí. ',
          `Los «Total día» se saltan solos y las filas sin fecha van al ${fechaLarga(dia).toLowerCase()}. Lo que pone en Observaciones es el espacio; si no existe ese mes, se crea. `,
          'Si una fila ya está registrada y en el Excel solo ha cambiado el nº de visitantes o el espacio, se corrige en la que hay.'),
        area, fEsp.el, resultado],
      acciones: [h('button', { class: 'btn', type: 'button', onclick: () => m.cerrar() }, 'Cancelar'), boton],
    });
    pintar();
    if (!textoInicial) area.focus();
  };
  abrirPegar = pegar;

  // --- lista del día ---
  const editar = (r) => {
    const fe = formVisitante(r, { espacios: espaciosDe(r.fecha) });
    const fecha = h('input', { type: 'date', value: r.fecha, id: 'ed-fecha' });
    const err = h('p', { class: 'error', role: 'alert' });
    const m = modal({
      titulo: 'Editar registro', ancho: 1040,
      contenido: [r.origen ? h('p', { class: 'aviso' }, 'Este registro lo creó un taller al pasar lista. Si cambias la asistencia o los datos del taller en Talleres, se vuelve a escribir.') : null,
        h('div', { class: 'form form-ancha' }, h('div', { class: 'campo ancho-1' }, h('label', { class: 'etiqueta', for: 'ed-fecha' }, 'Fecha'), fecha)), fe.el, err],
      acciones: [
        h('button', { class: 'btn peligro izquierda', type: 'button', onclick: async () => { if (await confirmar('¿Eliminar este registro de visitantes?')) { m.cerrar(); intentar(() => almacen.borrar('visitantes', r.id), 'Registro eliminado'); } } }, 'Eliminar'),
        h('button', { class: 'btn', type: 'button', onclick: () => m.cerrar() }, 'Cancelar'),
        h('button', { class: 'btn primario', type: 'button', onclick: () => {
          err.textContent = fe.validar() || (!fecha.value ? 'Falta: Fecha' : '');
          if (err.textContent) return;
          m.cerrar(); intentar(() => almacen.actualizar('visitantes', r.id, { ...limpiar(fe.leer()), fecha: fecha.value }), 'Cambios guardados');
        } }, 'Guardar'),
      ],
    });
  };
  const lista = h('section', { class: 'tarjeta' },
    h('h2', {}, `Registros del día`, h('span', { class: 'contador' }, `${fmt(total)} visitantes`)),
    delDia.length ? tabla([
      { t: 'M/T', v: (r) => r.turno },
      { t: 'Hora', v: (r) => r.hora },
      { t: 'Cont.', v: (r) => r.contacto },
      { t: 'Nº', v: (r) => fmt(r.visitantes), clase: 'num' },
      { t: 'Edad', v: (r) => r.edad },
      { t: 'Procedencia', v: (r) => r.procedencia, clase: 'largo' },
      { t: 'Tipo', v: (r) => r.tipo },
      { t: 'Serv.', v: (r) => r.categoria },
      { t: 'Conoc.', v: (r) => r.conocido },
      { t: 'Espacio', v: (r) => varios(r.espacio).map((c) => nombreEspacio(c, espacios)).join(' · ') },
      { t: 'Observaciones', v: (r) => r.observaciones, clase: 'largo' },
    ], delDia, { alPulsar: editar }) : vacio('Todavía no hay registros este día.'));

  const botonPegar = () => h('button', { class: 'btn', type: 'button', title: 'Registra varias visitas a la vez a partir de filas copiadas del Excel', onclick: () => pegar() }, 'Pegar del Excel');
  const botonNueva = h('button', { class: 'btn primario', type: 'button', onclick: nueva }, '+ Nueva entrada');
  pantalla = h('div', { class: 'vista' },
    cabecera('Visitantes',
      h('div', { class: 'selector-mes' },
        h('button', { class: 'icono', type: 'button', 'aria-label': 'Día anterior', onclick: () => irA(sumarDias(dia, -1)) }, '‹'),
        h('input', { type: 'date', value: dia, 'aria-label': 'Día', onchange: (e) => irA(e.target.value) }),
        h('button', { class: 'icono', type: 'button', 'aria-label': 'Día siguiente', onclick: () => irA(sumarDias(dia, 1)) }, '›')),
      dia !== hoyISO() ? h('button', { class: 'btn', type: 'button', onclick: () => irA(hoyISO()) }, 'Hoy') : null,
      h('button', { class: 'btn', type: 'button', onclick: () => { const p = partes(dia); estado.anio = p.y; estado.mes = p.m; ctx.ir('estadisticas'); } }, 'Estadísticas del mes'),
      botonPegar(),
      botonNueva),
    h('p', { class: 'subtitulo' }, fechaLarga(dia)),
    desglose(delDia, total, espacios),
    lista,
    tarjetaEspaciosMes(ctx, mes, nombreMes),
    flotantes(botonNueva, botonPegar(), h('button', { class: 'btn primario', type: 'button', onclick: nueva }, '+ Nueva entrada')));
  return pantalla;
}

// Espacios extra del mes: se añaden y se quitan aquí. Debajo, lo que pone en observaciones en las visitas del mes que
// no tienen espacio (p. ej. las importadas del Excel), para convertirlo en espacio con un botón.
function tarjetaEspaciosMes(ctx, mes, nombreMes) {
  const { almacen } = ctx;
  const extras = extrasDelMes(almacen.lista('espaciosMes'), mes);
  const sugeridos = sinEspacioPorObservaciones(almacen.lista('visitantes'), mes).slice(0, 12);
  const nombre = h('input', { 'aria-label': 'Nombre del espacio', placeholder: 'Escape box, cuentacuentos…', maxlength: 40 });
  const anadir = (texto) => intentar(() => anadirEspacio(almacen, mes, texto), `«${texto.trim()}» añadido a ${nombreMes}`);
  const quitar = async (e) => {
    const n = visitasCon(almacen.lista('visitantes'), mes, e.codigo).length;
    if (!await confirmar(`¿Quitar «${e.nombre}» de los espacios de ${nombreMes}?${n ? ` Se desmarcará en las ${fmt(n)} visitas que lo tienen.` : ''}`, 'Quitar')) return;
    intentar(() => quitarEspacio(almacen, mes, e.codigo), `«${e.nombre}» quitado`);
  };
  return h('section', { class: 'tarjeta estrecha espacios-mes' },
    h('h2', {}, `Espacios extra de ${nombreMes}`),
    h('p', { class: 'nota' }, 'Solo para este mes: salen como opción al registrar visitas de este mes y en sus estadísticas. Si un mes no tiene, no sale nada.'),
    extras.length ? h('ul', { class: 'lista-etiquetas' }, extras.map((e) => h('li', { class: 'etq' }, e.nombre,
      h('button', { class: 'icono', type: 'button', 'aria-label': `Quitar ${e.nombre}`, onclick: () => quitar(e) }, '✕')))) : null,
    h('form', { class: 'fila-alta', onsubmit: (ev) => { ev.preventDefault(); if (nombre.value.trim()) anadir(nombre.value); } },
      nombre, h('button', { class: 'btn', type: 'submit' }, 'Añadir espacio')),
    sugeridos.length ? h('div', { class: 'sugeridos' },
      h('h3', {}, 'Visitas de este mes sin espacio'),
      h('p', { class: 'nota' }, 'Lo que pone en sus observaciones. Pulsa uno para añadirlo como espacio del mes: esas visitas pasan a contar en él.'),
      h('ul', { class: 'lista-simple' }, sugeridos.map((g) => h('li', {},
        h('button', { class: 'btn pequeno', type: 'button', onclick: () => anadir(g.texto) }, `+ ${g.texto}`),
        ` ${fmt(g.personas)} ${g.personas === 1 ? 'persona' : 'personas'} · ${fmt(g.registros)} ${g.registros === 1 ? 'registro' : 'registros'}`)))) : null);
}
