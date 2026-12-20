// Prueba el script de la hoja (servidor/mudem.gs) por su cuenta, con lo de Apps Script imitado: que sin la clave no
// hace nada, que solo deja pasar las operaciones que usa la app y que la app entiende lo que contesta.
// Uso: node tests/script.mjs
import assert from 'node:assert/strict';
import { script, URL_SCRIPT, CLAVE, respuestaScript } from './hoja-falsa.mjs';
import { ScriptHoja, ClaveIncorrecta } from '../js/sheets.js';

ScriptHoja.espera = 1;
let llamadas = [];
const google = (url, metodo, cuerpo) => { llamadas.push({ url, metodo, cuerpo }); return { status: 200, datos: { bien: true } }; };
const peticion = (p) => JSON.stringify({ clave: CLAVE, metodo: 'GET', ...p });

// 1. Con la clave, hace la petición a la API de Sheets sobre su hoja y devuelve lo que contesta Google.
{
  const gs = script(google); llamadas = [];
  assert.deepEqual(gs.post(peticion({ ruta: '/values:batchGet', params: { ranges: ["'Visitantes'", "'Planning por mes'!A1:B"], valueRenderOption: 'UNFORMATTED_VALUE' } })), { status: 200, cuerpo: { bien: true } });
  assert.equal(llamadas.length, 1);
  assert.equal(llamadas[0].url, "https://sheets.googleapis.com/v4/spreadsheets/ID/values:batchGet?ranges='Visitantes'&ranges='Planning%20por%20mes'!A1%3AB&valueRenderOption=UNFORMATTED_VALUE", 'cada rango, repetido y bien escrito');
  gs.post(peticion({ ruta: '/values/%27Planning%27!A1:append', metodo: 'POST', params: { valueInputOption: 'RAW' }, cuerpo: { values: [['a']] } }));
  assert.equal(llamadas[1].metodo, 'POST');
  assert.deepEqual(llamadas[1].cuerpo, { values: [['a']] }, 'el cuerpo llega tal cual');
  assert.deepEqual(gs.get(), { status: 200, cuerpo: { app: 'mudem' } }, 'abierta en el navegador, dice que es el script de MUDEM');
}

// 2. Sin la clave o con otra, no llama a Google.
{
  const gs = script(google); llamadas = [];
  assert.equal(gs.post(peticion({ ruta: '', clave: 'otra' })).status, 401);
  assert.equal(gs.post(JSON.stringify({ ruta: '' })).status, 401, 'sin clave');
  assert.equal(gs.post('no es json').status, 400);
  const sinClave = script(google, { clave: null });
  const r = sinClave.post(peticion({ ruta: '' }));
  assert.equal(r.status, 500, 'si el script aún no tiene clave, no vale ninguna');
  assert.match(r.cuerpo.error.message, /menú MUDEM/, 'y dice cómo crearla');
  assert.equal(llamadas.length, 0);
}

// 3. Solo las operaciones que usa la app.
{
  const gs = script(google); llamadas = [];
  const no = (p, que) => assert.equal(gs.post(peticion(p)).status, 400, que);
  no({ ruta: '/../../otra-hoja' }, 'otra ruta');
  no({ ruta: '/values:batchClear', metodo: 'POST' }, 'vaciar rangos');
  no({ ruta: '/sheets/0:copyTo', metodo: 'POST' }, 'copiar pestañas a otra hoja');
  no({ ruta: '/values/%27A%27!A1/../x' }, 'una barra dentro del rango');
  no({ ruta: '?fields=x' }, 'una consulta dentro de la ruta');
  no({ ruta: '', metodo: 'DELETE' }, 'otro método');
  no({ ruta: ':batchUpdate', metodo: 'POST', cuerpo: { requests: [{ deleteSheet: { sheetId: 1 } }] } }, 'borrar una pestaña');
  no({ ruta: ':batchUpdate', metodo: 'POST', cuerpo: { requests: [{ addSheet: {} }, { deleteProtectedRange: { protectedRangeId: 1 } }] } }, 'quitar la protección');
  no({ ruta: ':batchUpdate', metodo: 'POST', cuerpo: { requests: [{ addSheet: {}, deleteSheet: {} }] } }, 'dos operaciones en una');
  assert.equal(llamadas.length, 0, 'nada de eso llega a Google');
  assert.equal(gs.post(peticion({ ruta: ':batchUpdate', metodo: 'POST', cuerpo: { requests: [{ addSheet: {} }, { deleteDuplicates: {} }] } })).status, 200);
}

// 3b. Si la llamada a Google falla del todo, contesta 503 (la app lo reintenta), no una página de error.
{
  const gs = script(() => { throw new Error('Timeout'); });
  const r = gs.post(peticion({ ruta: '' }));
  assert.equal(r.status, 503);
  assert.match(r.cuerpo.error.message, /Timeout/);
}

// 4. Lo que entiende la app de cada respuesta.
const con = (respuesta) => { globalThis.fetch = async () => (typeof respuesta === 'function' ? respuesta() : respuesta); return new ScriptHoja(URL_SCRIPT, CLAVE); };
const html = { ok: true, status: 200, json: async () => { throw new SyntaxError('<!DOCTYPE html>'); } };
await assert.rejects(con(respuestaScript(401, { error: { message: 'La clave no coincide.' } })).api(''), (e) => e instanceof ClaveIncorrecta && /Ajustes/.test(e.message));
await assert.rejects(con(html).api(''), /no es la del script/, 'una página (p. ej. la de iniciar sesión de Google) en vez del script');
await assert.rejects(con({ ok: true, status: 200, json: async () => ({ app: 'otra' }) }).api(''), /no es la del script/);
await assert.rejects(con({ ok: false, status: 404, json: async () => null }).api(''), /No se encuentra el script/);
await assert.rejects(con(() => { throw new TypeError('Failed to fetch'); }).api(''), /No se puede conectar/);
await assert.rejects(con(respuestaScript(500, { error: { message: 'El script todavía no tiene clave' } })).api(''), /todavía no tiene clave/);
await assert.rejects(con(respuestaScript(403, { error: { message: 'sin permiso' } })).api(''), /no deja al script/);
assert.deepEqual(await con(respuestaScript(200, { x: 1 })).api(''), { x: 1 });
let veces = 0;
assert.deepEqual(await con(() => (veces++ < 2 ? respuestaScript(503) : respuestaScript(200, { y: 2 }))).api(''), { y: 2 }, '503: lo vuelve a intentar');
assert.equal(veces, 3);

// 5. La app manda la clave en el cuerpo (no en la dirección) y en texto plano.
{
  let visto;
  globalThis.fetch = async (url, op) => { visto = { url, op }; return respuestaScript(200, {}); };
  await new ScriptHoja(URL_SCRIPT, CLAVE).api('/values:batchGet', { params: { ranges: ['a'] } });
  assert.equal(visto.url, URL_SCRIPT);
  assert.equal(visto.op.method, 'POST');
  assert.match(visto.op.headers['Content-Type'], /^text\/plain/);
  assert.deepEqual(JSON.parse(visto.op.body), { clave: CLAVE, ruta: '/values:batchGet', metodo: 'GET', params: { ranges: ['a'] } });
}

console.log('Script de la hoja: todo correcto.');
