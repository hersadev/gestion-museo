# Gestión del museo (MUDEM)

Aplicación web para llevar desde un mismo sitio lo que hasta ahora estaba en cuatro Excel:

| Sección | Sustituye a | Qué hace |
|---|---|---|
| **Visitantes** | `Datos Estadísticos` | Registro diario de visitantes con los mismos códigos (P/TLF/E, edades, R/V/T, VG/L/I…) y el espacio al que van (museo, exposición temporal, meteorito, auditorio, taller, o Info MUS / Info Expo Temporal para quien solo viene a preguntar; puede ser más de uno), con el desglose del día arriba (el reloj de cada casilla dice cuántos fueron por la mañana y cuántos por la tarde). **Pegar del Excel** (o ⌘V / Ctrl+V en la pantalla) registra de una vez varias filas copiadas de la hoja de Datos Estadísticos, con una vista previa antes de guardar. Al bajar por la lista, «Pegar del Excel» y «+ Nueva entrada» siguen a mano, flotando abajo a la derecha (en el móvil, una barra abajo). |
| **Estadísticas** | las sumas a mano de cada mes | Todas las cifras del apartado 4 del informe mensual, el texto listo para pegar y la hoja del mes en Excel (o el año entero, con una hoja por mes). Además, los visitantes por espacio (y cuántos solo vinieron a preguntar) y las incidencias del mes. |
| **Reservas** | `Reservas` | Visitas guiadas, talleres y actividades, con lista de inscritos y asistencia. |
| **Talleres** | las listas de inscritos de `Reservas` | Talleres con plazas, acompañantes (talleres familiares) e inscripción con la edad del participante y si ya había venido a algún taller (si alguien con el mismo nombre vino antes, lo avisa y propone «Repite»); el día del taller se pasa lista y quienes vienen se apuntan solos en Visitantes. Abajo, lo que pide el informe del mes (asistentes, edades, primera vez o repiten) y el texto de los talleres listo para pegar. |
| **Auditorio** | `AUDITORIO` | Actos del auditorio con el nº de personas: se apuntan cuando ya se han hecho, con el número que nos pasan. |
| **Planning** | `PLANNING MUDEM` | Turnos de mañana y tarde, y horas por persona. Los festivos (los días en rojo del Excel) salen en rojo y sus turnos y horas se cuentan aparte, para el plus por fiesta. Cada mes tiene sus notas (permisos, compensaciones, talleres…); al importar se traen las que hay escritas a la derecha del calendario. |
| **Incidencias** | — | Incidencias de cada mes: día, quién la detectó, dónde, qué ha pasado, si se ha seguido el cumplimiento y si se ha hecho foto. |

Es una web estática (HTML + JavaScript, sin servidor ni compilación), pensada para alojarse en GitHub Pages.
Los datos **no** están en la web: se guardan en una hoja de cálculo de Google Drive. La app llega a ella a través
de un pequeño script pegado en la propia hoja ([servidor/mudem.gs](servidor/mudem.gs)), con una dirección y una
clave que solo tiene el equipo.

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

Una sola hoja de cálculo con una pestaña por sección (`Visitantes`, `Reservas`, `Inscritos`, `Auditorio`, `Equipo`, `Planning`, `Festivos`, `Notas`, `Espacios del mes`, `Incidencias`).
En `Equipo` están los nombres del equipo y su color en el planning; se cambian desde **Ajustes → Equipo** (mientras esté
vacía se usan los nombres de `js/config.js`).
Los talleres son filas de `Reservas` (tipo `TALLER`, con plazas) y sus inscripciones están en `Inscritos`, con la edad
del participante en años (`edad`) y si ya había venido a algún taller (`repite`: `si` / `no`). Se piden en los talleres
desde enero de 2027; en los de antes no son obligatorios ni salen avisos de que faltan, y su texto del informe es el de
siempre. Los registros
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
Esas filas se quitan solas la próxima vez que alguien abre la app (y al importar o restaurar una copia). Con un
script de la hoja de antes de diciembre de 2026 no se quitan (ver «Varios ordenadores a la vez»).

