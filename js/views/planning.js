// Planning mensual del equipo: quién trabaja cada mañana y cada tarde, y cuántas horas. Los días de fiesta salen en
// rojo y sus horas se cuentan aparte (plus por fiesta). Cada mes tiene sus notas.
import { DIAS, claveMes, iso, diaSemana, diasDelMes, sumarDias, hoyISO, num, fechaLarga, partes, nuevoId } from '../schema.js';
import { h, tabla, cabecera, modal, intentar, selectorMes, fmt, toast } from '../ui.js';
import { nombresEquipo, colorDe, persona, nombreCanonico, claveNombre } from '../equipo.js';

const unicos = (l) => [...new Set(l.filter(Boolean))];
// Sugerencias: el equipo y quien ya salga en el planning (sin repetir a alguien escrito con o sin tilde).
const personasDe = (ctx) => {
  const eq = nombresEquipo(ctx), claves = new Set(eq.map(claveNombre));
  return unicos([...eq, ...ctx.almacen.lista('planning').map((p) => p.persona).filter((p) => !claves.has(claveNombre(p)))]).filter((p) => p !== 'CERRADO');
};

// Sustituye todos los turnos de un día por los indicados. Gana el último que guarda.
// Cada guardado es una «versión» del día: sus turnos llevan el id «versión.n» y las versiones se comparan como texto.
//   1. Se relee el día y la versión nueva es mayor que todas las que hay: quien guarda después de que el otro haya
//      terminado gana siempre, vayan como vayan los relojes. (Empieza por la hora, nuevoId: 8 cifras en base 36 hasta
//      2059; si alguna de la hoja es mayor, se le añade algo detrás, que la hace mayor.)
//   2. Se escriben los turnos nuevos.
//   3. Se relee el día y se quita todo lo que no sea de la versión mayor que se ve (contando la propia aunque no tenga
//      turnos: vaciar un día también es una versión).
// Si los dos ordenadores guardan el mismo día a la vez, los dos eligen la misma versión (la mayor), así que el día no
// se queda con los turnos de los dos ni vacío. Los turnos de antes (copiados o importados, con un id sin punto)
// siempre se quitan. Si algo falla a mitad, el día nunca se queda vacío: lo nuevo ya está escrito.
const version = (id) => (String(id).includes('.') ? String(id).slice(0, String(id).lastIndexOf('.')) : '');
const mayor = (l) => l.reduce((a, b) => (b > a ? b : a), '');
const versionesDel = (almacen, fecha) => almacen.lista('planning').filter((x) => x.fecha === fecha).map((p) => version(p.id));

export async function guardarDia(almacen, fecha, turnos) {
  await almacen.refrescar(['planning']).catch(() => {}); // sin conexión, el guardado dará su propio error
  const hay = mayor(versionesDel(almacen, fecha));
  let mia = nuevoId();
  if (mia <= hay) mia = `${hay}-${nuevoId()}`;
  await almacen.lote(async () => {
    if (turnos.length) await almacen.crearVarios('planning', turnos.map((t, i) => ({ ...t, fecha, id: `${mia}.${i}` })));
    await almacen.refrescar(['planning']).catch(() => {});
    const gana = mayor([mia, ...versionesDel(almacen, fecha)]);
    const quitar = almacen.lista('planning').filter((p) => p.fecha === fecha && version(p.id) !== gana).map((p) => p.id);
    if (quitar.length) await almacen.borrarVarios('planning', quitar);
  });
}

export const esFestivo = (almacen, fecha) => almacen.lista('festivos').some((f) => f.fecha === fecha);

// Marca o desmarca un día como festivo. Relee antes: si el otro ordenador ya lo ha marcado, no se repite; al
// desmarcar se quitan todas las marcas de ese día (por si los dos lo marcaron a la vez).
export async function marcarFestivo(almacen, fecha, si, nombre = '') {
  await almacen.refrescar(['festivos']).catch(() => {});
  const del = almacen.lista('festivos').filter((f) => f.fecha === fecha);
  if (si && !del.length) await almacen.crear('festivos', { fecha, nombre });
  if (!si && del.length) await almacen.borrarVarios('festivos', del.map((f) => f.id));
}

