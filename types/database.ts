// ============================================================
// Tipos TypeScript que reflejan el schema de Supabase
// ============================================================

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  public: {
    Tables: {
      minerals: {
        Row: Mineral
        Insert: Omit<Mineral, 'id' | 'created_at' | 'updated_at'>
        Update: Partial<Omit<Mineral, 'id' | 'created_at'>>
        Relationships: []
      }
      user_collection: {
        Row: CollectionItem
        Insert: Omit<CollectionItem, 'id' | 'created_at' | 'updated_at'>
        Update: Partial<Omit<CollectionItem, 'id' | 'created_at' | 'user_id'>>
        Relationships: [
          {
            foreignKeyName: 'user_collection_mineral_id_fkey'
            columns: ['mineral_id']
            isOneToOne: false
            referencedRelation: 'minerals'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'user_collection_mine_id_fkey'
            columns: ['mine_id']
            isOneToOne: false
            referencedRelation: 'mines'
            referencedColumns: ['id']
          },
        ]
      }
      specimen_photos: {
        Row: SpecimenPhoto
        Insert: Omit<SpecimenPhoto, 'id' | 'created_at'>
        Update: Partial<Omit<SpecimenPhoto, 'id' | 'created_at' | 'user_id'>>
        Relationships: [
          {
            foreignKeyName: 'specimen_photos_collection_id_fkey'
            columns: ['collection_id']
            isOneToOne: false
            referencedRelation: 'user_collection'
            referencedColumns: ['id']
          },
        ]
      }
      user_profiles: {
        Row: UserProfile
        Insert: Omit<UserProfile, 'created_at' | 'updated_at'>
        Update: Partial<Omit<UserProfile, 'id' | 'created_at'>>
        Relationships: []
      }
      user_google_tokens: {
        Row: UserGoogleToken
        Insert: Omit<UserGoogleToken, 'created_at' | 'updated_at'>
        Update: Partial<Omit<UserGoogleToken, 'user_id' | 'created_at'>>
        Relationships: []
      }
      mines: {
        Row: Mine
        Insert: Omit<Mine, 'id' | 'created_at' | 'updated_at'>
        Update: Partial<Omit<Mine, 'id' | 'created_at'>>
        Relationships: []
      }
    }
    Views: Record<string, never>
    Functions: {
      search_minerals: {
        Args: {
          search_query?: string | null
          filter_class?: string | null
          filter_system?: string | null
          hardness_min_v?: number | null
          hardness_max_v?: number | null
          page_size?: number
          page_offset?: number
        }
        Returns: MineralSearchResult[]
      }
    }
    Enums: Record<string, never>
    CompositeTypes: Record<string, never>
  }
}

// ============================================================
// Entidades
// ============================================================

export type Mineral = {
  id: string
  mindat_id: number | null
  name: string
  name_es: string | null
  chemical_formula: string | null
  hardness_min: number | null
  hardness_max: number | null
  density_min: number | null
  density_max: number | null
  streak: string | null
  luster: string[] | null
  transparency: string | null
  color: string[] | null
  crystal_system: CrystalSystem | null
  crystal_habits: string[] | null
  cleavage: string | null
  fracture: string | null
  tenacity: string | null
  magnetism: string | null
  radioactivity: string | null
  fluorescence: string | null
  mineral_class: string | null
  strunz_number: string | null
  dana_number: string | null
  associated_minerals: string[] | null
  localities: string[] | null
  description: string | null
  mindat_url: string | null
  thumbnail_url: string | null
  model_3d_config: Crystal3DConfig | null
  parent_mindat_id: number | null
  is_rock: boolean | null
  created_at: string
  updated_at: string
}

export interface MineralSearchResult extends Omit<Mineral, 'luster' | 'transparency' | 'cleavage' | 'fracture' | 'tenacity' | 'magnetism' | 'radioactivity' | 'fluorescence' | 'strunz_number' | 'dana_number' | 'associated_minerals' | 'localities' | 'description' | 'mindat_url' | 'created_at' | 'updated_at'> {
  total_count: number
}

export type CollectionItem = {
  id: string
  user_id: string
  mineral_id: string
  status: CollectionStatus
  acquired_at: string | null
  origin: string | null
  mine_id?: string | null
  origin_lat?: number | null
  origin_lng?: number | null
  origin_country?: string | null
  origin_continent?: Continent | null
  notes: string | null
  quality: number | null
  dimensions: string | null
  weight_g: number | null
  price_eur: number | null
  drive_folder_id: string | null
  primary_photo_url: string | null
  specimen_label: string | null
  created_at: string
  updated_at: string
}