No se usan directamente las plantillas antiguas porque su formato (celdas combinadas, un bloque por día con su
subtotal, columnas que cambian de sitio de un mes a otro, listas sueltas debajo de las tablas) no permite leer y
escribir con fiabilidad. Lo que contienen se trae con el importador.
Al importar un mes se sustituye lo que hubiera de ese mes, salvo lo que solo existe en la app: los talleres y
reservas con lista de inscritos y los visitantes que apuntó un taller (si el Excel trae alguno igual, no se duplica).

### Pegar filas del Excel en Visitantes

Para pasar visitas apuntadas en el Excel sin importar el mes entero: se seleccionan las filas en la hoja de Datos
Estadísticos, se copian y, en **Visitantes**, se pulsa **Pegar del Excel** (o directamente ⌘V / Ctrl+V en la
pantalla). Sale una vista previa con cada fila tal como se va a registrar y, al pulsar **Registrar**, se guardan
todas juntas.

- Se puede copiar desde cualquier columna (con el día y la fecha o desde «M/T», «Contacto»…): la app mira qué encaja
  en cada columna para saber desde cuál empieza. Lo que haya a la derecha de «Observaciones» no se usa.
- La fecha solo está en la primera fila de cada día: las de debajo son de ese día. Las filas sin ninguna fecha van al
  día que se está viendo en Visitantes. Los «Total día» y la fila de títulos se saltan.
- Los códigos se leen como al importar la plantilla (TF → TLF, 45-65 → 46-65…). Lo que no se reconoce se deja vacío y
  se avisa en la vista previa; una fila sin nº de visitantes no se registra.
- Lo que pone en **Observaciones** en el Excel es el espacio al que fue la visita: al pegar va a «Espacio» y no se
  guarda como observación. Se entiende escrito como siempre («INFO MUS», «MUSEO», «EXPO TEMPORAL», «BELÉN»…) y con
  varios a la vez («TALLER Y METEORITO», «MUS + ESCAPE BOX»). Si nombra un espacio que ese mes no existe
  («CUENTACUENTOS», «INFO AUDITORIO»…), se crea como espacio extra del mes al registrar, como si se añadiera en
  «Espacios extra»; la vista previa dice cuáles se van a crear.
- Si hay filas nuevas sin nada en Observaciones, la ventana pregunta a qué espacio van (el museo, si no se cambia); si
  no hay ninguna, no pregunta nada.
- Lo que ya está registrado no se repite: si se pega dos veces lo mismo, la segunda vez no se apunta nada. Para saber
  si una fila ya está se mira el día, la hora, el contacto, la edad, la procedencia, el tipo, el servicio y cómo ha
  conocido el centro (no las observaciones: así tampoco se duplican las visitas importadas del Excel).
- Si una fila ya registrada se ha corregido en el Excel en el nº de visitantes o en el espacio, se corrige la que hay
  en vez de apuntar otra; la vista previa lo enseña («3 → 5»). Si cambia cualquier otra cosa, es otra visita. Las que
  apuntó un taller al pasar lista no se cambian así (las escribe el taller).
- Antes de guardar se relee la hoja, por si otro ordenador acaba de apuntar o cambiar esas mismas filas.

Las fechas y horas escritas a mano en la hoja se leen bien aunque Google las guarde como fecha. Los cambios se
envían de uno en uno y en orden; si Google pide esperar, la app lo reintenta sola unos segundos después.

## Conectarla con la hoja de Drive (una sola vez)

Se hace con la cuenta de Google del museo, la que será dueña de la hoja. No hace falta Google Cloud.

1. En Drive, crear una hoja de cálculo en blanco (por ejemplo «MUDEM · Base de datos»). La app crea sola sus
   pestañas la primera vez.
