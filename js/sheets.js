// Conexión con la hoja de Drive (a través de su script) y adaptador que la usa como base de datos. Cada colección es
// una pestaña; la fila 1 son los nombres de campo.
//
// Varios ordenadores pueden tener la app abierta a la vez contra la misma hoja. La API de Sheets no tiene
// transacciones: para cambiar o borrar una fila hay que leer primero en qué número de fila está. Si mientras
// tanto otro ordenador quitara una fila de más arriba, todas bajarían un puesto y se escribiría en la de al lado.
// Por eso, mientras se trabaja, ninguna fila cambia de sitio:
//   · Lo nuevo se añade al final (append, que Google hace de una vez).
//   · Al borrar, la fila se vacía y en la columna id queda «(borrado)». No se quita, así que no se mueve nada.
//   · Al cambiar un registro solo se escriben las celdas que cambian: si dos personas tocan campos distintos
//     del mismo registro, se quedan los dos cambios.
// Las filas «(borrado)», todas iguales, se quitan al abrir la app con una sola petición de Google que elimina
// filas repetidas (deleteDuplicates): va por contenido, no por número de fila, así que no puede quitar otra.
// Quitarlas sí sube las de debajo. Por eso, para cambiar o borrar, el script de la hoja busca la fila por el id y
// escribe en ella de una vez, con su cerrojo cogido, el mismo que coge para quitar las filas borradas («mudem:porId»,
// ver servidor/mudem.gs). Con un script de antes, que no lo sabe hacer, la app busca la fila y escribe en dos
// peticiones, como antes, y no quita las filas borradas: así tampoco se puede mover ninguna entre medias.
import { COLECCIONES } from './schema.js';
import { BORRADO, letra, VISTAS, formulaVista, propiedadesVista, formatoVista, usaPuntoYComa, paraLaHoja } from './vistas.js';

export { BORRADO };

// La conexión con la hoja pasa por el script de la hoja (servidor/mudem.gs), publicado como aplicación web: recibe
// cada petición de la API de Sheets con la clave y la hace en nombre del dueño de la hoja. Así nadie inicia sesión con
// Google en la app y no caduca. La dirección del script y la clave se guardan en cada navegador (Ajustes).

export class ClaveIncorrecta extends Error {
  constructor(m = 'La clave no coincide con la del script de la hoja: revísala en Ajustes.') { super(m); this.name = 'ClaveIncorrecta'; }
}

export class ScriptHoja {
  static espera = 1000; // ms antes del primer reintento
  constructor(url, clave) { this.url = url; this.clave = clave; }

  // Una petición a la API de Sheets (ruta dentro de la hoja: '', '/values:batchGet'…), a través del script.
  // Si Google dice «demasiadas peticiones» o «no disponible», espera un poco y lo vuelve a intentar (1 s, 2 s, 4 s).
  async api(ruta, { metodo = 'GET', cuerpo, params } = {}, intento = 0) {
    let resp;
    try {
      resp = await fetch(this.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ clave: this.clave, ruta, metodo, params, cuerpo }) });
    } catch { throw new Error('No se puede conectar con el script de la hoja. Comprueba Internet; si sigue igual, revisa su dirección en Ajustes.'); }
    let status = resp.status, json = await resp.json().catch(() => null);
    // El script contesta siempre 200 con { status, cuerpo }: los de Google.
    if (resp.ok) {
      if (!json || typeof json.status !== 'number') throw new Error('Esa dirección no es la del script de la hoja: revísala en Ajustes.');
      ({ status, cuerpo: json } = json);
    }
    if ((status === 429 || status === 503) && intento < 3) {
      await new Promise((ok) => setTimeout(ok, ScriptHoja.espera * 2 ** intento));
      return this.api(ruta, { metodo, cuerpo, params }, intento + 1);
    }
    if (status === 401) throw new ClaveIncorrecta(json?.error?.message ? `${json.error.message} Revísala en Ajustes.` : undefined);
    if (status < 200 || status >= 300) {
      const m = json?.error?.message || `Error ${status}`;
      if (status === 403) throw new Error(`Google no deja al script acceder a la hoja (${m}). En la hoja: menú MUDEM → Comprobar la conexión.`);
      if (status === 404) throw new Error('No se encuentra el script de la hoja: revisa su dirección en Ajustes');
      if (status === 429) throw new Error('Google está recibiendo demasiados cambios seguidos. Espera un minuto y vuelve a intentarlo.');
      throw new Error(m);
    }
    return json;
  }
}

