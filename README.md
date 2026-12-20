# Gestión del museo (MUDEM)

Aplicación web para llevar desde un mismo sitio lo que hasta ahora estaba en cuatro Excel:

| Sección | Sustituye a | Qué hace |
|---|---|---|
| **Visitantes** | `Datos Estadísticos` | Registro diario de visitantes con los mismos códigos (P/TLF/E, edades, R/V/T, VG/L/I…) y el espacio al que van (museo, exposición temporal, meteorito, auditorio, taller, o Info MUS / Info Expo Temporal para quien solo viene a preguntar; puede ser más de uno), con el desglose del día arriba. |
| **Estadísticas** | las sumas a mano de cada mes | Todas las cifras del apartado 4 del informe mensual, el texto listo para pegar y la hoja del mes en Excel (o el año entero, con una hoja por mes). Además, los visitantes por espacio (y cuántos solo vinieron a preguntar) y las incidencias del mes. |
| **Reservas** | `Reservas` | Visitas guiadas, talleres y actividades, con lista de inscritos y asistencia. |
| **Talleres** | las listas de inscritos de `Reservas` | Talleres con plazas, acompañantes (talleres familiares) e inscripción; el día del taller se pasa lista y quienes vienen se apuntan solos en Visitantes. |
| **Auditorio** | `AUDITORIO` | Actos del auditorio y nº de asistentes. |
| **Planning** | `PLANNING MUDEM` | Turnos de mañana y tarde, y horas por persona. |
| **Incidencias** | — | Incidencias de cada mes: día, quién la detectó, dónde, qué ha pasado, si se ha seguido el cumplimiento y si se ha hecho foto. |

Es una web estática (HTML + JavaScript, sin servidor ni compilación), pensada para alojarse en GitHub Pages.
Los datos **no** están en la web: se guardan en una hoja de cálculo de Google Drive a la que solo accede quien
tenga permiso sobre ella.

## Probarla en este ordenador

```sh
python3 -m http.server 8000
```

y abrir <http://localhost:8000>. Mientras no se configure Google funciona en **modo local**: los datos se guardan
solo en ese navegador (en IndexedDB; **Ajustes → Este navegador** dice cuánto ocupan). Sirve para probar; para
trabajar en equipo hay que conectarla con Drive.

En **Ajustes → Importar las plantillas Excel** se cargan los cuatro Excel de siempre (se pueden elegir a la vez).
Antes de guardar nada se muestra un resumen con los avisos de lo que no se ha podido leer bien.

## Cómo se guardan los datos en Drive

Una sola hoja de cálculo con una pestaña por sección (`Visitantes`, `Reservas`, `Inscritos`, `Auditorio`, `Equipo`, `Planning`, `Incidencias`).
En `Equipo` están los nombres del equipo y su color en el planning; se cambian desde **Ajustes → Equipo** (mientras esté
vacía se usan los nombres de `js/config.js`).
Los talleres son filas de `Reservas` (tipo `TALLER`, con plazas) y sus inscripciones están en `Inscritos`. Los registros
de `Visitantes` que crea un taller al pasar lista llevan en la columna `origen` el id de la inscripción.
Cada fila es un registro y la primera fila son los nombres de las columnas. Se puede abrir y consultar en Drive
con normalidad, y añadir columnas propias a la derecha (la app no las toca). No hay que cambiar el nombre de las
pestañas ni el de las columnas, ni borrar la columna `id`, ni ordenar o insertar filas a mano mientras la app esté
abierta en algún ordenador (la app localiza cada registro por su número de fila justo antes de escribir).

### Pestañas para leer en Drive

Delante de las de datos están **Visitantes por mes**, **Reservas por mes**, **Auditorio por mes**, **Planning por mes** e
**Incidencias por mes**,
pensadas para quien abra la hoja en Drive. Cada una muestra los registros de su sección ordenados: el mes más
reciente arriba, cada mes con una fila de título y sus totales (visitantes y registros, reservas y asistentes, actos,
horas de cada persona, incidencias sin cumplimiento o sin foto), los días en orden y los códigos con su nombre (`P` → Presencial, `VG` → Visita guiada…).

Son de solo lectura: las calcula una fórmula a partir de las pestañas de datos, sin copiar ni mover nada, así que se
ponen al día solas. Si se intenta escribir en ellas, Google avisa. La app las crea si faltan y vuelve a escribir sus
fórmulas cada vez que se abre; si alguien las borra o las estropea, vuelven a salir bien la próxima vez. Para
cambiar algo, hay que hacerlo en la app (o en la pestaña de datos). Lo que se manda o se archiva sigue siendo la
**Hoja Excel del mes** de Estadísticas, con el formato de siempre; **Excel del año** descarga el año entero
con una hoja por mes (ENERO … DICIEMBRE), como los Excel de Datos Estadísticos de antes, y se puede volver a importar.

