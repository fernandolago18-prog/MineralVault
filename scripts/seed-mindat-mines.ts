/**
 * MineralVault — Seed de las Grandes Minas del Mundo desde Mindat.org API v1
 * ===========================================================================
 * Consulta la API v1 de Mindat para obtener coordenadas exactas verificadas
 * y el enlace `loc-<id>` de ~71 minas icónicas de todos los continentes
 * (incluyendo las grandes localidades españolas fuera de La Unión).
 *
 * Salidas:
 *   1. lib/geo/world-mines-mindat.json
 *   2. supabase/migrations/030_seed_world_mines_mindat.sql
 *   3. Con `--upsert-db`, inserta/actualiza directamente en public.mines (Supabase)
 *
 * Uso:
 *   npx tsx scripts/seed-mindat-mines.ts
 *   npx tsx scripts/seed-mindat-mines.ts --upsert-db
 */

import * as dotenv from 'dotenv'
import * as fs from 'fs'
import * as path from 'path'
import { createClient } from '@supabase/supabase-js'
import type { Continent, MineStatus, MineType } from '../types/database'

dotenv.config({ path: path.resolve(__dirname, '../.env.local') })

const MINDAT_API_KEY = process.env.MINDAT_API_KEY ?? ''
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? ''
const UPSERT_DB = process.argv.includes('--upsert-db')

const MINDAT_BASE = 'https://api.mindat.org/v1/localities/'
const PAUSE_MS = 220
const MAX_RETRIES = 4

interface CuratedMineSeed {
  slug: string
  name: string
  alt_names: string[]
  query: string
  fallbackQueries?: string[]
  mindatId?: number
  district: string
  municipality: string
  region: string
  country: string
  country_en: string
  country_code: string
  continent: Continent
  mine_type: MineType
  status: MineStatus
  active_period?: string
  main_minerals: string[]
  description: string
}

interface MindatLocalityHit {
  id: number
  txt: string
  country?: string
  latitude?: number
  longitude?: number
  description_short?: string
  discovery_year?: number | null
  loc_status?: number
  locality_type?: number
}

interface OutputMineRecord {
  slug: string
  name: string
  alt_names: string[]
  district: string
  sector: string | null
  municipality: string
  region: string
  country: string
  country_code: string
  continent: Continent
  latitude: number
  longitude: number
  altitude_m: null
  mine_type: MineType
  status: MineStatus
  active_period: string | null
  geology: string | null
  description: string
  main_minerals: string[]
  access_notes: null
  external_url: string
  metadata: {
    source: 'mindat-v1'
    mindat_loc_id: number
    mindat_txt: string
    discovery_year: number | null
    precision: 'exacta'
  }
  is_featured_zone: false
}

