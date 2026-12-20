// Espacios de las visitas: los de siempre (CODIGOS.espacio) y los que se añaden solo para un mes (un escape box,
// un cuentacuentos…). Un espacio extra solo existe en su mes: en los demás no sale como opción ni en las cuentas.
// En la visita se guarda su código (el nombre en mayúsculas, sin tildes y con «_» en vez de espacios), como los
// de siempre, separado por comas si son varios.
import { CODIGOS, claveMes, varios, num } from './schema.js';
import { normaliza } from './geo.js';

export const codigoEspacio = (nombre) => normaliza(nombre).replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');
const BASE = new Set(CODIGOS.espacio.flatMap(([c, t]) => [c, codigoEspacio(t)]));

// Los espacios extra de un mes ('AAAA-MM'), sin repetir (si dos ordenadores añadieron el mismo a la vez).
export function extrasDelMes(lista, mes) {
  const vistos = new Set();
  return lista.filter((e) => claveMes(e.fecha) === mes).sort((a, b) => String(a.id).localeCompare(String(b.id)))
    .filter((e) => e.codigo && !vistos.has(e.codigo) && vistos.add(e.codigo)).map((e) => ({ codigo: e.codigo, nombre: e.nombre }));
}

// Todos los espacios del mes: [código, nombre], los de siempre primero.
export const espaciosDelMes = (lista, mes) => [...CODIGOS.espacio, ...extrasDelMes(lista, mes).map((e) => [e.codigo, e.nombre])];

// Nombre de un código para enseñarlo (los extra que ya no existen se ven por su código, con espacios).
export const nombreDeCodigo = (codigo, espacios) => (espacios.find(([c]) => c === codigo)?.[1] ?? codigo.replace(/_/g, ' '));

// Visitas del mes sin espacio, agrupadas por lo que pone en observaciones (para proponerlo como espacio extra).
export function sinEspacioPorObservaciones(visitantes, mes) {
  const grupos = new Map();
  for (const v of visitantes) {
    if (claveMes(v.fecha) !== mes || varios(v.espacio).length) continue;
    const texto = String(v.observaciones || '').trim();
    if (!texto) continue;
    const k = normaliza(texto), g = grupos.get(k) || { texto, registros: 0, personas: 0 };
    g.registros++; g.personas += num(v.visitantes);
    grupos.set(k, g);
  }
  return [...grupos.values()].sort((a, b) => b.personas - a.personas);
}

// ¿Las observaciones de la visita nombran ese espacio? («ESCAPE BOX Y MUS» nombra «Escape box»)
const nombra = (observaciones, nombre) => {
  const o = ` ${normaliza(observaciones).replace(/[^A-Z0-9]+/g, ' ')} `, n = normaliza(nombre).replace(/[^A-Z0-9]+/g, ' ').trim();
  return !!n && o.includes(` ${n} `);
};

// Añade a cada visita los espacios extra de su mes que nombren sus observaciones. Devuelve [{ id, espacio }] de las
// que cambian (para el almacén) o, con registros nuevos, los registros ya con su espacio.
export function conExtras(visitantes, lista) {
  const porMes = new Map();
  return visitantes.map((v) => {
    const mes = claveMes(v.fecha);
    if (!porMes.has(mes)) porMes.set(mes, extrasDelMes(lista, mes));
    const actuales = varios(v.espacio);
    const nuevos = porMes.get(mes).filter((e) => !actuales.includes(e.codigo) && nombra(v.observaciones, e.nombre)).map((e) => e.codigo);
    return nuevos.length ? { ...v, espacio: [...actuales, ...nuevos].join(', ') } : v;
  });
}

// Añade un espacio extra al mes y se lo pone a las visitas del mes cuyas observaciones lo nombran. Relee antes: si
// el otro ordenador ya lo ha añadido, no se repite. Devuelve el código, o un error si el nombre no vale.
export async function anadirEspacio(almacen, mes, nombre) {
  nombre = String(nombre || '').trim().replace(/\s+/g, ' ');
  const codigo = codigoEspacio(nombre);
  if (!codigo) throw new Error('Escribe el nombre del espacio');
  if (BASE.has(codigo)) throw new Error(`«${nombre}» ya es uno de los espacios de siempre`);
  await almacen.refrescar(['espaciosMes', 'visitantes']).catch(() => {});
  await almacen.lote(async () => {
    if (!extrasDelMes(almacen.lista('espaciosMes'), mes).some((e) => e.codigo === codigo)) await almacen.crear('espaciosMes', { fecha: `${mes}-01`, codigo, nombre });
    const delMes = almacen.lista('visitantes').filter((v) => claveMes(v.fecha) === mes);
    const cambian = conExtras(delMes, almacen.lista('espaciosMes')).filter((v, i) => v !== delMes[i]);
    if (cambian.length) await almacen.actualizarVarios('visitantes', cambian.map((v) => ({ id: v.id, cambios: { espacio: v.espacio } })));
  });
  return codigo;
}

// Quita un espacio extra del mes, también de las visitas que lo tenían marcado.
export async function quitarEspacio(almacen, mes, codigo) {
  await almacen.refrescar(['espaciosMes', 'visitantes']).catch(() => {});
  await almacen.lote(async () => {
    const usan = almacen.lista('visitantes').filter((v) => claveMes(v.fecha) === mes && varios(v.espacio).includes(codigo));
    if (usan.length) await almacen.actualizarVarios('visitantes', usan.map((v) => ({ id: v.id, cambios: { espacio: varios(v.espacio).filter((c) => c !== codigo).join(', ') } })));
    const del = almacen.lista('espaciosMes').filter((e) => claveMes(e.fecha) === mes && e.codigo === codigo);
    if (del.length) await almacen.borrarVarios('espaciosMes', del.map((e) => e.id));
  });
}

// Cuántas visitas del mes tienen marcado ese espacio (para avisar antes de quitarlo).
export const visitasCon = (visitantes, mes, codigo) => visitantes.filter((v) => claveMes(v.fecha) === mes && varios(v.espacio).includes(codigo));
