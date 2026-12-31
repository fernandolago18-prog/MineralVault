// ============================================================
// Configuración de continentes, presets y utilidades geográficas
// ============================================================

import type { Continent } from '@/types/database'

export interface ContinentConfig {
  key: Continent
  label: string
  shortLabel: string
  center: [number, number] // [lat, lng]
  globeDistance: number
  bounds: [[number, number], [number, number]] // [[south, west], [north, east]]
  color: string
}

export const CONTINENTS_CONFIG: ContinentConfig[] = [
  {
    key: 'Europe',
    label: 'Europa',
    shortLabel: 'Europa',
    center: [46.5, 11.0],
    globeDistance: 2.35,
    bounds: [[34.0, -12.0], [68.0, 40.0]],
    color: '#c5a059',
  },
  {
    key: 'Africa',
    label: 'África',
    shortLabel: 'África',
    center: [5.0, 20.0],
    globeDistance: 2.6,
    bounds: [[-36.0, -18.0], [38.0, 52.0]],
    color: '#d97706',
  },
  {
    key: 'Asia',
    label: 'Asia',
    shortLabel: 'Asia',
    center: [34.0, 92.0],
    globeDistance: 2.75,
    bounds: [[-10.0, 34.0], [72.0, 150.0]],
    color: '#2d8a67',
  },
  {
    key: 'North America',
    label: 'América del Norte',
    shortLabel: 'Norteamérica',
    center: [42.0, -100.0],
    globeDistance: 2.65,
    bounds: [[8.0, -165.0], [72.0, -52.0]],
    color: '#3b82f6',
  },
  {
    key: 'South America',
    label: 'América del Sur',
    shortLabel: 'Sudamérica',
    center: [-18.0, -60.0],
    globeDistance: 2.55,
    bounds: [[-56.0, -82.0], [13.0, -34.0]],
    color: '#10b981',
  },
  {
    key: 'Oceania',
    label: 'Oceanía',
    shortLabel: 'Oceanía',
    center: [-25.0, 134.0],
    globeDistance: 2.55,
    bounds: [[-48.0, 110.0], [5.0, 180.0]],
    color: '#a855f7',
  },
  {
    key: 'Antarctica',
    label: 'Antártida',
    shortLabel: 'Antártida',
    center: [-79.0, 0.0],
    globeDistance: 2.7,
    bounds: [[-86.0, -180.0], [-60.0, 180.0]],
    color: '#94a3b8',
  },
]

export interface LocationPreset {
  id: string
  label: string
  country: string
  continent: Continent
  lat: number
  lng: number
  featured?: boolean
}

export const LOCATION_PRESETS: LocationPreset[] = [
  {
    id: 'la-union',
    label: 'Sierra Minera de La Unión (Murcia)',
    country: 'España',
    continent: 'Europe',
    lat: 37.606,
    lng: -0.868,
    featured: true,
  },
  {
    id: 'mazarron',
    label: 'Sierra de Mazarrón (Murcia)',
    country: 'España',
    continent: 'Europe',
    lat: 37.596,
    lng: -1.326,
  },
  {
    id: 'espana-asturias',
    label: 'Asturias (Fluorita / Baritina)',
    country: 'España',
    continent: 'Europe',
    lat: 43.361,
    lng: -5.849,
  },
  {
    id: 'espana-la-rioja',
    label: 'Navajún (La Rioja, Pirita)',
    country: 'España',
    continent: 'Europe',
    lat: 41.988,
    lng: -2.114,
  },
  {
    id: 'espana-almeria',
    label: 'Sierra Almagrera / Almería',
    country: 'España',
    continent: 'Europe',
    lat: 37.274,
    lng: -1.787,
  },
  {
    id: 'marruecos',
    label: 'Marruecos (Midelt / Bou Azzer)',
    country: 'Marruecos',
    continent: 'Africa',
    lat: 32.685,
    lng: -4.745,
  },
  {
    id: 'namibia',
    label: 'Namibia (Tsumeb / Erongo)',
    country: 'Namibia',
    continent: 'Africa',
    lat: -19.248,
    lng: 17.716,
  },
  {
    id: 'madagascar',
    label: 'Madagascar',
    country: 'Madagascar',
    continent: 'Africa',
    lat: -19.0,
    lng: 46.7,
  },
  {
    id: 'peru',
    label: 'Perú (Huanzalá / Quiruvilca)',
    country: 'Perú',
    continent: 'South America',
    lat: -9.85,
    lng: -77.0,
  },
  {
    id: 'brasil',
    label: 'Brasil (Minas Gerais)',
    country: 'Brasil',
    continent: 'South America',
    lat: -19.92,
    lng: -43.94,
  },
  {
    id: 'mexico',
    label: 'México (Naica / Ojuela)',
    country: 'México',
    continent: 'North America',
    lat: 27.857,
    lng: -105.497,
  },
  {
    id: 'eeuu',
    label: 'Estados Unidos (Arizona / Colorado)',
    country: 'Estados Unidos',
    continent: 'North America',
    lat: 34.048,
    lng: -111.093,
  },
  {
    id: 'china',
    label: 'China (Hunan / Yunnan)',
    country: 'China',
    continent: 'Asia',
    lat: 26.5,
    lng: 112.5,
  },
  {
    id: 'pakistan',
    label: 'Pakistán (Skardu / Gilgit)',
    country: 'Pakistán',
    continent: 'Asia',
    lat: 35.3,
    lng: 75.6,
  },
  {
    id: 'india',
    label: 'India (Maharashtra / Deccan)',
    country: 'India',
    continent: 'Asia',
    lat: 19.8,
    lng: 75.3,
  },
  {
    id: 'australia',
    label: 'Australia (Broken Hill / Tasmania)',
    country: 'Australia',
    continent: 'Oceania',
    lat: -31.953,
    lng: 141.454,
  },
]