Al borrar algo desde la app, su fila no se quita en ese momento: se vacía y en la columna `id` queda `(borrado)`.
Esas filas se quitan solas la próxima vez que alguien abre la app (y al importar o restaurar una copia).

No se usan directamente las plantillas antiguas porque su formato (celdas combinadas, un bloque por día con su
subtotal, columnas que cambian de sitio de un mes a otro, listas sueltas debajo de las tablas) no permite leer y
escribir con fiabilidad. Lo que contienen se trae con el importador.
Al importar un mes se sustituye lo que hubiera de ese mes, salvo lo que solo existe en la app: los talleres y
reservas con lista de inscritos y los visitantes que apuntó un taller (si el Excel trae alguno igual, no se duplica).

Las fechas y horas escritas a mano en la hoja se leen bien aunque Google las guarde como fecha. Los cambios se
envían de uno en uno y en orden; si Google pide esperar, la app lo reintenta sola unos segundos después.

## Conectarla con Google Drive (una sola vez)

1. Entrar en <https://console.cloud.google.com> con la cuenta de Google del museo y crear un proyecto.
2. **APIs y servicios → Biblioteca**: buscar *Google Sheets API* y pulsar **Habilitar**.
3. **APIs y servicios → Pantalla de consentimiento de OAuth**: tipo *Externo* (o *Interno* si la cuenta es de
   Google Workspace). En *Usuarios de prueba* añadir el correo de cada persona del equipo.
   Con el tipo *Externo* en modo de prueba, la primera vez Google avisa de que la app no está verificada:
   se pulsa *Continuar*.
4. **APIs y servicios → Credenciales → Crear credenciales → ID de cliente de OAuth**, tipo *Aplicación web*.
   En **Orígenes de JavaScript autorizados** añadir la dirección de la web (por ejemplo
   `https://USUARIO.github.io`) y `http://localhost:8000` para las pruebas.
5. Copiar el **ID de cliente** en `js/config.js` (`clientId`).
6. Abrir la app, ir a **Ajustes**, pulsar **Crear una hoja de cálculo nueva** e iniciar sesión.
   La hoja aparece en Drive: compartirla como *Editor* con el resto del equipo.
7. Copiar el ID que muestra la app en `js/config.js` (`spreadsheetId`) y volver a publicar.
8. En **Ajustes → Importar las plantillas Excel**, cargar los Excel para traer los datos del año.

El ID de cliente y el ID de la hoja no son secretos: sin permiso sobre la hoja en Drive no se puede leer nada.

Limitación de Google para webs sin servidor: el permiso dura una hora. La app intenta renovarlo sola; si el
navegador no lo permite aparece el aviso «La sesión de Google ha caducado» con un botón **Reconectar**.

## Varios ordenadores a la vez

La app puede estar abierta en varios ordenadores con la misma hoja. Lo que se apunta en uno aparece en los demás
en menos de un minuto: cada minuto se vuelve a leer la hoja (y al volver a la pestaña), salvo mientras se está
escribiendo en un campo o hay una ventana abierta, para no cambiar nada debajo de quien está trabajando.
**Actualizar** lo hace en el momento.

Para que dos personas trabajando a la vez no se estropeen nada:

- Lo nuevo siempre se añade al final; dos altas a la vez no se pisan.
- Al editar un registro solo se escriben los campos que se han cambiado: si cada uno cambia uno distinto, se
  quedan los dos. Si los dos cambian el mismo campo, se queda el del último que guarda.
- Ninguna fila cambia de sitio mientras se trabaja (ver los `(borrado)` de arriba), así que nadie escribe ni borra
  en la fila de otro registro aunque el otro ordenador esté borrando a la vez.
- Si se edita algo que otra persona acaba de borrar, sale el aviso y el registro desaparece de la pantalla.
- Planning (guardar un día o copiar la semana), pasar lista en Talleres, el primer cambio del equipo, importar
  y restaurar una copia releen la hoja justo antes, para no duplicar turnos ni registros de Visitantes ni borrar
  lo que haya apuntado el otro ordenador. En Planning, si los dos guardan el mismo día, se queda lo del último
  (y si guardan exactamente a la vez, lo de uno de los dos, entero: nunca los turnos de los dos mezclados).

En un ordenador compartido, al terminar: **Ajustes → Este navegador → Cerrar sesión de Google** (retira también el
permiso). **Olvidar este navegador** borra además la configuración y lo que hubiera del modo local; la hoja de
Drive no se toca.