export type Continent =
  | 'Europe'
  | 'Africa'
  | 'Asia'
  | 'North America'
  | 'South America'
  | 'Oceania'
  | 'Antarctica'

export type MineType =
  | 'underground'
  | 'open_pit'
  | 'outcrop'
  | 'slag_heap'
  | 'quarry'
  | 'other'

export type MineStatus =
  | 'historical'
  | 'abandoned'
  | 'museum'
  | 'active'
  | 'restricted'

export type Mine = {
  id: string
  slug: string | null
  user_id: string | null
  name: string
  alt_names: string[] | null
  district: string | null
  sector: string | null
  municipality: string | null
  region: string | null
  country: string
  country_code: string | null
  continent: Continent
  latitude: number
  longitude: number
  altitude_m: number | null
  mine_type: MineType
  status: MineStatus
  active_period: string | null
  geology: string | null
  description: string | null
  main_minerals: string[] | null
  access_notes: string | null
  external_url: string | null
  metadata: Json | null
  is_featured_zone: boolean
  created_at: string
  updated_at: string
}

export const CONTINENT_LABELS: Record<Continent, string> = {
  Europe: 'Europa',
  Africa: 'África',
  Asia: 'Asia',
  'North America': 'América del Norte',
  'South America': 'América del Sur',
  Oceania: 'Oceanía',
  Antarctica: 'Antártida',
}

export const MINE_TYPE_LABELS: Record<MineType, string> = {
  underground: 'Pozo / Galería subterránea',
  open_pit: 'Corta a cielo abierto',
  outcrop: 'Afloramiento / Filón',
  slag_heap: 'Escombrera / Lavadero',
  quarry: 'Cantera',
  other: 'Otro yacimiento',
}

export const MINE_STATUS_LABELS: Record<MineStatus, string> = {
  historical: 'Histórica',
  abandoned: 'Abandonada',
  museum: 'Museo / Visitable',
  active: 'Activa',
  restricted: 'Acceso restringido',
}

export interface CollectionItemWithMineral extends CollectionItem {
  mineral: Mineral
}

export type SpecimenPhoto = {
  id: string
  collection_id: string
  user_id: string
  drive_file_id: string
  drive_view_url: string
  drive_thumb_url: string | null
  filename: string | null
  caption: string | null
  is_primary: boolean
  created_at: string
}

export type UserProfile = {
  id: string
  display_name: string | null
  bio: string | null
  location: string | null
  google_drive_connected: boolean
  created_at: string
  updated_at: string
}

export type UserGoogleToken = {
  user_id: string
  refresh_token: string
  created_at: string
  updated_at: string
}

// ============================================================
// Enums y tipos auxiliares
// ============================================================

export type CollectionStatus = 'owned' | 'wanted' | 'traded' | 'sold'

export type CrystalSystem =
  | 'Cubic'
  | 'Hexagonal'
  | 'Tetragonal'
  | 'Orthorhombic'
  | 'Monoclinic'
  | 'Triclinic'
  | 'Trigonal'
  | 'Amorphous'
  | string

export interface Crystal3DConfig {
  system: CrystalSystem
  habit: string
  /** Parámetros paramétricos para Three.js */
  params?: {
    a?: number  // Eje a (normalizado)
    b?: number  // Eje b (normalizado)
    c?: number  // Eje c (normalizado)
    alpha?: number  // Ángulo alpha (grados)
    beta?: number   // Ángulo beta (grados)
    gamma?: number  // Ángulo gamma (grados)
    dominantFaces?: string[]  // e.g. ['cube', 'octahedron']
  }
}

// ============================================================
// UI helpers
// ============================================================

export const CRYSTAL_SYSTEM_LABELS: Record<string, string> = {
  Cubic: 'Cúbico',
  Hexagonal: 'Hexagonal',
  Tetragonal: 'Tetragonal',
  Orthorhombic: 'Ortorrómbico',
  Monoclinic: 'Monoclínico',
  Triclinic: 'Triclínico',
  Trigonal: 'Trigonal',
  Icosahedral: 'Icosaédrico',
  Amorphous: 'Amorfo',
}

