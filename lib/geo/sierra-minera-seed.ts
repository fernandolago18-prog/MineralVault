// ============================================================
// Sierra Minera de Cartagena–La Unión: Seed oficial (40 minas),
// sectores reales, capas y parser flexible de importación
// ============================================================

import type { Continent, Mine, MineStatus, MineType } from '@/types/database'
import { inferContinentFromCountry, parseDmsToDecimal, utm30NToLatLng } from './continents'
import laUnionRawData from './la-union-mines-data.json'
import worldMindatRawData from './world-mines-mindat.json'

export interface RawLaUnionMine {
  id: string
  name: string
  zone: string
  lat: number
  lng: number
  precision: 'exacta' | 'aproximada'
  location_note: string
  minerals: string[]
  fame: string
  external_url?: string | null
  mindat_loc_id?: number
  mindat_txt?: string
  mindat_scope?: 'mine' | 'zone'
}

export const SIERRA_MINERA_DISTRICT_NAME = 'Sierra Minera de Cartagena-La Unión'

export const SIERRA_MINERA_CENTER: [number, number] = [37.615, -0.858]

export const SIERRA_MINERA_BOUNDS: [[number, number], [number, number]] = [
  [37.582, -0.912],
  [37.647, -0.808],
]

/** Perímetro del distrito minero Cartagena–La Unión englobando las 40 minas verificadas */
export const SIERRA_MINERA_POLYGON: [number, number][] = [
  [37.645, -0.836],
  [37.638, -0.816],
  [37.628, -0.809],
  [37.608, -0.811],
  [37.585, -0.842],
  [37.584, -0.885],
  [37.615, -0.909],
  [37.628, -0.904],
  [37.637, -0.858],
]

export interface SierraMineraSector {
  id: string
  label: string
  shortLabel: string
  center: [number, number]
  zoom: number
}

export const SIERRA_MINERA_SECTORS: SierraMineraSector[] = [
  { id: 'all', label: 'Toda la Sierra Minera', shortLabel: 'Toda la Sierra', center: [37.615, -0.858], zoom: 13 },
  { id: 'Cabezo de San Ginés y El Estrecho', label: 'Cabezo de San Ginés y El Estrecho', shortLabel: 'San Ginés y El Estrecho', center: [37.6345, -0.8285], zoom: 14 },
  { id: 'Monte de El Llano del Beal y El Beal', label: 'Monte de El Llano del Beal y El Beal', shortLabel: 'El Llano del Beal', center: [37.6215, -0.8365], zoom: 14 },
  { id: 'La Unión, Camino del 33 y Grandes Cortas', label: 'La Unión, Camino del 33 y Grandes Cortas', shortLabel: 'La Unión y Cortas', center: [37.6115, -0.8675], zoom: 14 },
  { id: 'Cabezo Rajao y Periferia', label: 'Cabezo Rajao y Periferia', shortLabel: 'Cabezo Rajao', center: [37.6188, -0.8965], zoom: 15 },
  { id: 'Portmán y Cumbres del Sancti Spíritus', label: 'Portmán y Cumbres del Sancti Spíritus', shortLabel: 'Portmán y S. Spíritus', center: [37.5985, -0.8675], zoom: 14 },
]

export interface SierraMineraLandmark {
  name: string
  coords: [number, number]
  kind: 'town' | 'geo'
}

/** Referencias geográficas clave de la Sierra Minera de Cartagena–La Unión */
export const SIERRA_MINERA_LANDMARKS: SierraMineraLandmark[] = [
  { name: 'La Unión', coords: [37.6194, -0.8764], kind: 'town' },
  { name: 'Portmán', coords: [37.5892, -0.8576], kind: 'town' },
  { name: 'Bahía de Portmán', coords: [37.5825, -0.8490], kind: 'geo' },
  { name: 'El Llano del Beal', coords: [37.6291, -0.8342], kind: 'town' },
  { name: 'Estrecho de San Ginés', coords: [37.6285, -0.8085], kind: 'town' },
  { name: 'Alumbres', coords: [37.6152, -0.9205], kind: 'town' },
  { name: 'Peña del Águila', coords: [37.5960, -0.8155], kind: 'geo' },
]