## Copias de seguridad

**Ajustes → Copia de seguridad** descarga todos los datos en un `copia-….json`. Al restaurar, la app comprueba
cada registro (id, fechas que existan, números) y enseña cuántos descarta antes de sustituir nada; lo que la copia
no traiga se queda como está. Las copias llevan los datos personales de las inscripciones: `copia-*.json` está en
`.gitignore`, igual que los Excel, CSV y PDF.

## Publicarla en GitHub Pages

1. Crear un repositorio y subir esta carpeta.
2. En el repositorio: **Settings → Pages → Source: GitHub Actions**. Cada push a `main` publica la web con
   [.github/workflows/pages.yml](.github/workflows/pages.yml), que añade `?v=<commit>` a los CSS y JS para que el
   navegador no siga usando archivos antiguos de su caché.

**Importante:** las carpetas `Pantillas/` y `Ejemplo Informes/` contienen nombres, teléfonos y correos de
visitantes. Están en `.gitignore` para que no se suban; no hay que quitarlas de ahí.

Las acciones del workflow van fijadas por commit; Dependabot ([.github/dependabot.yml](.github/dependabot.yml))
propone cada mes las versiones nuevas. `index.html` lleva una política de seguridad (CSP): solo se cargan scripts
y estilos de la propia web y del inicio de sesión de Google, y los datos solo van a la API de Sheets. Si algún día
se añade otro servicio, hay que añadirlo allí.

## Estructura

```
index.html          página única
css/app.css         estilos (claro y oscuro)
js/config.js        IDs de Google y nombres iniciales del equipo
js/equipo.js        equipo y colores del planning
js/schema.js        colecciones, campos y códigos
js/geo.js           clasificación de la procedencia (Molina / Región / provincia / país)
js/stats.js         cálculo de las estadísticas y texto del informe
js/excel.js         importación de las plantillas y exportación de la hoja mensual y del año
js/store.js         almacén en memoria y modo local
js/sheets.js        inicio de sesión de Google y lectura/escritura en la hoja de Drive
js/vistas.js        pestañas de solo lectura de la hoja de Drive (una fórmula cada una)
js/views/           una pantalla por archivo
vendor/             SheetJS (lectura y escritura de Excel)
tests/              comprobaciones
```

## Pruebas

```sh
node tests/verificar.mjs      # importa las plantillas reales y compara abril con el informe enviado
node tests/sheets.mjs         # lectura/escritura en Sheets contra una imitación de la API
node tests/dos-ordenadores.mjs  # dos ordenadores a la vez contra la misma hoja (cambios cruzados, carreras)
node tests/vistas.mjs         # pestañas de lectura: se crean, leen las columnas correctas y no estorban
node tests/estadisticas.mjs   # espacios (también los de información) e incidencias en Estadísticas
node tests/excel-anio.mjs     # Excel del año: una hoja por mes, igual que la del mes, y se vuelve a importar igual
node tests/ano-completo.mjs   # un año entero con dos ordenadores a la vez: todo lo apuntado, cruzado y comprobado
```

`verificar.mjs` necesita la carpeta `Pantillas/`. La conexión real con Google no se puede probar sin un ID de
cliente: `sheets.mjs`, `dos-ordenadores.mjs` y `vistas.mjs` comprueban la lógica contra [tests/hoja-falsa.mjs](tests/hoja-falsa.mjs),
no el servicio de Google. La hoja falsa no calcula fórmulas: cómo se ven las pestañas de lectura solo se puede
comprobar en una hoja de Google de verdad.

`ano-completo.mjs` también se puede lanzar contra una hoja de Google de verdad (mejor una de pruebas): así se
comprueba además lo que enseñan las pestañas de lectura. Hace falta un permiso de una hora: en
<https://developers.google.com/oauthplayground> se pone el alcance `https://www.googleapis.com/auth/spreadsheets`,
**Authorize APIs** y **Exchange authorization code for tokens**, y se copia el *Access token*. Luego:

```sh
HOJA=<id de la hoja> TOKEN=<ya29…> node tests/ano-completo.mjs            # unos 8 minutos
HOJA=<id de la hoja> TOKEN=<ya29…> node tests/ano-completo.mjs --vistas   # solo las pestañas de lectura
HOJA=<id de la hoja> TOKEN=<ya29…> node tests/ano-completo.mjs --limpiar  # quita lo que creó la prueba
```

Al terminar, en <https://myaccount.google.com/permissions> se quita el acceso de «OAuth 2.0 Playground».