/** Valida que las coordenadas estén dentro de rango geográfico válido */
export function isValidLatLng(lat: unknown, lng: unknown): lat is number {
  const nLat = typeof lat === 'number' ? lat : NaN
  const nLng = typeof lng === 'number' ? lng : NaN
  return (
    Number.isFinite(nLat) &&
    Number.isFinite(nLng) &&
    nLat >= -90 &&
    nLat <= 90 &&
    nLng >= -180 &&
    nLng <= 180
  )
}

/** Formatea coordenadas decimales con cardinalidad (N/S, E/W) */
export function formatCoords(lat: number | null | undefined, lng: number | null | undefined, decimals = 5): string {
  if (lat == null || lng == null || !Number.isFinite(lat) || !Number.isFinite(lng)) return '—'
  const latDir = lat >= 0 ? 'N' : 'S'
  const lngDir = lng >= 0 ? 'E' : 'O'
  return `${Math.abs(lat).toFixed(decimals)}° ${latDir}, ${Math.abs(lng).toFixed(decimals)}° ${lngDir}`
}

/** Sanitiza cadenas antes de insertarlas en HTML de popups/tooltips de Leaflet (prevención XSS) */
export function escapeHtml(input: string | null | undefined): string {
  if (!input) return ''
  return String(input)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

/** Distancia aproximada en kilómetros usando la fórmula de Haversine */
export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const R = 6371
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
    Math.sin(dLng / 2) * Math.sin(dLng / 2)
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

/** Conversión exacta de lat/lng a coordenadas 3D sobre esfera */
export function latLngToVector3Tuple(lat: number, lng: number, radius: number): [number, number, number] {
  const theta = ((90 - lat) * Math.PI) / 180
  const phi = ((lng + 180) * Math.PI) / 180
  const x = -radius * Math.sin(theta) * Math.cos(phi)
  const y = radius * Math.cos(theta)
  const z = radius * Math.sin(theta) * Math.sin(phi)
  return [x, y, z]
}

/**
 * Convierte coordenadas UTM Huso 30N (ETRS89 / WGS84) en metros a latitud/longitud decimal.
 * Usado para importar coordenadas oficiales de la Región de Murcia / Sierra Minera de La Unión.
 */
export function utm30NToLatLng(easting: number, northing: number): { lat: number; lng: number } {
  const a = 6378137.0
  const e2 = 0.00669437999014
  const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2))
  const ePrime2 = e2 / (1 - e2)
  const k0 = 0.9996
  const lon0 = (-3 * Math.PI) / 180 // Meridiano central Huso 30N

  const x = easting - 500000.0
  const y = northing

  const M = y / k0
  const mu = M / (a * (1 - e2 / 4 - (3 * e2 * e2) / 64 - (5 * e2 * e2 * e2) / 256))

  const phi1Rad =
    mu +
    ((3 * e1) / 2 - (27 * Math.pow(e1, 3)) / 32) * Math.sin(2 * mu) +
    ((21 * e1 * e1) / 16 - (55 * Math.pow(e1, 4)) / 32) * Math.sin(4 * mu) +
    ((151 * Math.pow(e1, 3)) / 96) * Math.sin(6 * mu) +
    ((1097 * Math.pow(e1, 4)) / 512) * Math.sin(8 * mu)

  const sinPhi1 = Math.sin(phi1Rad)
  const cosPhi1 = Math.cos(phi1Rad)
  const tanPhi1 = Math.tan(phi1Rad)

  const N1 = a / Math.sqrt(1 - e2 * sinPhi1 * sinPhi1)
  const T1 = tanPhi1 * tanPhi1
  const C1 = ePrime2 * cosPhi1 * cosPhi1
  const R1 = (a * (1 - e2)) / Math.pow(1 - e2 * sinPhi1 * sinPhi1, 1.5)
  const D = x / (N1 * k0)

  const latRad =
    phi1Rad -
    ((N1 * tanPhi1) / R1) *
      ((D * D) / 2 -
        ((5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * ePrime2) * Math.pow(D, 4)) / 24 +
        ((61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * ePrime2 - 3 * C1 * C1) * Math.pow(D, 6)) / 720)

  const lngRad =
    lon0 +
    (D -
      ((1 + 2 * T1 + C1) * Math.pow(D, 3)) / 6 +
      ((5 - 2 * C1 + 28 * T1 - 3 * C1 * C1 + 8 * ePrime2 + 24 * T1 * T1) * Math.pow(D, 5)) / 120) /
      cosPhi1

  return {
    lat: Number(((latRad * 180) / Math.PI).toFixed(6)),
    lng: Number(((lngRad * 180) / Math.PI).toFixed(6)),
  }
}

