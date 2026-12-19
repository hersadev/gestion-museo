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

// Adaptador de «modo local»: todo se guarda en este navegador.
export class AdaptadorLocal {
  nombre = 'local';
  #clave = (col) => `mudem.datos.${col}`;
  #leer(col) { try { return JSON.parse(localStorage.getItem(this.#clave(col)) || '[]'); } catch { return []; } }
  #escribir(col, l) { localStorage.setItem(this.#clave(col), JSON.stringify(l)); }

  async cargar() { return Object.fromEntries(Object.keys(COLECCIONES).map((c) => [c, this.#leer(c)])); }
  async crear(col, regs) { this.#escribir(col, this.#leer(col).concat(regs)); }
  async actualizarVarios(col, regs) { const m = new Map(regs.map((r) => [r.id, r])); this.#escribir(col, this.#leer(col).map((r) => m.get(r.id) || r)); }
  async borrarVarios(col, ids) { const s = new Set(ids); this.#escribir(col, this.#leer(col).filter((r) => !s.has(r.id))); }
  async reemplazar(col, regs) { this.#escribir(col, regs); }
  borrarTodo() { for (const c of Object.keys(COLECCIONES)) localStorage.removeItem(this.#clave(c)); }
}