export const CRYSTAL_SYSTEM_DEFINITIONS: Record<string, string> = {
  Cubic: 'Cúbico (Isométrico): Tres ejes iguales que se cortan en ángulos de 90°.',
  Tetragonal: 'Tetragonal: Tres ejes, dos iguales y uno diferente, todos a 90°.',
  Hexagonal: 'Hexagonal: Tres ejes iguales en un plano a 120° y un cuarto eje perpendicular diferente.',
  Trigonal: 'Trigonal (Romboédrico): Similar al hexagonal, pero sin un eje de simetría séxtuple (a veces agrupado como una subdivisión de este último).',
  Orthorhombic: 'Ortorrómbico: Tres ejes desiguales que se cortan a 90°.',
  Monoclinic: 'Monoclínico: Tres ejes desiguales, dos de ellos inclinados entre sí y el tercero perpendicular.',
  Triclinic: 'Triclínico: Tres ejes desiguales y ninguno forma ángulos de 90°.',
  Amorphous: 'Amorfo: Estructura no cristalina sin ordenamiento atómico de largo alcance.',
}

export const VALID_3D_SYSTEMS = [
  'Cubic',
  'Tetragonal',
  'Hexagonal',
  'Trigonal',
  'Orthorhombic',
  'Monoclinic',
  'Triclinic',
]

export const MINERAL_CLASS_LABELS: Record<string, string> = {
  'Native Elements': 'Elementos Nativos',
  'Sulfides': 'Sulfuros',
  'Oxides': 'Óxidos',
  'Halides': 'Haluros',
  'Carbonates': 'Carbonatos',
  'Phosphates': 'Fosfatos',
  'Silicates': 'Silicatos',
  'Sulfates': 'Sulfatos',
  'Borates': 'Boratos',
  'Arsenates': 'Arseniatos',
  'Vanadates': 'Vanadatos',
  'Tungstates': 'Tungstatos',
  'Molybdates': 'Molibdatos',
  'Nitrates': 'Nitratos',
}

export const LUSTER_LABELS: Record<string, string> = {
  vitreous: 'Vítreo',
  'sub-vitreous': 'Subvítreo',
  subvitreous: 'Subvítreo',
  adamantine: 'Adamantino',
  pearly: 'Nacarado (Perlado)',
  greasy: 'Graso',
  silky: 'Sedoso',
  resinous: 'Resinoso',
  waxy: 'Ceroso',
  dull: 'Mate',
  metallic: 'Metálico',
  submetallic: 'Submetálico',
  earthy: 'Terroso',
}

export const TRANSPARENCY_LABELS: Record<string, string> = {
  transparent: 'Transparente',
  translucent: 'Translúcido',
  opaque: 'Opaco',
}

export const CLEAVAGE_LABELS: Record<string, string> = {
  perfect: 'Perfecta',
  good: 'Buena',
  fair: 'Regular',
  poor: 'Pobre',
  indistinct: 'Indistinta',
  none: 'Ninguna',
  distinct: 'Distinguible',
  imperfect: 'Imperfecta',
}

export const FRACTURE_LABELS: Record<string, string> = {
  conchoidal: 'Concoidea',
  subconchoidal: 'Subconcoidea',
  'sub-conchoidal': 'Subconcoidea',
  uneven: 'Irregular',
  splintery: 'Astillosa',
  hackly: 'Ganchosa',
  fibrous: 'Fibrosa',
  even: 'Regular',
  irregular: 'Irregular',
}

export const TENACITY_LABELS: Record<string, string> = {
  brittle: 'Frágil',
  sectile: 'Séctil',
  malleable: 'Maleable',
  ductile: 'Dúctil',
  flexible: 'Flexible',
  elastic: 'Elástica',
}

export const COLOR_LABELS: Record<string, string> = {
  white: 'Blanco',
  black: 'Negro',
  blue: 'Azul',
  red: 'Rojo',
  green: 'Verde',
  brown: 'Marrón',
  yellow: 'Amarillo',
  gray: 'Gris',
  grey: 'Gris',
  pink: 'Rosa',
  orange: 'Naranja',
  violet: 'Violeta',
  purple: 'Púrpura',
  colorless: 'Incoloro',
  colourless: 'Incoloro',
}