/** Trazado del histórico Camino del 33 (La Unión – Agrupa Vicenta – Pablo y Virginia – Portmán) */
export const CAMINO_DEL_33_PATH: [number, number][] = [
  [37.61898, -0.87691],
  [37.61560, -0.87260],
  [37.61217, -0.86970],
  [37.61167, -0.86806],
  [37.61113, -0.86809],
  [37.60520, -0.86580],
  [37.59880, -0.86020],
  [37.59310, -0.85480],
  [37.58934, -0.84864],
]

/** Especies minerales y elementos destacados reales del catálogo de La Unión */
export const SIERRA_MINERA_COMMON_MINERALS = [
  'Pirita',
  'Galena',
  'Esfalerita',
  'Plomo',
  'Zinc',
  'Hierro',
  'Manganeso',
  'Goethita',
  'Baritina',
  'Calcita',
  'Cerusita',
  'Hemimorfita',
  'Pirolusita',
  'Cuarzo',
  'Siderita',
  'Cronstedtita',
  'Aragonito',
  'Epsomita',
]

/** Plantilla CSV de ejemplo descargable para importar nuevas minas */
export const SIERRA_MINERA_CSV_TEMPLATE = [
  'nombre;latitud;longitud;sector;tipo;estado;altitud;periodo;minerales;geologia;descripcion;acceso',
  'Ejemplo Mina Santa Bárbara;37.612500;-0.864200;La Unión, Camino del 33 y Grandes Cortas;underground;historical;160;1880-1955;Pirita,Galena,Siderita;Manto de sulfuros polimetálicos;Breve descripción histórica y mineralógica;Acceso por pista principal, precaución',
  'Ejemplo Pozo UTM 30N;687550;4164200;Portmán y Cumbres del Sancti Spíritus;open_pit;abandoned;145;1968-1990;Baritina,Goethita,Yeso;Zona de oxidación sobre gossan;Las coordenadas UTM 30N (X,Y en metros) se convierten automáticamente;Observar desde mirador',
].join('\r\n')

function extractAltNames(name: string): string[] {
  const alts = new Set<string>()
  const parenMatch = name.match(/\(([^)]+)\)/)
  if (parenMatch) {
    const inside = parenMatch[1].trim()
    if (inside && inside.length >= 4 && !/^(y lavadero|conjunto|pozo ii|i,\s*ii y iii)$/i.test(inside)) {
      alts.add(inside)
    }
  }
  const baseName = name.replace(/\s*\([^)]*\)\s*/g, '').trim()
  if (baseName !== name) alts.add(baseName)
  const withoutPrefix = baseName.replace(/^(Mina|Corta|Lavadero)\s+/i, '').trim()
  if (withoutPrefix && withoutPrefix !== baseName && withoutPrefix.length >= 4) {
    alts.add(withoutPrefix)
  }
  return Array.from(alts)
}

function inferMineType(name: string): MineType {
  if (/^corta\b/i.test(name)) return 'open_pit'
  if (/lavadero/i.test(name)) return 'slag_heap'
  if (/cabezo rajao/i.test(name)) return 'outcrop'
  return 'underground'
}

function inferMineStatus(id: string, name: string): MineStatus {
  if (id === 'lun-01' || id === 'llb-01') return 'museum'
  if (/^corta\b/i.test(name)) return 'abandoned'
  return 'historical'
}

function inferMunicipality(zone: string): string {
  if (zone === 'Cabezo de San Ginés y El Estrecho' || zone === 'Monte de El Llano del Beal y El Beal') {
    return 'Cartagena'
  }
  return 'La Unión'
}

/** Catálogo oficial local de las 40 minas verificadas de la Sierra Minera de Cartagena–La Unión */
export const SIERRA_MINERA_SEED_MINES: Mine[] = (laUnionRawData as RawLaUnionMine[]).map(raw => ({
  id: `seed-${raw.id}`,
  slug: `la-union-${raw.id}`,
  user_id: null,
  name: raw.name,
  alt_names: extractAltNames(raw.name),
  district: SIERRA_MINERA_DISTRICT_NAME,
  sector: raw.zone,
  municipality: inferMunicipality(raw.zone),
  region: 'Región de Murcia',
  country: 'España',
  country_code: 'ES',
  continent: 'Europe',
  latitude: raw.lat,
  longitude: raw.lng,
  altitude_m: null,
  mine_type: inferMineType(raw.name),
  status: inferMineStatus(raw.id, raw.name),
  active_period: null,
  geology: null,
  description: raw.fame,
  main_minerals: raw.minerals,
  access_notes: null,
  external_url: raw.external_url ?? (raw.id === 'lun-01' ? 'https://www.parqueminerodelaunion.es/' : null),
  metadata: {
    code: raw.id,
    precision: raw.precision,
    location_note: raw.location_note,
    source: 'la-union-catalog',
    ...(raw.mindat_loc_id ? { mindat_loc_id: raw.mindat_loc_id } : {}),
    ...(raw.mindat_txt ? { mindat_txt: raw.mindat_txt } : {}),
    ...(raw.mindat_scope ? { mindat_scope: raw.mindat_scope } : {}),
  },
  is_featured_zone: true,
  created_at: '2026-12-31T00:00:00.000Z',
  updated_at: '2026-12-31T00:00:00.000Z',
}))

