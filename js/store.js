// Almacén de datos en memoria. Las pantallas leen de aquí; cada cambio se aplica al momento
// y se envía al adaptador (navegador o Google Sheets). Si el guardado falla, se deshace solo ese cambio.
// Los envíos van en cola, de uno en uno y en orden, para que dos escrituras nunca se crucen.
import { COLECCIONES, normalizar, nuevoId } from './schema.js';

export class Almacen {
  constructor(adaptador) {
    this.adaptador = adaptador;
    this.datos = Object.fromEntries(Object.keys(COLECCIONES).map((c) => [c, []]));
    this.oyentes = new Set();
    this.cargadoEn = 0;
    this.pendientes = 0;
    this.cola = Promise.resolve();
    this.enLote = 0;
    this.avisoGuardado = null;
  }

  alCambiar(fn) { this.oyentes.add(fn); return () => this.oyentes.delete(fn); }
  // tipo 'datos': han cambiado los registros · tipo 'estado': solo cambia el indicador de guardado
  avisar(tipo = 'datos') {
    if (this.enLote) { if (tipo === 'datos' || !this.avisoGuardado) this.avisoGuardado = tipo; return; }
    for (const fn of this.oyentes) fn(tipo);
  }

  /** Agrupa varios cambios: las pantallas se redibujan una sola vez, al terminar. */
  async lote(fn) {
    this.enLote++;
    try { return await fn(); } finally {
      if (--this.enLote === 0 && this.avisoGuardado) { const t = this.avisoGuardado; this.avisoGuardado = null; this.avisar(t); }
    }
  }

  async cargar() {
    const d = await this.adaptador.cargar();
    for (const col of Object.keys(COLECCIONES)) {
      // Si una fila se duplicó (p. ej. copiada a mano en la hoja), cuenta una sola vez.
      const vistos = new Set();
      this.datos[col] = (d[col] || []).filter((r) => r.id && !vistos.has(String(r.id)) && vistos.add(String(r.id))).map((r) => normalizar(col, r));
    }
    this.cargadoEn = Date.now();
    this.avisar();
  }

  lista(col) { return this.datos[col]; }

  #encolar(enviar) { const p = this.cola.then(enviar); this.cola = p.catch(() => {}); return p; }

  // Aplica el cambio en memoria, lo pone en la cola de envío y, si falla, lo deshace (sin tocar los demás cambios).
  async #guardar(col, aplicar, deshacer, enviar) {
    this.datos[col] = aplicar(this.datos[col]);
    this.pendientes++; this.avisar('datos');
    try { await this.#encolar(enviar); this.pendientes--; this.avisar('estado'); }
    catch (e) { this.datos[col] = deshacer(this.datos[col]); this.pendientes--; this.avisar('datos'); throw e; }
  }

  async crear(col, reg) { return (await this.crearVarios(col, [reg]))[0]; }

  async crearVarios(col, regs) {
    const nuevos = regs.map((r) => normalizar(col, { ...r, id: r.id || nuevoId() }));
    if (!nuevos.length) return nuevos;
    const ids = new Set(nuevos.map((r) => r.id));
    await this.#guardar(col, (l) => l.concat(nuevos), (l) => l.filter((r) => !ids.has(r.id)), () => this.adaptador.crear(col, nuevos));
    return nuevos;
  }

  async actualizar(col, id, cambios) { return (await this.actualizarVarios(col, [{ id, cambios }]))[0]; }

  /** lista = [{ id, cambios }]. Todo va en un solo envío. */
  async actualizarVarios(col, lista) {
    const porId = new Map();
    for (const { id, cambios } of lista) porId.set(id, { ...porId.get(id), ...cambios });
    const nuevos = new Map(), previos = new Map();
    for (const [id, cambios] of porId) {
      const actual = this.datos[col].find((r) => r.id === id);
      if (!actual) throw new Error('El registro ya no existe');
      nuevos.set(id, normalizar(col, { ...actual, ...cambios, id }));
      previos.set(id, Object.fromEntries(Object.keys(cambios).filter((k) => k in actual).map((k) => [k, actual[k]])));
    }
    if (!nuevos.size) return [];
    await this.#guardar(col,
      (l) => l.map((r) => nuevos.get(r.id) || r),
      // Al deshacer solo se restauran los campos que tocó este cambio.
      (l) => l.map((r) => (previos.has(r.id) ? { ...r, ...previos.get(r.id) } : r)),
      () => this.adaptador.actualizarVarios(col, [...nuevos.values()]));
    return [...nuevos.values()];
  }

  async borrar(col, id) { return this.borrarVarios(col, [id]); }

  async borrarVarios(col, ids) {
    const quitar = new Set(ids);
    const quitados = this.datos[col].map((r, i) => [i, r]).filter(([, r]) => quitar.has(r.id));
    if (!quitados.length) return;
    await this.#guardar(col,
      (l) => l.filter((r) => !quitar.has(r.id)),
      (l) => { const x = [...l]; for (const [i, r] of quitados) if (!x.some((y) => y.id === r.id)) x.splice(Math.min(i, x.length), 0, r); return x; },
      () => this.adaptador.borrarVarios(col, quitados.map(([, r]) => r.id)));
  }

  async reemplazar(col, regs) {
    const nuevos = regs.map((r) => normalizar(col, { ...r, id: r.id || nuevoId() }));
    const antes = this.datos[col];
    await this.#guardar(col, () => nuevos, () => antes, () => this.adaptador.reemplazar(col, nuevos));
  }
}

