// Clasificación de la procedencia de un visitante:
//   molina · region (otro municipio de la Región de Murcia) · provincia (resto de España) · extranjero · desconocido

const MUNICIPIOS = ['Abanilla', 'Abarán', 'Águilas', 'Albudeite', 'Alcantarilla', 'Los Alcázares', 'Aledo', 'Alguazas', 'Alhama de Murcia', 'Archena', 'Beniel', 'Blanca', 'Bullas', 'Calasparra', 'Campos del Río', 'Caravaca de la Cruz', 'Cartagena', 'Cehegín', 'Ceutí', 'Cieza', 'Fortuna', 'Fuente Álamo', 'Jumilla', 'Librilla', 'Lorca', 'Lorquí', 'Mazarrón', 'Molina de Segura', 'Moratalla', 'Mula', 'Murcia', 'Ojós', 'Pliego', 'Puerto Lumbreras', 'Ricote', 'San Javier', 'San Pedro del Pinatar', 'Santomera', 'Torre Pacheco', 'Las Torres de Cotillas', 'Totana', 'Ulea', 'La Unión', 'Villanueva del Río Segura', 'Yecla'];

const PROVINCIAS = ['A Coruña', 'Álava', 'Albacete', 'Alicante', 'Almería', 'Asturias', 'Ávila', 'Badajoz', 'Baleares', 'Barcelona', 'Burgos', 'Cáceres', 'Cádiz', 'Cantabria', 'Castellón', 'Ceuta', 'Ciudad Real', 'Córdoba', 'Cuenca', 'Girona', 'Granada', 'Guadalajara', 'Guipúzcoa', 'Huelva', 'Huesca', 'Jaén', 'La Rioja', 'Las Palmas', 'León', 'Lleida', 'Lugo', 'Madrid', 'Málaga', 'Melilla', 'Navarra', 'Ourense', 'Palencia', 'Pontevedra', 'Salamanca', 'Santa Cruz de Tenerife', 'Segovia', 'Sevilla', 'Soria', 'Tarragona', 'Teruel', 'Toledo', 'Valencia', 'Valladolid', 'Vizcaya', 'Zamora', 'Zaragoza'];

// Todos los países del mundo, salvo Granada y Santa Lucía, que se confundirían con la provincia y con el barrio de Cartagena.
const PAISES = ['Afganistán', 'Albania', 'Alemania', 'Andorra', 'Angola', 'Antigua y Barbuda', 'Arabia Saudí', 'Argelia', 'Argentina', 'Armenia', 'Australia', 'Austria', 'Azerbaiyán', 'Bahamas', 'Bangladés', 'Barbados', 'Baréin', 'Bélgica', 'Belice', 'Benín', 'Bielorrusia', 'Birmania', 'Bolivia', 'Bosnia y Herzegovina', 'Botsuana', 'Brasil', 'Brunéi', 'Bulgaria', 'Burkina Faso', 'Burundi', 'Bután', 'Cabo Verde', 'Camboya', 'Camerún', 'Canadá', 'Catar', 'Chad', 'Chile', 'China', 'Chipre', 'Colombia', 'Comoras', 'Corea del Norte', 'Corea del Sur', 'Costa de Marfil', 'Costa Rica', 'Croacia', 'Cuba', 'Dinamarca', 'Dominica', 'Ecuador', 'Egipto', 'El Salvador', 'Emiratos Árabes Unidos', 'Eritrea', 'Eslovaquia', 'Eslovenia', 'Estados Unidos', 'Estonia', 'Esuatini', 'Etiopía', 'Filipinas', 'Finlandia', 'Fiyi', 'Francia', 'Gabón', 'Gambia', 'Georgia', 'Ghana', 'Gibraltar', 'Grecia', 'Guatemala', 'Guinea', 'Guinea-Bisáu', 'Guinea Ecuatorial', 'Guyana', 'Haití', 'Honduras', 'Hong Kong', 'Hungría', 'India', 'Indonesia', 'Irak', 'Irán', 'Irlanda', 'Islandia', 'Islas Marshall', 'Islas Salomón', 'Israel', 'Italia', 'Jamaica', 'Japón', 'Jordania', 'Kazajistán', 'Kenia', 'Kirguistán', 'Kiribati', 'Kosovo', 'Kuwait', 'Laos', 'Lesoto', 'Letonia', 'Líbano', 'Liberia', 'Libia', 'Liechtenstein', 'Lituania', 'Luxemburgo', 'Macedonia del Norte', 'Madagascar', 'Malasia', 'Malaui', 'Maldivas', 'Malí', 'Malta', 'Marruecos', 'Mauricio', 'Mauritania', 'México', 'Micronesia', 'Moldavia', 'Mónaco', 'Mongolia', 'Montenegro', 'Mozambique', 'Namibia', 'Nauru', 'Nepal', 'Nicaragua', 'Níger', 'Nigeria', 'Noruega', 'Nueva Zelanda', 'Omán', 'Países Bajos', 'Pakistán', 'Palaos', 'Palestina', 'Panamá', 'Papúa Nueva Guinea', 'Paraguay', 'Perú', 'Polonia', 'Portugal', 'Puerto Rico', 'Reino Unido', 'República Centroafricana', 'República Checa', 'República del Congo', 'República Democrática del Congo', 'República Dominicana', 'Ruanda', 'Rumanía', 'Rusia', 'Samoa', 'San Cristóbal y Nieves', 'San Marino', 'San Vicente y las Granadinas', 'Santo Tomé y Príncipe', 'Senegal', 'Serbia', 'Seychelles', 'Sierra Leona', 'Singapur', 'Siria', 'Somalia', 'Sri Lanka', 'Sudáfrica', 'Sudán', 'Sudán del Sur', 'Suecia', 'Suiza', 'Surinam', 'Tailandia', 'Taiwán', 'Tanzania', 'Tayikistán', 'Timor Oriental', 'Togo', 'Tonga', 'Trinidad y Tobago', 'Túnez', 'Turkmenistán', 'Turquía', 'Tuvalu', 'Ucrania', 'Uganda', 'Uruguay', 'Uzbekistán', 'Vanuatu', 'Vaticano', 'Venezuela', 'Vietnam', 'Yemen', 'Yibuti', 'Zambia', 'Zimbabue'];