/** Catálogo oficial local de las grandes minas del mundo verificadas en Mindat.org API v1 */
export const WORLD_MINDAT_MINES: Mine[] = (worldMindatRawData as Array<Record<string, unknown>>).map(raw => ({
  id: `seed-${String(raw.slug)}`,
  slug: String(raw.slug),
  user_id: null,
  name: String(raw.name),
  alt_names: Array.isArray(raw.alt_names) ? (raw.alt_names as string[]) : [],
  district: (raw.district as string | null) ?? null,
  sector: (raw.sector as string | null) ?? null,
  municipality: (raw.municipality as string | null) ?? null,
  region: (raw.region as string | null) ?? null,
  country: String(raw.country ?? 'España'),
  country_code: (raw.country_code as string | null) ?? null,
  continent: (raw.continent as Continent) ?? 'Europe',
  latitude: Number(raw.latitude),
  longitude: Number(raw.longitude),
  altitude_m: (raw.altitude_m as number | null) ?? null,
  mine_type: (raw.mine_type as MineType) ?? 'underground',
  status: (raw.status as MineStatus) ?? 'historical',
  active_period: (raw.active_period as string | null) ?? null,
  geology: (raw.geology as string | null) ?? null,
  description: (raw.description as string | null) ?? null,
  main_minerals: Array.isArray(raw.main_minerals) ? (raw.main_minerals as string[]) : [],
  access_notes: (raw.access_notes as string | null) ?? null,
  external_url: (raw.external_url as string | null) ?? null,
  metadata: (raw.metadata as Mine['metadata']) ?? null,
  is_featured_zone: false,
  created_at: '2026-12-31T00:00:00.000Z',
  updated_at: '2026-12-31T00:00:00.000Z',
}))