const CURATED_WORLD_MINES: CuratedMineSeed[] = [
  // ── España (10 grandes localidades fuera de La Unión) ────────────────────────
  {
    slug: 'es-navajun',
    name: 'Mina Ampliación a Victoria (Navajún)',
    alt_names: ['Navajún', 'Ampliación a Victoria'],
    query: 'Ampliación a Victoria',
    fallbackQueries: ['Navajún'],
    district: 'Sierra de Alcarama',
    municipality: 'Navajún',
    region: 'La Rioja',
    country: 'España',
    country_en: 'Spain',
    country_code: 'ES',
    continent: 'Europe',
    mine_type: 'open_pit',
    status: 'active',
    active_period: '1965–actualidad',
    main_minerals: ['Pirita', 'Cuarzo', 'Calcita', 'Dolomita'],
    description: 'Localidad mundialmente célebre por sus cubos perfectos de pirita con brillo especular alojados en margas cretácicas.',
  },
  {
    slug: 'es-riotinto',
    name: 'Minas de Riotinto',
    alt_names: ['Riotinto', 'Corta Atalaya'],
    query: 'Corta Atalaya',
    fallbackQueries: ['Riotinto'],
    district: 'Faja Pirítica Ibérica',
    municipality: 'Minas de Riotinto',
    region: 'Andalucía',
    country: 'España',
    country_en: 'Spain',
    country_code: 'ES',
    continent: 'Europe',
    mine_type: 'open_pit',
    status: 'museum',
    active_period: 'Edad de Bronce–actualidad',
    main_minerals: ['Pirita', 'Calcopirita', 'Goethita', 'Melanterita', 'Copiapita', 'Jarosita'],
    description: 'Uno de los mayores distritos de sulfuros masivos del planeta, icónico por su río ácido y Corta Atalaya.',
  },
  {
    slug: 'es-almaden',
    name: 'Minas de Almadén',
    alt_names: ['Almadén'],
    query: 'Almadén Mine',
    fallbackQueries: ['Almadén'],
    district: 'Distrito de Almadén',
    municipality: 'Almadén',
    region: 'Castilla-La Mancha',
    country: 'España',
    country_en: 'Spain',
    country_code: 'ES',
    continent: 'Europe',
    mine_type: 'underground',
    status: 'museum',
    active_period: 'Antigüedad–2003',
    main_minerals: ['Cinabrio', 'Mercurio nativo', 'Pirita', 'Cuarzo', 'Baritina'],
    description: 'Mayor yacimiento de mercurio de la historia y Patrimonio de la Humanidad UNESCO, famoso por sus cristales de cinabrio.',
  },
  {
    slug: 'es-berbes-emilio',
    name: 'La Cabaña (Berbes)',
    alt_names: ['Berbes', 'La Cabaña', 'Mina Emilio'],
    query: 'La Cabaña, Berbes',
    mindatId: 11609,
    district: 'Distrito de Berbes',
    municipality: 'Ribadesella',
    region: 'Asturias',
    country: 'España',
    country_en: 'Spain',
    country_code: 'ES',
    continent: 'Europe',
    mine_type: 'underground',
    status: 'historical',
    main_minerals: ['Fluorita', 'Baritina', 'Cuarzo', 'Calcita', 'Dolomita'],
    description: 'Una de las localidades más prestigiosas de Europa por sus fluoritas cúbicas azules, violetas y verdosas sobre baritina.',
  },
  {
    slug: 'es-la-collada-viesca',
    name: 'Mina La Viesca (La Collada)',
    alt_names: ['La Collada', 'La Viesca'],
    query: 'La Viesca Mine',
    fallbackQueries: ['La Collada, Siero'],
    district: 'Distrito de La Collada',
    municipality: 'Siero',
    region: 'Asturias',
    country: 'España',
    country_en: 'Spain',
    country_code: 'ES',
    continent: 'Europe',
    mine_type: 'underground',
    status: 'historical',
    main_minerals: ['Fluorita', 'Baritina', 'Calcita', 'Cuarzo', 'Pirita'],
    description: 'Famosa mina asturiana célebre por sus fluoritas amarillas, azules y zonadas con fuerte fluorescencia ultravioleta.',
  },
  {
    slug: 'es-geoda-pulpi',
    name: 'Geoda de Pulpí (Mina Rica / Sierra del Aguilón)',
    alt_names: ['Geoda de Pulpí', 'Mina Rica', 'Quien Tal Pensara'],
    query: 'Geode of Pulpí',
    mindatId: 333677,
    district: 'Sierra del Aguilón',
    municipality: 'Pulpí',
    region: 'Andalucía',
    country: 'España',
    country_en: 'Spain',
    country_code: 'ES',
    continent: 'Europe',
    mine_type: 'underground',
    status: 'museum',
    main_minerals: ['Yeso (selenita)', 'Celestina', 'Baritina', 'Siderita', 'Goethita'],
    description: 'Alberga una de las geodas de cristales de yeso transparente más grandes documentadas del mundo.',
  },
  {
    slug: 'es-barranco-jaroso',
    name: 'Barranco Jaroso (Sierra Almagrera)',
    alt_names: ['Sierra Almagrera', 'Barranco Jaroso'],
    query: 'Barranco Jaroso',
    fallbackQueries: ['Sierra Almagrera'],
    district: 'Sierra Almagrera',
    municipality: 'Cuevas del Almanzora',
    region: 'Andalucía',
    country: 'España',
    country_en: 'Spain',
    country_code: 'ES',
    continent: 'Europe',
    mine_type: 'underground',
    status: 'historical',
    active_period: '1839–1958',
    main_minerals: ['Galena', 'Jarosita', 'Baritina', 'Siderita', 'Plata nativa', 'Anglesita'],
    description: 'Localidad tipo de la jarosita y enclave histórico clave de la minería de plata del siglo XIX en el sureste ibérico.',
  },
  {
    slug: 'es-mazarron',
    name: 'Minas de Mazarrón (San Cristóbal–Los Perules)',
    alt_names: ['Mazarrón', 'Cabezo de San Cristóbal'],
    query: 'San Cristóbal Mine, Mazarrón',
    fallbackQueries: ['Mazarrón'],
    district: 'Coto Fortuna / Mazarrón',
    municipality: 'Mazarrón',
    region: 'Región de Murcia',
    country: 'España',
    country_en: 'Spain',
    country_code: 'ES',
    continent: 'Europe',
    mine_type: 'open_pit',
    status: 'abandoned',
    active_period: 'Época romana–1962',
    main_minerals: ['Pirita', 'Galena', 'Esfalerita', 'Yeso', 'Alumbre', 'Copiapita', 'Jarosita'],
    description: 'Distrito minero hermano de La Unión en la Región de Murcia, con imponentes cortas ocres y sulfatos secundarios.',
  },
  {
    slug: 'es-cardona',
    name: 'Minas de Sal de Cardona',
    alt_names: ['Cardona', 'Muntanya de Sal'],
    query: 'Cardona',
    district: 'Cuenca Potásica Catalana',
    municipality: 'Cardona',
    region: 'Cataluña',
    country: 'España',
    country_en: 'Spain',
    country_code: 'ES',
    continent: 'Europe',
    mine_type: 'underground',
    status: 'museum',
    main_minerals: ['Halita', 'Silvita', 'Carnalita', 'Anhidrita', 'Yeso'],
    description: 'Espectacular diapiro salino histórico con galerías visitables y formaciones multicolores de halita y potasas.',
  },
  {
    slug: 'es-eugui',
    name: 'Mina Asturreta (Eugui)',
    alt_names: ['Eugui', 'Asturreta'],
    query: 'Eugui',
    fallbackQueries: ['Azcárate Quarry, Eugui'],
    district: 'Valle de Esteribar',
    municipality: 'Eugui',
    region: 'Navarra',
    country: 'España',
    country_en: 'Spain',
    country_code: 'ES',
    continent: 'Europe',
    mine_type: 'quarry',
    status: 'active',
    main_minerals: ['Magnesita', 'Dolomita', 'Aragonito', 'Cuarzo', 'Calcita'],
    description: 'Cantera mundialmente famosa por sus drusas y cristales romboédricos escalonados de magnesita incolora.',
  },

  // ── Resto de Europa (14) ─────────────────────────────────────────────────────
  {
    slug: 'pt-panasqueira',
    name: 'Mina de Panasqueira',
    alt_names: ['Panasqueira'],
    query: 'Panasqueira Mines',
    fallbackQueries: ['Panasqueira'],
    district: 'Beira Baixa',
    municipality: 'Covilhã',
    region: 'Castelo Branco',
    country: 'Portugal',
    country_en: 'Portugal',
    country_code: 'PT',
    continent: 'Europe',
    mine_type: 'underground',
    status: 'active',
    main_minerals: ['Wolframita', 'Apatito', 'Cuarzo', 'Arsenopirita', 'Casiterita', 'Fluorita'],
    description: 'Icónica mina de tungsteno y estaño famosa entre coleccionistas por sus apatitos verdes y wolframitas tabulares.',
  },
  {
    slug: 'de-clara-mine',
    name: 'Grube Clara (Mina Clara)',
    alt_names: ['Clara Mine', 'Grube Clara'],
    query: 'Clara Mine, Oberwolfach',
    fallbackQueries: ['Clara Mine'],
    district: 'Selva Negra',
    municipality: 'Oberwolfach',
    region: 'Baden-Württemberg',
    country: 'Alemania',
    country_en: 'Germany',
    country_code: 'DE',
    continent: 'Europe',
    mine_type: 'underground',
    status: 'active',
    main_minerals: ['Baritina', 'Fluorita', 'Malaquita', 'Mimetita', 'Olivenita', 'Agardita'],
    description: 'Uno de los yacimientos con mayor diversidad mineralógica de Europa (>400 especies) y localidad tipo de numerosos minerales.',
  },
  {
    slug: 'de-freiberg',
    name: 'Distrito Minero de Freiberg',
    alt_names: ['Freiberg'],
    query: 'Freiberg, Mittelsachsen',
    fallbackQueries: ['Freiberg'],
    district: 'Montes Metálicos (Erzgebirge)',
    municipality: 'Freiberg',
    region: 'Sajonia',
    country: 'Alemania',
    country_en: 'Germany',
    country_code: 'DE',
    continent: 'Europe',
    mine_type: 'underground',
    status: 'historical',
    active_period: '1168–1969',
    main_minerals: ['Plata nativa', 'Argirita', 'Galena', 'Esfalerita', 'Fluorita', 'Pirargirita'],
    description: 'Cuna histórica de la mineralogía y la geología académica, famosa por sus platas nativas y sulfosales.',
  },
  {
    slug: 'gr-lavrion',
    name: 'Distrito Minero de Lavrion (Laurión)',
    alt_names: ['Lavrion', 'Laurión'],
    query: 'Lavrio Mining District',
    fallbackQueries: ['Lavrio'],
    district: 'Ática Oriental',
    municipality: 'Lavrio',
    region: 'Ática',
    country: 'Grecia',
    country_en: 'Greece',
    country_code: 'GR',
    continent: 'Europe',
    mine_type: 'underground',
    status: 'historical',
    active_period: 'Antigua Grecia–1977',
    main_minerals: ['Smithsonita', 'Adamita', 'Annabergita', 'Azurita', 'Malaquita', 'Laurionita'],
    description: 'Legendarias minas de plata de la antigua Atenas con más de 600 especies minerales documentadas.',
  },
  {
    slug: 'gb-rogerley',
    name: 'Rogerley Mine (Weardale)',
    alt_names: ['Rogerley Mine', 'Weardale'],
    query: 'Rogerley Mine',
    district: 'North Pennines',
    municipality: 'Frosterley',
    region: 'County Durham',
    country: 'Reino Unido',
    country_en: 'UK',
    country_code: 'GB',
    continent: 'Europe',
    mine_type: 'underground',
    status: 'active',
    main_minerals: ['Fluorita', 'Galena', 'Cuarzo', 'Calcita', 'Siderita'],
    description: 'Famosa en todo el mundo por sus fluoritas verde esmeralda macladas que fluorescen en azul intenso bajo luz solar.',
  },
  {
    slug: 'ch-lengenbach',
    name: 'Cantera de Lengenbach',
    alt_names: ['Lengenbach', 'Binntal'],
    query: 'Lengenbach Quarry',
    district: 'Valle de Binn (Binntal)',
    municipality: 'Binn',
    region: 'Valais',
    country: 'Suiza',
    country_en: 'Switzerland',
    country_code: 'CH',
    continent: 'Europe',
    mine_type: 'quarry',
    status: 'active',
    main_minerals: ['Pirita', 'Rejalgar', 'Oropimente', 'Lengenbachita', 'Dolomita', 'Sartorita'],
    description: 'Cantera alpina mítica en mineralogía sistemática, localidad tipo de más de 40 sulfosales raras.',
  },
  {
    slug: 'fr-chessy',
    name: 'Chessy-les-Mines',
    alt_names: ['Chessy', 'Chessy copper mines'],
    query: 'Chessy copper mines',
    mindatId: 1728,
    district: 'Beaujolais',
    municipality: 'Chessy',
    region: 'Auvernia-Ródano-Alpes',
    country: 'Francia',
    country_en: 'France',
    country_code: 'FR',
    continent: 'Europe',
    mine_type: 'underground',
    status: 'historical',
    main_minerals: ['Azurita', 'Cuprita', 'Malaquita', 'Smithsonita', 'Baritina'],
    description: 'Localidad clásica de referencia mundial por sus cristales de azurita («chessylita») de azul profundo.',
  },
  {
    slug: 'it-rio-marina',
    name: 'Minas de Rio Marina (Isla de Elba)',
    alt_names: ['Rio Marina', 'Isla de Elba'],
    query: 'Rio Marina, Elba Island',
    fallbackQueries: ['Rio Marina'],
    district: 'Isla de Elba',
    municipality: 'Rio Marina',
    region: 'Toscana',
    country: 'Italia',
    country_en: 'Italy',
    country_code: 'IT',
    continent: 'Europe',
    mine_type: 'open_pit',
    status: 'museum',
    main_minerals: ['Hematites', 'Pirita', 'Ilvaíta', 'Cuarzo', 'Magnetita', 'Goethita'],
    description: 'Explotación etrusco-romana célebre por sus piritoedros perfectos y hematites iridiscente.',
  },
  {
    slug: 'ro-cavnic',
    name: 'Minas de Cavnic',
    alt_names: ['Cavnic'],
    query: 'Cavnic Mine',
    fallbackQueries: ['Cavnic'],
    district: 'Maramureș',
    municipality: 'Cavnic',
    region: 'Maramureș',
    country: 'Rumanía',
    country_en: 'Romania',
    country_code: 'RO',
    continent: 'Europe',
    mine_type: 'underground',
    status: 'historical',
    main_minerals: ['Rodocrosita', 'Estibina', 'Baritina', 'Esfalerita', 'Cuarzo', 'Calcita'],
    description: 'Referente clásico de los Cárpatos por sus combinaciones estéticas de rodocrosita rosa, baritina y sulfuros.',
  },
  {
    slug: 'no-kongsberg',
    name: 'Minas de Plata de Kongsberg',
    alt_names: ['Kongsberg'],
    query: 'Kongsberg Silver Mining District',
    fallbackQueries: ['Kongsberg'],
    district: 'Buskerud',
    municipality: 'Kongsberg',
    region: 'Buskerud',
    country: 'Noruega',
    country_en: 'Norway',
    country_code: 'NO',
    continent: 'Europe',
    mine_type: 'underground',
    status: 'museum',
    active_period: '1623–1958',
    main_minerals: ['Plata nativa', 'Acantita', 'Calcita', 'Fluorita', 'Cuarzo'],
    description: 'Mundialmente renombrada por los espectaculares hilos y cristales cúbicos de plata nativa.',
  },
  {
    slug: 'se-langban',
    name: 'Mina de Långban',
    alt_names: ['Långban', 'Langban'],
    query: 'Långban',
    fallbackQueries: ['Langban'],
    district: 'Filipstad',
    municipality: 'Filipstad',
    region: 'Värmland',
    country: 'Suecia',
    country_en: 'Sweden',
    country_code: 'SE',
    continent: 'Europe',
    mine_type: 'underground',
    status: 'historical',
    main_minerals: ['Hematites', 'Hausmannita', 'Rodonita', 'Manganofilita', 'Calcita'],
    description: 'Junto a Tsumeb y Franklin, uno de los yacimientos con más especies raras de hierro y manganeso del mundo.',
  },
  {
    slug: 'cz-jachymov',
    name: 'Jáchymov (Joachimsthal)',
    alt_names: ['Jáchymov', 'Joachimsthal'],
    query: 'Jáchymov',
    district: 'Erzgebirge',
    municipality: 'Jáchymov',
    region: 'Karlovy Vary',
    country: 'República Checa',
    country_en: 'Czech Republic',
    country_code: 'CZ',
    continent: 'Europe',
    mine_type: 'underground',
    status: 'historical',
    main_minerals: ['Uraninita', 'Plata nativa', 'Proustita', 'Bismuto', 'Eritrina'],
    description: 'Lugar histórico del descubrimiento del radio y polonio por Marie Curie, famoso por sus platas y minerales de cobalto.',
  },
  {
    slug: 'bg-madan',
    name: 'Distrito Minero de Madan',
    alt_names: ['Madan'],
    query: 'Madan ore field',
    fallbackQueries: ['Madan'],
    district: 'Montes Ródope',
    municipality: 'Madan',
    region: 'Smolyan',
    country: 'Bulgaria',
    country_en: 'Bulgaria',
    country_code: 'BG',
    continent: 'Europe',
    mine_type: 'underground',
    status: 'active',
    main_minerals: ['Galena', 'Esfalerita', 'Cuarzo', 'Calcita', 'Pirita', 'Calcopirita'],
    description: 'Uno de los mejores distritos actuales del mundo para galena en cristales gigantes sobre cuarzo transparente.',
  },
  {
    slug: 'xk-trepca',
    name: 'Mina Stari Trg (Trepča)',
    alt_names: ['Trepča', 'Stari Trg'],
    query: 'Stari Trg Mine',
    fallbackQueries: ['Trepca'],
    district: 'Trepča',
    municipality: 'Mitrovica',
    region: 'Mitrovica',
    country: 'Kosovo',
    country_en: 'Kosovo',
    country_code: 'XK',
    continent: 'Europe',
    mine_type: 'underground',
    status: 'active',
    main_minerals: ['Esfalerita', 'Galena', 'Pirita', 'Pirrotina', 'Rodocrosita', 'Vivianita'],
    description: 'Legendario complejo skarn famoso por sus cristales de pirrotina, vivianita y marmatita (esfalerita negra).',
  },

  // ── África (10) ──────────────────────────────────────────────────────────────
  {
    slug: 'na-tsumeb',
    name: 'Mina de Tsumeb (Ongopolo)',
    alt_names: ['Tsumeb', 'Ongopolo Mine'],
    query: 'Tsumeb Mine',
    district: 'Oshikoto',
    municipality: 'Tsumeb',
    region: 'Oshikoto',
    country: 'Namibia',
    country_en: 'Namibia',
    country_code: 'NA',
    continent: 'Africa',
    mine_type: 'underground',
    status: 'historical',
    active_period: '1907–1996',
    main_minerals: ['Dioptasa', 'Azurita', 'Smithsonita', 'Cerusita', 'Wulfenita', 'Mimetita', 'Anglesita'],
    description: 'Considerada por muchos la meca mundial de la mineralogía: más de 300 especies y ejemplares de belleza irrepetible.',
  },
  {
    slug: 'ma-mibladen',
    name: 'Mibladen (Distrito de Midelt)',
    alt_names: ['Mibladen', 'Midelt'],
    query: 'Mibladen',
    district: 'Midelt',
    municipality: 'Mibladen',
    region: 'Drâa-Tafilalet',
    country: 'Marruecos',
    country_en: 'Morocco',
    country_code: 'MA',
    continent: 'Africa',
    mine_type: 'open_pit',
    status: 'active',
    main_minerals: ['Vanadinita', 'Baritina', 'Cerusita', 'Galena', 'Wulfenita'],
    description: 'Capital mundial de la vanadinita rojo intenso asociada a placas de baritina blanca y rosada.',
  },
  {
    slug: 'ma-bou-azzer',
    name: 'Distrito de Bou Azzer',
    alt_names: ['Bou Azzer'],
    query: 'Bou Azzer',
    district: 'Anti-Atlas',
    municipality: 'Bou Azzer',
    region: 'Drâa-Tafilalet',
    country: 'Marruecos',
    country_en: 'Morocco',
    country_code: 'MA',
    continent: 'Africa',
    mine_type: 'underground',
    status: 'active',
    main_minerals: ['Eritrina', 'Escuterudita', 'Roselita', 'Wendwilsonita', 'Cuarzo'],
    description: 'Yacimiento polimetálico de cobalto-níquel mundialmente famoso por sus cristales magenta de eritrina y roselita.',
  },
  {
    slug: 'ma-touissit',
    name: 'Mina de Touissit',
    alt_names: ['Touissit', 'Touissit-Bou Beker'],
    query: 'Touissit',
    district: 'Jerada',
    municipality: 'Touissit',
    region: 'Oriental',
    country: 'Marruecos',
    country_en: 'Morocco',
    country_code: 'MA',
    continent: 'Africa',
    mine_type: 'underground',
    status: 'historical',
    main_minerals: ['Azurita', 'Anglesita', 'Cerusita', 'Galena', 'Wulfenita', 'Malaquita'],
    description: 'Famosa por sus cristales brillantes de azurita, ángulos excepcionales de anglesita y grandes cerusitas.',
  },
  {
    slug: 'za-nchwaning',
    name: 'Minas N’Chwaning (Kalahari)',
    alt_names: ['N’Chwaning', 'Kalahari Manganese Field'],
    query: "N'Chwaning Mines",
    fallbackQueries: ["N'Chwaning I Mine", 'Kalahari manganese field'],
    district: 'Kalahari Manganese Field',
    municipality: 'Kuruman',
    region: 'Northern Cape',
    country: 'Sudáfrica',
    country_en: 'South Africa',
    country_code: 'ZA',
    continent: 'Africa',
    mine_type: 'underground',
    status: 'active',
    main_minerals: ['Rodocrosita', 'Ettringita', 'Sturmanita', 'Olmiíta', 'Manganita', 'Calcita'],
    description: 'Hogar de los icónicos escalenoedros rojo frambuesa de rodocrosita y raros sulfatos hidratados de calcio.',
  },
  {
    slug: 'cd-shinkolobwe',
    name: 'Mina de Shinkolobwe',
    alt_names: ['Shinkolobwe'],
    query: 'Shinkolobwe Mine',
    district: 'Cinturón de Cobre de Katanga',
    municipality: 'Likasi',
    region: 'Haut-Katanga',
    country: 'RD del Congo',
    country_en: 'DR Congo',
    country_code: 'CD',
    continent: 'Africa',
    mine_type: 'open_pit',
    status: 'restricted',
    main_minerals: ['Uraninita', 'Torbernita', 'Curita', 'Cuprosklodowskita', 'Heterogenita'],
    description: 'Yacimiento histórico de uranio y cobalto extraordinariamente rico en especies secundarias raras.',
  },
  {
    slug: 'cd-mashamba-west',
    name: 'Mina Mashamba West',
    alt_names: ['Mashamba West'],
    query: 'Mashamba West Mine',
    district: 'Kolwezi',
    municipality: 'Kolwezi',
    region: 'Lualaba',
    country: 'RD del Congo',
    country_en: 'DR Congo',
    country_code: 'CD',
    continent: 'Africa',
    mine_type: 'open_pit',
    status: 'active',
    main_minerals: ['Cuprita', 'Malaquita', 'Azurita', 'Crisocola', 'Cobre nativo', 'Kolwezita'],
    description: 'Célebre por sus extraordinarios cristales rojo rubí de cuprita y malaquita aterciopelada.',
  },
  {
    slug: 'tz-merelani',
    name: 'Merelani Hills (Tanzanita)',
    alt_names: ['Merelani Hills', 'Mererani'],
    query: 'Merelani Hills',
    district: 'Simanjiro',
    municipality: 'Mererani',
    region: 'Manyara',
    country: 'Tanzania',
    country_en: 'Tanzania',
    country_code: 'TZ',
    continent: 'Africa',
    mine_type: 'underground',
    status: 'active',
    main_minerals: ['Tanzanita (Zoisita)', 'Tsavorita', 'Grafito', 'Tremolita', 'Wurtzita'],
    description: 'Único yacimiento comercial conocido de tanzanita (variedad azul-violeta de zoisita) en el planeta.',
  },
  {
    slug: 'na-erongo',
    name: 'Macizo de Erongo',
    alt_names: ['Erongo', 'Erongo Mountains'],
    query: 'Erongo Mountain',
    fallbackQueries: ['Erongo'],
    district: 'Erongo',
    municipality: 'Usakos',
    region: 'Erongo',
    country: 'Namibia',
    country_en: 'Namibia',
    country_code: 'NA',
    continent: 'Africa',
    mine_type: 'outcrop',
    status: 'active',
    main_minerals: ['Aguamarina', 'Chorlo (Turmalina)', 'Fluorita', 'Topacio', 'Cuarzo'],
    description: 'Pegmatitas y bolsadas miarolíticas icónicas por asociaciones de aguamarina azul, turmalina negra y fluorita.',
  },
  {
    slug: 'mg-anjanabonoina',
    name: 'Pegmatita de Anjanabonoina',
    alt_names: ['Anjanabonoina'],
    query: 'Anjanabonoina pegmatite',
    fallbackQueries: ['Anjanabonoina'],
    district: 'Vakinankaratra',
    municipality: 'Ambohimanambola',
    region: 'Vakinankaratra',
    country: 'Madagascar',
    country_en: 'Madagascar',
    country_code: 'MG',
    continent: 'Africa',
    mine_type: 'open_pit',
    status: 'active',
    main_minerals: ['Turmalina (Liddicoatita)', 'Morganita', 'Kunzita', 'Danburita', 'Pezzottaita'],
    description: 'Una de las pegmatitas graníticas más ricas en gemas del mundo, célebre por sus liddicoatitas policromadas.',
  },

  // ── América del Norte (11) ───────────────────────────────────────────────────
  {
    slug: 'mx-naica',
    name: 'Mina de Naica (Cueva de los Cristales)',
    alt_names: ['Naica', 'Cueva de los Cristales'],
    query: 'Naica Mine',
    fallbackQueries: ['Naica'],
    district: 'Saucillo',
    municipality: 'Naica',
    region: 'Chihuahua',
    country: 'México',
    country_en: 'Mexico',
    country_code: 'MX',
    continent: 'North America',
    mine_type: 'underground',
    status: 'historical',
    main_minerals: ['Yeso (selenita)', 'Galena', 'Esfalerita', 'Fluorita', 'Pirita'],
    description: 'Hogar de la célebre Cueva de los Cristales, con prismas gigantes de selenita de hasta 12 metros.',
  },
  {
    slug: 'mx-ojuela',
    name: 'Mina Ojuela (Mapimí)',
    alt_names: ['Ojuela', 'Mapimí'],
    query: 'Ojuela Mine',
    district: 'Mapimí',
    municipality: 'Mapimí',
    region: 'Durango',
    country: 'México',
    country_en: 'Mexico',
    country_code: 'MX',
    continent: 'North America',
    mine_type: 'underground',
    status: 'museum',
    main_minerals: ['Adamita', 'Wulfenita', 'Mimetita', 'Hemimorfita', 'Escorodita', 'Legrandita'],
    description: 'Una de las localidades más prolíficas de arseniatos y minerales secundarios de zinc y plomo en el mundo.',
  },
  {
    slug: 'mx-milpillas',
    name: 'Mina de Milpillas',
    alt_names: ['Milpillas'],
    query: 'Milpillas Mine',
    district: 'Santa Cruz',
    municipality: 'Cuitaca',
    region: 'Sonora',
    country: 'México',
    country_en: 'Mexico',
    country_code: 'MX',
    continent: 'North America',
    mine_type: 'underground',
    status: 'active',
    main_minerals: ['Azurita', 'Malaquita', 'Cuprita', 'Crisocola', 'Calcita'],
    description: 'Referente contemporáneo mundial por sus azuritas de brillo vítreo y pseudomorfos a malaquita.',
  },
  {
    slug: 'us-sweet-home',
    name: 'Sweet Home Mine (Alma)',
    alt_names: ['Sweet Home Mine'],
    query: 'Sweet Home Mine',
    district: 'Alma',
    municipality: 'Alma',
    region: 'Colorado',
    country: 'Estados Unidos',
    country_en: 'USA',
    country_code: 'US',
    continent: 'North America',
    mine_type: 'underground',
    status: 'historical',
    main_minerals: ['Rodocrosita', 'Fluorita', 'Tetraedrita', 'Cuarzo', 'Hubnerita', 'Pirita'],
    description: 'Célebre por producir los romboedros rojo cereza de rodocrosita más icónicos y valiosos del mundo.',
  },
  {
    slug: 'us-red-cloud',
    name: 'Red Cloud Mine',
    alt_names: ['Red Cloud'],
    query: 'Red Cloud Mine, La Paz',
    mindatId: 3348,
    district: 'Silver District',
    municipality: 'Yuma',
    region: 'Arizona',
    country: 'Estados Unidos',
    country_en: 'USA',
    country_code: 'US',
    continent: 'North America',
    mine_type: 'underground',
    status: 'historical',
    main_minerals: ['Wulfenita', 'Mimetita', 'Vanadinita', 'Plattnerita', 'Baritina'],
    description: 'La localidad más famosa del mundo por sus cristales tabulares naranja-rojo de wulfenita.',
  },
  {
    slug: 'us-bisbee',
    name: 'Distrito de Bisbee (Copper Queen)',
    alt_names: ['Bisbee', 'Copper Queen Mine'],
    query: 'Copper Queen Mine, Bisbee',
    fallbackQueries: ['Bisbee, Cochise'],
    district: 'Warren District',
    municipality: 'Bisbee',
    region: 'Arizona',
    country: 'Estados Unidos',
    country_en: 'USA',
    country_code: 'US',
    continent: 'North America',
    mine_type: 'open_pit',
    status: 'museum',
    main_minerals: ['Azurita', 'Malaquita', 'Cuprita', 'Cobre nativo', 'Turquesa', 'Calcita'],
    description: 'Clásico distrito cuprífero de Arizona famoso por sus rosetas de azurita, malaquita y cobre nativo.',
  },
  {
    slug: 'us-franklin',
    name: 'Mina de Franklin',
    alt_names: ['Franklin Mine', 'Franklin Furnace'],
    query: 'Franklin Mine, Sussex',
    fallbackQueries: ['Franklin, Sussex County'],
    district: 'Franklin',
    municipality: 'Franklin',
    region: 'New Jersey',
    country: 'Estados Unidos',
    country_en: 'USA',
    country_code: 'US',
    continent: 'North America',
    mine_type: 'underground',
    status: 'museum',
    main_minerals: ['Willemita', 'Zincita', 'Franklinita', 'Rodonita', 'Calcita fluorescente'],
    description: 'Capital mundial de los minerales fluorescentes bajo luz ultravioleta, con cientos de especies raras.',
  },
  {
    slug: 'us-elmwood',
    name: 'Mina de Elmwood',
    alt_names: ['Elmwood Mine'],
    query: 'Elmwood Mine',
    district: 'Carthage',
    municipality: 'Carthage',
    region: 'Tennessee',
    country: 'Estados Unidos',
    country_en: 'USA',
    country_code: 'US',
    continent: 'North America',
    mine_type: 'underground',
    status: 'active',
    main_minerals: ['Fluorita', 'Calcita', 'Esfalerita', 'Baritina', 'Galena'],
    description: 'Famosa por sus espectaculares asociaciones de fluorita púrpura, calcita ámbar maclada y esfalerita.',
  },
  {
    slug: 'ca-mont-saint-hilaire',
    name: 'Cantera Poudrette (Mont Saint-Hilaire)',
    alt_names: ['Mont Saint-Hilaire', 'Poudrette Quarry'],
    query: 'Poudrette Quarry',
    fallbackQueries: ['Mont Saint-Hilaire'],
    district: 'Montérégie',
    municipality: 'Mont-Saint-Hilaire',
    region: 'Quebec',
    country: 'Canadá',
    country_en: 'Canada',
    country_code: 'CA',
    continent: 'North America',
    mine_type: 'quarry',
    status: 'historical',
    main_minerals: ['Serandita', 'Rodocrosita', 'Catapleiíta', 'Carletonita', 'Aegirina'],
    description: 'Complejo alcalino prodigioso con más de 440 especies minerales válidas, muchas únicas en el mundo.',
  },
  {
    slug: 'us-herkimer',
    name: 'Distrito de Herkimer (Diamantes de Herkimer)',
    alt_names: ['Herkimer', 'Herkimer County'],
    query: 'Herkimer County',
    fallbackQueries: ['Middleville, Herkimer'],
    district: 'Mohawk Valley',
    municipality: 'Middleville',
    region: 'New York',
    country: 'Estados Unidos',
    country_en: 'USA',
    country_code: 'US',
    continent: 'North America',
    mine_type: 'quarry',
    status: 'active',
    main_minerals: ['Cuarzo biterminado', 'Dolomita', 'Calcita', 'Antraxolita'],
    description: 'Famoso por sus cristales de cuarzo biterminados ultratransparentes formados en cavidades de dolomía.',
  },
  {
    slug: 'us-himalaya-pala',
    name: 'Himalaya Mine (Pala)',
    alt_names: ['Himalaya Mine', 'Mesa Grande'],
    query: 'Himalaya Mine, Mesa Grande',
    fallbackQueries: ['Himalaya Mine'],
    district: 'Mesa Grande',
    municipality: 'San Diego',
    region: 'California',
    country: 'Estados Unidos',
    country_en: 'USA',
    country_code: 'US',
    continent: 'North America',
    mine_type: 'underground',
    status: 'active',
    main_minerals: ['Rubelita (Turmalina)', 'Cuarzo', 'Lepidolita', 'Morganita', 'Estibiotantalita'],
    description: 'Icónica pegmatita californiana productora de turmalinas rosas y bicolores de calidad museo.',
  },

  // ── América del Sur (10) ─────────────────────────────────────────────────────
  {
    slug: 'pe-huanzala',
    name: 'Mina de Huanzalá',
    alt_names: ['Huanzalá'],
    query: 'Huanzalá Mine',
    fallbackQueries: ['Huanzala'],
    district: 'Dos de Mayo',
    municipality: 'Huallanca',
    region: 'Huánuco',
    country: 'Perú',
    country_en: 'Peru',
    country_code: 'PE',
    continent: 'South America',
    mine_type: 'underground',
    status: 'active',
    main_minerals: ['Pirita', 'Fluorita', 'Esfalerita', 'Galena', 'Rodocrosita', 'Cuarzo'],
    description: 'Famosa en todo el mundo por sus gigantescos y brillantes cubos y octaedros de pirita y fluorita rosa.',
  },
  {
    slug: 'pe-quiruvilca',
    name: 'Mina de Quiruvilca',
    alt_names: ['Quiruvilca'],
    query: 'Quiruvilca Mine',
    district: 'Santiago de Chuco',
    municipality: 'Quiruvilca',
    region: 'La Libertad',
    country: 'Perú',
    country_en: 'Peru',
    country_code: 'PE',
    continent: 'South America',
    mine_type: 'underground',
    status: 'historical',
    main_minerals: ['Enargita', 'Tetraedrita', 'Oropimente', 'Pirita', 'Esfalerita', 'Hutchinsonita'],
    description: 'Clásico yacimiento andino famoso por sus estéticas combinaciones de enargita, tetraedrita, oropimente, pirita y esfalerita.',
  },
  {
    slug: 'pe-uchucchacua',
    name: 'Mina Uchucchacua',
    alt_names: ['Uchucchacua'],
    query: 'Uchucchacua Mine',
    district: 'Oyón',
    municipality: 'Oyón',
    region: 'Lima',
    country: 'Perú',
    country_en: 'Peru',
    country_code: 'PE',
    continent: 'South America',
    mine_type: 'underground',
    status: 'active',
    main_minerals: ['Rodocrosita', 'Alabandita', 'Oropimente', 'Pirita', 'Plata nativa', 'Uchucchacuaíta'],
    description: 'Célebre yacimiento de plata y manganeso de gran altitud con soberbios ejemplares de alabandita y rodocrosita.',
  },
  {
    slug: 'br-morro-velho',
    name: 'Mina Morro Velho',
    alt_names: ['Morro Velho', 'Nova Lima'],
    query: 'Morro Velho Mine',
    district: 'Cuadrilátero Ferrífero',
    municipality: 'Nova Lima',
    region: 'Minas Gerais',
    country: 'Brasil',
    country_en: 'Brazil',
    country_code: 'BR',
    continent: 'South America',
    mine_type: 'underground',
    status: 'active',
    main_minerals: ['Pirrotina', 'Siderita', 'Oro nativo', 'Apatito', 'Cuarzo', 'Arsenopirita'],
    description: 'Legendaria mina aurífera de Minas Gerais famosa por sus rosetas de pirrotina y cristales de siderita y oro.',
  },
  {
    slug: 'br-brumado',
    name: 'Minas de Brumado (Serra das Éguas)',
    alt_names: ['Brumado', 'Serra das Éguas'],
    query: 'Serra das Éguas',
    fallbackQueries: ['Brumado, Bahia'],
    district: 'Serra das Éguas',
    municipality: 'Brumado',
    region: 'Bahía',
    country: 'Brasil',
    country_en: 'Brazil',
    country_code: 'BR',
    continent: 'South America',
    mine_type: 'open_pit',
    status: 'active',
    main_minerals: ['Uvita (Turmalina)', 'Magnesita', 'Hematites', 'Cuarzo', 'Rutilo', 'Emeralda'],
    description: 'Famosa mundialmente por sus cristales rojos de uvita sobre placas de magnesita incolora.',
  },
  {
    slug: 'br-cruzeiro',
    name: 'Mina do Cruzeiro',
    alt_names: ['Cruzeiro Mine', 'São José da Safira'],
    query: 'Cruzeiro Mine, São José da Safira',
    fallbackQueries: ['Cruzeiro Mine'],
    district: 'São José da Safira',
    municipality: 'São José da Safira',
    region: 'Minas Gerais',
    country: 'Brasil',
    country_en: 'Brazil',
    country_code: 'BR',
    continent: 'South America',
    mine_type: 'underground',
    status: 'active',
    main_minerals: ['Turmalina (Elbaíta)', 'Cuarzo ahumado', 'Albitas', 'Lepidolita', 'Morganita'],
    description: 'Una de las mayores pegmatitas de turmalina gema y elbaíta policroma del planeta.',
  },
  {
    slug: 'cl-chuquicamata',
    name: 'Mina de Chuquicamata',
    alt_names: ['Chuquicamata'],
    query: 'Chuquicamata Mine',
    fallbackQueries: ['Chuquicamata'],
    district: 'Calama',
    municipality: 'Calama',
    region: 'Antofagasta',
    country: 'Chile',
    country_en: 'Chile',
    country_code: 'CL',
    continent: 'South America',
    mine_type: 'open_pit',
    status: 'active',
    main_minerals: ['Atacamita', 'Brochantita', 'Krohnkita', 'Calcantiíta', 'Antlerita', 'Molibdenita'],
    description: 'Una de las mayores minas de cobre a cielo abierto del mundo, en pleno desierto de Atacama.',
  },
  {
    slug: 'bo-cerro-rico',
    name: 'Cerro Rico de Potosí',
    alt_names: ['Potosí', 'Cerro Rico'],
    query: 'Cerro Rico',
    fallbackQueries: ['Potosí'],
    district: 'Potosí',
    municipality: 'Potosí',
    region: 'Potosí',
    country: 'Bolivia',
    country_en: 'Bolivia',
    country_code: 'BO',
    continent: 'South America',
    mine_type: 'underground',
    status: 'active',
    active_period: '1545–actualidad',
    main_minerals: ['Plata nativa', 'Pirargirita', 'Casiterita', 'Tetraedrita', 'Pirita', 'Estannita'],
    description: 'Mítica montaña de plata que marcó la historia económica mundial y sigue siendo un icono mineralógico.',
  },
  {
    slug: 'bo-llallagua',
    name: 'Mina Siglo XX (Llallagua)',
    alt_names: ['Llallagua', 'Siglo XX'],
    query: 'Siglo XX Mine',
    fallbackQueries: ['Llallagua'],
    district: 'Rafael Bustillo',
    municipality: 'Llallagua',
    region: 'Potosí',
    country: 'Bolivia',
    country_en: 'Bolivia',
    country_code: 'BO',
    continent: 'South America',
    mine_type: 'underground',
    status: 'historical',
    main_minerals: ['Vivianita', 'Wavellita', 'Fosforfilita', 'Casiterita', 'Vauxita', 'Paravauxita'],
    description: 'Localidad mítica de fosfatos raros y fuente de las mejores fosforfilitas conocidas en el coleccionismo.',
  },
  {
    slug: 'co-muzo',
    name: 'Minas de Muzo',
    alt_names: ['Muzo'],
    query: 'Muzo Mine',
    fallbackQueries: ['Muzo'],
    district: 'Occidente de Boyacá',
    municipality: 'Muzo',
    region: 'Boyacá',
    country: 'Colombia',
    country_en: 'Colombia',
    country_code: 'CO',
    continent: 'South America',
    mine_type: 'underground',
    status: 'active',
    main_minerals: ['Esmeralda (Berilo)', 'Parisita', 'Pirita', 'Calcita', 'Cuarzo', 'Dolomita'],
    description: 'Referencia absoluta de las esmeraldas verdes intensas más apreciadas del planeta y localidad tipo de la parisita.',
  },

  // ── Asia (11) ────────────────────────────────────────────────────────────────
  {
    slug: 'cn-yaogangxian',
    name: 'Mina de Yaogangxian',
    alt_names: ['Yaogangxian'],
    query: 'Yaogangxian Mine',
    district: 'Yizhang',
    municipality: 'Chenzhou',
    region: 'Hunan',
    country: 'China',
    country_en: 'China',
    country_code: 'CN',
    continent: 'Asia',
    mine_type: 'underground',
    status: 'active',
    main_minerals: ['Fluorita', 'Wolframita', 'Cuarzo', 'Scheelita', 'Arsenopirita', 'Casiterita'],
    description: 'Uno de los yacimientos hidrotermales más admirados del siglo XXI por sus fluoritas fantasma y wolframitas.',
  },
  {
    slug: 'cn-wushan',
    name: 'Mina de Wushan (Wuning)',
    alt_names: ['Wushan', 'Wuning'],
    query: 'Wushan Mine, Guichi',
    fallbackQueries: ['Wushan Mine'],
    district: 'Jiangxi / Anhui',
    municipality: 'Guichi',
    region: 'Anhui',
    country: 'China',
    country_en: 'China',
    country_code: 'CN',
    continent: 'Asia',
    mine_type: 'underground',
    status: 'active',
    main_minerals: ['Estibina', 'Baritina', 'Calcita', 'Pirita', 'Fluorita'],
    description: 'Localidad china mundialmente famosa por sus grupos monumentales de cristales metálicos de estibina.',
  },
  {
    slug: 'cn-huanggang',
    name: 'Mina de Huanggang (Huanggangliang)',
    alt_names: ['Huanggang', 'Huanggangliang'],
    query: 'Huanggang Fe-Sn deposit',
    fallbackQueries: ['Huanggang Mine'],
    district: 'Hexigten Banner',
    municipality: 'Chifeng',
    region: 'Mongolia Interior',
    country: 'China',
    country_en: 'China',
    country_code: 'CN',
    continent: 'Asia',
    mine_type: 'underground',
    status: 'active',
    main_minerals: ['Fluorita', 'Ilvaíta', 'Cuarzo', 'Arsenopirita', 'Hedenbergita', 'Calcita'],
    description: 'Enorme skarn famoso por sus fluoritas verdes/púrpuras, ilvaítas brillantes y asociaciones con cuarzo ahumado.',
  },
  {
    slug: 'cn-shangbao',
    name: 'Mina de Shangbao',
    alt_names: ['Shangbao'],
    query: 'Shangbao Mine',
    district: 'Leiyang',
    municipality: 'Hengyang',
    region: 'Hunan',
    country: 'China',
    country_en: 'China',
    country_code: 'CN',
    continent: 'Asia',
    mine_type: 'underground',
    status: 'active',
    main_minerals: ['Fluorita', 'Pirita', 'Dolomita', 'Calcita', 'Cuarzo'],
    description: 'Icono moderno del coleccionismo gracias a sus cubos de fluorita verde con aristas modificadas sobre dolomita.',
  },
  {
    slug: 'in-jalgaon',
    name: 'Canteras de Jalgaon (Deccan Traps)',
    alt_names: ['Jalgaon', 'Poona', 'Deccan'],
    query: 'Jalgaon District',
    fallbackQueries: ['Jalgaon'],
    district: 'Deccan Traps',
    municipality: 'Jalgaon',
    region: 'Maharashtra',
    country: 'India',
    country_en: 'India',
    country_code: 'IN',
    continent: 'Asia',
    mine_type: 'quarry',
    status: 'active',
    main_minerals: ['Apofilita', 'Estilbita', 'Heulandita', 'Cavansita', 'Okenita', 'Calcedonia'],
    description: 'Cavidades basálticas célebres por producir las mejores zeolitas y apofilitas verdes del planeta.',
  },
  {
    slug: 'pk-shigar',
    name: 'Valle de Shigar (Gilgit-Baltistán)',
    alt_names: ['Shigar Valley', 'Skardu'],
    query: 'Shigar Valley',
    district: 'Skardu',
    municipality: 'Shigar',
    region: 'Gilgit-Baltistán',
    country: 'Pakistán',
    country_en: 'Pakistan',
    country_code: 'PK',
    continent: 'Asia',
    mine_type: 'outcrop',
    status: 'active',
    main_minerals: ['Aguamarina', 'Topacio', 'Cuarzo ahumado', 'Turmalina', 'Epidota', 'Rutilo'],
    description: 'Pegmatitas de alta montaña en el Karakórum famosas por aguamarinas gigantes y topacios imperiales.',
  },
  {
    slug: 'af-sar-e-sang',
    name: 'Minas de Sar-e-Sang (Lapislázuli)',
    alt_names: ['Sar-e-Sang', 'Badakhshan'],
    query: 'Sar-e-Sang',
    fallbackQueries: ['Sar-e Sang'],
    district: 'Badakhshan',
    municipality: 'Kuran wa Munjan',
    region: 'Badakhshan',
    country: 'Afganistán',
    country_en: 'Afghanistan',
    country_code: 'AF',
    continent: 'Asia',
    mine_type: 'underground',
    status: 'active',
    active_period: 'Más de 6.000 años',
    main_minerals: ['Lazurita (Lapislázuli)', 'Pirita', 'Afganita', 'Calcita', 'Sodalita'],
    description: 'Minas milenarias de lapislázuli en el Hindu Kush, explotadas continuamente desde la Antigüedad.',
  },
  {
    slug: 'ru-dalnegorsk',
    name: 'Distrito de Dalnegorsk',
    alt_names: ['Dalnegorsk', 'Tetyukhe'],
    query: 'Dalnegorsk',
    district: 'Primorsky Krai',
    municipality: 'Dalnegorsk',
    region: 'Primorsky Krai',
    country: 'Rusia',
    country_en: 'Russia',
    country_code: 'RU',
    continent: 'Asia',
    mine_type: 'underground',
    status: 'active',
    main_minerals: ['Datolita', 'Danburita', 'Ilvaíta', 'Calcita', 'Esfalerita', 'Galena', 'Axinita'],
    description: 'Famosísimo complejo de skarn en el extremo oriente ruso con cristales de calcita, danburita y sulfuros espectaculares.',
  },
  {
    slug: 'ru-khibiny',
    name: 'Macizo de Khibiny (Península de Kola)',
    alt_names: ['Khibiny', 'Kola'],
    query: 'Khibiny Massif',
    fallbackQueries: ['Khibiny'],
    district: 'Murmansk',
    municipality: 'Kirovsk',
    region: 'Murmansk',
    country: 'Rusia',
    country_en: 'Russia',
    country_code: 'RU',
    continent: 'Asia',
    mine_type: 'open_pit',
    status: 'active',
    main_minerals: ['Eudialita', 'Apatito', 'Astrofilita', 'Natrolita', 'Villiaumita', 'Aegirina'],
    description: 'Uno de los complejos alcalinos más grandes y mineralógicamente diversos de la Tierra.',
  },
  {
    slug: 'jp-ichinokawa',
    name: 'Mina de Ichinokawa',
    alt_names: ['Ichinokawa'],
    query: 'Ichinokawa Mine',
    district: 'Ehime',
    municipality: 'Saijo',
    region: 'Shikoku',
    country: 'Japón',
    country_en: 'Japan',
    country_code: 'JP',
    continent: 'Asia',
    mine_type: 'underground',
    status: 'historical',
    main_minerals: ['Estibina', 'Cuarzo', 'Calcita', 'Kermesita', 'Valentinita'],
    description: 'Histórica mina japonesa legendaria por producir los cristales de estibina más perfectos jamás descubiertos.',
  },
  {
    slug: 'mm-mogok',
    name: 'Valle de Mogok (Rubíes)',
    alt_names: ['Mogok', 'Mogok Valley'],
    query: 'Mogok Valley',
    fallbackQueries: ['Mogok'],
    district: 'Pyin Oo Lwin',
    municipality: 'Mogok',
    region: 'Mandalay',
    country: 'Myanmar',
    country_en: 'Myanmar',
    country_code: 'MM',
    continent: 'Asia',
    mine_type: 'open_pit',
    status: 'active',
    main_minerals: ['Rubí (Corindón)', 'Zafiro', 'Espinela', 'Peridoto', 'Poudretteíta', 'Painita'],
    description: 'Histórico «valle de los rubíes», célebre por sus corindones sangre de pichón y gemas rarísimas como la painita.',
  },

  // ── Oceanía (5) ──────────────────────────────────────────────────────────────
  {
    slug: 'au-broken-hill',
    name: 'Distrito de Broken Hill',
    alt_names: ['Broken Hill'],
    query: 'Broken Hill',
    district: 'New South Wales',
    municipality: 'Broken Hill',
    region: 'Nueva Gales del Sur',
    country: 'Australia',
    country_en: 'Australia',
    country_code: 'AU',
    continent: 'Oceania',
    mine_type: 'underground',
    status: 'active',
    main_minerals: ['Rodonita', 'Piromorfita', 'Cerusita', 'Smithsonita', 'Galena', 'Esfalerita', 'Spessartina'],
    description: 'Uno de los yacimientos de plomo, zinc y plata más grandes y célebres de la historia minera.',
  },
  {
    slug: 'au-adelaide-dundas',
    name: 'Adelaide Mine (Dundas)',
    alt_names: ['Adelaide Mine', 'Dundas'],
    query: 'Adelaide Mine, Dundas',
    fallbackQueries: ['Dundas mineral field'],
    district: 'Dundas',
    municipality: 'Zeehan',
    region: 'Tasmania',
    country: 'Australia',
    country_en: 'Australia',
    country_code: 'AU',
    continent: 'Oceania',
    mine_type: 'underground',
    status: 'active',
    main_minerals: ['Crocoíta', 'Dundasita', 'Cerusita', 'Pyromorfita', 'Gibbsita'],
    description: 'Referencia mundial indiscutible por sus aciculares y prismáticos cristales rojo naranja de crocoíta.',
  },
  {
    slug: 'au-lightning-ridge',
    name: 'Campos de Ópalo de Lightning Ridge',
    alt_names: ['Lightning Ridge'],
    query: 'Lightning Ridge',
    district: 'New South Wales',
    municipality: 'Lightning Ridge',
    region: 'Nueva Gales del Sur',
    country: 'Australia',
    country_en: 'Australia',
    country_code: 'AU',
    continent: 'Oceania',
    mine_type: 'underground',
    status: 'active',
    main_minerals: ['Ópalo negro', 'Ópalo noble', 'Yeso', 'Calcedonia'],
    description: 'Fuente más importante del planeta de ópalo negro con juegos de color iridiscentes.',
  },
  {
    slug: 'au-mount-isa',
    name: 'Mina de Mount Isa',
    alt_names: ['Mount Isa'],
    query: 'Mount Isa Mines',
    fallbackQueries: ['Mount Isa'],
    district: 'Queensland',
    municipality: 'Mount Isa',
    region: 'Queensland',
    country: 'Australia',
    country_en: 'Australia',
    country_code: 'AU',
    continent: 'Oceania',
    mine_type: 'underground',
    status: 'active',
    main_minerals: ['Galena', 'Esfalerita', 'Calcopirita', 'Pirita', 'Cobre nativo', 'Crisocola'],
    description: 'Uno de los complejos polimetálicos más productivos y grandes de Australia.',
  },
  {
    slug: 'au-kalgoorlie',
    name: 'Kalgoorlie Super Pit',
    alt_names: ['Kalgoorlie', 'Super Pit', 'Fimiston'],
    query: 'Super Pit, Kalgoorlie',
    fallbackQueries: ['Kalgoorlie-Boulder'],
    district: 'Golden Mile',
    municipality: 'Kalgoorlie',
    region: 'Australia Occidental',
    country: 'Australia',
    country_en: 'Australia',
    country_code: 'AU',
    continent: 'Oceania',
    mine_type: 'open_pit',
    status: 'active',
    main_minerals: ['Oro nativo', 'Calaverita', 'Silvanita', 'Pirita', 'Telururos'],
    description: 'Mítica explotación aurífera a cielo abierto en la histórica «Milla de Oro» de Australia Occidental.',
  },
]

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}

