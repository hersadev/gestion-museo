// Conexión con Google: inicio de sesión (Google Identity Services) y adaptador que usa una hoja de cálculo
// de Drive como base de datos. Cada colección es una pestaña; la fila 1 son los nombres de campo.
import { COLECCIONES } from './schema.js';

const API = 'https://sheets.googleapis.com/v4/spreadsheets';
const ALCANCE = 'https://www.googleapis.com/auth/spreadsheets';
const CLAVE_TOKEN = 'mudem.token';

export class SesionCaducada extends Error {
  constructor() { super('La sesión de Google ha caducado'); this.name = 'SesionCaducada'; }
}

export class Google {
  constructor(clientId) { this.clientId = clientId; this.cliente = null; this.temporizador = null; this.alCaducar = () => {}; }

  #token() {
    try {
      const t = JSON.parse(sessionStorage.getItem(CLAVE_TOKEN) || 'null');
      return t && t.caduca > Date.now() + 10_000 ? t : null;
    } catch { return null; }
  }
  haySesion() { return !!this.#token(); }
  cerrarSesion() { sessionStorage.removeItem(CLAVE_TOKEN); clearTimeout(this.temporizador); }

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

  async api(ruta, { metodo = 'GET', cuerpo, params } = {}) {
    const t = this.#token();
    if (!t) throw new SesionCaducada();
    const url = new URL(API + ruta);
    for (const [k, v] of Object.entries(params || {})) for (const x of [].concat(v)) url.searchParams.append(k, x);
    let resp;
    try {
      resp = await fetch(url, { method: metodo, headers: { Authorization: `Bearer ${t.valor}`, ...(cuerpo ? { 'Content-Type': 'application/json' } : {}) }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
    } catch { throw new Error('Sin conexión con Google. Comprueba Internet y vuelve a intentarlo.'); }
    if (resp.status === 401) { this.cerrarSesion(); throw new SesionCaducada(); }
    const json = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      const m = json.error?.message || `Error ${resp.status}`;
      if (resp.status === 403) throw new Error(`Google no permite acceder a la hoja con esta cuenta (${m})`);
      if (resp.status === 404) throw new Error('No se encuentra la hoja de cálculo: revisa el ID en Ajustes');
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

const letra = (i) => (i < 26 ? '' : String.fromCharCode(64 + Math.floor(i / 26))) + String.fromCharCode(65 + (i % 26));
const rango = (hoja, a1) => encodeURIComponent(`'${hoja}'!${a1}`);

export class AdaptadorSheets {
  nombre = 'google';
  constructor(google, spreadsheetId) { this.g = google; this.id = spreadsheetId; this.cab = {}; this.hojaId = {}; }

  #api(ruta, op) { return this.g.api(`/${this.id}${ruta}`, op); }

  async cargar() {
    const cols = Object.entries(COLECCIONES);
    const meta = await this.#api('', { params: { fields: 'properties.title,sheets.properties(sheetId,title)' } });
    this.titulo = meta.properties?.title || '';
    for (const s of meta.sheets || []) this.hojaId[s.properties.title] = s.properties.sheetId;

    // Pestañas que faltan: se crean.
    const faltan = cols.filter(([, def]) => !(def.hoja in this.hojaId));
    if (faltan.length) {
      const r = await this.#api(':batchUpdate', { metodo: 'POST', cuerpo: { requests: faltan.map(([, def]) => ({ addSheet: { properties: { title: def.hoja, gridProperties: { frozenRowCount: 1 } } } })) } });
      r.replies.forEach((rep, i) => { this.hojaId[faltan[i][1].hoja] = rep.addSheet.properties.sheetId; });
    }

    const r = await this.#api('/values:batchGet', { params: { ranges: cols.map(([, def]) => `'${def.hoja}'`), valueRenderOption: 'UNFORMATTED_VALUE', majorDimension: 'ROWS' } });
    const datos = {}, cabeceras = [];
    cols.forEach(([col, def], i) => {
      const filas = r.valueRanges[i].values || [];
      const cab = (filas[0] || []).map((c) => String(c).trim());
      // Campos que no están en la cabecera (pestaña nueva o columna borrada): se añaden al final.
      const nuevos = def.campos.filter((c) => !cab.includes(c));
      if (nuevos.length) { cab.push(...nuevos); cabeceras.push({ range: `'${def.hoja}'!A1`, values: [cab] }); }
      this.cab[col] = cab;
      datos[col] = filas.slice(1).map((f) => Object.fromEntries(cab.map((c, j) => [c, f[j] ?? '']))).filter((reg) => reg.id !== '');
    });
    if (cabeceras.length) await this.#api('/values:batchUpdate', { metodo: 'POST', cuerpo: { valueInputOption: 'RAW', data: cabeceras } });
    return datos;
  }

  // Fila en el orden de columnas de la pestaña. Las columnas añadidas a mano por alguien no se tocan (null).
  #fila(col, reg) {
    const campos = COLECCIONES[col].campos;
    return this.cab[col].map((c) => (campos.includes(c) ? reg[c] ?? '' : null));
  }

  async #numeroDeFila(col, id) {
    const hoja = COLECCIONES[col].hoja, L = letra(this.cab[col].indexOf('id'));
    const r = await this.#api(`/values/${rango(hoja, `${L}:${L}`)}`, { params: { valueRenderOption: 'UNFORMATTED_VALUE' } });
    const i = (r.values || []).findIndex((f) => String(f[0] ?? '') === id);
    if (i < 1) throw new Error('Ese registro ya no está en la hoja de cálculo (¿lo ha borrado otra persona?). Pulsa «Actualizar».');
    return i + 1;
  }

  async crear(col, regs) {
    // INSERT_ROWS: aunque alguien haya dejado filas en blanco en medio de la hoja, nunca se pisa nada.
    await this.#api(`/values/${rango(COLECCIONES[col].hoja, 'A1')}:append`, { metodo: 'POST', params: { valueInputOption: 'RAW', insertDataOption: 'INSERT_ROWS' }, cuerpo: { values: regs.map((r) => this.#fila(col, r)) } });
  }

  async actualizar(col, reg) {
    const n = await this.#numeroDeFila(col, reg.id);
    await this.#api(`/values/${rango(COLECCIONES[col].hoja, `A${n}`)}`, { metodo: 'PUT', params: { valueInputOption: 'RAW' }, cuerpo: { values: [this.#fila(col, reg)] } });
  }

  async borrar(col, id) {
    const n = await this.#numeroDeFila(col, id);
    await this.#api(':batchUpdate', { metodo: 'POST', cuerpo: { requests: [{ deleteDimension: { range: { sheetId: this.hojaId[COLECCIONES[col].hoja], dimension: 'ROWS', startIndex: n - 1, endIndex: n } } }] } });
  }

  async reemplazar(col, regs) {
    const hoja = COLECCIONES[col].hoja;
    // Vacía todo menos la cabecera (updateCells sin datos borra los valores del rango).
    await this.#api(':batchUpdate', { metodo: 'POST', cuerpo: { requests: [{ updateCells: { range: { sheetId: this.hojaId[hoja], startRowIndex: 1 }, fields: 'userEnteredValue' } }] } });
    if (regs.length) await this.#api(`/values/${rango(hoja, 'A1')}:append`, { metodo: 'POST', params: { valueInputOption: 'RAW' }, cuerpo: { values: regs.map((r) => this.#fila(col, r)) } });
  }
}