const rango = (hoja, a1) => encodeURIComponent(`'${hoja}'!${a1}`);

// Si alguien escribe a mano una fecha u hora en la hoja, Google la guarda como número de serie
// (días desde el 30/12/1899; la hora es la fracción del día). La app trabaja con 'AAAA-MM-DD' y 'HH:MM'.
const CAMPOS_FECHA = new Set(['fecha']), CAMPOS_HORA = new Set(['hora']);
const desdeSerie = (c, v) => {
  if (typeof v !== 'number' || !Number.isFinite(v)) return v;
  if (CAMPOS_FECHA.has(c)) return new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86_400_000).toISOString().slice(0, 10);
  if (CAMPOS_HORA.has(c)) { const min = Math.round((v - Math.floor(v)) * 1440) % 1440; return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`; }
  return v;
};

const esScriptAntiguo = (e) => /^Operación no permitida: \S+ mudem:porId/.test(e?.message || '');

export class AdaptadorSheets {
  nombre = 'google';
  constructor(conexion) { this.c = conexion; this.cab = {}; this.hojaId = {}; }
  // true: el script de la hoja sabe escribir por id; false: es de antes (hay que actualizarlo); null: aún no se sabe.
  porId = null;
  get scriptAntiguo() { return this.porId === false; }

  // Pregunta al script si sabe escribir por id (una petición sin escrituras: contesta enseguida).
  async #comprobarScript() {
    try { await this.#api('mudem:porId', { metodo: 'POST', cuerpo: { hoja: COLECCIONES.visitantes.hoja, columnaId: 'A', escrituras: [] } }); this.porId = true; }
    catch (e) { if (esScriptAntiguo(e)) this.porId = false; /* si falla por otra cosa, se sabrá al escribir */ }
  }

  // Escribe por id con el script. Devuelve los ids que no están en la hoja, o null si el script es de antes.
  async #escribirPorId(col, escrituras, todos) {
    if (this.porId === false) return null;
    const def = COLECCIONES[col];
    try {
      const r = await this.#api('mudem:porId', { metodo: 'POST', cuerpo: { hoja: def.hoja, columnaId: letra(this.cab[col].indexOf('id')), todos, escrituras } });
      this.porId = true;
      return r.faltan || [];
    } catch (e) { if (!esScriptAntiguo(e)) throw e; this.porId = false; return null; }
  }

  #api(ruta, op) { return this.c.api(ruta, op); }

  // Al abrir la app (no en cada actualización): limpiar quita de la hoja las filas borradas y vistas prepara
  // las pestañas de lectura. rapido (la relectura automática, cada pocos segundos): si ya se conocen las pestañas,
  // lee solo los datos, en una petición en vez de dos, para no gastar el cupo diario del script.
  async cargar({ limpiar = false, vistas = false, rapido = false } = {}) {
    if (rapido && Object.keys(this.hojaId).length) return this.leer(Object.keys(COLECCIONES));
    // A la vez, se pregunta al script si sabe escribir por id: de eso depende quitar o no las filas borradas.
    const [meta] = await Promise.all([
      this.#api('', { params: { fields: 'spreadsheetUrl,properties(title,locale),sheets(properties(sheetId,title),protectedRanges(protectedRangeId))' } }),
      this.porId === null ? this.#comprobarScript() : null]);
    this.titulo = meta.properties?.title || '';
    this.enlace = meta.spreadsheetUrl || '';
    this.puntoYComa = usaPuntoYComa(meta.properties?.locale);
    this.protegidas = new Set();
    for (const s of meta.sheets || []) {
      this.hojaId[s.properties.title] = s.properties.sheetId;
      if (s.protectedRanges?.length) this.protegidas.add(s.properties.title);
    }

    // Pestañas que faltan: se crean.
    const faltan = Object.entries(COLECCIONES).filter(([, def]) => !(def.hoja in this.hojaId));
    if (faltan.length) {
      const r = await this.#api(':batchUpdate', { metodo: 'POST', cuerpo: { requests: faltan.map(([, def]) => ({ addSheet: { properties: { title: def.hoja, gridProperties: { frozenRowCount: 1 } } } })) } });
      r.replies.forEach((rep, i) => { this.hojaId[faltan[i][1].hoja] = rep.addSheet.properties.sheetId; });
    }

    const datos = await this.leer(Object.keys(COLECCIONES), { limpiar: limpiar && this.porId === true });
    // Son solo para leer en Drive: si fallan, la app funciona igual.
    if (vistas) await this.#prepararVistas().catch((e) => console.warn('No se han podido preparar las pestañas de lectura', e));
    return datos;
  }

  // Crea las pestañas de lectura que falten (ver vistas.js) y escribe sus fórmulas con las columnas de ahora.
  // Les da formato a las nuevas y a las que no lo tengan: el formato va en un solo envío con la protección, así que
  // una pestaña sin protección es que se quedó sin formato (p. ej. porque Google lo rechazó antes de existir
  // paraLaHoja). Si alguien le quita la protección a mano, se le vuelve a poner con el formato al abrir la app.
  async #prepararVistas() {
    const faltan = VISTAS.filter((v) => !(v.hoja in this.hojaId));
    if (faltan.length) {
      const r = await this.#api(':batchUpdate', { metodo: 'POST', cuerpo: { requests: faltan.map((v) => ({ addSheet: { properties: propiedadesVista(v) } })) } });
      r.replies.forEach((rep, i) => { this.hojaId[faltan[i].hoja] = rep.addSheet.properties.sheetId; });
    }
    const sinFormato = VISTAS.filter((v) => faltan.includes(v) || !this.protegidas.has(v.hoja));
    const formulas = VISTAS.map((v) => ({ updateCells: {
      range: { sheetId: this.hojaId[v.hoja], startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: 1 },
      rows: [{ values: [{ userEnteredValue: { formulaValue: paraLaHoja(formulaVista(v, this.cab[v.col]), this.puntoYComa) } }] }], fields: 'userEnteredValue' } }));
    await this.#api(':batchUpdate', { metodo: 'POST', cuerpo: { requests: [...sinFormato.flatMap((v) => formatoVista(this.hojaId[v.hoja], this.puntoYComa)), ...formulas] } });
    for (const v of sinFormato) this.protegidas.add(v.hoja);
  }

  // Lee de nuevo solo esas pestañas (todas en una petición).
  async leer(nombres, { limpiar = false } = {}) {
    const cols = nombres.map((c) => [c, COLECCIONES[c]]);
    const r = await this.#api('/values:batchGet', { params: { ranges: cols.map(([, def]) => `'${def.hoja}'`), valueRenderOption: 'UNFORMATTED_VALUE', majorDimension: 'ROWS' } });
    const datos = {}, cabeceras = [], aLimpiar = [];
    cols.forEach(([col, def], i) => {
      const filas = r.valueRanges[i].values || [];
      const cab = (filas[0] || []).map((c) => String(c).trim());
      // Campos que no están en la cabecera (pestaña nueva o columna borrada): se añaden al final.
      const nuevos = def.campos.filter((c) => !cab.includes(c));
      if (nuevos.length) { cab.push(...nuevos); cabeceras.push({ range: `'${def.hoja}'!A1`, values: [cab] }); }
      this.cab[col] = cab;
      const regs = filas.slice(1).map((f) => Object.fromEntries(cab.map((c, j) => [c, desdeSerie(c, f[j] ?? '')])));
      datos[col] = regs.filter((reg) => reg.id !== '' && reg.id !== BORRADO);
      // Merece la pena limpiar si hay al menos dos filas iguales que sobran (borradas o en blanco).
      const borradas = regs.filter((reg) => reg.id === BORRADO).length, blancas = filas.slice(1).filter((f) => !f.some((v) => v !== '' && v != null)).length;
      if (borradas > 1 || blancas > 1) aLimpiar.push(this.hojaId[def.hoja]);
    });
    if (cabeceras.length) await this.#api('/values:batchUpdate', { metodo: 'POST', cuerpo: { valueInputOption: 'RAW', data: cabeceras } });
    if (limpiar && aLimpiar.length) await this.#quitarRepetidas(aLimpiar);
    return datos;
  }

  // Quita las filas idénticas a otra anterior (comparando la fila entera): las «(borrado)» salvo una, las
  // filas en blanco salvo una y las copiadas tal cual a mano. Ningún registro de la app es idéntico a otro,
  // porque cada uno tiene su id. Lo hace Google de una vez, por contenido.
  async #quitarRepetidas(sheetIds) {
    await this.#api(':batchUpdate', { metodo: 'POST', cuerpo: { requests: sheetIds.map((sheetId) => ({ deleteDuplicates: { range: { sheetId, startRowIndex: 1 } } })) } });
  }

  // Para después de borrar mucho de golpe (importar, restaurar una copia).
  async limpiar(nombres) {
    if (this.porId !== true) return; // con un script de antes, las filas borradas se quedan (ver arriba)
    const ids = nombres.map((c) => this.hojaId[COLECCIONES[c].hoja]).filter((x) => x != null);
    if (ids.length) await this.#quitarRepetidas(ids);
  }

  // Fila en el orden de columnas de la pestaña. Las columnas añadidas a mano por alguien no se tocan (null).
  #fila(col, reg) {
    const campos = COLECCIONES[col].campos;
    return this.cab[col].map((c) => (campos.includes(c) ? reg[c] ?? '' : null));
  }

  // Número de fila de cada id, leído justo antes de escribir. Entre esta lectura y la escritura no se mueve
  // ninguna fila: ni este ordenador ni otro quitan filas mientras se trabaja (solo al abrir la app; ver arriba).
  async #filas(col) {
    const hoja = COLECCIONES[col].hoja, L = letra(this.cab[col].indexOf('id'));
    const r = await this.#api(`/values/${rango(hoja, `${L}:${L}`)}`, { params: { valueRenderOption: 'UNFORMATTED_VALUE' } });
    const filas = new Map();
    (r.values || []).forEach((f, i) => { const id = String(f[0] ?? ''); if (i > 0 && id && id !== BORRADO && !filas.has(id)) filas.set(id, i + 1); });
    return filas;
  }

  async crear(col, regs) {
    // INSERT_ROWS: aunque alguien haya dejado filas en blanco en medio de la hoja, nunca se pisa nada.
    await this.#api(`/values/${rango(COLECCIONES[col].hoja, 'A1')}:append`, { metodo: 'POST', params: { valueInputOption: 'RAW', insertDataOption: 'INSERT_ROWS' }, cuerpo: { values: regs.map((r) => this.#fila(col, r)) } });
  }

  // campos[i]: los campos que cambian en regs[i] (sin él, todos). Solo se escriben esas celdas.
  async actualizarVarios(col, regs, campos = []) {
    const hoja = COLECCIONES[col].hoja, cab = this.cab[col];
    const celdas = regs.flatMap((r, i) => (campos[i] || COLECCIONES[col].campos).filter((c) => c !== 'id' && cab.includes(c))
      .map((c) => ({ id: r.id, columna: letra(cab.indexOf(c)), valores: [[r[c] ?? '']] })));
    const desaparecido = () => Object.assign(new Error('Ese registro ya no está en la hoja de cálculo: lo ha borrado otra persona.'), { name: 'RegistroDesaparecido' });
    if (celdas.length) {
      // todos: si otra persona ha borrado alguno, no se escribe ninguno.
      const faltan = await this.#escribirPorId(col, celdas, true);
      if (faltan) { if (faltan.length) throw desaparecido(); return; }
    }
    // Script de antes: se busca la fila y se escribe después.
    const filas = await this.#filas(col);
    if (regs.some((r) => !filas.has(r.id))) throw desaparecido();
    const data = celdas.map((x) => ({ range: `'${hoja}'!${x.columna}${filas.get(x.id)}`, values: x.valores }));
    if (data.length) await this.#api('/values:batchUpdate', { metodo: 'POST', cuerpo: { valueInputOption: 'RAW', data } });
  }

  // La fila no se quita (las de debajo no se mueven): se vacía y queda marcada como «(borrado)».
  // También se vacían las columnas añadidas a mano: eran de ese registro.
  async borrarVarios(col, ids) {
    const hoja = COLECCIONES[col].hoja, vacia = this.cab[col].map((c) => (c === 'id' ? BORRADO : ''));
    // Las que ya no están, ya están borradas.
    if (ids.length && await this.#escribirPorId(col, ids.map((id) => ({ id, columna: 'A', valores: [vacia] })), false)) return;
    const filas = await this.#filas(col);
    const ns = ids.map((id) => filas.get(id)).filter(Boolean);
    if (!ns.length) return;
    await this.#api('/values:batchUpdate', { metodo: 'POST', cuerpo: { valueInputOption: 'RAW', data: ns.map((n) => ({ range: `'${hoja}'!A${n}`, values: [vacia] })) } });
  }
}