function norm(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
}

function isValidCoord(hit: MindatLocalityHit): boolean {
  const lat = Number(hit.latitude)
  const lng = Number(hit.longitude)
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false
  if (lat === 0 && lng === 0) return false
  return lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180
}

function scoreHit(hit: MindatLocalityHit, seed: CuratedMineSeed, query: string): number {
  let score = 0
  const txt = norm(hit.txt || '')
  const qNorm = norm(query)
  const cNorm = norm(seed.country_en)
  const hitCountry = norm(hit.country || '')

  if (hitCountry && (hitCountry.includes(cNorm) || cNorm.includes(hitCountry))) score += 40
  else if (txt.includes(cNorm)) score += 25

  if (txt.startsWith(qNorm)) score += 30
  else if (txt.includes(qNorm)) score += 20

  for (const alt of seed.alt_names) {
    const aNorm = norm(alt)
    if (aNorm.length >= 4 && txt.includes(aNorm)) score += 10
  }

  if (/mine|mina|grube|quarry|cantera|deposit|district|field/i.test(hit.txt || '')) score += 8
  if (hit.description_short && hit.description_short.length > 20) score += 5
  return score
}

async function fetchMindatLocalities(query: string, countryEn: string): Promise<MindatLocalityHit[]> {
  const url = `${MINDAT_BASE}?format=json&txt=${encodeURIComponent(query)}&country=${encodeURIComponent(countryEn)}`

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      const res = await fetch(url, {
        headers: {
          Authorization: `Token ${MINDAT_API_KEY}`,
          Accept: 'application/json',
        },
      })
      if (res.status === 429 || res.status >= 500) {
        const wait = 800 * Math.pow(2, attempt - 1)
        console.warn(`  ⏳ HTTP ${res.status} para "${query}", reintentando en ${wait}ms...`)
        await sleep(wait)
        continue
      }
      if (!res.ok) return []
      const json = (await res.json()) as { results?: MindatLocalityHit[] }
      return json.results ?? []
    } catch {
      const wait = 800 * Math.pow(2, attempt - 1)
      await sleep(wait)
    }
  }
  return []
}