export const CRYSTAL_HABIT_LABELS: Record<string, string> = {
  prismatic: 'Prismático',
  rhombohedral: 'Romboédrico',
  tabular: 'Tabular',
  cubic: 'Cúbico',
  octahedral: 'Octaédrico',
  dodecahedral: 'Dodecaédrico',
  pyramidal: 'Piramidal',
  scalenohedral: 'Escalenoédrico',
  acicular: 'Acicular',
  needle: 'En agujas (Acicular)',
  platy: 'Laminar',
  plate: 'Laminar',
  plat: 'Laminar',
  earthy: 'Terroso',
  columnar: 'Columnar',
  massive: 'Masivo',
  granular: 'Granular',
  botryoidal: 'Botrioidal',
  fibrous: 'Fibroso',
  stalactitic: 'Estalactítico',
  radiating: 'Radiado',
  reniform: 'Reniforme',
}

export function translateHabit(habit: string | null | undefined): string {
  if (!habit) return '—';
  let clean = habit.toLowerCase().trim();
  
  const replacements: [RegExp, string][] = [
    [/prismatic/gi, 'prismático'],
    [/rhombohedral/gi, 'romboédrico'],
    [/tabular/gi, 'tabular'],
    [/cubic/gi, 'cúbico'],
    [/octahedral/gi, 'octaédrico'],
    [/dodecahedral/gi, 'dodecaédrico'],
    [/pyramidal/gi, 'piramidal'],
    [/bipyramidal/gi, 'bipiramidal'],
    [/scalenohedral/gi, 'escalenoédrico'],
    [/acicular/gi, 'acicular'],
    [/needle-like/gi, 'en agujas'],
    [/needle/gi, 'en agujas'],
    [/platy/gi, 'laminar'],
    [/plate/gi, 'laminar'],
    [/earthy/gi, 'terroso'],
    [/columnar/gi, 'columnar'],
    [/massive/gi, 'masivo'],
    [/granular/gi, 'granular'],
    [/botryoidal/gi, 'botrioidal'],
    [/fibrous/gi, 'fibroso'],
    [/stalactitic/gi, 'estalactítico'],
    [/radiating/gi, 'radiado'],
    [/reniform/gi, 'reniforme'],
    [/bladed/gi, 'en hojas'],
    [/dendritic/gi, 'dendrítico'],
    [/crusts/gi, 'costras'],
    [/crust/gi, 'costra'],
    [/crystals/gi, 'cristales'],
    [/crystal/gi, 'cristal'],
    [/aggregates/gi, 'agregados'],
    [/aggregate/gi, 'agregado'],
    [/compact/gi, 'compacto'],
    [/globular/gi, 'globular'],
    [/nodular/gi, 'nodular'],
    [/micaceous/gi, 'micáceo'],
    [/striated/gi, 'estriado'],
    [/\bas\b/gi, 'como'],
    [/\bto\b/gi, 'a'],
    [/\band\b/gi, 'y'],
    [/\bor\b/gi, 'o'],
    [/\bwith\b/gi, 'con'],
    [/\bvery\b/gi, 'muy'],
    [/\bshort\b/gi, 'corto'],
    [/\blong\b/gi, 'largo'],
    [/\bthin\b/gi, 'fino'],
    [/\bthick\b/gi, 'grueso'],
  ];

  for (const [regex, replacement] of replacements) {
    clean = clean.replace(regex, replacement);
  }

  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

export function translateLuster(lusterArray: string[] | null | undefined): string {
  if (!lusterArray || lusterArray.length === 0) return '—';
  return lusterArray.map(l => {
    let clean = l.toLowerCase().trim();
    const replacements: [RegExp, string][] = [
      [/sub-vitreous/gi, 'subvítreo'],
      [/subvitreous/gi, 'subvítreo'],
      [/vitreous/gi, 'vítreo'],
      [/adamantine/gi, 'adamantino'],
      [/pearly/gi, 'nacarado'],
      [/greasy/gi, 'graso'],
      [/silky/gi, 'sedoso'],
      [/resinous/gi, 'resinoso'],
      [/waxy/gi, 'ceroso'],
      [/sub-metallic/gi, 'submetálico'],
      [/submetallic/gi, 'submetálico'],
      [/metallic/gi, 'metálico'],
      [/earthy/gi, 'terroso'],
      [/dull/gi, 'mate'],
      [/splendent/gi, 'resplandeciente'],
      [/\bon\b/gi, 'en'],
      [/\bfractures\b/gi, 'fracturas'],
      [/\bcleavages\b/gi, 'exfoliaciones'],
      [/\bsurfaces\b/gi, 'superficies'],
      [/\band\b/gi, 'y'],
      [/\bor\b/gi, 'o'],
    ];
    for (const [regex, replacement] of replacements) {
      clean = clean.replace(regex, replacement);
    }
    return clean.charAt(0).toUpperCase() + clean.slice(1);
  }).join(', ');
}

export function translateCleavage(cleavage: string | null | undefined): string {
  if (!cleavage) return '—';
  let clean = cleavage.toLowerCase().replace(/\./g, '').trim();
  
  const replacements: [RegExp, string][] = [
    [/perfect/gi, 'perfecta'],
    [/imperfect/gi, 'imperfecta'],
    [/distinct/gi, 'distinguible'],
    [/indistinct/gi, 'indistinta'],
    [/good/gi, 'buena'],
    [/fair/gi, 'regular'],
    [/poor/gi, 'pobre'],
    [/none/gi, 'ninguna'],
    [/\bon\b/gi, 'en'],
    [/\bparting\b/gi, 'partición'],
    [/\bcleavage\b/gi, 'exfoliación'],
    [/\bobserved\b/gi, 'observada'],
    [/\bnot\b/gi, 'no'],
    [/\bexhibits\b/gi, 'exhibe'],
    [/\band\b/gi, 'y'],
    [/\bor\b/gi, 'o'],
    [/\btraces\b/gi, 'trazas'],
    [/\bdirections\b/gi, 'direcciones'],
    [/\bdirection\b/gi, 'dirección'],
    [/\bwith\b/gi, 'con'],
    [/\bangle\b/gi, 'ángulo'],
  ];

  for (const [regex, replacement] of replacements) {
    clean = clean.replace(regex, replacement);
  }

  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

export function translateFracture(fracture: string | null | undefined): string {
  if (!fracture) return '—';
  let clean = fracture.toLowerCase().replace(/\./g, '').trim();
  
  const replacements: [RegExp, string][] = [
    [/sub-conchoidal/gi, 'subconcoidea'],
    [/subconchoidal/gi, 'subconcoidea'],
    [/conchoidal/gi, 'concoidea'],
    [/uneven/gi, 'irregular'],
    [/irregular/gi, 'irregular'],
    [/splintery/gi, 'astillosa'],
    [/hackly/gi, 'ganchosa'],
    [/fibrous/gi, 'fibrosa'],
    [/even/gi, 'regular'],
    [/brittle/gi, 'frágil'],
    [/\band\b/gi, 'y'],
    [/\bor\b/gi, 'o'],
    [/\bvery\b/gi, 'muy'],
    [/\bslightly\b/gi, 'ligeramente'],
    [/\bon\b/gi, 'en'],
  ];

  for (const [regex, replacement] of replacements) {
    clean = clean.replace(regex, replacement);
  }

  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

export function translateTenacity(tenacity: string | null | undefined): string {
  if (!tenacity) return '—';
  let clean = tenacity.toLowerCase().replace(/\./g, '').trim();
  
  const replacements: [RegExp, string][] = [
    [/brittle/gi, 'frágil'],
    [/sectile/gi, 'séctil'],
    [/malleable/gi, 'maleable'],
    [/ductile/gi, 'dúctil'],
    [/flexible/gi, 'flexible'],
    [/elastic/gi, 'elástica'],
    [/\band\b/gi, 'y'],
    [/\bor\b/gi, 'o'],
    [/\bvery\b/gi, 'muy'],
    [/\bslightly\b/gi, 'ligeramente'],
  ];

  for (const [regex, replacement] of replacements) {
    clean = clean.replace(regex, replacement);
  }

  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

export function translateStreak(streak: string | null | undefined): string {
  if (!streak) return '—';
  let clean = streak.trim().replace(/\./g, '');
  
  // Diccionario de traducción de rayas comunes
  const replacements: [RegExp, string][] = [
    [/^white$/i, 'Blanca'],
    [/^white to pale yellow$/i, 'Blanca a amarillo pálido'],
    [/^colorless$/i, 'Incoloro'],
    [/^colourless$/i, 'Incoloro'],
    [/^grey$/i, 'Gris'],
    [/^gray$/i, 'Gris'],
    [/^black$/i, 'Negra'],
    [/^red$/i, 'Roja'],
    [/^brown$/i, 'Marrón'],
    [/^yellow$/i, 'Amarilla'],
    [/^green$/i, 'Verde'],
    [/^light green$/i, 'Verde claro'],
    [/^dark green$/i, 'Verde oscuro'],
    [/^pale green$/i, 'Verde pálido'],
    [/^yellowish$/i, 'Amarillenta'],
    [/^reddish brown$/i, 'Marrón rojizo'],
    [/^dark brown$/i, 'Marrón oscuro'],
    [/^lead-grey$/i, 'Gris plomo'],
    [/^lead grey$/i, 'Gris plomo'],
    [/^brass-yellow$/i, 'Amarillo latón'],
    [/^copper-red$/i, 'Rojo cobre'],
    [/^copper red$/i, 'Rojo cobre'],
  ];

  for (const [regex, replacement] of replacements) {
    if (regex.test(clean)) {
      return replacement;
    }
  }

  // Si no coincide exactamente, hacer traducción por palabras claves
  const wordReplacements: [RegExp, string][] = [
    [/white/gi, 'blanca'],
    [/colorless/gi, 'incolora'],
    [/colourless/gi, 'incolora'],
    [/black/gi, 'negra'],
    [/red/gi, 'roja'],
    [/brown/gi, 'marrón'],
    [/yellow/gi, 'amarilla'],
    [/green/gi, 'verde'],
    [/grey/gi, 'gris'],
    [/gray/gi, 'gris'],
    [/pale/gi, 'pálido'],
    [/dark/gi, 'oscuro'],
    [/light/gi, 'claro'],
    [/\bto\b/gi, 'a'],
    [/\band\b/gi, 'y'],
    [/\bor\b/gi, 'o'],
  ];

  for (const [regex, replacement] of wordReplacements) {
    clean = clean.replace(regex, replacement);
  }

  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

export function translateColor(colorArray: string[] | null | undefined): string {
  if (!colorArray || colorArray.length === 0) return '—';
  
  const colorsList = colorArray.map(color => {
    let clean = color.trim();
    
    // Traducción de frases comunes de Mindat
    if (clean.toLowerCase().includes('displays a wide variety of colour')) {
      return 'Gran variedad de colores (púrpura, verde, amarillo, azul, incoloro, rosa, etc.)';
    }
    if (clean.toLowerCase().includes('often tinged other hues due to impurities')) {
      return 'A menudo teñido de otros tonos debido a impurezas';
    }

    const replacements: [RegExp, string][] = [
      [/colorless/gi, 'incoloro'],
      [/colourless/gi, 'incoloro'],
      [/pale brass-yellow/gi, 'amarillo latón pálido'],
      [/brass-yellow/gi, 'amarillo latón'],
      [/brass yellow/gi, 'amarillo latón'],
      [/golden-yellow/gi, 'amarillo dorado'],
      [/golden yellow/gi, 'amarillo dorado'],
      [/champagne/gi, 'champaña'],
      [/yellowish green/gi, 'verde amarillento'],
      [/yellowish-green/gi, 'verde amarillento'],
      [/greenish/gi, 'verdoso'],
      [/bluish/gi, 'azulado'],
      [/reddish/gi, 'rojizo'],
      [/yellowish/gi, 'amarillento'],
      [/brownish/gi, 'marronáceo'],
      [/white/gi, 'blanco'],
      [/black/gi, 'negro'],
      [/blue/gi, 'azul'],
      [/red/gi, 'rojo'],
      [/green/gi, 'verde'],
      [/brown/gi, 'marrón'],
      [/yellow/gi, 'amarillo'],
      [/gray/gi, 'gris'],
      [/grey/gi, 'gris'],
      [/pink/gi, 'rosa'],
      [/orange/gi, 'naranja'],
      [/violet/gi, 'violeta'],
      [/purple/gi, 'púrpura'],
      [/lilac/gi, 'lila'],
      [/bronze/gi, 'bronce'],
      [/copper/gi, 'cobre'],
      [/gold/gi, 'dorado'],
      [/golden/gi, 'dorado'],
      [/silver/gi, 'plata'],
      [/silvery/gi, 'plateado'],
      [/rose/gi, 'rosa'],
      [/etc/gi, 'etc'],
      [/\bto\b/gi, 'a'],
      [/\band\b/gi, 'y'],
      [/\bor\b/gi, 'o'],
      [/\bwith\b/gi, 'con'],
      [/\bdeep\b/gi, 'oscuro'],
      [/\bdeeper\b/gi, 'más oscuro'],
      [/\bshades\b/gi, 'tonos'],
      [/\bdark\b/gi, 'oscuro'],
      [/\blight\b/gi, 'claro'],
    ];

    for (const [regex, replacement] of replacements) {
      clean = clean.replace(regex, replacement);
    }

    return clean.charAt(0).toUpperCase() + clean.slice(1);
  });

  return colorsList.join(', ');
}

export function translateMagnetism(magnetism: string | null | undefined): string {
  if (!magnetism) return '—';
  const clean = magnetism.trim();
  const replacements: Record<string, string> = {
    'Antiferromagnetic': 'Antiferromagnético',
    'antiferromagnetic': 'antiferromagnético',
    'Magnetic': 'Magnético',
    'magnetic': 'magnético',
    'Non-magnetic': 'No magnético',
    'non-magnetic': 'no magnético',
  };
  return replacements[clean] ?? clean;
}

export function translateRadioactivity(radioactivity: string | null | undefined): string {
  if (!radioactivity) return '—';
  const clean = radioactivity.trim();
  const replacements: Record<string, string> = {
    'none': 'ninguna',
    'None': 'Ninguna',
    'weak': 'débil',
    'Weak': 'Débil',
    'strong': 'fuerte',
    'Strong': 'Fuerte',
  };
  return replacements[clean] ?? clean;
}

export function translateFluorescence(fluorescence: string | null | undefined): string {
  if (!fluorescence) return '—';
  let clean = fluorescence.trim();
  
  const lower = clean.toLowerCase();
  if (lower === 'none' || lower === 'none.' || lower === 'ninguno' || lower === 'ninguno.' || lower === 'ninguna' || lower === 'ninguna.') {
    return 'Ninguna';
  }
  if (lower === 'no' || lower === 'no.') {
    return 'No';
  }
  if (lower === 'not fluorescent' || lower === 'not fluorescent.' || lower === 'no fluorescente' || lower === 'no fluorescente.') {
    return 'No fluorescente';
  }

  const replacements: [RegExp, string][] = [
    [/not fluorescent/gi, 'no fluorescente'],
    [/fluorescent/gi, 'fluorescente'],
    [/weak/gi, 'débil'],
    [/bright/gi, 'brillante'],
    [/strong/gi, 'fuerte'],
    [/under/gi, 'bajo'],
    [/short-wave/gi, 'onda corta'],
    [/short wave/gi, 'onda corta'],
    [/long-wave/gi, 'onda larga'],
    [/long wave/gi, 'onda larga'],
    [/wavelength/gi, 'longitud de onda'],
    [/light/gi, 'luz'],
    [/yellow/gi, 'amarillo'],
    [/green/gi, 'verde'],
    [/blue/gi, 'azul'],
    [/red/gi, 'rojo'],
    [/orange/gi, 'naranja'],
    [/white/gi, 'blanco'],
    [/cream/gi, 'crema'],
    [/pink/gi, 'rosa'],
    [/violet/gi, 'violeta'],
    [/purple/gi, 'púrpura'],
    [/none observed/gi, 'ninguno observado'],
    [/\bto\b/gi, 'a'],
    [/\band\b/gi, 'y'],
    [/\bor\b/gi, 'o'],
  ];

  for (const [regex, replacement] of replacements) {
    clean = clean.replace(regex, replacement);
  }

  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

/** Hábitos de cristalización por defecto (fallback) para minerales comunes */
export const FALLBACK_CRYSTAL_HABITS: Record<number, string[]> = {
  3337: ['Prismatic', 'Rhombohedral', 'Tabular'],       // Quartz (Cuarzo)
  1576: ['Cubic', 'Octahedral', 'Dodecahedral'],         // Fluorite (Fluorita)
  859:  ['Rhombohedral', 'Scalenohedral', 'Prismatic'],  // Calcite (Calcita)
  1136: ['Pyramidal', 'Prismatic', 'Tabular'],          // Corundum (Corindón)
}

/**
 * Fusiona las propiedades de una variedad de mineral con las de su especie mineral principal (padre),
 * heredando cualquier propiedad que esté vacía o nula en la variedad.
 * También aplica hábitos cristalinos predeterminados si la especie principal no los tiene especificados.
 */
export function mergeMineralWithParent<T extends Partial<Mineral>>(mineral: T, parent: Partial<Mineral> | null | undefined): T {
  const merged = { ...mineral };
  
  if (parent && mineral.parent_mindat_id) {
    const fieldsToMerge: (keyof Mineral)[] = [
      'chemical_formula',
      'hardness_min',
      'hardness_max',
      'density_min',
      'density_max',
      'streak',
      'luster',
      'transparency',
      'color',
      'crystal_system',
      'crystal_habits',
      'cleavage',
      'fracture',
      'tenacity',
      'magnetism',
      'radioactivity',
      'fluorescence',
      'mineral_class',
      'strunz_number',
      'dana_number',
      'associated_minerals',
      'localities',
      'description',
      'model_3d_config',
    ];

    for (const field of fieldsToMerge) {
      const val = mineral[field];
      const parentVal = parent[field];
      
      const isEmpty = 
        val === null || 
        val === undefined || 
        val === '' || 
        (Array.isArray(val) && val.length === 0) ||
        (field === 'strunz_number' && val === '0.0.0') ||
        (field === 'dana_number' && val === '0.0.0.0') ||
        (field === 'model_3d_config' && val && typeof val === 'object' && (val as any).system === 'Amorphous' && (!(val as any).params || (val as any).params.a === 1 && (val as any).params.b === 1 && (val as any).params.c === 1));

      if (isEmpty && parentVal !== null && parentVal !== undefined && parentVal !== '') {
        if (field === 'model_3d_config') {
          const parentConfig = parentVal as any;
          const parentIsEmpty = parentConfig && parentConfig.system === 'Amorphous' && (!parentConfig.params || parentConfig.params.a === 1 && parentConfig.params.b === 1 && parentConfig.params.c === 1);
          if (!parentIsEmpty) {
            (merged as any)[field] = parentVal;
          }
        } else {
          (merged as any)[field] = parentVal;
        }
      }
    }

    // Fallback description if it's null but specify it's a variety of the parent
    if (!mineral.description && parent.description) {
      merged.description = `Variedad de ${parent.name_es || parent.name}. ${parent.description}`;
    }
  }

  // Enriquecer con hábitos cristalinos de fallback si están vacíos (priorizando ID del padre si es variedad)
  const lookupId = merged.parent_mindat_id ?? merged.mindat_id ?? (parent ? (parent.parent_mindat_id ?? parent.mindat_id) : null);
  if (lookupId && (!merged.crystal_habits || merged.crystal_habits.length === 0)) {
    const fallback = FALLBACK_CRYSTAL_HABITS[lookupId];
    if (fallback) {
      merged.crystal_habits = fallback;
    }
  }

  return merged;
}

export function getStreakColors(streak: string | null | undefined): Array<{ hex: string; border?: string }> {
  if (!streak) return [];
  const clean = streak.toLowerCase().trim();
  const colors: Array<{ hex: string; border?: string }> = [];

  const colorMap = [
    { keys: ['incolor', 'colourless', 'colorless', 'blanc', 'white'], hex: '#ffffff', border: '1px solid rgba(255, 255, 255, 0.4)' },
    { keys: ['amarillo latón', 'brass'], hex: '#d4af37' },
    { keys: ['amarillo-oro', 'gold', 'oro'], hex: '#ffd700' },
    { keys: ['marrón rojiz', 'marrón rojoc', 'reddish brown'], hex: '#a0522d' },
    { keys: ['marrón oscur', 'dark brown'], hex: '#4a2f13' },
    { keys: ['rojo cobre', 'copper'], hex: '#b87333' },
    { keys: ['roja', 'rojo', 'red'], hex: '#c0392b' },
    { keys: ['marrón', 'brown'], hex: '#8b5a2b' },
    { keys: ['amarill', 'yellow'], hex: '#f1c40f' },
    { keys: ['gris plomo', 'lead'], hex: '#555d65', border: '1px solid rgba(255, 255, 255, 0.2)' },
    { keys: ['gris', 'grey', 'gray'], hex: '#8e8e93' },
    { keys: ['negra', 'negro', 'black'], hex: '#111111', border: '1px solid rgba(255, 255, 255, 0.3)' },
    { keys: ['verde claro', 'light green'], hex: '#a3e4d7' },
    { keys: ['verde oscur', 'dark green'], hex: '#196f3d' },
    { keys: ['verde pálid', 'pale green'], hex: '#abebc6' },
    { keys: ['verde', 'green'], hex: '#2ecc71' },
    { keys: ['azul', 'blue'], hex: '#3498db' },
    { keys: ['naranja', 'orange'], hex: '#e67e22' },
  ];

  let remainingText = clean;
  for (const item of colorMap) {
    for (const key of item.keys) {
      if (remainingText.includes(key)) {
        colors.push({ hex: item.hex, border: item.border });
        remainingText = remainingText.replace(new RegExp(key, 'g'), '');
        break;
      }
    }
  }

  return colors;
}

export { getDriveImageUrl } from '@/lib/images';
export { normalizeText, matchesSearch, sanitizeChemicalFormula } from '@/lib/text';


