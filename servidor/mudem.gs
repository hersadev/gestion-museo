// MUDEM · conexión de la app con esta hoja de cálculo (Google Apps Script).
//
// Se pega en la hoja (Extensiones → Apps Script) y se publica como aplicación web: pasos en el README, «Conectarla
// con la hoja de Drive». Así nadie tiene que iniciar sesión con Google en la app: cada navegador guarda una vez la
// dirección del script y la clave, y no caduca.
//
// La app manda cada petición de la API de Google Sheets que necesita y este script la hace en nombre del dueño de la
// hoja, solo sobre esta hoja, solo con las operaciones que usa la app y solo si la clave coincide:
//   POST { clave, ruta, metodo, params, cuerpo } → { status, cuerpo }   (status y cuerpo: los de la API de Sheets)
// Además hace una cosa por su cuenta, «mudem:porId»: cambiar o borrar registros buscando su fila por el id (ver porId).
// Va en texto plano (no application/json) para que el navegador no haga la consulta previa de CORS, que Apps Script
// no contesta.
//
// La clave se crea la primera vez que se abre en la hoja el menú MUDEM → «Ver la clave de la app». Quien tenga la
// dirección y la clave puede leer y cambiar los datos: no se publican en ningún sitio. MUDEM → «Cambiar la clave…»
// hace una nueva (la anterior deja de valer en todos los navegadores).
//
// Si se cambia este código: Implementar → Gestionar implementaciones → editar la que hay → Versión: nueva. Así la
// dirección no cambia.