function matchesCountry(hit: MindatLocalityHit, countryEn: string): boolean {
  const cNorm = norm(countryEn)
  const hitCountry = norm(hit.country || '')
  const txt = norm(hit.txt || '')
  if (!cNorm) return true
  if (hitCountry && (hitCountry.includes(cNorm) || cNorm.includes(hitCountry))) return true
  return txt.includes(cNorm)
}

async function resolveMineFromMindat(seed: CuratedMineSeed): Promise<MindatLocalityHit | null> {
  if (seed.mindatId) {
    try {
      const res = await fetch(`${MINDAT_BASE}${seed.mindatId}/?format=json`, {
        headers: {
          Authorization: `Token ${MINDAT_API_KEY}`,
          Accept: 'application/json',
        },
      })
      if (res.ok) {
        const hit = (await res.json()) as MindatLocalityHit
        if (isValidCoord(hit)) return hit
      }
    } catch {
      // Fallback to search below
    }
  }

  const queries = [seed.query, ...(seed.fallbackQueries ?? [])]
  for (const q of queries) {
    const hits = await fetchMindatLocalities(q, seed.country_en)
    const valid = hits.filter(h => isValidCoord(h) && matchesCountry(h, seed.country_en))
    if (valid.length > 0) {
      valid.sort((a, b) => scoreHit(b, seed, q) - scoreHit(a, seed, q))
      return valid[0]
    }
    await sleep(160)
    // Retry without country param ONLY if the hit itself explicitly matches the expected country
    const hitsBroad = await fetchMindatLocalities(q, '')
    const validBroad = hitsBroad.filter(h => isValidCoord(h) && matchesCountry(h, seed.country_en))
    if (validBroad.length > 0) {
      validBroad.sort((a, b) => scoreHit(b, seed, q) - scoreHit(a, seed, q))
      return validBroad[0]
    }
    await sleep(160)
  }
  return null
}

