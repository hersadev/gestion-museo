// Talleres: actividades con plazas e inscripción previa (talleres escolares y familiares, escape rooms…).
// Se guardan como reservas, así que también salen en Reservas y cuentan en las estadísticas del informe.
// Al pasar lista, cada inscripción que se presenta crea su registro en Visitantes de ese día.
import { CODIGOS, DIAS, claveMes, iso, diaSemana, partes, hoyISO, num, fechaLarga, fechaCorta, turnoDeHora } from '../schema.js';
import { SUGERENCIAS, tipoSugerido } from '../geo.js';
import { h, formulario, tabla, cabecera, vacio, modal, confirmar, intentar, selectorMes, fmt, toast } from '../ui.js';
import { nombresEquipo } from '../equipo.js';
import { esTaller, PUBLICOS, publicoDe, VECES, pideEdades, acompanantes, personas, asistencia, deLaLista, personasQueVinieron, vinoAntes, talleresDelMes, textoTalleres, textoEdades } from '../talleres.js';
import { pct } from '../stats.js';

export { esTaller, PUBLICOS, publicoDe, acompanantes };
const nombrePublico = (t) => (publicoDe(t) === 'escolar' ? 'Escolar' : 'Familiar');

const unicos = (l) => [...new Set(l.map((x) => String(x || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
const opciones = (campo) => CODIGOS[campo].map(([c, t]) => [c, c === t ? c : `${c} · ${t}`, t]);
const diaCorto = (f) => `${DIAS[diaSemana(f)].slice(0, 3)} ${partes(f).d}`;

// ---- inscritos ----
const inscritosDe = (almacen, t) => almacen.lista('inscritos').filter((i) => i.reservaId === t.id);
const maxAcomp = (t) => Math.min(10, Math.max(1, Math.floor(num(t.maxAcompanantes)) || 1));
const limpiarNombre = (s) => String(s || '').replace(/\|/g, '/').replace(/\s+/g, ' ').trim();

function resumen(almacen, t) {
  const ins = inscritosDe(almacen, t);
  const vinieron = ins.filter((i) => asistencia(i) === 'si');
  return {
    ins, inscritos: ins.length, personas: ins.reduce((s, i) => s + personas(i), 0),
    vinieron: vinieron.length, personasVinieron: ins.reduce((s, i) => s + personasQueVinieron(i), 0),
    marcados: ins.filter((i) => asistencia(i)).length,
    nueva: ins.some(deLaLista),
  };
}

function estadoTaller(almacen, t, hoy = hoyISO()) {
  const r = resumen(almacen, t), plazas = num(t.plazas);
  if (t.estado === 'cancelada') return h('span', { class: 'etq gris' }, 'Cancelado');
  if (t.estado === 'pendiente' && t.fecha >= hoy) return h('span', { class: 'etq aviso' }, 'Por confirmar');
  if (t.fecha > hoy) return plazas && r.inscritos >= plazas ? h('span', { class: 'etq aviso' }, 'Completo') : h('span', { class: 'etq ok' }, 'Inscripción abierta');
  if (t.fecha === hoy) return h('span', { class: 'etq aviso' }, 'Hoy · pasar lista');
  if (r.inscritos && r.marcados < r.inscritos) return h('span', { class: 'etq aviso' }, 'Falta pasar lista');
  if (!r.inscritos && t.reales === '') return h('span', { class: 'etq aviso' }, 'Falta asistencia');
  return h('span', { class: 'etq' }, `Realizado · ${fmt(t.reales === '' ? r.personasVinieron : t.reales)} asistentes`);
}

/**
 * Deja Visitantes y los totales de la reserva de acuerdo con la lista:
 * un registro por inscripción presentada (origen = id del inscrito), ninguno para las demás.
 * Las llamadas de un mismo taller van en cola: cada una ve lo que dejó la anterior.
 *   forzar: campos que se vuelven a poner aunque se hayan corregido a mano en Visitantes
 *           (los que acaban de cambiar en «Editar taller»).
 */
const colas = new Map();
export function sincronizar(almacen, tallerId, opciones = {}) {
  const p = (colas.get(tallerId) || Promise.resolve()).then(() => almacen.lote(() => sincronizarYa(almacen, tallerId, opciones)));
  colas.set(tallerId, p.catch(() => {}));
  return p;
}

async function sincronizarYa(almacen, tallerId, { forzar = [] } = {}) {
  // Por si en el otro ordenador también están pasando lista: así se ven sus registros y no se duplican.
  await almacen.refrescar(['reservas', 'inscritos', 'visitantes']).catch(() => {});
  const t = almacen.lista('reservas').find((r) => r.id === tallerId);
  if (!t) return;
  const r = resumen(almacen, t);
  const vis = almacen.lista('visitantes');
  const hora = t.hora || '';
  // Un taller aplazado a una fecha futura todavía no ha tenido visitantes.
  const yaFue = t.fecha <= hoyISO() && t.estado !== 'cancelada';
  const crear = [], actualizar = [], borrar = [];
  // Se actualiza siempre lo que depende del taller y de la inscripción; lo demás solo al crear el registro
  // (o si cambia en «Editar taller»), para no deshacer las correcciones hechas a mano en Visitantes.
  const siempre = ['fecha', 'hora', 'turno', 'visitantes', 'procedencia', 'tipo', ...forzar];
  for (const i of r.ins) {
    // Si por lo que sea hay más de un registro de la misma inscripción, sobran todos menos el primero.
    const [previo, ...sobran] = vis.filter((v) => v.origen === i.id);
    borrar.push(...sobran.map((v) => v.id));
    const vino = yaFue && deLaLista(i) && i.presentado === 'si';
    if (!vino) { if (previo) borrar.push(previo.id); continue; }
    const procedencia = String(i.procedencia || 'MOLINA').toUpperCase();
    const reg = {
      fecha: t.fecha, hora, turno: hora ? turnoDeHora(hora) : 'M', visitantes: personas(i),
      contacto: t.visContacto || 'P', edad: t.visEdad || (t.acompanados === 'si' ? 'F' : 'G'), procedencia,
      tipo: tipoSugerido(procedencia) || 'R', categoria: t.visCategoria || 'VG', conocido: t.visConocido || 'Y',
      observaciones: `TALLER: ${t.actividad || 'sin nombre'}`, origen: i.id, espacio: 'TAL',
    };
    if (!previo) { crear.push(reg); continue; }
    // El tipo solo sigue a la procedencia si esta ha cambiado.
    const campos = siempre.filter((k) => k !== 'tipo' || String(previo.procedencia) !== procedencia || forzar.includes('tipo'));
    const cambios = Object.fromEntries(campos.filter((k) => String(previo[k]) !== String(reg[k])).map((k) => [k, reg[k]]));
    // Los registros de antes de que existiera el campo «espacio» se completan con «Taller».
    if (!previo.espacio) cambios.espacio = reg.espacio;
    if (Object.keys(cambios).length) actualizar.push({ id: previo.id, cambios });
  }
  if (borrar.length) await almacen.borrarVarios('visitantes', borrar);
  if (actualizar.length) await almacen.actualizarVarios('visitantes', actualizar);
  if (crear.length) await almacen.crearVarios('visitantes', crear);

  // Totales de la reserva. Si el taller no tiene lista de la app (p. ej. uno importado), se respetan los que tenga.
  if (!r.nueva) return;
  const cambios = { previstos: r.personas, reales: r.marcados && yaFue ? r.personasVinieron : '' };
  if (String(cambios.previstos) !== String(t.previstos) || String(cambios.reales) !== String(t.reales)) await almacen.actualizar('reservas', t.id, cambios);
}

// ---- crear / editar el taller ----
function editarTaller(ctx, taller, alGuardar) {
  const nuevo = !taller.id;
  const res = ctx.almacen.lista('reservas');
  const equipo = unicos([...nombresEquipo(ctx), ...res.map((r) => r.guia)]);
  const f = formulario([
    { k: 'actividad', etiqueta: 'Nombre del taller', lista: unicos(res.filter(esTaller).map((r) => r.actividad)), ancho: 4, obligatorio: true },
    { k: 'descripcion', etiqueta: 'Descripción breve', tipo: 'textarea', filas: 2, ancho: 4, ayuda: 'Qué se hace, para qué edades…' },
    { k: 'fecha', etiqueta: 'Fecha', tipo: 'date', ancho: 1, obligatorio: true },
    { k: 'hora', etiqueta: 'Hora', tipo: 'time', ancho: 1, obligatorio: true },
    { k: 'plazas', etiqueta: 'Plazas (participantes)', tipo: 'number', min: 1, max: 500, paso: 1, entero: true, ancho: 1, obligatorio: true },
    { k: 'guia', etiqueta: 'Quién lo imparte', lista: equipo, ancho: 1 },
    { k: 'publico', etiqueta: 'Público', tipo: 'botones', opciones: PUBLICOS, ancho: 2, inicial: nuevo ? '' : publicoDe(taller), obligatorio: true },
    { k: 'acompanados', etiqueta: '¿Tienen que venir acompañados?', tipo: 'botones', opciones: [['no', 'No'], ['si', 'Sí']], ancho: 2, inicial: 'no' },
    { k: 'maxAcompanantes', etiqueta: 'Máx. acompañantes', tipo: 'number', min: 1, max: 10, paso: 1, entero: true, ancho: 1, inicial: 1 },
    { k: 'estado', etiqueta: 'Estado', tipo: 'select', opciones: [['confirmada', 'Programado'], ['pendiente', 'Por confirmar'], ['cancelada', 'Cancelado']], ancho: 1, inicial: 'confirmada' },
  ], taller);
  const fv = formulario([
    { k: 'visEdad', etiqueta: 'Edad', tipo: 'botones', opciones: opciones('edad'), ancho: 4, inicial: taller.acompanados === 'si' ? 'F' : 'G' },
    { k: 'visConocido', etiqueta: '¿Cómo han conocido el centro?', tipo: 'botones', opciones: opciones('conocido'), ancho: 4, inicial: 'Y' },
    { k: 'visCategoria', etiqueta: 'Servicio', tipo: 'botones', opciones: opciones('categoria'), ancho: 4, inicial: 'VG' },
    { k: 'visContacto', etiqueta: 'Vía de contacto', tipo: 'botones', opciones: opciones('contacto'), ancho: 4, inicial: 'P' },
  ], taller);

  // El máximo de acompañantes solo tiene sentido si vienen acompañados; la edad por defecto sigue a esa opción.
  const campoMax = f.control('maxAcompanantes').closest('.campo');
  let edadTocada = !!taller.visEdad;
  fv.control('visEdad').addEventListener('change', () => { edadTocada = true; });
  const alAcompanados = () => {
    const si = f.control('acompanados').leer() === 'si';
    campoMax.hidden = !si;
    if (!edadTocada) fv.poner('visEdad', si ? 'F' : 'G');
  };
  f.control('acompanados').addEventListener('change', alAcompanados);
  alAcompanados();
  // En un taller nuevo, el público propone si vienen acompañados: los escolares no, los familiares sí.
  let acompTocado = !nuevo;
  f.control('acompanados').addEventListener('change', () => { acompTocado = true; });
  f.control('publico').addEventListener('change', () => {
    if (acompTocado) return;
    f.poner('acompanados', f.control('publico').leer() === 'familiar' ? 'si' : 'no');
    alAcompanados();
  });

  const err = h('p', { class: 'error', role: 'alert' });
  const guardar = async () => {
    const v = { ...f.leer(), ...fv.leer() };
    err.textContent = f.validar();
    if (v.acompanados === 'si' && v.maxAcompanantes === '') err.textContent ||= 'Indica cuántos acompañantes puede traer cada participante';
    if (err.textContent) return;
    if (v.acompanados !== 'si') v.maxAcompanantes = '';
    if (nuevo) v.tipo = 'TALLER';
    // Si cambia la fecha, las marcas de asistencia ya no valen (eran de otro día).
    const marcadas = nuevo || v.fecha === taller.fecha ? [] : inscritosDe(ctx.almacen, taller).filter((i) => i.presentado || i.asistentes !== '');
    if (marcadas.length && !await confirmar(`Al cambiar la fecha se borrará la asistencia marcada de ${marcadas.length} ${marcadas.length === 1 ? 'inscripción' : 'inscripciones'} y sus registros en Visitantes. ¿Seguir?`, 'Cambiar fecha')) return;
    // Los datos para Visitantes que cambien aquí se aplican también a los registros ya creados.
    const VIS = { visEdad: 'edad', visConocido: 'conocido', visCategoria: 'categoria', visContacto: 'contacto', actividad: 'observaciones' };
    const forzar = nuevo ? [] : Object.entries(VIS).filter(([k]) => String(v[k] ?? '') !== String(taller[k] ?? '')).map(([, c]) => c);
    m.cerrar();
    let id = taller.id;
    const ok = await intentar(async () => {
      if (nuevo) { id = (await ctx.almacen.crear('reservas', v)).id; return; }
      await ctx.almacen.lote(async () => {
        await ctx.almacen.actualizar('reservas', taller.id, v);
        if (marcadas.length) await ctx.almacen.actualizarVarios('inscritos', marcadas.map((i) => ({ id: i.id, cambios: { presentado: '', asistentes: '' } })));
        await sincronizar(ctx.almacen, taller.id, { forzar });
      });
    }, nuevo ? 'Taller creado' : 'Cambios guardados');
    if (ok) { const p = partes(v.fecha); ctx.estado.anio = p.y; ctx.estado.mes = p.m; ctx.redibujar(); alGuardar?.(id); }
  };
  const m = modal({
    titulo: nuevo ? 'Nuevo taller' : `Editar · ${taller.actividad || 'taller'}`, ancho: 760,
    contenido: [f.el,
      h('details', { class: 'plegable' }, h('summary', {}, 'Cómo se apuntan en Visitantes al pasar lista'),
        h('p', { class: 'nota' }, 'Cada inscripción que se presente se registra en Visitantes ese día, a la hora del taller, con estos datos y «TALLER: …» en observaciones. La procedencia es la de cada inscripción.'),
        fv.el),
      err],
    acciones: [
      h('button', { class: 'btn', type: 'button', onclick: () => m.cerrar() }, 'Cancelar'),
      h('button', { class: 'btn primario', type: 'button', onclick: guardar }, nuevo ? 'Crear taller' : 'Guardar'),
    ],
  });
}

// ---- formulario de una inscripción (para inscribir y para editar) ----
const anios = (n) => `${fmt(n)} ${num(n) === 1 ? 'año' : 'años'}`;
const nombreVez = (i) => VECES.find(([v]) => v === i.repite)?.[1] || '';

/**
 * Formulario con la edad y si ya había venido a algún taller (obligatorios al inscribir en los talleres desde enero
 * de 2027; en los de antes se pueden poner, pero no hace falta).
 * Al escribir el nombre, si alguien que se llama igual vino a un taller anterior, lo dice y propone «Repite».
 * Las inscripciones antiguas (apuntadas en Reservas) no tienen acompañantes ni procedencia: no se les ponen, para que
 * no pasen a crear registros en Visitantes (ya se contaron en su día).
 * comprobar() devuelve { reg } con los campos del formulario o { error }.
 */
function formInscripcion(almacen, t, i = null, iniciales = {}) {
  const nueva = !i, conAcomp = t.acompanados === 'si', conLista = nueva || deLaLista(i), exigir = nueva && pideEdades(t);
  const previos = i ? acompanantes(i) : [];
  const conA = conAcomp && conLista, maxA = Math.max(maxAcomp(t), previos.length);
  const f = formulario([
    { k: 'nombre', etiqueta: conAcomp ? 'Participante (niño/a)' : 'Participante', ancho: 2, obligatorio: true },
    { k: 'contacto', etiqueta: 'Teléfono o correo', ancho: 2 },
    { k: 'edad', etiqueta: conAcomp ? 'Edad del niño/a' : 'Edad', tipo: 'number', min: 0, max: 120, paso: 1, entero: true, ayuda: 'años', ancho: 1, obligatorio: exigir },
    { k: 'repite', etiqueta: '¿Ha venido antes a algún taller del museo?', tipo: 'botones', opciones: VECES, ancho: 3, obligatorio: exigir },
    ...(conA ? Array.from({ length: maxA }, (_, n) => ({ k: `a${n}`, etiqueta: maxA === 1 ? 'Adulto que le acompaña' : `Acompañante ${n + 1}${n ? ' (opcional)' : ''}`, ancho: 2, obligatorio: n === 0 })) : []),
    ...(conLista ? [{ k: 'procedencia', etiqueta: 'Procedencia', lista: SUGERENCIAS, ancho: 2, inicial: 'MOLINA' }] : []),
    { k: 'notas', etiqueta: 'Notas (alergias…)', ancho: !conLista || (conA && maxA % 2) ? 4 : 2 },
  ], { ...iniciales, ...i, ...Object.fromEntries(previos.map((a, n) => [`a${n}`, a])) });
  const proc = f.control('procedencia');
  proc?.addEventListener('focus', () => proc.select());

  // Pista de «Repite»: solo cambia la respuesta mientras nadie la haya tocado a mano.
  const pista = h('p', { class: 'nota pista', hidden: true });
  f.control('repite').closest('.campo').after(pista);
  let tocado = !nueva, puesta = false;
  f.control('repite').addEventListener('change', () => { tocado = true; });
  const mirarNombre = () => {
    const antes = vinoAntes({ reservas: almacen.lista('reservas'), inscritos: almacen.lista('inscritos') }, f.control('nombre').leer(), t.fecha, i?.id);
    pista.hidden = !antes.length;
    if (antes.length) {
      const [u] = antes;
      pista.textContent = `Alguien con este nombre vino a «${u.actividad || 'un taller'}» el ${fechaCorta(u.fecha)}${antes.length > 1 ? ` y a ${antes.length - 1} ${antes.length === 2 ? 'taller más' : 'talleres más'}` : ''}. Si es la misma persona, repite.`;
    }
    if (tocado) return;
    if (antes.length) { f.poner('repite', 'si'); puesta = true; } else if (puesta) { f.poner('repite', ''); puesta = false; }
  };
  f.control('nombre').addEventListener('input', mirarNombre);
  if (f.control('nombre').leer()) mirarNombre();

  const comprobar = () => {
    const error = f.validar();
    if (error) return { error };
    const v = f.leer();
    const reg = { nombre: limpiarNombre(v.nombre), contacto: v.contacto, notas: v.notas, edad: v.edad, repite: v.repite };
    if (!reg.nombre) return { error: 'Falta el nombre del participante' };
    if (conLista) reg.procedencia = (v.procedencia || 'MOLINA').toUpperCase();
    if (conA) {
      const acomp = Array.from({ length: maxA }, (_, n) => limpiarNombre(v[`a${n}`])).filter(Boolean);
      if (!acomp.length) return { error: 'Falta el adulto que le acompaña' };
      reg.acompanantes = acomp.join(' | '); reg.adultos = acomp.length;
    }
    return { reg };
  };
  return { el: f.el, comprobar };
}

// Editar una inscripción: corregir los datos o completar la edad y si repite de quien se inscribió antes de pedirlo.
function editarInscripcion(almacen, t, i, enCurso) {
  const fi = formInscripcion(almacen, t, i);
  const err = h('p', { class: 'error', role: 'alert' });
  const guardar = async () => {
    const { reg, error } = fi.comprobar();
    err.textContent = error || '';
    if (error) return;
    const cambios = Object.fromEntries(Object.entries(reg).filter(([k, v]) => String(v ?? '') !== String(i[k] ?? '')));
    m.cerrar();
    if (!Object.keys(cambios).length) return;
    // Si ya vino, su nº de asistentes sigue a los acompañantes.
    if ('adultos' in cambios && i.presentado === 'si') cambios.asistentes = num(i.ninos) + num(cambios.adultos) || 1;
    await enCurso(async () => { await almacen.actualizar('inscritos', i.id, cambios); await sincronizar(almacen, t.id); }, 'Inscripción guardada');
  };
  const m = modal({
    titulo: `Editar · ${i.nombre || 'inscripción'}`, ancho: 640, contenido: [fi.el, err],
    acciones: [
      h('button', { class: 'btn', type: 'button', onclick: () => m.cerrar() }, 'Cancelar'),
      h('button', { class: 'btn primario', type: 'button', onclick: guardar }, 'Guardar'),
    ],
  });
}

// ---- ficha del taller: inscripciones y lista de asistencia ----
export function abrirTaller(ctx, taller) {
  const { almacen } = ctx;
  const caja = h('div', { class: 'ficha-taller' });
  let t = taller, ultimaEdad = '';

  // Mientras se guarda un cambio, la ficha no admite otro (evita dobles clics y cambios cruzados).
  let ocupado = false;
  const enCurso = async (fn, aviso) => {
    if (ocupado) return false;
    ocupado = true; caja.inert = true; caja.classList.add('ocupado');
    try { return await intentar(fn, aviso); } finally { ocupado = false; caja.inert = false; caja.classList.remove('ocupado'); pintar(); }
  };

  const marcar = (i, valor) => enCurso(async () => {
    await almacen.actualizar('inscritos', i.id, { presentado: valor, asistentes: valor === 'si' ? personas(i) : valor === 'no' ? 0 : '' });
    await sincronizar(almacen, t.id);
  });

  const quitar = async (i) => {
    if (!await confirmar(`¿Quitar a ${i.nombre} de la lista?`, 'Quitar')) return;
    await enCurso(() => almacen.lote(async () => {
      const v = almacen.lista('visitantes').filter((x) => x.origen === i.id).map((x) => x.id);
      if (v.length) await almacen.borrarVarios('visitantes', v);
      await almacen.borrar('inscritos', i.id);
      // Si era la última, los previstos y reales vuelven a quedar en blanco.
      const quedan = inscritosDe(almacen, t).length;
      if (!quedan && deLaLista(i)) await almacen.actualizar('reservas', t.id, { previstos: '', reales: '' });
      else await sincronizar(almacen, t.id);
    }), 'Inscripción quitada');
  };

  function pintar() {
    t = almacen.lista('reservas').find((r) => r.id === taller.id);
    if (!t) { m.cerrar(); return; }
    m.el.querySelector('header h2').textContent = t.actividad || 'Taller';
    const hoy = hoyISO(), r = resumen(almacen, t), plazas = num(t.plazas), libres = Math.max(0, plazas - r.inscritos);
    const conAcomp = t.acompanados === 'si', maxA = maxAcomp(t);
    const puedeLista = t.fecha <= hoy && t.estado !== 'cancelada';

    const cabeza = h('div', { class: 'ficha-cabeza' },
      h('p', { class: 'ficha-cuando' }, h('strong', {}, fechaLarga(t.fecha)), t.hora ? ` · ${t.hora}` : '', t.guia ? ` · lo imparte ${t.guia}` : ''),
      t.descripcion ? h('p', { class: 'ficha-desc' }, t.descripcion) : null,
      h('div', { class: 'ficha-etqs' }, estadoTaller(almacen, t, hoy), h('span', { class: 'etq' }, nombrePublico(t)),
        conAcomp ? h('span', { class: 'etq' }, `Con acompañante · máx. ${maxA} por participante`) : h('span', { class: 'etq' }, 'Sin acompañante')),
      !plazas ? h('p', { class: 'plazas-texto' }, h('strong', {}, `${fmt(r.inscritos)} inscritos`), ' · sin límite de plazas (puedes ponerlo en «Editar taller»)') : h('div', { class: 'plazas' },
        h('div', { class: 'plazas-texto' }, h('strong', {}, `${fmt(r.inscritos)} de ${fmt(plazas)} plazas`),
          h('span', {}, libres ? ` · quedan ${fmt(libres)}` : ' · completo'), conAcomp ? h('span', {}, ` · ${fmt(r.personas)} personas con acompañantes`) : null),
        h('span', { class: 'barra-pista' }, h('span', { class: 'barra', style: `width:${plazas ? Math.min(100, (r.inscritos / plazas) * 100) : 0}%` }))));

    const botonAsistencia = (i) => {
      const a = asistencia(i);
      return h('div', { class: 'asistencia', role: 'group', 'aria-label': `Asistencia de ${i.nombre}` },
        h('button', { type: 'button', class: `btn pequeno${a === 'si' ? ' si' : ''}`, 'aria-pressed': a === 'si' ? 'true' : 'false', onclick: () => marcar(i, a === 'si' ? '' : 'si') }, '✓ Vino'),
        h('button', { type: 'button', class: `btn pequeno${a === 'no' ? ' no' : ''}`, 'aria-pressed': a === 'no' ? 'true' : 'false', onclick: () => marcar(i, a === 'no' ? '' : 'no') }, '✕ No vino'));
    };
    // Edad y si repite: los talleres de antes de que el informe los pidiera no tienen por qué tenerlos.
    const pide = pideEdades(t), sinDato = () => (pide ? h('span', { class: 'falta' }, 'falta') : '—');
    const columnas = [
      { t: 'Participante', v: (i) => h('strong', {}, i.nombre), clase: 'largo' },
      { t: 'Edad', v: (i) => (i.edad === '' ? sinDato() : anios(i.edad)) },
      { t: '¿Repite?', v: (i) => nombreVez(i) || sinDato() },
      conAcomp ? { t: 'Acompañantes', v: (i) => acompanantes(i).join(' · ') || (num(i.adultos) ? `${fmt(i.adultos)} adulto(s)` : '—'), clase: 'largo' } : null,
      { t: 'Contacto', v: (i) => i.contacto },
      { t: 'Procedencia', v: (i) => i.procedencia },
      { t: 'Notas', v: (i) => i.notas },
      puedeLista ? { t: 'Asistencia', v: botonAsistencia, clase: 'largo' } : null,
      { t: '', v: (i) => [
        h('button', { class: 'icono', type: 'button', 'aria-label': `Editar a ${i.nombre}`, title: 'Editar la inscripción', onclick: () => editarInscripcion(almacen, t, i, enCurso) }, '✎'),
        h('button', { class: 'icono', type: 'button', 'aria-label': `Quitar a ${i.nombre}`, title: 'Quitar de la lista', onclick: () => quitar(i) }, '✕')], clase: 'quitar' },
    ].filter(Boolean);
    const faltan = pide ? r.ins.filter((i) => i.edad === '' || !nombreVez(i)).length : 0;
    const lista = h('section', {},
      h('h3', {}, 'Inscritos', puedeLista && r.inscritos ? h('span', { class: 'contador' }, `Han venido ${fmt(r.vinieron)} de ${fmt(r.inscritos)} · ${fmt(r.personasVinieron)} personas`) : null),
      r.ins.length ? tabla(columnas, r.ins) : vacio('Todavía no hay nadie inscrito.'),
      faltan ? h('p', { class: 'aviso' }, `${faltan === 1 ? 'A 1 inscripción le falta' : `A ${fmt(faltan)} inscripciones les falta`} la edad o si repite, que pide el informe del mes. Complétalo con ✎.`) : null,
      puedeLista && r.vinieron ? h('p', { class: 'nota' }, `Ya están en Visitantes del ${partes(t.fecha).d}/${partes(t.fecha).m}: ${fmt(r.personasVinieron)} personas en ${fmt(r.vinieron)} ${r.vinieron === 1 ? 'registro' : 'registros'}.`) : null,
      !puedeLista && t.estado !== 'cancelada' && r.ins.length ? h('p', { class: 'nota' }, 'El día del taller aparecerán aquí los botones para marcar quién ha venido.') : null,
      puedeLista && !r.ins.length ? contarSinLista() : null);

    // Talleres sin lista (p. ej. los importados de los Excel): solo se anota el total, como en Reservas.
    function contarSinLista() {
      const n = h('input', { type: 'number', min: 0, class: 'mini', value: t.reales, 'aria-label': 'Personas que vinieron' });
      return h('div', { class: 'sin-lista' },
        h('label', {}, 'Si no hubo lista, ¿cuántas personas vinieron? ', n),
        h('button', { class: 'btn pequeno', type: 'button', onclick: () => {
          const x = n.value === '' ? '' : Number(n.value);
          if (x !== '' && !(Number.isInteger(x) && x >= 0)) { n.setCustomValidity('Pon un número entero, 0 o más'); n.reportValidity(); return; }
          n.setCustomValidity('');
          enCurso(() => almacen.actualizar('reservas', t.id, { reales: x }), 'Asistencia anotada');
        } }, 'Guardar'),
        h('p', { class: 'nota' }, 'Cuenta para el informe del mes, pero no crea registros en Visitantes (apúntalos allí si hace falta).'));
    }

    // Formulario de inscripción
    let alta = null;
    if (t.estado !== 'cancelada') {
      if (plazas && r.inscritos >= plazas) alta = h('p', { class: 'aviso' }, 'El taller está completo. Para inscribir a alguien más, aumenta las plazas en «Editar taller».');
      else {
        // En los escolares suelen venir de la misma clase: se propone la edad del último inscrito.
        const fi = formInscripcion(almacen, t, null, publicoDe(t) === 'escolar' && ultimaEdad !== '' ? { edad: ultimaEdad } : {});
        const errI = h('p', { class: 'error', role: 'alert' });
        const inscribir = async () => {
          if (ocupado) return;
          const { reg: datos, error } = fi.comprobar();
          errI.textContent = error || '';
          if (error) return;
          // Se vuelve a mirar si quedan plazas: puede haberse llenado mientras se rellenaba el formulario.
          const ahora = almacen.lista('reservas').find((x) => x.id === t.id);
          if (ahora && num(ahora.plazas) && inscritosDe(almacen, ahora).length >= num(ahora.plazas)) { errI.textContent = 'El taller se acaba de llenar.'; return; }
          const reg = { acompanantes: '', adultos: 0, ...datos, reservaId: t.id, ninos: 1, presentado: '', asistentes: '' };
          ultimaEdad = reg.edad; // antes de guardar: al terminar se vuelve a pintar la ficha con un formulario nuevo
          await enCurso(async () => { await almacen.crear('inscritos', reg); await sincronizar(almacen, t.id); }, `${reg.nombre} inscrito/a`);
          caja.querySelector('.alta input')?.focus();
        };
        alta = h('section', { class: 'alta' }, h('h3', {}, 'Inscribir'), fi.el, errI,
          h('div', { class: 'acciones' }, h('button', { class: 'btn primario', type: 'button', onclick: inscribir }, 'Inscribir')));
      }
    }
    caja.replaceChildren(cabeza, lista, alta);
  }

  const borrar = async () => {
    const r = resumen(almacen, t);
    const enVis = almacen.lista('visitantes').filter((v) => r.ins.some((i) => i.id === v.origen));
    if (!await confirmar(`¿Eliminar el taller «${t.actividad}» y sus ${r.inscritos} inscripciones?${enVis.length ? ` También se quitarán sus ${enVis.length} registros de Visitantes.` : ''}`)) return;
    m.cerrar();
    intentar(() => almacen.lote(async () => {
      if (enVis.length) await almacen.borrarVarios('visitantes', enVis.map((v) => v.id));
      if (r.ins.length) await almacen.borrarVarios('inscritos', r.ins.map((i) => i.id));
      await almacen.borrar('reservas', t.id);
    }), 'Taller eliminado');
  };

  const m = modal({
    titulo: taller.actividad || 'Taller', ancho: 900, contenido: caja,
    acciones: [
      h('button', { class: 'btn peligro izquierda', type: 'button', onclick: borrar }, 'Eliminar'),
      h('button', { class: 'btn', type: 'button', onclick: () => editarTaller(ctx, t, pintar) }, 'Editar taller'),
      h('button', { class: 'btn primario', type: 'button', onclick: () => m.cerrar() }, 'Cerrar'),
    ],
  });
  pintar();
}

// ---- pantalla ----
export function render(ctx) {
  const { almacen, estado } = ctx;
  const clave = iso(estado.anio, estado.mes, 1).slice(0, 7), hoy = hoyISO();
  const lista = almacen.lista('reservas').filter((r) => esTaller(r) && claveMes(r.fecha) === clave)
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || String(a.hora).localeCompare(String(b.hora)));
  const nuevo = () => editarTaller(ctx, { fecha: claveMes(hoy) === clave ? hoy : iso(estado.anio, estado.mes, 1) },
    (id) => { const t = almacen.lista('reservas').find((r) => r.id === id); if (t) abrirTaller(ctx, t); });

  const tarjeta = (t) => {
    const r = resumen(almacen, t), plazas = num(t.plazas);
    return h('button', { type: 'button', class: `tarjeta taller${t.estado === 'cancelada' ? ' cancelado' : ''}${t.fecha === hoy ? ' hoy' : ''}`, onclick: () => abrirTaller(ctx, t) },
      h('span', { class: 'taller-cuando' }, `${t.fecha === hoy ? 'Hoy' : diaCorto(t.fecha)}${t.hora ? ` · ${t.hora}` : ''}`),
      h('span', { class: 'taller-nombre' }, t.actividad || 'Taller sin nombre'),
      t.descripcion ? h('span', { class: 'taller-desc' }, t.descripcion) : null,
      h('span', { class: 'taller-pie' },
        !plazas && !r.inscritos && t.previstos !== '' ? h('span', { class: 'plazas-texto' }, `${fmt(t.previstos)} previstos`) : plazas ? h('span', { class: 'plazas mini' }, h('span', { class: 'plazas-texto' }, `${fmt(r.inscritos)}/${fmt(plazas)} plazas`),
          h('span', { class: 'barra-pista' }, h('span', { class: 'barra', style: `width:${Math.min(100, (r.inscritos / plazas) * 100)}%` }))) : h('span', { class: 'plazas-texto' }, `${fmt(r.inscritos)} inscritos`),
        h('span', { class: 'taller-etqs' }, t.acompanados === 'si' ? h('span', { class: 'etq' }, 'Con acompañante') : null, estadoTaller(almacen, t, hoy))));
  };

  const bloque = ([publico, nombre]) => {
    const l = lista.filter((t) => publicoDe(t) === publico);
    return h('section', { class: 'bloque-talleres' },
      h('h2', {}, `Talleres ${nombre.toLowerCase()}es`, h('span', { class: 'contador' }, `${fmt(l.length)} ${l.length === 1 ? 'taller' : 'talleres'}`)),
      l.length ? h('div', { class: 'talleres' }, l.map(tarjeta)) : vacio(`No hay talleres ${nombre.toLowerCase()}es este mes.`));
  };

  // Lo que pide el informe del mes: asistentes, edades y si repiten.
  const mes = talleresDelMes({ reservas: almacen.lista('reservas'), inscritos: almacen.lista('inscritos') }, estado.anio, estado.mes);
  const copiar = async () => {
    const texto = textoTalleres(mes);
    try { await navigator.clipboard.writeText(texto); toast('Texto de los talleres copiado: pégalo en el informe'); }
    catch { ctx.mostrarTexto('Talleres para el informe', texto); }
  };
  const informe = () => {
    const avisos = [];
    for (const x of mes.talleres) {
      const nombre = `«${x.taller.actividad || 'Taller sin nombre'}» (${fechaCorta(x.taller.fecha)})`;
      if (x.taller.fecha > hoy) avisos.push(`${nombre} todavía no se ha hecho.`);
      else if (x.sinMarcar) avisos.push(`${nombre}: falta pasar lista a ${fmt(x.sinMarcar)} ${x.sinMarcar === 1 ? 'inscripción' : 'inscripciones'}.`);
      else if (!x.inscritos && x.pide) avisos.push(`${nombre} no tiene lista de inscritos: el informe no tendrá sus edades ni si repiten.`);
      const faltan = x.pide ? x.vinieron.filter((i) => i.edad === '' || !VECES.some(([v]) => v === i.repite)).length : 0;
      if (faltan) avisos.push(`${nombre}: ${faltan === 1 ? 'a 1 participante le falta' : `a ${fmt(faltan)} participantes les falta`} la edad o si repite.`);
    }
    const p = mes.participantes;
    return h('section', { class: 'tarjeta informe-talleres' },
      h('h2', {}, 'Para el informe del mes'),
      h('div', { class: 'datos' },
        h('div', { class: 'dato' }, h('span', { class: 'dato-etiqueta' }, 'Asistentes'), h('span', { class: 'dato-valor' }, fmt(mes.asistentes)), h('span', { class: 'dato-detalle' }, `${fmt(mes.talleres.length)} ${mes.talleres.length === 1 ? 'taller' : 'talleres'} · ${fmt(mes.conLista)} participantes con lista`)),
        mes.pide ? h('div', { class: 'dato' }, h('span', { class: 'dato-etiqueta' }, 'Primera vez'), h('span', { class: 'dato-valor' }, fmt(mes.primera)), h('span', { class: 'dato-detalle' }, pct(mes.primera, p))) : null,
        mes.pide ? h('div', { class: 'dato' }, h('span', { class: 'dato-etiqueta' }, 'Repiten'), h('span', { class: 'dato-valor' }, fmt(mes.repiten)), h('span', { class: 'dato-detalle' }, pct(mes.repiten, p))) : null),
      mes.pide ? h('p', {}, h('strong', {}, 'Edades: '), textoEdades(mes)) : null,
      avisos.length ? h('ul', { class: 'aviso lista-avisos' }, avisos.map((a) => h('li', {}, a))) : null,
      h('div', { class: 'acciones' }, h('button', { class: 'btn primario', type: 'button', onclick: copiar }, 'Copiar texto para el informe')),
      h('p', { class: 'nota' }, `Cuentan los participantes que vinieron (los marcados con «✓ Vino»). El texto sigue el formato del apartado de talleres del informe${mes.pide ? ', con las edades y si repiten de cada taller' : ''} y un resumen del mes al final.${mes.pide ? '' : ' Las edades y si repiten se piden en los talleres desde enero de 2027.'}`));
  };

  return h('div', { class: 'vista' },
    cabecera('Talleres', selectorMes(estado, ctx.redibujar), h('button', { class: 'btn primario', type: 'button', onclick: nuevo }, '+ Nuevo taller')),
    lista.length ? PUBLICOS.map(bloque) : vacio('No hay talleres este mes. Crea uno con «Nuevo taller».'),
    mes.talleres.length ? informe() : null,
    h('p', { class: 'nota' }, 'Los talleres también aparecen en Reservas y cuentan en las estadísticas del mes. Al pasar lista, quienes vienen se apuntan solos en Visitantes.'));
}