// Formas habituales de escribirlo (ya normalizadas) → nombre canónico.
const ALIAS = {
  MURICA: 'Murcia', MOLINA: 'Molina de Segura', 'TORRE-PACHECO': 'Torre Pacheco', 'FUENTE ALAMO DE MURCIA': 'Fuente Álamo',
  CORUNA: 'A Coruña', 'LA CORUNA': 'A Coruña', GERONA: 'Girona', LERIDA: 'Lleida', ORENSE: 'Ourense', BIZKAIA: 'Vizcaya', GIPUZKOA: 'Guipúzcoa',
  TENERIFE: 'Santa Cruz de Tenerife', 'GRAN CANARIA': 'Las Palmas', CANARIAS: 'Las Palmas', MALLORCA: 'Baleares', PALMA: 'Baleares', 'PALMA DE MALLORCA': 'Baleares', IBIZA: 'Baleares', MENORCA: 'Baleares',
  'ISLAS BALEARES': 'Baleares', RIOJA: 'La Rioja', LOGRONO: 'La Rioja', BILBAO: 'Vizcaya', 'SAN SEBASTIAN': 'Guipúzcoa', VITORIA: 'Álava', PAMPLONA: 'Navarra',
  SANTANDER: 'Cantabria', OVIEDO: 'Asturias', GIJON: 'Asturias', VIGO: 'Pontevedra', ELCHE: 'Alicante', TORREVIEJA: 'Alicante', ORIHUELA: 'Alicante',
  EEUU: 'Estados Unidos', 'EE.UU.': 'Estados Unidos', 'EE UU': 'Estados Unidos', USA: 'Estados Unidos', UK: 'Reino Unido', INGLATERRA: 'Reino Unido', ESCOCIA: 'Reino Unido',
  'GRAN BRETANA': 'Reino Unido', HOLANDA: 'Países Bajos', MEJICO: 'México', RUMANIA: 'Rumanía', CHEQUIA: 'República Checa', COREA: 'Corea del Sur',
  GALES: 'Reino Unido', 'IRLANDA DEL NORTE': 'Reino Unido', 'ESTADOS UNIDOS DE AMERICA': 'Estados Unidos', 'FEDERACION RUSA': 'Rusia',
  'ARABIA SAUDITA': 'Arabia Saudí', BANGLADESH: 'Bangladés', BAHREIN: 'Baréin', BAREIN: 'Baréin', BIELORUSIA: 'Bielorrusia', BELARUS: 'Bielorrusia',
  MYANMAR: 'Birmania', BOTSWANA: 'Botsuana', QATAR: 'Catar', EAU: 'Emiratos Árabes Unidos', EMIRATOS: 'Emiratos Árabes Unidos',
  DUBAI: 'Emiratos Árabes Unidos', SUAZILANDIA: 'Esuatini', ESWATINI: 'Esuatini', FIJI: 'Fiyi', 'GUINEA BISSAU': 'Guinea-Bisáu', 'GUINEA-BISSAU': 'Guinea-Bisáu',
  IRAQ: 'Irak', KAZAJSTAN: 'Kazajistán', KENYA: 'Kenia', KIRGUIZISTAN: 'Kirguistán', LESOTHO: 'Lesoto', MACEDONIA: 'Macedonia del Norte', MALAWI: 'Malaui',
  MOLDOVA: 'Moldavia', PALAU: 'Palaos', PAPUA: 'Papúa Nueva Guinea', RWANDA: 'Ruanda', SURINAME: 'Surinam', 'VIET NAM': 'Vietnam',
  DJIBOUTI: 'Yibuti', ZIMBABWE: 'Zimbabue', 'CIUDAD DEL VATICANO': 'Vaticano', 'TIMOR LESTE': 'Timor Oriental', 'COSTA MARFIL': 'Costa de Marfil',
  GERMANY: 'Alemania', FRANCE: 'Francia', ITALY: 'Italia', ENGLAND: 'Reino Unido', NETHERLANDS: 'Países Bajos', BELGIUM: 'Bélgica', SWITZERLAND: 'Suiza',
};