function sqlEsc(val: string | null | undefined): string {
  if (val == null) return 'NULL'
  return `'${String(val).replaceAll("'", "''")}'`
}

function sqlArr(items: string[]): string {
  if (!items || items.length === 0) return 'ARRAY[]::TEXT[]'
  return `ARRAY[${items.map(x => sqlEsc(x)).join(', ')}]`
}

function generateSqlMigration(records: OutputMineRecord[]): string {
  const rows = records.map(r => {
    const metaJson = JSON.stringify(r.metadata)
    return `(\n  ${sqlEsc(r.slug)}, NULL,\n  ${sqlEsc(r.name)},\n  ${sqlArr(r.alt_names)},\n  ${sqlEsc(r.district)},\n  NULL,\n  ${sqlEsc(r.municipality)}, ${sqlEsc(r.region)}, ${sqlEsc(r.country)}, ${sqlEsc(r.country_code)}, ${sqlEsc(r.continent)},\n  ${r.latitude.toFixed(6)}, ${r.longitude.toFixed(6)}, NULL,\n  ${sqlEsc(r.mine_type)}, ${sqlEsc(r.status)}, ${sqlEsc(r.active_period)},\n  NULL,\n  ${sqlEsc(r.description)},\n  ${sqlArr(r.main_minerals)},\n  NULL, ${sqlEsc(r.external_url)},\n  ${sqlEsc(metaJson)}::jsonb,\n  FALSE\n)`
  })

  return `-- ============================================================
-- Migración: 030_seed_world_mines_mindat.sql
-- Generado automáticamente desde Mindat.org API v1 (${new Date().toISOString().slice(0, 10)})
-- ${records.length} grandes minas verificadas de los 6 continentes
-- ============================================================

INSERT INTO public.mines (
  slug, user_id, name, alt_names, district, sector, municipality, region,
  country, country_code, continent, latitude, longitude, altitude_m,
  mine_type, status, active_period, geology, description, main_minerals,
  access_notes, external_url, metadata, is_featured_zone
) VALUES
${rows.join(',\n')}
ON CONFLICT (slug) DO UPDATE SET
  name = EXCLUDED.name,
  alt_names = EXCLUDED.alt_names,
  district = EXCLUDED.district,
  municipality = EXCLUDED.municipality,
  region = EXCLUDED.region,
  country = EXCLUDED.country,
  country_code = EXCLUDED.country_code,
  continent = EXCLUDED.continent,
  latitude = EXCLUDED.latitude,
  longitude = EXCLUDED.longitude,
  mine_type = EXCLUDED.mine_type,
  status = EXCLUDED.status,
  active_period = COALESCE(EXCLUDED.active_period, public.mines.active_period),
  description = EXCLUDED.description,
  main_minerals = EXCLUDED.main_minerals,
  external_url = EXCLUDED.external_url,
  metadata = EXCLUDED.metadata,
  is_featured_zone = FALSE,
  updated_at = NOW();
`
}