function normKey(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/** Fusiona minas de Supabase con los catálogos locales (La Unión + Mindat mundial) evitando duplicados */
export function mergeMinesWithSeed(dbMines: Mine[]): Mine[] {
  const seenSlugs = new Set<string>()
  const seenNames = new Set<string>()
  const merged: Mine[] = []

  for (const m of dbMines) {
    merged.push(m)
    if (m.slug) seenSlugs.add(m.slug.toLowerCase())
    seenNames.add(normKey(m.name))
  }

  for (const s of [...SIERRA_MINERA_SEED_MINES, ...WORLD_MINDAT_MINES]) {
    if ((s.slug && seenSlugs.has(s.slug.toLowerCase())) || seenNames.has(normKey(s.name))) {
      continue
    }
    merged.push(s)
  }

  return merged
}

/** Comprueba si una mina pertenece a la zona destacada Sierra Minera de La Unión */
export function isSierraMineraMine(mine: Pick<Mine, 'district' | 'is_featured_zone' | 'latitude' | 'longitude'>): boolean {
  if (mine.is_featured_zone) return true
  if (mine.district && /la union|cartagena|sierra minera/i.test(mine.district.normalize('NFD').replace(/[\u0300-\u036f]/g, ''))) {
    return true
  }
  return (
    mine.latitude >= SIERRA_MINERA_BOUNDS[0][0] &&
    mine.latitude <= SIERRA_MINERA_BOUNDS[1][0] &&
    mine.longitude >= SIERRA_MINERA_BOUNDS[0][1] &&
    mine.longitude <= SIERRA_MINERA_BOUNDS[1][1]
  )
}

export interface ParsedMineDraft {
  name: string
  latitude: number
  longitude: number
  sector?: string | null
  district?: string | null
  municipality?: string | null
  region?: string | null
  country: string
  continent: Continent
  altitude_m?: number | null
  mine_type: MineType
  status: MineStatus
  active_period?: string | null
  geology?: string | null
  description?: string | null
  main_minerals: string[]
  access_notes?: string | null
  is_featured_zone?: boolean
  metadata?: Record<string, unknown>
}

export interface ParseMinesResult {
  mines: ParsedMineDraft[]
  errors: string[]
}

function normalizeMineType(raw: unknown, nameFallback = ''): MineType {
  const s = normKey(String(raw ?? ''))
  if (/corta|open pit|cielo abierto|open_pit|tajo/.test(s)) return 'open_pit'
  if (/escombrera|lavadero|slag|heap|tailing/.test(s)) return 'slag_heap'
  if (/afloramiento|outcrop|raja|filon|cabezo/.test(s)) return 'outcrop'
  if (/cantera|quarry/.test(s)) return 'quarry'
  if (/pozo|galeria|subterran|underground|shaft|tunel|tunnel/.test(s)) return 'underground'
  return inferMineType(nameFallback)
}

function normalizeMineStatus(raw: unknown, nameFallback = ''): MineStatus {
  const s = normKey(String(raw ?? ''))
  if (/museo|museum|visitable/.test(s)) return 'museum'
  if (/activ|active|operativ/.test(s)) return 'active'
  if (/abandon/.test(s)) return 'abandoned'
  if (/restring|cerrad|restricted|closed|peligr/.test(s)) return 'restricted'
  if (/^corta\b/i.test(nameFallback)) return 'abandoned'
  return 'historical'
}

function normalizeContinent(raw: unknown, country: string): Continent {
  const s = normKey(String(raw ?? ''))
  if (s === 'europe' || s === 'europa') return 'Europe'
  if (s === 'africa') return 'Africa'
  if (s === 'asia') return 'Asia'
  if (s === 'north america' || s === 'america del norte' || s === 'norteamerica') return 'North America'
  if (s === 'south america' || s === 'america del sur' || s === 'sudamerica') return 'South America'
  if (s === 'oceania') return 'Oceania'
  if (s === 'antarctica' || s === 'antartida') return 'Antarctica'
  return inferContinentFromCountry(country) ?? 'Europe'
}

function parseCoordinateNumber(raw: unknown): number {
  if (typeof raw === 'number') return raw
  const str = String(raw ?? '').trim()
  if (/[°º'′"″]/.test(str)) {
    const dms = parseDmsToDecimal(str)
    if (dms !== null) return dms
  }
  const cleaned = str.replace(',', '.')
  return parseFloat(cleaned)
}

const MAX_IMPORT_ROWS = 500

function clipText(val: unknown, maxLen: number): string | null {
  if (val === undefined || val === null) return null
  const s = String(val).trim()
  return s ? s.slice(0, maxLen) : null
}

function parseMineralsList(raw: unknown): string[] {
  const list = Array.isArray(raw)
    ? raw.map(v => String(v).trim()).filter(Boolean)
    : String(raw ?? '').trim()
      ? String(raw ?? '').trim().split(/[;,|/]+/).map(v => v.trim()).filter(Boolean)
      : []
  return list.slice(0, 40).map(v => v.slice(0, 80))
}

function pickField(row: Record<string, unknown>, candidates: string[]): unknown {
  const keys = Object.keys(row)
  for (const cand of candidates) {
    const exact = keys.find(k => normKey(k) === normKey(cand))
    if (exact && row[exact] !== undefined && row[exact] !== null && String(row[exact]).trim() !== '') {
      return row[exact]
    }
  }
  return undefined
}

function mapRawRowToDraft(row: Record<string, unknown>, index: number): { draft?: ParsedMineDraft; error?: string } {
  const nameRaw = pickField(row, ['name', 'nombre', 'mina', 'mine', 'yacimiento', 'title', 'titulo'])
  const latRaw = pickField(row, ['latitude', 'latitud', 'lat', 'utm_y', 'y_utm', 'northing', 'y'])
  const lngRaw = pickField(row, ['longitude', 'longitud', 'lng', 'lon', 'long', 'utm_x', 'x_utm', 'easting', 'x'])

  const name = String(nameRaw ?? '').trim().slice(0, 200)
  if (!name) {
    return { error: `Fila ${index + 1}: falta el nombre de la mina.` }
  }

  let lat = parseCoordinateNumber(latRaw)
  let lng = parseCoordinateNumber(lngRaw)
  const metadata: Record<string, unknown> = { source: 'import' }

  const codeRaw = pickField(row, ['id', 'code', 'codigo'])
  if (codeRaw !== undefined) metadata.code = String(codeRaw).trim()

  const precisionRaw = pickField(row, ['precision', 'exactitud'])
  if (precisionRaw !== undefined) {
    const pNorm = normKey(String(precisionRaw))
    metadata.precision = pNorm.includes('aprox') ? 'aproximada' : 'exacta'
  }

  const locationNoteRaw = pickField(row, ['location_note', 'paraje', 'emplazamiento', 'ubicacion'])
  if (locationNoteRaw !== undefined) metadata.location_note = String(locationNoteRaw).trim()

  // Detectar coordenadas UTM Huso 30N (ETRS89/WGS84) típicas de España/Murcia
  if (Number.isFinite(lat) && Number.isFinite(lng)) {
    const isStandardUtm = lng > 100000 && lng < 900000 && lat > 3500000 && lat < 5000000
    const isSwappedUtm = lat > 100000 && lat < 900000 && lng > 3500000 && lng < 5000000
    if (isStandardUtm || isSwappedUtm) {
      const easting = isStandardUtm ? lng : lat
      const northing = isStandardUtm ? lat : lng
      const converted = utm30NToLatLng(easting, northing)
      lat = converted.lat
      lng = converted.lng
      metadata.utm_x = easting
      metadata.utm_y = northing
      metadata.utm_zone = '30N'
    }
  }

  if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
    return { error: `Fila ${index + 1} ("${name}"): coordenadas inválidas (lat/y=${String(latRaw)}, lng/x=${String(lngRaw)}).` }
  }

  const country = String(pickField(row, ['country', 'pais']) ?? 'España').trim().slice(0, 150) || 'España'
  const continent = normalizeContinent(pickField(row, ['continent', 'continente']), country)
  const altRaw = pickField(row, ['altitude_m', 'altitude', 'altitud', 'cota', 'elevacion', 'elevation'])
  const altNum = altRaw !== undefined ? parseInt(String(altRaw), 10) : NaN
  const district = String(pickField(row, ['district', 'distrito', 'area', 'sierra']) ?? SIERRA_MINERA_DISTRICT_NAME).trim().slice(0, 150)
  const sector = pickField(row, ['sector', 'zone', 'zona', 'paraje', 'subzona'])
  const municipality = pickField(row, ['municipality', 'municipio', 'localidad', 'town'])
  const region = pickField(row, ['region', 'provincia', 'comunidad', 'state'])

  const isFeatured =
    /la union|cartagena|sierra minera/i.test(district.normalize('NFD').replace(/[\u0300-\u036f]/g, '')) ||
    (lat >= SIERRA_MINERA_BOUNDS[0][0] && lat <= SIERRA_MINERA_BOUNDS[1][0] &&
     lng >= SIERRA_MINERA_BOUNDS[0][1] && lng <= SIERRA_MINERA_BOUNDS[1][1])

  const descriptionRaw = pickField(row, ['description', 'descripcion', 'fame', 'historia', 'notas', 'notes', 'observaciones', 'resumen'])

  return {
    draft: {
      name,
      latitude: Number(lat.toFixed(6)),
      longitude: Number(lng.toFixed(6)),
      sector: clipText(sector, 150),
      district: district || null,
      municipality: municipality ? clipText(municipality, 150) : (sector ? inferMunicipality(String(sector).trim()) : null),
      region: region ? clipText(region, 150) : (isFeatured ? 'Región de Murcia' : null),
      country,
      continent,
      altitude_m: Number.isFinite(altNum) ? altNum : null,
      mine_type: normalizeMineType(pickField(row, ['mine_type', 'type', 'tipo', 'clase']), name),
      status: normalizeMineStatus(pickField(row, ['status', 'estado', 'situacion']), name),
      active_period: clipText(pickField(row, ['active_period', 'period', 'periodo', 'epoca', 'actividad']), 100),
      geology: clipText(pickField(row, ['geology', 'geologia', 'mineralizacion']), 1500),
      description: clipText(descriptionRaw, 2000),
      main_minerals: parseMineralsList(pickField(row, ['main_minerals', 'minerals', 'minerales', 'especies'])),
      access_notes: clipText(pickField(row, ['access_notes', 'access', 'acceso', 'seguridad']), 1000),
      is_featured_zone: isFeatured,
      metadata,
    },
  }
}

/** Separa una línea CSV respetando comillas dobles */
function splitCsvLine(line: string, delimiter: string): string[] {
  const result: string[] = []
  let current = ''
  let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"'
        i++
      } else {
        inQuotes = !inQuotes
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim())
      current = ''
    } else {
      current += ch
    }
  }
  result.push(current.trim())
  return result
}