// Notas del mes: una por mes. Gana el último que guarda; si dos ordenadores la crean a la vez, los dos se quedan con
// la de id mayor y quitan la otra (como en guardarDia, así no quedan dos notas del mismo mes).
const notasDel = (almacen, mes) => almacen.lista('notas').filter((n) => claveMes(n.fecha) === mes);
const masNueva = (l) => l.reduce((a, b) => (b.id > a.id ? b : a));
export const notaDelMes = (almacen, mes) => { const l = notasDel(almacen, mes); return l.length ? masNueva(l).texto : ''; };

export async function guardarNota(almacen, mes, texto) {
  texto = String(texto ?? '').trim();
  await almacen.refrescar(['notas']).catch(() => {});
  await almacen.lote(async () => {
    const l = notasDel(almacen, mes);
    if (!texto) { if (l.length) await almacen.borrarVarios('notas', l.map((n) => n.id)); return; }
    if (l.length) { const n = masNueva(l); if (n.texto !== texto) await almacen.actualizar('notas', n.id, { texto }); }
    else await almacen.crear('notas', { fecha: `${mes}-01`, texto });
    await almacen.refrescar(['notas']).catch(() => {});
    const ahora = notasDel(almacen, mes);
    if (ahora.length > 1) { const gana = masNueva(ahora); await almacen.borrarVarios('notas', ahora.filter((n) => n !== gana).map((n) => n.id)); }
  });
}

function editarDia(ctx, fecha) {
  const actuales = ctx.almacen.lista('planning').filter((p) => p.fecha === fecha);
  const personas = personasDe(ctx);
  const cerrado = h('input', { type: 'checkbox', id: 'pl-cerrado', checked: actuales.some((p) => p.persona === 'CERRADO') });
  const eraFestivo = esFestivo(ctx.almacen, fecha);
  const festivo = h('input', { type: 'checkbox', id: 'pl-festivo', checked: eraFestivo });
  const bloques = {};
  const fila = (t = {}) => {
    // El punto de color sigue al nombre que se escribe
    const punto = h('span', { class: 'punto', 'aria-hidden': 'true' });
    const pintarPunto = (v) => { const c = colorDe(ctx, v); punto.style.setProperty('--c', c || 'transparent'); punto.classList.toggle('vacio', !c); };
    pintarPunto(t.persona);
    const el = h('div', { class: 'fila-turno' },
      h('div', { class: 'con-punto' }, punto, h('input', { 'aria-label': 'Persona', list: 'pl-personas', value: t.persona || '', placeholder: 'Persona', oninput: (e) => pintarPunto(e.target.value) })),
      h('input', { 'aria-label': 'Horas', type: 'number', min: 0, step: 0.5, value: t.horas ?? '', placeholder: 'Horas', class: 'mini' }),
      h('input', { 'aria-label': 'Nota', value: t.nota || '', placeholder: 'Nota (taller, permiso…)' }),
      h('button', { class: 'icono', type: 'button', 'aria-label': 'Quitar', onclick: () => el.remove() }, '✕'));
    return el;
  };
  const finde = [0, 6].includes(diaSemana(fecha));
  const bloque = (turno, titulo) => {
    const caja = h('div', { class: 'filas-turno' }, actuales.filter((p) => p.turno === turno && p.persona !== 'CERRADO').map(fila));
    bloques[turno] = caja;
    return h('section', {}, h('h3', {}, titulo), caja,
      h('button', { class: 'btn', type: 'button', onclick: () => { const f = fila({ horas: turno === 'M' && !finde ? 4 : 2.5 }); caja.append(f); f.querySelector('input').focus(); } }, 'Añadir persona'));
  };
  const cuerpo = h('div', { class: 'planning-dia' },
    h('datalist', { id: 'pl-personas' }, personas.map((p) => h('option', { value: p }))),
    h('label', { class: 'casilla' }, festivo, ' Festivo (sus horas cuentan para el plus por fiesta)'),
    h('label', { class: 'casilla' }, cerrado, ' Museo cerrado este día'),
    bloque('M', 'Mañana'), bloque('T', 'Tarde'));
  const m = modal({
    titulo: fechaLarga(fecha), ancho: 600, contenido: cuerpo,
    acciones: [
      h('button', { class: 'btn', type: 'button', onclick: () => m.cerrar() }, 'Cancelar'),
      h('button', { class: 'btn primario', type: 'button', onclick: () => {
        const turnos = cerrado.checked ? [{ turno: 'M', persona: 'CERRADO', horas: '', nota: '' }] : [];
        if (!cerrado.checked) for (const [turno, caja] of Object.entries(bloques)) for (const f of caja.children) {
          const [persona, horas, nota] = [...f.querySelectorAll('input')].map((i) => i.value.trim());
          if (persona) turnos.push({ turno, persona: nombreCanonico(ctx, persona), horas: horas === '' ? '' : Number(horas), nota });
        }
        m.cerrar();
        intentar(async () => {
          await guardarDia(ctx.almacen, fecha, turnos);
          if (festivo.checked !== eraFestivo) await marcarFestivo(ctx.almacen, fecha, festivo.checked);
        }, 'Planning guardado');
      } }, 'Guardar'),
    ],
  });
}

