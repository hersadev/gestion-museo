// Almacén de datos en memoria. Las pantallas leen de aquí; cada cambio se aplica al momento
// y se envía al adaptador (navegador o Google Sheets). Si el guardado falla, el cambio se deshace.
import { COLECCIONES, normalizar, nuevoId } from './schema.js';

export class Almacen {
  constructor(adaptador) {
    this.adaptador = adaptador;
    this.datos = Object.fromEntries(Object.keys(COLECCIONES).map((c) => [c, []]));
    this.oyentes = new Set();
    this.cargadoEn = 0;
    this.pendientes = 0;
  }

  alCambiar(fn) { this.oyentes.add(fn); return () => this.oyentes.delete(fn); }
  // tipo 'datos': han cambiado los registros · tipo 'estado': solo cambia el indicador de guardado
  avisar(tipo = 'datos') { for (const fn of this.oyentes) fn(tipo); }

  async cargar() {
    const d = await this.adaptador.cargar();
    for (const col of Object.keys(COLECCIONES)) this.datos[col] = (d[col] || []).filter((r) => r.id).map((r) => normalizar(col, r));
    this.cargadoEn = Date.now();
    this.avisar();
  }

  lista(col) { return this.datos[col]; }

  // Aplica el cambio en memoria, lo guarda y, si falla, restaura la copia anterior.
  async #guardar(col, aplicar, enviar) {
    const antes = this.datos[col];
    this.datos[col] = aplicar([...antes]);
    this.pendientes++; this.avisar('datos');
    try { await enviar(); this.pendientes--; this.avisar('estado'); }
    catch (e) { this.datos[col] = antes; this.pendientes--; this.avisar('datos'); throw e; }
  }

  async crear(col, reg) { return (await this.crearVarios(col, [reg]))[0]; }

  async crearVarios(col, regs) {
    const nuevos = regs.map((r) => normalizar(col, { ...r, id: r.id || nuevoId() }));
    if (nuevos.length) await this.#guardar(col, (l) => l.concat(nuevos), () => this.adaptador.crear(col, nuevos));
    return nuevos;
  }

  async actualizar(col, id, cambios) {
    const actual = this.datos[col].find((r) => r.id === id);
    if (!actual) throw new Error('El registro ya no existe');
    const nuevo = normalizar(col, { ...actual, ...cambios, id });
    await this.#guardar(col, (l) => l.map((r) => (r.id === id ? nuevo : r)), () => this.adaptador.actualizar(col, nuevo));
    return nuevo;
  }

  async borrar(col, id) {
    await this.#guardar(col, (l) => l.filter((r) => r.id !== id), () => this.adaptador.borrar(col, id));
  }

  async reemplazar(col, regs) {
    const nuevos = regs.map((r) => normalizar(col, { ...r, id: r.id || nuevoId() }));
    await this.#guardar(col, () => nuevos, () => this.adaptador.reemplazar(col, nuevos));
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
  async actualizar(col, reg) { this.#escribir(col, this.#leer(col).map((r) => (r.id === reg.id ? reg : r))); }
  async borrar(col, id) { this.#escribir(col, this.#leer(col).filter((r) => r.id !== id)); }
  async reemplazar(col, regs) { this.#escribir(col, regs); }
  borrarTodo() { for (const c of Object.keys(COLECCIONES)) localStorage.removeItem(this.#clave(c)); }
}