/**
 * Parsea un archivo CSV, JSON o GeoJSON con datos de minas y coordenadas.
 * Soporta encabezados en español e inglés, WGS84 decimal, DMS y UTM Huso 30N.
 */
export function parseMinesFile(text: string, filename: string): ParseMinesResult {
  const cleanText = text.replace(/^\uFEFF/, '').trim()
  if (!cleanText) {
    return { mines: [], errors: ['El archivo está vacío.'] }
  }

  const lowerName = filename.toLowerCase()
  const isJson = lowerName.endsWith('.json') || lowerName.endsWith('.geojson') || cleanText.startsWith('[') || cleanText.startsWith('{')

  const mines: ParsedMineDraft[] = []
  const errors: string[] = []

  if (isJson) {
    try {
      const parsed = JSON.parse(cleanText) as unknown
      let rows: Record<string, unknown>[] = []

      if (Array.isArray(parsed)) {
        rows = parsed as Record<string, unknown>[]
      } else if (parsed && typeof parsed === 'object' && Array.isArray((parsed as { features?: unknown[] }).features)) {
        const features = (parsed as { features: Array<{ properties?: Record<string, unknown>; geometry?: { type?: string; coordinates?: number[] } }> }).features
        rows = features.map(f => {
          const props = f.properties ?? {}
          const coords = f.geometry?.type === 'Point' ? f.geometry.coordinates : undefined
          return {
            ...props,
            longitude: props.longitude ?? props.lng ?? props.lon ?? coords?.[0],
            latitude: props.latitude ?? props.lat ?? coords?.[1],
          }
        })
      } else if (parsed && typeof parsed === 'object' && Array.isArray((parsed as { mines?: unknown[] }).mines)) {
        rows = (parsed as { mines: Record<string, unknown>[] }).mines
      } else {
        return { mines: [], errors: ['Formato JSON no reconocido. Usa un array de objetos, { "mines": [...] } o un GeoJSON FeatureCollection.'] }
      }

      if (rows.length > MAX_IMPORT_ROWS) {
        return {
          mines: [],
          errors: [`El archivo contiene ${rows.length} registros. El máximo permitido por importación es ${MAX_IMPORT_ROWS}.`],
        }
      }

      rows.forEach((row, idx) => {
        if (!row || typeof row !== 'object') {
          errors.push(`Elemento ${idx + 1}: no es un objeto válido.`)
          return
        }
        const { draft, error } = mapRawRowToDraft(row, idx)
        if (error) errors.push(error)
        else if (draft) mines.push(draft)
      })
    } catch (err) {
      return { mines: [], errors: [`JSON inválido: ${err instanceof Error ? err.message : 'error de parseo'}`] }
    }
    return { mines, errors }
  }

  const lines = cleanText.split(/\r?\n/).filter(l => l.trim().length > 0)
  if (lines.length < 2) {
    return { mines: [], errors: ['El archivo CSV debe contener al menos una fila de encabezados y una fila de datos.'] }
  }

  if (lines.length - 1 > MAX_IMPORT_ROWS) {
    return {
      mines: [],
      errors: [`El archivo CSV contiene ${lines.length - 1} filas. El máximo permitido por importación es ${MAX_IMPORT_ROWS}.`],
    }
  }

  const headerLine = lines[0]
  const semicolonCount = (headerLine.match(/;/g) ?? []).length
  const commaCount = (headerLine.match(/,/g) ?? []).length
  const tabCount = (headerLine.match(/\t/g) ?? []).length
  const delimiter = tabCount > semicolonCount && tabCount > commaCount ? '\t' : semicolonCount >= commaCount ? ';' : ','

  const headers = splitCsvLine(headerLine, delimiter)
  for (let i = 1; i < lines.length; i++) {
    const values = splitCsvLine(lines[i], delimiter)
    const row: Record<string, unknown> = {}
    headers.forEach((h, colIdx) => {
      row[h] = values[colIdx] ?? ''
    })
    const { draft, error } = mapRawRowToDraft(row, i)
    if (error) errors.push(error)
    else if (draft) mines.push(draft)
  }

  return { mines, errors }
}