export function render(ctx) {
  const { almacen, estado } = ctx;
  const { anio, mes } = estado, clave = iso(anio, mes, 1).slice(0, 7), hoy = hoyISO();
  const delMes = almacen.lista('planning').filter((p) => claveMes(p.fecha) === clave);
  const porDia = new Map();
  for (const p of delMes) porDia.set(p.fecha, [...(porDia.get(p.fecha) || []), p]);
  const festivos = new Set(almacen.lista('festivos').map((f) => f.fecha));

  // Semanas de lunes a domingo
  const semanas = [];
  const primero = iso(anio, mes, 1);
  let cursor = sumarDias(primero, -((diaSemana(primero) + 6) % 7));
  while (cursor <= iso(anio, mes, diasDelMes(anio, mes))) { semanas.push(Array.from({ length: 7 }, (_, i) => sumarDias(cursor, i))); cursor = sumarDias(cursor, 7); }

  const copiarSemana = async (semana) => {
    await almacen.refrescar(['planning']).catch(() => {}); // por si el otro ordenador ya la ha rellenado
    const todos = almacen.lista('planning');
    const nuevos = [];
    for (const f of semana) {
      if (todos.some((p) => p.fecha === f)) continue; // no se pisa lo que ya está puesto
      for (const p of todos.filter((x) => x.fecha === sumarDias(f, -7))) nuevos.push({ fecha: f, turno: p.turno, persona: p.persona, horas: p.horas, nota: '' });
    }
    if (!nuevos.length) return toast('No hay nada que copiar: la semana anterior está vacía o esta ya está rellena', 'error');
    intentar(() => almacen.crearVarios('planning', nuevos), 'Semana copiada de la anterior');
  };

  const celda = (f) => {
    const fuera = claveMes(f) !== clave;
    const turnos = porDia.get(f) || [];
    const cerrado = turnos.some((p) => p.persona === 'CERRADO'), fiesta = !fuera && festivos.has(f);
    const grupo = (t, nombre) => {
      const l = turnos.filter((p) => p.turno === t && p.persona !== 'CERRADO');
      return l.length ? h('div', { class: 'pl-turno' }, h('span', { class: 'pl-etq' }, nombre), l.map((p) => h('span', { class: 'pl-persona', title: p.nota || null }, persona(ctx, p.persona, p.horas !== '' ? h('small', {}, ` ${fmt(p.horas)} h`) : null, p.nota ? h('small', {}, ` · ${p.nota}`) : null)))) : null;
    };
    return h('td', { class: `pl-dia${fuera ? ' fuera' : ''}${f === hoy ? ' hoy' : ''}${fiesta ? ' festivo' : ''}` },
      fuera ? null : h('button', { type: 'button', class: 'pl-boton', 'aria-label': `Editar ${fechaLarga(f)}${fiesta ? ' (festivo)' : ''}`, onclick: () => editarDia(ctx, f) },
        h('span', { class: 'pl-num' }, h('span', { class: 'pl-sem' }, DIAS[diaSemana(f)].slice(0, 3)), partes(f).d),
        fiesta ? h('span', { class: 'etq festivo' }, 'Festivo') : null,
        cerrado ? h('span', { class: 'etq' }, 'Cerrado') : [grupo('M', 'Mañana'), grupo('T', 'Tarde')]));
  };

  const horas = new Map();
  for (const p of delMes) {
    if (p.persona === 'CERRADO') continue;
    const x = horas.get(p.persona) || { persona: p.persona, horas: 0, turnos: 0, horasFiesta: 0, turnosFiesta: 0 };
    x.horas += num(p.horas); x.turnos++;
    if (festivos.has(p.fecha)) { x.horasFiesta += num(p.horas); x.turnosFiesta++; }
    horas.set(p.persona, x);
  }
  const fiestasMes = [...festivos].filter((f) => claveMes(f) === clave).sort();

  // Notas: se guardan al salir del cuadro (o con el botón). Mientras se escribe, la pantalla no se redibuja sola.
  let guardada = notaDelMes(almacen, clave);
  const notas = h('textarea', { class: 'pl-notas no-imprimir', rows: Math.min(12, Math.max(4, guardada.split('\n').length + 1)), 'aria-label': 'Notas del mes',
    placeholder: 'Permisos, PNR, compensaciones de festivos, talleres… Se guarda al salir del cuadro.' }, guardada);
  const guardarNotas = () => {
    const t = notas.value.trim();
    if (t === guardada) return;
    guardada = t;
    intentar(() => guardarNota(almacen, clave, t), t ? 'Notas guardadas' : 'Notas borradas');
  };
  notas.addEventListener('change', guardarNotas);

  return h('div', { class: 'vista' },
    cabecera('Planning', selectorMes(estado, ctx.redibujar)),
    h('div', { class: 'tabla-caja' }, h('table', { class: 'planning' },
      h('thead', {}, h('tr', {}, [1, 2, 3, 4, 5, 6, 0].map((d) => h('th', {}, DIAS[d])), h('th', { class: 'no-imprimir' }, ''))),
      h('tbody', {}, semanas.map((s) => h('tr', {}, s.map(celda),
        h('td', { class: 'pl-copiar no-imprimir' }, h('button', { class: 'btn pequeno', type: 'button', title: 'Rellena los días vacíos de esta semana con los turnos de la semana anterior', onclick: () => copiarSemana(s) }, 'Copiar semana anterior'))))))),
    h('section', { class: 'tarjeta estrecha' }, h('h2', {}, 'Notas del mes'), notas,
      // Al imprimir, el texto entero (un cuadro de texto se cortaría).
      h('p', { class: 'pl-notas-texto solo-imprimir' }, guardada || 'Sin notas.'),
      h('div', { class: 'acciones no-imprimir' }, h('button', { class: 'btn', type: 'button', onclick: guardarNotas }, 'Guardar notas'))),
    h('section', { class: 'tarjeta estrecha' }, h('h2', {}, 'Horas del mes'),
      h('p', { class: 'nota' }, fiestasMes.length
        ? `Festivos: ${fiestasMes.map((f) => partes(f).d).join(', ').replace(/, (\d+)$/, ' y $1')}. Las horas de esos días cuentan para el plus por fiesta.`
        : 'Este mes no hay festivos marcados (se marcan al editar el día).'),
      horas.size ? tabla([
        { t: 'Persona', v: (x) => persona(ctx, x.persona) }, { t: 'Turnos', v: (x) => x.turnos, clase: 'num' }, { t: 'Horas', v: (x) => fmt(x.horas), clase: 'num' },
        { t: 'Turnos en festivo', v: (x) => x.turnosFiesta || '—', clase: 'num' }, { t: 'Horas en festivo', v: (x) => (x.turnosFiesta ? fmt(x.horasFiesta) : '—'), clase: 'num' },
      ], [...horas.values()].sort((a, b) => b.horas - a.horas)) : h('p', { class: 'vacio' }, 'Sin turnos este mes. Pulsa un día para rellenarlo.')));
}
