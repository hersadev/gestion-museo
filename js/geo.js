// Clasificación de la procedencia de un visitante:
//   molina · region (otro municipio de la Región de Murcia) · provincia (resto de España) · extranjero · desconocido

const MUNICIPIOS = ['Abanilla', 'Abarán', 'Águilas', 'Albudeite', 'Alcantarilla', 'Los Alcázares', 'Aledo', 'Alguazas', 'Alhama de Murcia', 'Archena', 'Beniel', 'Blanca', 'Bullas', 'Calasparra', 'Campos del Río', 'Caravaca de la Cruz', 'Cartagena', 'Cehegín', 'Ceutí', 'Cieza', 'Fortuna', 'Fuente Álamo', 'Jumilla', 'Librilla', 'Lorca', 'Lorquí', 'Mazarrón', 'Molina de Segura', 'Moratalla', 'Mula', 'Murcia', 'Ojós', 'Pliego', 'Puerto Lumbreras', 'Ricote', 'San Javier', 'San Pedro del Pinatar', 'Santomera', 'Torre Pacheco', 'Las Torres de Cotillas', 'Totana', 'Ulea', 'La Unión', 'Villanueva del Río Segura', 'Yecla'];

const PROVINCIAS = ['A Coruña', 'Álava', 'Albacete', 'Alicante', 'Almería', 'Asturias', 'Ávila', 'Badajoz', 'Baleares', 'Barcelona', 'Burgos', 'Cáceres', 'Cádiz', 'Cantabria', 'Castellón', 'Ceuta', 'Ciudad Real', 'Córdoba', 'Cuenca', 'Girona', 'Granada', 'Guadalajara', 'Guipúzcoa', 'Huelva', 'Huesca', 'Jaén', 'La Rioja', 'Las Palmas', 'León', 'Lleida', 'Lugo', 'Madrid', 'Málaga', 'Melilla', 'Navarra', 'Ourense', 'Palencia', 'Pontevedra', 'Salamanca', 'Santa Cruz de Tenerife', 'Segovia', 'Sevilla', 'Soria', 'Tarragona', 'Teruel', 'Toledo', 'Valencia', 'Valladolid', 'Vizcaya', 'Zamora', 'Zaragoza'];

const PAISES = ['Alemania', 'Andorra', 'Argelia', 'Argentina', 'Australia', 'Austria', 'Bélgica', 'Bolivia', 'Brasil', 'Bulgaria', 'Canadá', 'Chile', 'China', 'Colombia', 'Corea del Sur', 'Costa Rica', 'Croacia', 'Cuba', 'Dinamarca', 'Ecuador', 'Egipto', 'El Salvador', 'Eslovaquia', 'Eslovenia', 'Estados Unidos', 'Estonia', 'Filipinas', 'Finlandia', 'Francia', 'Grecia', 'Guatemala', 'Honduras', 'Hungría', 'India', 'Irlanda', 'Islandia', 'Israel', 'Italia', 'Japón', 'Letonia', 'Lituania', 'Luxemburgo', 'Malta', 'Marruecos', 'México', 'Nicaragua', 'Noruega', 'Nueva Zelanda', 'Países Bajos', 'Panamá', 'Paraguay', 'Perú', 'Polonia', 'Portugal', 'Puerto Rico', 'Reino Unido', 'República Checa', 'República Dominicana', 'Rumanía', 'Rusia', 'Senegal', 'Serbia', 'Somalia', 'Sudáfrica', 'Suecia', 'Suiza', 'Turquía', 'Ucrania', 'Uruguay', 'Venezuela'];

// Formas habituales de escribirlo (ya normalizadas) → nombre canónico.
const ALIAS = {
  MURICA: 'Murcia', MOLINA: 'Molina de Segura', 'TORRE-PACHECO': 'Torre Pacheco', 'FUENTE ALAMO DE MURCIA': 'Fuente Álamo',
  CORUNA: 'A Coruña', 'LA CORUNA': 'A Coruña', GERONA: 'Girona', LERIDA: 'Lleida', ORENSE: 'Ourense', BIZKAIA: 'Vizcaya', GIPUZKOA: 'Guipúzcoa',
  TENERIFE: 'Santa Cruz de Tenerife', 'GRAN CANARIA': 'Las Palmas', CANARIAS: 'Las Palmas', MALLORCA: 'Baleares', IBIZA: 'Baleares', MENORCA: 'Baleares',
  'ISLAS BALEARES': 'Baleares', RIOJA: 'La Rioja', LOGRONO: 'La Rioja', BILBAO: 'Vizcaya', 'SAN SEBASTIAN': 'Guipúzcoa', VITORIA: 'Álava', PAMPLONA: 'Navarra',
  SANTANDER: 'Cantabria', OVIEDO: 'Asturias', GIJON: 'Asturias', VIGO: 'Pontevedra', ELCHE: 'Alicante', TORREVIEJA: 'Alicante', ORIHUELA: 'Alicante',
  EEUU: 'Estados Unidos', 'EE.UU.': 'Estados Unidos', 'EE UU': 'Estados Unidos', USA: 'Estados Unidos', UK: 'Reino Unido', INGLATERRA: 'Reino Unido', ESCOCIA: 'Reino Unido',
  'GRAN BRETANA': 'Reino Unido', HOLANDA: 'Países Bajos', MEJICO: 'México', RUMANIA: 'Rumanía', CHEQUIA: 'República Checa', COREA: 'Corea del Sur',
};

export const normaliza = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();

const VACIAS = new Set(['DE', 'DEL', 'LA', 'LAS', 'LOS', 'EL']);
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

const cache = new Map();

/** @returns {{ambito:'molina'|'region'|'provincia'|'extranjero'|'desconocido', nombre:string}} */
export function clasificar(procedencia) {
  const clave = normaliza(procedencia);
  if (cache.has(clave)) return cache.get(clave);
  let r = indice.get(clave);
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