/**
 * Parsea coordenadas en formato DMS (grados, minutos, segundos) a grados decimales.
 * Ejemplos válidos: `37°36'12.2"N`, `0°52'36.7"W`, `37º 36' 12" N`, `0º 52' 36" O`.
 */
export function parseDmsToDecimal(raw: string): number | null {
  const s = raw.trim().replace(',', '.')
  if (!/[°º'′"″]/.test(s)) return null
  const match = s.match(
    /^([+-]?)(\d{1,3})\s*[°º]\s*(\d{1,2})?\s*['′’]?\s*(\d{1,2}(?:\.\d+)?)?\s*["″”]?\s*([NSEWO])?$/i
  )
  if (!match) return null
  const signChar = match[1]
  const deg = parseFloat(match[2])
  const min = match[3] ? parseFloat(match[3]) : 0
  const sec = match[4] ? parseFloat(match[4]) : 0
  const hemi = match[5]?.toUpperCase()
  if (!Number.isFinite(deg) || !Number.isFinite(min) || !Number.isFinite(sec)) return null
  let decimal = Math.abs(deg) + min / 60 + sec / 3600
  if (signChar === '-' || hemi === 'S' || hemi === 'W' || hemi === 'O') {
    decimal = -decimal
  }
  return Number(decimal.toFixed(6))
}

// Mapa ISO 3166-1 numérico -> Continente para colorear world-atlas/countries-110m.json
const ISO_EUROPE = new Set([
  '008','020','040','056','070','100','112','191','203','208','233','246','250','276',
  '300','348','352','372','380','428','440','442','498','499','528','578','616','620',
  '642','643','688','703','705','724','752','756','804','807','826',
])
const ISO_AFRICA = new Set([
  '012','024','072','108','120','132','140','148','174','178','180','204','226','231',
  '232','262','266','270','288','324','384','404','426','430','434','450','454','466',
  '478','480','504','508','516','562','566','624','646','678','686','694','706','710',
  '716','728','729','732','748','768','788','800','818','834','854','894',
])
const ISO_NORTH_AMERICA = new Set([
  '044','052','084','124','188','192','214','222','304','320','332','340','388','484',
  '558','591','630','780','840',
])
const ISO_SOUTH_AMERICA = new Set([
  '032','068','076','152','170','218','238','328','600','604','740','858','862',
])
const ISO_OCEANIA = new Set([
  '036','090','242','540','548','554','598',
])
const ISO_ASIA = new Set([
  '004','031','050','051','064','096','104','116','144','156','158','196','268','356',
  '360','364','368','376','392','398','400','408','410','414','417','418','422','458',
  '496','512','524','586','608','626','634','682','704','760','762','764','784','792',
  '795','860','887','275',
])

export function isoNumericToContinent(id: string | number | undefined): Continent | null {
  if (id == null) return null
  const padded = String(id).padStart(3, '0')
  if (padded === '010') return 'Antarctica'
  if (ISO_EUROPE.has(padded)) return 'Europe'
  if (ISO_AFRICA.has(padded)) return 'Africa'
  if (ISO_NORTH_AMERICA.has(padded)) return 'North America'
  if (ISO_SOUTH_AMERICA.has(padded)) return 'South America'
  if (ISO_OCEANIA.has(padded)) return 'Oceania'
  if (ISO_ASIA.has(padded)) return 'Asia'
  return null
}

/** Deduce continente desde nombre de país en español/inglés si no está especificado */
export function inferContinentFromCountry(country: string | null | undefined): Continent | null {
  if (!country) return null
  const c = country.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  if (/espana|spain|portugal|francia|france|italia|italy|alemania|germany|suiza|switzerland|reino unido|uk|noruega|suecia|polonia|rumania|grecia|austria|belgica|irlanda|finlandia|republica checa|bulgaria|europa|europe|rusia|russia/.test(c)) return 'Europe'
  if (/marruecos|morocco|namibia|sudafrica|south africa|madagascar|congo|zambia|tanzania|kenia|egipto|nigeria|etiopia|africa/.test(c)) return 'Africa'
  if (/peru|brasil|brazil|chile|argentina|bolivia|colombia|ecuador|venezuela|uruguay|paraguay|sudamerica/.test(c)) return 'South America'
  if (/mexico|estados unidos|usa|eeuu|ee\.uu|canada|guatemala|honduras|cuba|norteamerica/.test(c)) return 'North America'
  if (/china|india|pakistan|japon|japan|afganistan|kazajistan|iran|turquia|vietnam|myanmar|tailandia|indonesia|mongolia|asia/.test(c)) return 'Asia'
  if (/australia|nueva zelanda|new zealand|papua|fiji|oceania/.test(c)) return 'Oceania'
  if (/antartida|antarctica/.test(c)) return 'Antarctica'
  return null
}