2. En la hoja: **Extensiones → Apps Script**. Borrar lo que haya, pegar todo el contenido de
   [servidor/mudem.gs](servidor/mudem.gs) y guardar (icono del disquete). Luego los permisos: en
   **Configuración del proyecto** (engranaje de la izquierda) marcar *Mostrar el archivo de manifiesto
   «appsscript.json» en el editor*; volver al editor, abrir `appsscript.json`, sustituir todo por el contenido de
   [servidor/appsscript.json](servidor/appsscript.json) y guardar. (Activa también la API de Sheets.)
3. Arriba, elegir la función **comprobar** y pulsar **Ejecutar**: Google pide los permisos. Aceptarlos todos
   (con una cuenta normal avisa de que la aplicación no está verificada: *Configuración avanzada → Ir a … (no
   seguro)*; es el script que se acaba de pegar). Marcar todas las casillas si las hay.
4. **Implementar → Nueva implementación**. En el engranaje, tipo **Aplicación web**. *Ejecutar como*: **Yo**;
   *Quién tiene acceso*: **Cualquier usuario**. Pulsar **Implementar** y copiar la **URL de la aplicación web**,
   la que termina en `/exec`.
5. Volver a la hoja y recargarla: aparece el menú **MUDEM**. **MUDEM → Comprobar la conexión** tiene que decir
   «Todo bien». Después, **MUDEM → Ver la clave de la app** y copiarla.
6. En la app, **Ajustes → Conexión con la hoja de Drive**: pegar la dirección y la clave y pulsar
   **Probar y guardar**. Se hace una vez en cada navegador.
7. En **Ajustes → Importar las plantillas Excel**, cargar los Excel para traer los datos del año.

Nadie tiene que iniciar sesión con Google en la app y la conexión no caduca: el script hace cada lectura y cada
cambio en nombre del dueño de la hoja, solo sobre esa hoja y solo con las operaciones que usa la app.

**La dirección y la clave dan acceso a todos los datos**, también los personales de las inscripciones: no se
escriben en `js/config.js` (el repositorio es público) ni se mandan fuera del equipo. Si alguna vez se escapan,
**MUDEM → Cambiar la clave…** hace una nueva: la anterior deja de valer y hay que escribir la nueva en Ajustes en
cada navegador. Para ver o editar la hoja en Drive, se comparte como siempre; para usar la app no hace falta.

Si algún día cambia [servidor/mudem.gs](servidor/mudem.gs): pegarlo de nuevo, guardar y **Implementar →
Gestionar implementaciones → editar (lápiz) → Versión: Nueva versión → Implementar**. Así la dirección sigue
siendo la misma. (Una *Nueva implementación* daría otra dirección.)

## Varios ordenadores a la vez

La app puede estar abierta en varios ordenadores con la misma hoja. Lo que se apunta en uno aparece en los demás
en unos 10 segundos: cada 10 segundos se vuelve a leer la hoja (y al volver a la pestaña), salvo mientras se está
escribiendo en un campo o hay una ventana abierta, para no cambiar nada debajo de quien está trabajando.
**Actualizar** lo hace en el momento.

Para que dos personas trabajando a la vez no se estropeen nada:

- Lo nuevo siempre se añade al final; dos altas a la vez no se pisan.
- Al editar un registro solo se escriben los campos que se han cambiado: si cada uno cambia uno distinto, se
  quedan los dos. Si los dos cambian el mismo campo, se queda el del último que guarda.
- Para cambiar o borrar un registro, el script de la hoja busca su fila por el id y escribe en ella de una vez,
  con su cerrojo cogido. Quitar las filas `(borrado)` al abrir la app (lo único que mueve filas) coge el mismo
  cerrojo, así que nunca pasa entre medias: nadie escribe ni borra en la fila de otro registro, aunque otro
  ordenador esté borrando o abriendo la app en ese momento.