// Adaptador de «modo local»: todo se guarda en este navegador, en IndexedDB.
// Cada cambio escribe solo los registros afectados (no la colección entera) y el espacio disponible es de cientos
// de MB, no los ~5 MB de localStorage. Lo que hubiera de versiones anteriores en localStorage se mueve aquí la
// primera vez. Si el navegador no tiene IndexedDB, se sigue usando localStorage.
const BD = 'mudem', ALMACEN = 'registros';
const clave = (col, id) => `${col}\u0000${id}`;
const LLENO = 'El almacenamiento de este navegador está lleno. Descarga una copia de seguridad y conecta la app con Google Drive (Ajustes).';
const traducir = (e) => (e?.name === 'QuotaExceededError' ? new Error(LLENO) : e instanceof Error ? e : new Error(String(e?.message || e || 'Error al guardar en el navegador')));
const pedir = (r) => new Promise((ok, mal) => { r.onsuccess = () => ok(r.result); r.onerror = () => mal(traducir(r.error)); });

export class AdaptadorLocal {
  nombre = 'local';
  #bd = null;
  #respaldo = false; // true: este navegador no tiene IndexedDB y se usa localStorage

  async #abrir() {
    if (this.#bd || this.#respaldo) return this.#bd;
    try {
      if (!globalThis.indexedDB) throw new Error('sin IndexedDB');
      const r = indexedDB.open(BD, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(ALMACEN).createIndex('col', 'col');
      this.#bd = await pedir(r);
      this.#bd.onversionchange = () => { this.#bd.close(); this.#bd = null; };
    } catch { this.#respaldo = true; }
    return this.#bd;
  }

  // Ejecuta fn(almacén) en una transacción y espera a que quede escrita en disco.
  async #tx(modo, fn) {
    const bd = await this.#abrir();
    return new Promise((ok, mal) => {
      const t = bd.transaction(ALMACEN, modo);
      let res;
      t.oncomplete = () => ok(res);
      t.onerror = () => mal(traducir(t.error));
      t.onabort = () => mal(traducir(t.error || new Error('No se ha podido guardar en el navegador')));
      res = fn(t.objectStore(ALMACEN));
    });
  }

  #ls = (col) => `mudem.datos.${col}`;
  #leerLS(col) { try { return JSON.parse(localStorage.getItem(this.#ls(col)) || '[]'); } catch { return []; } }
  #escribirLS(col, l) { try { localStorage.setItem(this.#ls(col), JSON.stringify(l)); } catch (e) { throw traducir(e); } }

  async cargar() {
    await this.#abrir();
    if (this.#respaldo) return Object.fromEntries(Object.keys(COLECCIONES).map((c) => [c, this.#leerLS(c)]));
    // Datos de la versión anterior (localStorage): se pasan a IndexedDB y, ya guardados, se borran de allí.
    const antiguos = Object.keys(COLECCIONES).filter((c) => { try { return localStorage.getItem(this.#ls(c)) != null; } catch { return false; } });
    if (antiguos.length) {
      await this.#tx('readwrite', (s) => { for (const c of antiguos) for (const r of this.#leerLS(c)) if (r?.id) s.put({ col: c, reg: r }, clave(c, r.id)); });
      for (const c of antiguos) localStorage.removeItem(this.#ls(c));
    }
    const todo = await this.#tx('readonly', (s) => s.getAll()); // la petición: su resultado ya está al completarse
    const datos = Object.fromEntries(Object.keys(COLECCIONES).map((c) => [c, []]));
    for (const { col, reg } of todo.result) if (datos[col]) datos[col].push(reg);
    return datos;
  }

  async crear(col, regs) {
    if (this.#respaldo) return this.#escribirLS(col, this.#leerLS(col).concat(regs));
    await this.#tx('readwrite', (s) => { for (const r of regs) s.put({ col, reg: r }, clave(col, r.id)); });
  }

  async actualizarVarios(col, regs) {
    if (this.#respaldo) { const m = new Map(regs.map((r) => [r.id, r])); return this.#escribirLS(col, this.#leerLS(col).map((r) => m.get(r.id) || r)); }
    await this.#tx('readwrite', (s) => { for (const r of regs) s.put({ col, reg: r }, clave(col, r.id)); });
  }

  async borrarVarios(col, ids) {
    if (this.#respaldo) { const q = new Set(ids); return this.#escribirLS(col, this.#leerLS(col).filter((r) => !q.has(r.id))); }
    await this.#tx('readwrite', (s) => { for (const id of ids) s.delete(clave(col, id)); });
  }

  async reemplazar(col, regs) {
    if (this.#respaldo) return this.#escribirLS(col, regs);
    // Todo en la misma transacción: o se queda la colección nueva entera o la de antes, nunca a medias.
    await this.#tx('readwrite', (s) => {
      s.index('col').openKeyCursor(IDBKeyRange.only(col)).onsuccess = (e) => {
        const c = e.target.result;
        if (c) { s.delete(c.primaryKey); c.continue(); } else for (const r of regs) s.put({ col, reg: r }, clave(col, r.id));
      };
    });
  }

  // Borra todos los datos de este navegador (no toca la hoja de Drive).
  async borrarTodo() {
    for (const c of Object.keys(COLECCIONES)) { try { localStorage.removeItem(this.#ls(c)); } catch { /* */ } }
    this.#bd?.close(); this.#bd = null;
    if (globalThis.indexedDB) await pedir(indexedDB.deleteDatabase(BD)).catch(() => {});
  }
}

/** Espacio que usa la web en este navegador y el disponible, en bytes (si el navegador lo sabe). */
export async function espacioLocal() {
  try { const e = await navigator.storage?.estimate?.(); return e ? { usado: e.usage || 0, total: e.quota || 0 } : null; } catch { return null; }
}