// Pedanías y urbanizaciones que se escriben en lugar del municipio. Se reconocen con o sin el artículo
// («EL PALMAR» o «PALMAR»). Si un nombre está en dos municipios, cuenta el primero (Los Dolores es Murcia).
// No están los que se confundirían con otro sitio: Santa Cruz (Tenerife), Avilés (Asturias), Béjar (Salamanca) o
// La Manga, que es de Cartagena y de San Javier.
const PEDANIAS = {
  'Molina de Segura': ['Altorreal', 'La Alcayna', 'Los Conejos', 'El Llano de Molina', 'La Ribera de Molina', 'Torrealta', 'El Fenazar', 'Los Valientes',
    'La Hornera', 'Campotéjar', 'El Romeral', 'El Chorrico', 'La Espada', 'El Panderón', 'Comala'],
  Murcia: ['Espinardo', 'El Palmar', 'La Alberca', 'Aljucer', 'Algezares', 'Alquerías', 'Barqueros', 'Baños y Mendigo', 'Beniaján', 'Cabezo de Torres',
    'Cañada Hermosa', 'Cañadas de San Pedro', 'Carrascoy', 'Casillas', 'Churra', 'Cobatillas', 'Corvera', 'Los Dolores', 'El Esparragal', 'Era Alta',
    'Gea y Truyols', 'Guadalupe', 'Javalí Nuevo', 'Javalí Viejo', 'Jerónimo y Avileses', 'La Albatalía', 'La Arboleja', 'La Ñora', 'La Raya',
    'Llano de Brujas', 'Lobosillo', 'Los Garres', 'Los Martínez del Puerto', 'Los Ramos', 'Monteagudo', 'Nonduermas', 'Patiño', 'Puebla de Soto',
    'Puente Tocinos', 'El Puntal', 'El Raal', 'Rincón de Beniscornia', 'Rincón de Seca', 'San Benito', 'San Ginés', 'San José de la Vega',
    'Sangonera la Seca', 'Sangonera la Verde', 'Santiago y Zaraiche', 'Santo Ángel', 'Sucina', 'Torreagüera', 'Valladolises', 'Zarandona', 'Zeneta'],
  Cartagena: ['El Albujón', 'Alumbres', 'El Algar', 'La Aljorra', 'El Beal', 'El Llano del Beal', 'Campo Nubla', 'Canteras', 'El Hondón', 'El Lentiscar',
    'La Magdalena', 'Los Médicos', 'Miranda', 'La Palma', 'Perín', 'El Plan', 'Pozo Estrecho', 'Los Puertos de Santa Bárbara', 'Rincón de San Ginés',
    'San Antonio Abad', 'San Félix', 'Santa Ana', 'Santa Lucía', 'Escombreras', 'Cabo de Palos', 'Los Urrutias', 'Los Nietos', 'Islas Menores',
    'Mar de Cristal', 'Playa Honda', 'Playa Paraíso', 'Los Belones', 'Barrio Peral', 'Los Barreros', 'Tentegorra', 'Molinos Marfagones', 'Galifa',
    'Isla Plana', 'La Azohía', 'Tallante', 'Los Dolores'],
  Lorca: ['Aguaderas', 'Almendricos', 'Campillo', 'Carrasquilla', 'Cazalla', 'Coy', 'Doña Inés', 'La Escucha', 'Hinojar', 'La Hoya', 'Humbrías',
    'Marchena', 'Morata', 'Ortillo', 'La Paca', 'La Parroquia', 'Pozo Higuera', 'Pulgara', 'Puntarrón', 'Purias', 'Ramonete', 'Tercia', 'Tiata',
    'Torrealvilla', 'Torrecilla', 'Zarcilla de Ramos', 'Zarzadilla de Totana', 'Zarzalico', 'Las Terreras', 'Culebrina', 'Puntas de Calnegre',
    'Calnegre', 'El Consejero', 'Campo López', 'Sutullena', 'San Cristóbal', 'Apolonia', 'La Viña'],
};