- Si el script de la hoja es de antes (Ajustes lo avisa), la app busca la fila y escribe después, como hacía
  antes, y **no quita las filas `(borrado)`**: si las quitara entre medias, las de debajo subirían un puesto y el
  cambio caería en el registro de al lado. Para tenerlo todo, actualizar el script (ver arriba, «Si algún día
  cambia servidor/mudem.gs»).
- Si se edita algo que otra persona acaba de borrar, sale el aviso y el registro desaparece de la pantalla.
- Planning (guardar un día o copiar la semana), pasar lista en Talleres, el primer cambio del equipo, importar
  y restaurar una copia releen la hoja justo antes, para no duplicar turnos ni registros de Visitantes ni borrar
  lo que haya apuntado el otro ordenador. En Planning, si los dos guardan el mismo día, se queda lo del último
  (y si guardan exactamente a la vez, lo de uno de los dos, entero: nunca los turnos de los dos mezclados).

En un ordenador que no sea del museo, al terminar: **Ajustes → Este navegador → Olvidar este navegador** borra la
dirección del script, la clave y lo que hubiera del modo local; la hoja de Drive no se toca.

## Copias de seguridad

**Ajustes → Copia de seguridad** descarga todos los datos en un `copia-….json`. Al restaurar, la app comprueba
cada registro (id, fechas que existan, números) y enseña cuántos descarta antes de sustituir nada; lo que la copia
no traiga se queda como está. Las copias llevan los datos personales de las inscripciones: `copia-*.json` está en
`.gitignore`, igual que los Excel, CSV y PDF.

## Instalarla en el teléfono

La web publicada se puede instalar como una aplicación más, con su icono en la pantalla de inicio y sin la barra
del navegador:

- **Android (Chrome):** abrir la web, menú ⋮ → **Instalar aplicación** (o **Añadir a pantalla de inicio**).
- **iPhone / iPad (Safari):** abrir la web, botón **Compartir** → **Añadir a pantalla de inicio**.
- **Ordenador (Chrome o Edge):** el icono de instalar que sale a la derecha de la barra de direcciones.

En iPhone y iPad la aplicación instalada no comparte lo guardado con Safari: la primera vez hay que volver a poner
en **Ajustes** la dirección del script y la clave (y, en modo local, sus datos no son los de Safari). En Android
se usa lo mismo que en Chrome.

Lo hacen posible [manifest.webmanifest](manifest.webmanifest) (nombre, colores e iconos de [iconos/](iconos/)) y
[sw.js](sw.js), que guarda una copia de los archivos de la web para poder abrirla sin conexión. Siempre pide
primero a la red, así que con conexión se usa la última versión publicada; la copia solo sale si la red falla.
No guarda ningún dato: lo que va al script de la hoja pasa sin tocarlo, y sin conexión la app avisa de que no ha
podido cargar los datos, como hasta ahora.

## Publicarla en GitHub Pages

1. Crear un repositorio y subir esta carpeta.
2. En el repositorio: **Settings → Pages → Source: GitHub Actions**. Cada push a `main` publica la web con
   [.github/workflows/pages.yml](.github/workflows/pages.yml), que añade `?v=<commit>` a los CSS y JS para que el
   navegador no siga usando archivos antiguos de su caché.

**Importante:** las carpetas `Pantillas/` y `Ejemplo Informes/` contienen nombres, teléfonos y correos de
visitantes. Están en `.gitignore` para que no se suban; no hay que quitarlas de ahí.

Las acciones del workflow van fijadas por commit; Dependabot ([.github/dependabot.yml](.github/dependabot.yml))
propone cada mes las versiones nuevas. `index.html` lleva una política de seguridad (CSP): solo se cargan scripts
y estilos de la propia web, y los datos solo van al script de la hoja (`script.google.com`, que contesta desde
`script.googleusercontent.com`). Si algún día
se añade otro servicio, hay que añadirlo allí.

## Estructura