// Lo único que la app pide a la API: los datos de la hoja, leer y escribir valores, y las peticiones de batchUpdate
// con las que crea pestañas, les da formato y quita las filas borradas.
var RUTAS = /^(|:batchUpdate|\/values:batchGet|\/values:batchUpdate|\/values\/[^\/?#]+(:append)?)$/;
var METODOS = ['GET', 'POST', 'PUT'];
var PETICIONES = ['addSheet', 'updateCells', 'repeatCell', 'updateDimensionProperties', 'addConditionalFormatRule', 'addProtectedRange', 'deleteDuplicates'];
// Permisos: van escritos en servidor/appsscript.json (el manifiesto del proyecto). Si se dejara que Google los
// dedujera del código, daría el permiso reducido «solo esta hoja», que la API de Sheets no acepta («insufficient
// authentication scopes»).

function doGet() {
  return responder(200, { app: 'mudem' });
}

function doPost(e) {
  var p;
  try { p = JSON.parse(e.postData.contents); } catch (err) { return error(400, 'Petición no válida.'); }
  var clave = PropertiesService.getScriptProperties().getProperty('CLAVE');
  if (!clave) return error(500, 'El script todavía no tiene clave: en la hoja, abre el menú MUDEM → «Ver la clave de la app».');
  if (p.clave !== clave) return error(401, 'La clave no coincide con la del script de la hoja.');

  var ruta = String(p.ruta || ''), metodo = String(p.metodo || 'GET').toUpperCase();
  if (ruta === 'mudem:porId') { var res = porId(p.cuerpo); return responder(res.status, res.cuerpo); }
  if (!RUTAS.test(ruta) || METODOS.indexOf(metodo) < 0) return error(400, 'Operación no permitida: ' + metodo + ' ' + ruta);
  if (ruta === ':batchUpdate') {
    var peticiones = (p.cuerpo && p.cuerpo.requests) || [];
    for (var i = 0; i < peticiones.length; i++) {
      var tipos = Object.keys(peticiones[i]);
      if (tipos.length !== 1 || PETICIONES.indexOf(tipos[0]) < 0) return error(400, 'Operación no permitida: ' + tipos.join(', '));
    }
  }

  // Quitar las filas borradas mueve las de debajo: no puede pasar mientras porId escribe en una fila que acaba de buscar.
  var mueveFilas = ruta === ':batchUpdate' && ((p.cuerpo && p.cuerpo.requests) || []).some(function (q) { return q.deleteDuplicates; });
  var r = mueveFilas ? conCerrojo(function () { return llamar(metodo, ruta, p.params, p.cuerpo); }) : llamar(metodo, ruta, p.params, p.cuerpo);
  return responder(r.status, r.cuerpo);
}

// ---------- cambiar o borrar registros por su id ----------
// Para escribir en un registro hay que saber en qué fila está. Si la app lo leyera y escribiera después, entre las dos
// cosas otro ordenador podría abrir la app y quitar las filas borradas: las de debajo subirían un puesto y el cambio
// (o el borrado) caería en el registro de al lado. Aquí se busca la fila y se escribe de una vez, con el cerrojo del
// script cogido; quitar filas borradas también lo coge, así que nunca pasa entre medias.
//   cuerpo: { hoja: 'Visitantes', columnaId: 'A', todos: true|false, escrituras: [{ id, columna: 'F', valores: [[…]] }] }
//   todos: si falta alguno de los ids (lo ha borrado otra persona), no se escribe nada.
//   → { faltan: [ids que no están en la hoja], escritas: n }
var BORRADO = '(borrado)'; // como en js/vistas.js
var COLUMNA = /^[A-Z]{1,3}$/;

function porId(c) {
  if (!c || typeof c.hoja !== 'string' || !c.hoja || /['!]/.test(c.hoja) || !COLUMNA.test(c.columnaId) || !Array.isArray(c.escrituras) || c.escrituras.length > 5000) return { status: 400, cuerpo: { error: { message: 'Petición no válida.' } } };
  for (var i = 0; i < c.escrituras.length; i++) {
    var e = c.escrituras[i];
    if (!e || typeof e.id !== 'string' || !e.id || !COLUMNA.test(e.columna) || !Array.isArray(e.valores) || e.valores.length !== 1 || !Array.isArray(e.valores[0])) return { status: 400, cuerpo: { error: { message: 'Petición no válida.' } } };
  }
  // Sin escrituras: la app pregunta si este script ya lo sabe hacer.
  if (!c.escrituras.length) return { status: 200, cuerpo: { faltan: [], escritas: 0 } };
  return conCerrojo(function () {
    var ids = llamar('GET', '/values/' + encodeURIComponent("'" + c.hoja + "'!" + c.columnaId + ':' + c.columnaId), { valueRenderOption: 'UNFORMATTED_VALUE' });
    if (ids.status !== 200) return ids;
    var filas = {};
    (ids.cuerpo.values || []).forEach(function (f, n) {
      var id = String(f[0] == null ? '' : f[0]);
      if (n > 0 && id && id !== BORRADO && !filas.hasOwnProperty(id)) filas[id] = n + 1;
    });
    var faltan = [], data = [];
    c.escrituras.forEach(function (e) {
      if (!filas.hasOwnProperty(e.id)) { if (faltan.indexOf(e.id) < 0) faltan.push(e.id); return; }
      data.push({ range: "'" + c.hoja + "'!" + e.columna + filas[e.id], values: e.valores });
    });
    if (c.todos && faltan.length) return { status: 200, cuerpo: { faltan: faltan, escritas: 0 } };
    if (data.length) {
      var w = llamar('POST', '/values:batchUpdate', null, { valueInputOption: 'RAW', data: data });
      if (w.status !== 200) return w;
    }
    return { status: 200, cuerpo: { faltan: faltan, escritas: data.length } };
  });
}

// Lo hace con el cerrojo del script cogido: si otro ordenador lo tiene, espera (hasta 20 s; si no, la app reintenta).
function conCerrojo(fn) {
  var cerrojo = LockService.getScriptLock();
  if (!cerrojo.tryLock(20000)) return { status: 503, cuerpo: { error: { message: 'La hoja está ocupada con otro cambio: se vuelve a intentar.' } } };
  try { return fn(); } finally { cerrojo.releaseLock(); }
}

// Una petición a la API de Sheets sobre esta hoja, con el permiso del dueño. → { status, cuerpo }
function llamar(metodo, ruta, params, cuerpo) {
  var opciones = { method: metodo.toLowerCase(), headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true };
  if (cuerpo) { opciones.contentType = 'application/json'; opciones.payload = JSON.stringify(cuerpo); }
  var url = 'https://sheets.googleapis.com/v4/spreadsheets/' + SpreadsheetApp.getActiveSpreadsheet().getId() + ruta + consulta(params);
  var r;
  // Si Google no contesta, la app lo vuelve a intentar al cabo de un poco.
  try { r = UrlFetchApp.fetch(url, opciones); } catch (err) { return { status: 503, cuerpo: { error: { message: 'Google no contesta ahora mismo: ' + err.message } } }; }
  var c;
  try { c = JSON.parse(r.getContentText() || '{}'); } catch (err) { c = { error: { message: 'Respuesta de Google no válida' } }; }
  return { status: r.getResponseCode(), cuerpo: c };
}

// { ranges: ['a', 'b'], fields: 'x' } → «?ranges=a&ranges=b&fields=x»
function consulta(params) {
  var partes = [];
  Object.keys(params || {}).forEach(function (k) {
    [].concat(params[k]).forEach(function (v) { partes.push(encodeURIComponent(k) + '=' + encodeURIComponent(v)); });
  });
  return partes.length ? '?' + partes.join('&') : '';
}

function responder(status, cuerpo) {
  return ContentService.createTextOutput(JSON.stringify({ status: status, cuerpo: cuerpo })).setMimeType(ContentService.MimeType.JSON);
}
function error(status, mensaje) { return responder(status, { error: { message: mensaje } }); }

// ---------- menú de la hoja: la clave ----------
function onOpen() {
  SpreadsheetApp.getUi().createMenu('MUDEM')
    .addItem('Ver la clave de la app', 'verClave')
    .addItem('Comprobar la conexión', 'comprobar')
    .addItem('Cambiar la clave…', 'cambiarClave')
    .addToUi();
}

// Prueba lo mismo que hace la app (leer la hoja por la API de Sheets). Si faltan permisos, al abrirla Google los pide.
function comprobar() {
  var ui = SpreadsheetApp.getUi();
  var hoja = SpreadsheetApp.openById(SpreadsheetApp.getActiveSpreadsheet().getId());
  var r = llamar('GET', '', { fields: 'properties.title' });
  if (r.status === 200) {
    ui.alert('Conexión', 'Todo bien: el script puede leer y cambiar «' + hoja.getName() + '». Si acabas de cambiar el código o los permisos, publica una versión nueva: Implementar → Gestionar implementaciones → editar → Versión: Nueva versión.', ui.ButtonSet.OK);
  } else {
    ui.alert('Conexión', 'Google contesta: ' + ((r.cuerpo.error && r.cuerpo.error.message) || r.status) + '\n\nSi habla de permisos («scopes»): en el editor de Apps Script, ejecuta la función «comprobar» y acepta todos los permisos (marca todas las casillas).', ui.ButtonSet.OK);
  }
}

function verClave() {
  var c = PropertiesService.getScriptProperties().getProperty('CLAVE') || nuevaClave();
  mostrarClave(c);
}

function cambiarClave() {
  var ui = SpreadsheetApp.getUi();
  var r = ui.alert('Cambiar la clave', 'La clave de ahora dejará de valer: habrá que escribir la nueva en Ajustes de la app en cada navegador. ¿Seguir?', ui.ButtonSet.YES_NO);
  if (r === ui.Button.YES) mostrarClave(nuevaClave());
}

function mostrarClave(c) {
  SpreadsheetApp.getUi().alert('Clave de la app', 'Escríbela en la app, en Ajustes → «Conexión con la hoja de Drive», junto con la dirección del script (la que termina en /exec):\n\n' + c, SpreadsheetApp.getUi().ButtonSet.OK);
}

// 32 cifras al azar (128 bits).
function nuevaClave() {
  var c = Utilities.getUuid().replace(/-/g, '');
  PropertiesService.getScriptProperties().setProperty('CLAVE', c);
  return c;
}