export const normaliza = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();

const VACIAS = new Set(['DE', 'DEL', 'LA', 'LAS', 'LOS', 'EL', 'Y']);
const palabras = (s) => normaliza(s).split(/[ -]/).filter((p) => p && !VACIAS.has(p));

const indice = new Map();
const listas = [];
for (const [ambito, nombres] of [['region', MUNICIPIOS], ['provincia', PROVINCIAS], ['extranjero', PAISES]]) {
  for (const nombre of nombres) {
    const e = { ambito: nombre === 'Molina de Segura' ? 'molina' : ambito, nombre, palabras: palabras(nombre) };
    indice.set(normaliza(nombre), e);
    listas.push(e);
  }
}
for (const [alias, nombre] of Object.entries(ALIAS)) indice.set(alias, indice.get(normaliza(nombre)));
// Sin artículos ni «y», para reconocer «LLANO MOLINA» o «PALMAR»; no pisa un nombre que ya exista.
const sinVacias = (s) => palabras(s).join(' ');
for (const [municipio, lugares] of Object.entries(PEDANIAS)) {
  for (const l of lugares) for (const k of [normaliza(l), sinVacias(l)]) if (!indice.has(k)) indice.set(k, indice.get(normaliza(municipio)));
}

const cache = new Map();

/** @returns {{ambito:'molina'|'region'|'provincia'|'extranjero'|'desconocido', nombre:string}} */
export function clasificar(procedencia) {
  const clave = normaliza(procedencia);
  if (cache.has(clave)) return cache.get(clave);
  let r = indice.get(clave) || indice.get(sinVacias(clave));
  if (!r && clave) {
    // Coincidencia parcial («LAS TORRES», «CARAVACA», «CAMPOS RIO»), solo si es inequívoca.
    const ps = palabras(clave);
    const cand = ps.length ? listas.filter((e) => ps.every((p) => e.palabras.includes(p))) : [];
    if (cand.length === 1) r = cand[0];
  }
  r = r ? { ambito: r.ambito, nombre: r.nombre } : { ambito: 'desconocido', nombre: String(procedencia ?? '').trim() };
  cache.set(clave, r);
  return r;
}

// Sugerencias para el campo «Procedencia» del formulario.
export const SUGERENCIAS = ['MOLINA', ...MUNICIPIOS.filter((m) => m !== 'Molina de Segura'), ...PROVINCIAS, ...PAISES].map((s) => s.toUpperCase());

// Tipo de visitante que corresponde normalmente a una procedencia.
export function tipoSugerido(procedencia) {
  const { ambito } = clasificar(procedencia);
  return { molina: 'R', region: 'V', provincia: 'T', extranjero: 'T' }[ambito] || '';
}