async function main() {
  if (!MINDAT_API_KEY) {
    console.error('❌ MINDAT_API_KEY no está configurada en app/.env.local')
    process.exit(1)
  }

  console.log(`🌍 Consultando ${CURATED_WORLD_MINES.length} grandes minas en Mindat.org API v1...`)
  const resolved: OutputMineRecord[] = []
  const missed: string[] = []

  for (let i = 0; i < CURATED_WORLD_MINES.length; i++) {
    const seed = CURATED_WORLD_MINES[i]
    const hit = await resolveMineFromMindat(seed)
    if (!hit) {
      console.log(`  ✗ [${i + 1}/${CURATED_WORLD_MINES.length}] ${seed.name} (${seed.country}) — sin coordenadas en Mindat`)
      missed.push(`${seed.slug} (${seed.query})`)
      await sleep(PAUSE_MS)
      continue
    }

    const lat = Number(Number(hit.latitude).toFixed(6))
    const lng = Number(Number(hit.longitude).toFixed(6))
    const activePeriod =
      seed.active_period ?? (hit.discovery_year && hit.discovery_year > 0 ? `Desde ${hit.discovery_year}` : null)

    resolved.push({
      slug: `mindat-${seed.slug}`,
      name: seed.name,
      alt_names: seed.alt_names,
      district: seed.district,
      sector: null,
      municipality: seed.municipality,
      region: seed.region,
      country: seed.country,
      country_code: seed.country_code,
      continent: seed.continent,
      latitude: lat,
      longitude: lng,
      altitude_m: null,
      mine_type: seed.mine_type,
      status: seed.status,
      active_period: activePeriod,
      geology: null,
      description: seed.description,
      main_minerals: seed.main_minerals,
      access_notes: null,
      external_url: `https://www.mindat.org/loc-${hit.id}.html`,
      metadata: {
        source: 'mindat-v1',
        mindat_loc_id: hit.id,
        mindat_txt: hit.txt,
        discovery_year: hit.discovery_year && hit.discovery_year > 0 ? hit.discovery_year : null,
        precision: 'exacta',
      },
      is_featured_zone: false,
    })

    console.log(
      `  ✓ [${i + 1}/${CURATED_WORLD_MINES.length}] ${seed.name} → loc-${hit.id} (${lat.toFixed(4)}, ${lng.toFixed(4)})`
    )
    await sleep(PAUSE_MS)
  }

  const jsonPath = path.resolve(__dirname, '../lib/geo/world-mines-mindat.json')
  const sqlPath = path.resolve(__dirname, '../supabase/migrations/030_seed_world_mines_mindat.sql')

  fs.writeFileSync(jsonPath, JSON.stringify(resolved, null, 2) + '\n', 'utf-8')
  fs.writeFileSync(sqlPath, generateSqlMigration(resolved), 'utf-8')

  console.log(`\n📄 Guardado JSON: ${jsonPath} (${resolved.length} minas)`)
  console.log(`📄 Guardado SQL:  ${sqlPath}`)
  if (missed.length > 0) {
    console.log(`⚠️ Sin resolver (${missed.length}): ${missed.join(', ')}`)
  }

  if (UPSERT_DB) {
    if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) {
      console.error('❌ Faltan credenciales de Supabase en .env.local para --upsert-db')
      process.exit(1)
    }
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY)
    const batchSize = 25
    let upserted = 0
    for (let i = 0; i < resolved.length; i += batchSize) {
      const batch = resolved.slice(i, i + batchSize).map(r => ({
        ...r,
        user_id: null,
      }))
      const { error } = await supabase.from('mines').upsert(batch, { onConflict: 'slug' })
      if (error) {
        console.error(`❌ Error en upsert lote ${i}:`, error.message)
        process.exit(1)
      }
      upserted += batch.length
    }
    const { count } = await supabase.from('mines').select('id', { count: 'exact', head: true })
    console.log(`\n✅ Upsert completado: ${upserted} minas de Mindat en public.mines`)
    console.log(`📊 Total actual en public.mines: ${count ?? 'desconocido'} (incluyendo La Unión)`)
  }
}

main().catch(err => {
  console.error('❌ Error fatal:', err)
  process.exit(1)
})