```
index.html          página única
manifest.webmanifest  nombre, colores e iconos para instalarla en el teléfono
sw.js               service worker: copia de los archivos de la web para abrirla sin conexión
iconos/             iconos de la aplicación instalada
css/app.css         estilos (claro y oscuro)
js/config.js        nombre y nombres iniciales del equipo (la conexión va en Ajustes)
js/equipo.js        equipo y colores del planning
js/schema.js        colecciones, campos y códigos
js/geo.js           clasificación de la procedencia (Molina / Región / provincia / país)
js/stats.js         cálculo de las estadísticas y texto del informe
js/talleres.js      talleres: quién vino, si repite y texto de los talleres del mes para el informe
js/excel.js         importación de las plantillas y exportación de la hoja mensual y del año
js/pegar.js         filas copiadas del Excel y pegadas en Visitantes
js/store.js         almacén en memoria y modo local
js/sheets.js        conexión con el script de la hoja y lectura/escritura en ella
js/vistas.js        pestañas de solo lectura de la hoja de Drive (una fórmula cada una)
js/views/           una pantalla por archivo
vendor/             SheetJS (lectura y escritura de Excel)
tests/              comprobaciones
servidor/mudem.gs   script que se pega en la hoja (Apps Script): hace de puente con la API de Sheets
```

## Pruebas

```sh
node tests/verificar.mjs      # importa las plantillas reales y compara abril con el informe enviado
node tests/sheets.mjs         # lectura/escritura en Sheets contra una imitación de la API
node tests/script.mjs         # el script de la hoja: la clave, las operaciones permitidas y sus respuestas
node tests/dos-ordenadores.mjs  # dos ordenadores a la vez contra la misma hoja (cambios cruzados, carreras)
node tests/vistas.mjs         # pestañas de lectura: se crean, leen las columnas correctas y no estorban
node tests/festivos.mjs       # festivos: los días en rojo del Excel, marcarlos desde dos ordenadores e importarlos
node tests/notas.mjs          # notas del mes: del Excel, desde dos ordenadores a la vez y al importar
node tests/importar-fechas.mjs  # Datos Estadísticos: un día escrito sin su fecha no se suma al anterior
node tests/espacios-mes.mjs   # espacios extra de un mes: solo salen en su mes, desde dos ordenadores y al importar
node tests/espacios-excel.mjs # Datos Estadísticos: el espacio sale de las observaciones (el belén es la exposición temporal)
node tests/estadisticas.mjs   # espacios (también los de información) e incidencias en Estadísticas
node tests/excel-anio.mjs     # Excel del año: una hoja por mes, igual que la del mes, y se vuelve a importar igual
node tests/pegar.mjs          # pegar filas copiadas del Excel en Visitantes: columnas, fechas, totales, repetidas, corregidas y espacios nuevos
node tests/ano-completo.mjs   # un año entero con dos ordenadores a la vez: todo lo apuntado, cruzado y comprobado
```

`verificar.mjs` necesita la carpeta `Pantillas/`. `sheets.mjs`, `dos-ordenadores.mjs`, `vistas.mjs` y
`ano-completo.mjs` hablan con el script de verdad ([servidor/mudem.gs](servidor/mudem.gs), con lo de Apps Script
imitado), y este con una imitación de la API de Sheets ([tests/hoja-falsa.mjs](tests/hoja-falsa.mjs)), no con
Google. La hoja falsa no calcula fórmulas: cómo se ven las pestañas de lectura solo se puede comprobar en una hoja
de Google de verdad.

`ano-completo.mjs` también se puede lanzar contra una hoja de Google de verdad (mejor una de pruebas, con su propio
script): así se comprueba además lo que enseñan las pestañas de lectura.

```sh
SCRIPT=<…/exec> CLAVE=<clave> node tests/ano-completo.mjs            # unos 10 minutos
SCRIPT=<…/exec> CLAVE=<clave> node tests/ano-completo.mjs --vistas   # solo las pestañas de lectura
SCRIPT=<…/exec> CLAVE=<clave> node tests/ano-completo.mjs --limpiar  # quita lo que creó la prueba
```
