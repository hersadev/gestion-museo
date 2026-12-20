// MUDEM · conexión de la app con esta hoja de cálculo (Google Apps Script).
//
// Se pega en la hoja (Extensiones → Apps Script) y se publica como aplicación web: pasos en el README, «Conectarla
// con la hoja de Drive». Así nadie tiene que iniciar sesión con Google en la app: cada navegador guarda una vez la
// dirección del script y la clave, y no caduca.
//
// La app manda cada petición de la API de Google Sheets que necesita y este script la hace en nombre del dueño de la
// hoja, solo sobre esta hoja, solo con las operaciones que usa la app y solo si la clave coincide:
//   POST { clave, ruta, metodo, params, cuerpo } → { status, cuerpo }   (status y cuerpo: los de la API de Sheets)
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
// No se le pone @OnlyCurrentDoc: con ese permiso reducido el token no vale para la API de Sheets.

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
  if (!RUTAS.test(ruta) || METODOS.indexOf(metodo) < 0) return error(400, 'Operación no permitida: ' + metodo + ' ' + ruta);
  if (ruta === ':batchUpdate') {
    var peticiones = (p.cuerpo && p.cuerpo.requests) || [];
    for (var i = 0; i < peticiones.length; i++) {
      var tipos = Object.keys(peticiones[i]);
      if (tipos.length !== 1 || PETICIONES.indexOf(tipos[0]) < 0) return error(400, 'Operación no permitida: ' + tipos.join(', '));
    }
  }

  var opciones = { method: metodo.toLowerCase(), headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true };
  if (p.cuerpo) { opciones.contentType = 'application/json'; opciones.payload = JSON.stringify(p.cuerpo); }
  var url = 'https://sheets.googleapis.com/v4/spreadsheets/' + SpreadsheetApp.getActiveSpreadsheet().getId() + ruta + consulta(p.params);
  var r;
  // Si Google no contesta, la app lo vuelve a intentar al cabo de un poco.
  try { r = UrlFetchApp.fetch(url, opciones); } catch (err) { return error(503, 'Google no contesta ahora mismo: ' + err.message); }
  var cuerpo;
  try { cuerpo = JSON.parse(r.getContentText() || '{}'); } catch (err) { cuerpo = { error: { message: 'Respuesta de Google no válida' } }; }
  return responder(r.getResponseCode(), cuerpo);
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
    .addItem('Cambiar la clave…', 'cambiarClave')
    .addToUi();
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
