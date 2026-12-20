// Conexión con Google: inicio de sesión (Google Identity Services) y adaptador que usa una hoja de cálculo
// de Drive como base de datos. Cada colección es una pestaña; la fila 1 son los nombres de campo.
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
import { COLECCIONES } from './schema.js';
import { BORRADO, letra, VISTAS, formulaVista, propiedadesVista, formatoVista, usaPuntoYComa, paraLaHoja } from './vistas.js';

export { BORRADO };

const API = 'https://sheets.googleapis.com/v4/spreadsheets';
const ALCANCE = 'https://www.googleapis.com/auth/spreadsheets';
const CLAVE_TOKEN = 'mudem.token';

export class SesionCaducada extends Error {
  constructor() { super('La sesión de Google ha caducado'); this.name = 'SesionCaducada'; }
}

export class Google {
  static espera = 1000; // ms antes del primer reintento
  constructor(clientId) { this.clientId = clientId; this.cliente = null; this.temporizador = null; this.alCaducar = () => {}; }

  #token() {
    try {
      const t = JSON.parse(sessionStorage.getItem(CLAVE_TOKEN) || 'null');
      return t && t.caduca > Date.now() + 10_000 ? t : null;
    } catch { return null; }
  }
  haySesion() { return !!this.#token(); }
  cerrarSesion() { sessionStorage.removeItem(CLAVE_TOKEN); clearTimeout(this.temporizador); }
  // Cierra la sesión y retira el permiso que se dio a la app (la próxima vez Google lo vuelve a pedir).
  async revocar() {
    const t = this.#token();
    this.cerrarSesion();
    if (!t) return;
    try { await fetch('https://oauth2.googleapis.com/revoke', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: `token=${encodeURIComponent(t.valor)}` }); } catch { /* sin conexión: el permiso caduca solo en una hora */ }
  }

  async #preparar() {
    if (this.cliente) return;
    if (!window.google?.accounts?.oauth2) {
      await new Promise((ok, mal) => {
        const s = document.createElement('script');
        s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
        s.onload = ok; s.onerror = () => mal(new Error('No se pudo cargar el inicio de sesión de Google (¿sin conexión?)'));
        document.head.append(s);
      });
    }
    this.cliente = window.google.accounts.oauth2.initTokenClient({ client_id: this.clientId, scope: ALCANCE, callback: () => {} });
  }

  // Abre (si hace falta) la ventana de Google. Debe llamarse desde un clic para que el navegador no la bloquee.
  async iniciarSesion() {
    await this.#preparar();
    const r = await new Promise((ok, mal) => {
      this.cliente.callback = (resp) => (resp.error ? mal(new Error(resp.error_description || resp.error)) : ok(resp));
      this.cliente.error_callback = (e) => mal(new Error(e.type === 'popup_closed' ? 'Se cerró la ventana de Google sin iniciar sesión' : e.type === 'popup_failed_to_open' ? 'El navegador bloqueó la ventana de Google' : e.message || e.type));
      this.cliente.requestAccessToken({ prompt: '' });
    });
    const caduca = Date.now() + (Number(r.expires_in) || 3600) * 1000;
    sessionStorage.setItem(CLAVE_TOKEN, JSON.stringify({ valor: r.access_token, caduca }));
    this.#programarRenovacion(caduca);
  }

  // Los permisos de Google duran una hora. Poco antes se intenta renovar sin molestar;
  // si el navegador no lo permite, se avisa para que el usuario pulse «Reconectar».
  #programarRenovacion(caduca) {
    clearTimeout(this.temporizador);
    this.temporizador = setTimeout(() => this.iniciarSesion().catch(() => this.alCaducar()), Math.max(caduca - Date.now() - 5 * 60_000, 30_000));
  }
  reanudar() { const t = this.#token(); if (t) this.#programarRenovacion(t.caduca); }

  // Si Google dice «demasiadas peticiones» o «no disponible», espera un poco y lo vuelve a intentar (1 s, 2 s, 4 s).
  async api(ruta, { metodo = 'GET', cuerpo, params } = {}, intento = 0) {
    const t = this.#token();
    if (!t) throw new SesionCaducada();
    const url = new URL(API + ruta);
    for (const [k, v] of Object.entries(params || {})) for (const x of [].concat(v)) url.searchParams.append(k, x);
    let resp;
    try {
      resp = await fetch(url, { method: metodo, headers: { Authorization: `Bearer ${t.valor}`, ...(cuerpo ? { 'Content-Type': 'application/json' } : {}) }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
    } catch { throw new Error('Sin conexión con Google. Comprueba Internet y vuelve a intentarlo.'); }
    if ((resp.status === 429 || resp.status === 503) && intento < 3) {
      await new Promise((ok) => setTimeout(ok, Google.espera * 2 ** intento));
      return this.api(ruta, { metodo, cuerpo, params }, intento + 1);
    }
    if (resp.status === 401) { this.cerrarSesion(); throw new SesionCaducada(); }
    const json = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      const m = json.error?.message || `Error ${resp.status}`;
      if (resp.status === 403) throw new Error(`Google no permite acceder a la hoja con esta cuenta (${m})`);
      if (resp.status === 404) throw new Error('No se encuentra la hoja de cálculo: revisa el ID en Ajustes');
      if (resp.status === 429) throw new Error('Google está recibiendo demasiados cambios seguidos. Espera un minuto y vuelve a intentarlo.');
      throw new Error(m);
    }
    return json;
  }

  // Crea una hoja de cálculo nueva con todas las pestañas y cabeceras. Devuelve su ID.
  async crearBaseDeDatos(titulo) {
    const sheets = Object.values(COLECCIONES).map((def) => ({
      properties: { title: def.hoja, gridProperties: { frozenRowCount: 1 } },
      data: [{ rowData: [{ values: def.campos.map((c) => ({ userEnteredValue: { stringValue: c }, userEnteredFormat: { textFormat: { bold: true } } })) }] }],
    }));
    const r = await this.api('', { metodo: 'POST', cuerpo: { properties: { title: titulo, locale: 'es_ES' }, sheets } });
    return r.spreadsheetId;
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

export class AdaptadorSheets {
  nombre = 'google';
  constructor(google, spreadsheetId) { this.g = google; this.id = spreadsheetId; this.cab = {}; this.hojaId = {}; }

  #api(ruta, op) { return this.g.api(`/${this.id}${ruta}`, op); }

  // Al abrir la app (no en cada actualización): limpiar quita de la hoja las filas borradas y vistas prepara
  // las pestañas de lectura.
  async cargar({ limpiar = false, vistas = false } = {}) {
    const meta = await this.#api('', { params: { fields: 'properties(title,locale),sheets(properties(sheetId,title),protectedRanges(protectedRangeId))' } });
    this.titulo = meta.properties?.title || '';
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

    const datos = await this.leer(Object.keys(COLECCIONES), { limpiar });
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
    const hoja = COLECCIONES[col].hoja, filas = await this.#filas(col), cab = this.cab[col];
    if (regs.some((r) => !filas.has(r.id))) {
      throw Object.assign(new Error('Ese registro ya no está en la hoja de cálculo: lo ha borrado otra persona.'), { name: 'RegistroDesaparecido' });
    }
    const data = regs.flatMap((r, i) => (campos[i] || COLECCIONES[col].campos).filter((c) => c !== 'id' && cab.includes(c))
      .map((c) => ({ range: `'${hoja}'!${letra(cab.indexOf(c))}${filas.get(r.id)}`, values: [[r[c] ?? '']] })));
    if (data.length) await this.#api('/values:batchUpdate', { metodo: 'POST', cuerpo: { valueInputOption: 'RAW', data } });
  }

  // La fila no se quita (las de debajo no se mueven): se vacía y queda marcada como «(borrado)».
  // También se vacían las columnas añadidas a mano: eran de ese registro.
  async borrarVarios(col, ids) {
    const hoja = COLECCIONES[col].hoja, filas = await this.#filas(col);
    const ns = ids.map((id) => filas.get(id)).filter(Boolean); // las que ya no están, ya están borradas
    if (!ns.length) return;
    const vacia = this.cab[col].map((c) => (c === 'id' ? BORRADO : ''));
    await this.#api('/values:batchUpdate', { metodo: 'POST', cuerpo: { valueInputOption: 'RAW', data: ns.map((n) => ({ range: `'${hoja}'!A${n}`, values: [vacia] })) } });
  }
}
