-- ============================================================
-- Migración: 029_mines_and_geolocation.sql
-- Ejecutar en: Supabase Dashboard > SQL Editor
-- Añade tabla public.mines con RLS estricto (Zero Trust),
-- columnas de geolocalización en public.user_collection y
-- seed inicial de 10 minas emblemáticas de la Sierra Minera
-- de Cartagena–La Unión (Región de Murcia, España).
-- ============================================================

-- 1. Crear tabla public.mines
CREATE TABLE IF NOT EXISTS public.mines (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug             TEXT UNIQUE,
  user_id          UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  name             TEXT NOT NULL,
  alt_names        TEXT[] DEFAULT '{}',
  district         TEXT,
  sector           TEXT,
  municipality     TEXT,
  region           TEXT,
  country          TEXT NOT NULL DEFAULT 'España',
  country_code     CHAR(2),
  continent        TEXT NOT NULL DEFAULT 'Europe'
                     CHECK (continent IN ('Europe','Africa','Asia','North America','South America','Oceania','Antarctica')),
  latitude         NUMERIC(9,6) NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude        NUMERIC(9,6) NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  altitude_m       INTEGER,
  mine_type        TEXT DEFAULT 'underground'
                     CHECK (mine_type IN ('underground','open_pit','outcrop','slag_heap','quarry','other')),
  status           TEXT DEFAULT 'historical'
                     CHECK (status IN ('historical','abandoned','museum','active','restricted')),
  active_period    TEXT,
  geology          TEXT,
  description      TEXT,
  main_minerals    TEXT[] DEFAULT '{}',
  access_notes     TEXT,
  external_url     TEXT,
  metadata         JSONB DEFAULT '{}'::jsonb,
  is_featured_zone BOOLEAN DEFAULT FALSE,
  created_at       TIMESTAMPTZ DEFAULT NOW(),
  updated_at       TIMESTAMPTZ DEFAULT NOW()
);

-- Índices para consultas espaciales y filtros
CREATE INDEX IF NOT EXISTS idx_mines_district ON public.mines(district);
CREATE INDEX IF NOT EXISTS idx_mines_continent ON public.mines(continent);
CREATE INDEX IF NOT EXISTS idx_mines_coords ON public.mines(latitude, longitude);
CREATE INDEX IF NOT EXISTS idx_mines_user ON public.mines(user_id);

-- 2. Habilitar RLS y políticas Zero Trust
ALTER TABLE public.mines ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "mines_select_curated_or_own" ON public.mines;
CREATE POLICY "mines_select_curated_or_own"
  ON public.mines FOR SELECT
  TO authenticated
  USING (user_id IS NULL OR auth.uid() = user_id);

DROP POLICY IF EXISTS "mines_insert_own" ON public.mines;
CREATE POLICY "mines_insert_own"
  ON public.mines FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "mines_update_own" ON public.mines;
CREATE POLICY "mines_update_own"
  ON public.mines FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "mines_delete_own" ON public.mines;
CREATE POLICY "mines_delete_own"
  ON public.mines FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "mines_service_role_all" ON public.mines;
CREATE POLICY "mines_service_role_all"
  ON public.mines FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- 3. Extender public.user_collection con columnas de geolocalización
ALTER TABLE public.user_collection
  ADD COLUMN IF NOT EXISTS mine_id UUID REFERENCES public.mines(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS origin_lat NUMERIC(9,6) CHECK (origin_lat BETWEEN -90 AND 90),
  ADD COLUMN IF NOT EXISTS origin_lng NUMERIC(9,6) CHECK (origin_lng BETWEEN -180 AND 180),
  ADD COLUMN IF NOT EXISTS origin_country TEXT,
  ADD COLUMN IF NOT EXISTS origin_continent TEXT
    CHECK (origin_continent IS NULL OR origin_continent IN ('Europe','Africa','Asia','North America','South America','Oceania','Antarctica'));

CREATE INDEX IF NOT EXISTS idx_collection_mine
  ON public.user_collection(user_id, mine_id);

-- 4. Seed inicial idempotente: 40 minas verificadas de la Sierra Minera de Cartagena–La Unión
INSERT INTO public.mines (
  slug, user_id, name, alt_names, district, sector, municipality, region,
  country, country_code, continent, latitude, longitude, altitude_m,
  mine_type, status, active_period, geology, description, main_minerals,
  access_notes, external_url, metadata, is_featured_zone
) VALUES
(
  'la-union-csg-01', NULL,
  'Cueva Victoria (Mina Victoria)',
  ARRAY['Mina Victoria', 'Cueva Victoria'],
  'Sierra Minera de Cartagena-La Unión',
  'Cabezo de San Ginés y El Estrecho',
  'Cartagena', 'Región de Murcia', 'España', 'ES', 'Europe',
  37.632220, -0.821390, NULL,
  'underground', 'historical', NULL,
  NULL,
  'Más de 3 km de galerías mineras que dejaron al descubierto uno de los yacimientos paleontológicos del Pleistoceno inferior más importantes de Europa.',
  ARRAY['Hierro', 'Manganeso', 'Aragonito', 'Baritina', 'Calcita', 'Goethita', 'Pirolusita', 'Lindbergita'],
  NULL, NULL,
  '{"code": "csg-01", "precision": "exacta", "location_note": "Ladera oriental del Cabezo de San Ginés", "source": "la-union-catalog"}'::jsonb,
  TRUE
),
(
  'la-union-csg-02', NULL,
  'Mina Precaución (Cueva del Niño Jesús)',
  ARRAY['Cueva del Niño Jesús', 'Mina Precaución', 'Precaución'],
  'Sierra Minera de Cartagena-La Unión',
  'Cabezo de San Ginés y El Estrecho',
  'Cartagena', 'Región de Murcia', 'España', 'ES', 'Europe',
  37.631670, -0.821390, NULL,
  'underground', 'historical', NULL,
  NULL,
  'Muy célebre entre mineralogistas por la calidad de sus ejemplares de hemimorfita y minerales secundarios de zinc y manganeso.',
  ARRAY['Hierro', 'Manganeso', 'Hemimorfita', 'Calcofanita', 'Hidroheterolita', 'Hidrocincita', 'Goethita', 'Baritina', 'Calcita'],
  NULL, NULL,
  '{"code": "csg-02", "precision": "exacta", "location_note": "Extremo sur del Cabezo de San Ginés (junto a RM-F43)", "source": "la-union-catalog"}'::jsonb,
  TRUE
),
(
  'la-union-csg-03', NULL,
  'Mina Haití',
  ARRAY['Haití'],
  'Sierra Minera de Cartagena-La Unión',
  'Cabezo de San Ginés y El Estrecho',
  'Cartagena', 'Región de Murcia', 'España', 'ES', 'Europe',
  37.640650, -0.832710, NULL,
  'underground', 'historical', NULL,
  NULL,
  'Localidad clásica de referencia en la sierra por sus agregados botrioidales de óxidos de manganeso.',
  ARRAY['Manganeso', 'Hierro', 'Pirolusita', 'Romanechita', 'Hollandita', 'Calcofanita', 'Baritina', 'Goethita'],
  NULL, NULL,
  '{"code": "csg-03", "precision": "exacta", "location_note": "Vertiente de San Ginés de la Jara del Cabezo de San Ginés", "source": "la-union-catalog"}'::jsonb,
  TRUE
),
(
  'la-union-csg-04', NULL,
  'Mina Tercera Esperanza',
  ARRAY['Tercera Esperanza'],
  'Sierra Minera de Cartagena-La Unión',
  'Cabezo de San Ginés y El Estrecho',
  'Cartagena', 'Región de Murcia', 'España', 'ES', 'Europe',
  37.640200, -0.831800, NULL,
  'underground', 'historical', NULL,
  NULL,
  'Referencia mineralógica kárstica junto a Mina Haití, destacada por la presencia de groutita y óxidos de manganeso.',
  ARRAY['Hierro', 'Manganeso', 'Pirolusita', 'Romanechita', 'Hollandita', 'Groutita', 'Goethita', 'Baritina'],
  NULL, NULL,
  '{"code": "csg-04", "precision": "aproximada", "location_note": "Contigua a Mina Haití en la vertiente de San Ginés de la Jara", "source": "la-union-catalog"}'::jsonb,
  TRUE
),
(
  'la-union-csg-05', NULL,
  'Mina Virgen del Rosario',
  ARRAY['Virgen del Rosario'],
  'Sierra Minera de Cartagena-La Unión',
  'Cabezo de San Ginés y El Estrecho',
  'Cartagena', 'Región de Murcia', 'España', 'ES', 'Europe',
  37.635000, -0.825500, NULL,
  'underground', 'historical', NULL,
  NULL,
  'Documentada en el expediente del BIC Sitio Histórico del Monte Miral como ejemplo de la minería del macizo.',
  ARRAY['Hierro', 'Manganeso'],
  NULL, NULL,
  '{"code": "csg-05", "precision": "aproximada", "location_note": "Zona alta / cumbre del Cabezo de San Ginés", "source": "la-union-catalog"}'::jsonb,
  TRUE
),
(
  'la-union-csg-06', NULL,
  'Mina San Fernando',
  ARRAY['San Fernando'],
  'Sierra Minera de Cartagena-La Unión',
  'Cabezo de San Ginés y El Estrecho',
  'Cartagena', 'Región de Murcia', 'España', 'ES', 'Europe',
  37.630500, -0.833000, NULL,
  'underground', 'historical', NULL,
  NULL,
  'Catalogada en el BIC Sierra Minera por conservar su castillete.',
  ARRAY['Plomo', 'Zinc', 'Hierro'],
  NULL, NULL,
  '{"code": "csg-06", "precision": "aproximada", "location_note": "Periferia de El Estrecho de San Ginés", "source": "la-union-catalog"}'::jsonb,
  TRUE
),
(
  'la-union-csg-07', NULL,
  'Mina Santa Filomena',
  ARRAY['Santa Filomena'],
  'Sierra Minera de Cartagena-La Unión',
  'Cabezo de San Ginés y El Estrecho',
  'Cartagena', 'Región de Murcia', 'España', 'ES', 'Europe',
  37.629000, -0.836000, NULL,
  'underground', 'historical', NULL,
  NULL,
  'Catalogada en el BIC Sierra Minera por su horno de calcinación.',
  ARRAY['Plomo', 'Zinc', 'Hierro'],
  NULL, NULL,
  '{"code": "csg-07", "precision": "aproximada", "location_note": "Periferia entre El Estrecho de San Ginés y El Llano del Beal", "source": "la-union-catalog"}'::jsonb,
  TRUE
),
(
  'la-union-llb-01', NULL,
  'Mina Las Matildes',
  ARRAY['Las Matildes'],
  'Sierra Minera de Cartagena-La Unión',
  'Monte de El Llano del Beal y El Beal',
  'Cartagena', 'Región de Murcia', 'España', 'ES', 'Europe',
  37.631810, -0.855000, NULL,
  'underground', 'museum', NULL,
  NULL,
  'Famosa por su pozo de desagüe de 225 m (clave para drenar el acuífero del Beal) y por albergar el Centro de Interpretación de la Minería y el Medio Ambiente.',
  ARRAY['Plomo', 'Zinc', 'Pirita'],
  NULL, NULL,
  '{"code": "llb-01", "precision": "exacta", "location_note": "Lugar las Matildes, 22, El Beal", "source": "la-union-catalog"}'::jsonb,
  TRUE
),
(
  'la-union-llb-02', NULL,
  'Mina Blanca (San Quintín)',
  ARRAY['San Quintín', 'Mina Blanca', 'Blanca'],
  'Sierra Minera de Cartagena-La Unión',
  'Monte de El Llano del Beal y El Beal',
  'Cartagena', 'Región de Murcia', 'España', 'ES', 'Europe',
  37.633330, -0.850000, NULL,
  'underground', 'historical', NULL,
  NULL,
  'Conocida históricamente por el enorme caudal subterráneo que alumbró durante su perforación y por sus vestigios industriales.',
  ARRAY['Plomo', 'Zinc'],
  NULL, NULL,
  '{"code": "llb-02", "precision": "exacta", "location_note": "Entre El Beal y El Llano del Beal", "source": "la-union-catalog"}'::jsonb,
  TRUE
),
(
  'la-union-llb-03', NULL,
  'Mina El Lirio (Grupo Ángel Celdrán)',
  ARRAY['Grupo Ángel Celdrán', 'Mina El Lirio', 'El Lirio'],
  'Sierra Minera de Cartagena-La Unión',
  'Monte de El Llano del Beal y El Beal',
  'Cartagena', 'Región de Murcia', 'España', 'ES', 'Europe',
  37.613110, -0.821570, NULL,
  'underground', 'historical', NULL,
  NULL,
  'Una de las últimas grandes explotaciones subterráneas en cerrar en el sector; destaca por su puente de cinta transportadora y lavadero.',
  ARRAY['Plomo', 'Zinc', 'Hierro', 'Smithsonita'],
  NULL, NULL,
  '{"code": "llb-03", "precision": "exacta", "location_note": "Sector oriental del monte de El Llano del Beal", "source": "la-union-catalog"}'::jsonb,
  TRUE
),
(
  'la-union-llb-04', NULL,
  'Mina Sultana',
  ARRAY['Sultana'],
  'Sierra Minera de Cartagena-La Unión',
  'Monte de El Llano del Beal y El Beal',
  'Cartagena', 'Región de Murcia', 'España', 'ES', 'Europe',
  37.618660, -0.827810, NULL,
  'underground', 'historical', NULL,
  NULL,
  'Explotación clásica del entorno de Ponce citada por sus mineralizaciones secundarias de oxidación.',
  ARRAY['Plomo', 'Zinc', 'Hierro', 'Sulfatos secundarios'],
  NULL, NULL,
  '{"code": "llb-04", "precision": "exacta", "location_note": "Vertiente del Cabezo de Ponce, El Llano del Beal", "source": "la-union-catalog"}'::jsonb,
  TRUE
),
(
  'la-union-llb-05', NULL,
  'Corta Los Blancos (I, II y III)',
  ARRAY['Corta Los Blancos', 'Los Blancos'],
  'Sierra Minera de Cartagena-La Unión',
  'Monte de El Llano del Beal y El Beal',
  'Cartagena', 'Región de Murcia', 'España', 'ES', 'Europe',
  37.628060, -0.817220, NULL,
  'open_pit', 'abandoned', NULL,
  NULL,
  'Gran explotación a cielo abierto catalogada en el BIC y uno de los referentes mineralógicos más célebres de toda la sierra.',
  ARRAY['Galena', 'Esfalerita', 'Pirita', 'Barita', 'Calcita', 'Cerusita', 'Hidrozincita'],
  NULL, NULL,
  '{"code": "llb-05", "precision": "exacta", "location_note": "Entre El Llano del Beal y El Estrecho de San Ginés", "source": "la-union-catalog"}'::jsonb,
  TRUE
),
(
  'la-union-llb-06', NULL,
  'Mina Catón (Grupo Los Pajaritos)',
  ARRAY['Grupo Los Pajaritos', 'Mina Catón', 'Catón'],
  'Sierra Minera de Cartagena-La Unión',
  'Monte de El Llano del Beal y El Beal',
  'Cartagena', 'Región de Murcia', 'España', 'ES', 'Europe',
  37.620610, -0.846190, NULL,
  'underground', 'historical', NULL,
  NULL,
  'Conserva vestigios de minería romana tardorrepublicana y una paragénesis muy apreciada en geología.',
  ARRAY['Hierro', 'Plomo', 'Barita', 'Goethita', 'Hematites', 'Magnetita', 'Cuarzo', 'Amatista', 'Pirita'],
  NULL, NULL,
  '{"code": "llb-06", "precision": "exacta", "location_note": "Barranco de los Pajaritos / Cabezo de Don Juan", "source": "la-union-catalog"}'::jsonb,
  TRUE
),
(
  'la-union-llb-07', NULL,
  'Mina Mentor',
  ARRAY['Mentor'],
  'Sierra Minera de Cartagena-La Unión',
  'Monte de El Llano del Beal y El Beal',
  'Cartagena', 'Región de Murcia', 'España', 'ES', 'Europe',
  37.614390, -0.835380, NULL,
  'underground', 'historical', NULL,
  NULL,
  'Catalogada en el Sector IV del BIC Sierra Minera por su castillete y casa de máquinas.',
  ARRAY['Plomo', 'Zinc', 'Hierro'],
  NULL, NULL,
  '{"code": "llb-07", "precision": "exacta", "location_note": "Junto a la RM-F42, El Llano del Beal", "source": "la-union-catalog"}'::jsonb,
  TRUE
),
(
  'la-union-llb-08', NULL,
  'Mina Segunda Paz (Paz Nueva)',
  ARRAY['Paz Nueva', 'Mina Segunda Paz', 'Segunda Paz'],
  'Sierra Minera de Cartagena-La Unión',
  'Monte de El Llano del Beal y El Beal',
  'Cartagena', 'Región de Murcia', 'España', 'ES', 'Europe',
  37.617900, -0.840800, NULL,
  'underground', 'historical', NULL,
  NULL,
  'Pozo catalogado en el registro oficial del BIC Sierra Minera.',
  ARRAY['Plomo', 'Zinc', 'Hierro'],
  NULL, NULL,
  '{"code": "llb-08", "precision": "exacta", "location_note": "El Llano del Beal (convertida desde UTM ETRS89 30N: 690616, 4165614)", "source": "la-union-catalog"}'::jsonb,
  TRUE
),
(
  'la-union-llb-09', NULL,
  'Mina Julio César (Pozo II)',
  ARRAY['Mina Julio César', 'Julio César'],
  'Sierra Minera de Cartagena-La Unión',
  'Monte de El Llano del Beal y El Beal',
  'Cartagena', 'Región de Murcia', 'España', 'ES', 'Europe',
  37.612200, -0.834900, NULL,
  'underground', 'historical', NULL,
  NULL,
  'Recogida en el IGME y catálogo BIC por su castillete de madera y casa de máquinas.',
  ARRAY['Plomo', 'Zinc', 'Hierro'],
  NULL, NULL,
  '{"code": "llb-09", "precision": "exacta", "location_note": "El Llano del Beal (convertida desde UTM ETRS89 30N: 691141, 4164993)", "source": "la-union-catalog"}'::jsonb,
  TRUE
),
(
  'la-union-llb-10', NULL,
  'Mina Rómulo (Cueva de los Biterminados)',
  ARRAY['Cueva de los Biterminados', 'Mina Rómulo', 'Rómulo'],
  'Sierra Minera de Cartagena-La Unión',
  'Monte de El Llano del Beal y El Beal',
  'Cartagena', 'Región de Murcia', 'España', 'ES', 'Europe',
  37.621500, -0.849500, NULL,
  'underground', 'historical', NULL,
  NULL,
  'Célebre por sus cristales de cuarzo biterminados (incoloros o levemente violáceos) de hasta 5 cm.',
  ARRAY['Hierro', 'Manganeso', 'Goethita', 'Pirolusita', 'Cuarzo biterminado'],
  NULL, NULL,
  '{"code": "llb-10", "precision": "aproximada", "location_note": "Alto Mediano / Collado La Mina (~1 km al O de El Llano del Beal)", "source": "la-union-catalog"}'::jsonb,
  TRUE
),
(
  'la-union-llb-11', NULL,
  'Mina Argentina',
  ARRAY['Argentina'],
  'Sierra Minera de Cartagena-La Unión',
  'Monte de El Llano del Beal y El Beal',
  'Cartagena', 'Región de Murcia', 'España', 'ES', 'Europe',
  37.621000, -0.838000, NULL,
  'underground', 'historical', NULL,
  NULL,
  'Parte del entramado de pozos decimonónicos que impulsaron el núcleo obrero de El Llano del Beal.',
  ARRAY['Galena', 'Esfalerita', 'Hierro'],
  NULL, NULL,
  '{"code": "llb-11", "precision": "aproximada", "location_note": "Junto a la pinada / monte de El Llano del Beal", "source": "la-union-catalog"}'::jsonb,
  TRUE
),
(
  'la-union-llb-12', NULL,
  'Mina Alfonsa',
  ARRAY['Alfonsa'],
  'Sierra Minera de Cartagena-La Unión',
  'Monte de El Llano del Beal y El Beal',
  'Cartagena', 'Región de Murcia', 'España', 'ES', 'Europe',
  37.623500, -0.839000, NULL,
  'underground', 'historical', NULL,
  NULL,
  'Explotación histórica integrada en el perímetro urbano-minero de El Llano del Beal.',
  ARRAY['Galena', 'Esfalerita', 'Hierro'],
  NULL, NULL,
  '{"code": "llb-12", "precision": "aproximada", "location_note": "Paraje Llano del Beal, 93", "source": "la-union-catalog"}'::jsonb,
  TRUE
),
(
  'la-union-llb-13', NULL,
  'Mina Pagana',
  ARRAY['Pagana'],
  'Sierra Minera de Cartagena-La Unión',
  'Monte de El Llano del Beal y El Beal',
  'Cartagena', 'Región de Murcia', 'España', 'ES', 'Europe',
  37.616500, -0.832000, NULL,
  'underground', 'historical', NULL,
  NULL,
  'Explotación clásica muy conocida en mineralogía local por sus ejemplares de cerusita y calcita.',
  ARRAY['Galena', 'Esfalerita', 'Calcita', 'Cerusita', 'Aragonito'],
  NULL, NULL,
  '{"code": "llb-13", "precision": "aproximada", "location_note": "Monte de El Llano del Beal", "source": "la-union-catalog"}'::jsonb,
  TRUE
),
(
  'la-union-llb-14', NULL,
  'Mina Ponce',
  ARRAY['Ponce'],
  'Sierra Minera de Cartagena-La Unión',
  'Monte de El Llano del Beal y El Beal',
  'Cartagena', 'Región de Murcia', 'España', 'ES', 'Europe',
  37.617500, -0.829000, NULL,
  'underground', 'historical', NULL,
  NULL,
  'Explotación filoniana clásica situada en el entorno del Cabezo de Ponce.',
  ARRAY['Esfalerita', 'Galena', 'Calcita'],
  NULL, NULL,
  '{"code": "llb-14", "precision": "aproximada", "location_note": "Entorno del Cabezo de Ponce, El Llano del Beal", "source": "la-union-catalog"}'::jsonb,
  TRUE
),
(
  'la-union-lun-01', NULL,
  'Mina Agrupa Vicenta',
  ARRAY['Agrupa Vicenta'],
  'Sierra Minera de Cartagena-La Unión',
  'La Unión, Camino del 33 y Grandes Cortas',
  'La Unión', 'Región de Murcia', 'España', 'ES', 'Europe',
  37.611670, -0.868060, NULL,
  'underground', 'museum', NULL,
  NULL,
  'Una de las mayores minas subterráneas visitables de Europa (80 m de profundidad, lago ácido) y escenario del Festival Internacional del Cante de las Minas.',
  ARRAY['Pirita', 'Galena', 'Melanterita', 'Epsomita'],
  NULL, 'https://www.parqueminerodelaunion.es/',
  '{"code": "lun-01", "precision": "exacta", "location_note": "Carretera del 33, s/n, La Unión", "source": "la-union-catalog"}'::jsonb,
  TRUE
),
(
  'la-union-lun-02', NULL,
  'Mina Pablo y Virginia',
  ARRAY['Pablo y Virginia'],
  'Sierra Minera de Cartagena-La Unión',
  'La Unión, Camino del 33 y Grandes Cortas',
  'La Unión', 'Región de Murcia', 'España', 'ES', 'Europe',
  37.611130, -0.868090, NULL,
  'underground', 'historical', NULL,
  NULL,
  'Explotación hermana de Agrupa Vicenta que conserva tolva, forja y dependencias mineras de los siglos XIX–XX.',
  ARRAY['Pirita', 'Sulfuros metálicos'],
  NULL, NULL,
  '{"code": "lun-02", "precision": "exacta", "location_note": "Camino del 33, plano superior a Agrupa Vicenta", "source": "la-union-catalog"}'::jsonb,
  TRUE
),
(
  'la-union-lun-03', NULL,
  'Mina Remunerada (Lavadero)',
  ARRAY['Lavadero', 'Mina Remunerada', 'Remunerada'],
  'Sierra Minera de Cartagena-La Unión',
  'La Unión, Camino del 33 y Grandes Cortas',
  'La Unión', 'Región de Murcia', 'España', 'ES', 'Europe',
  37.612170, -0.869700, NULL,
  'slag_heap', 'historical', NULL,
  NULL,
  'Una de las explotaciones específicas de estaño más conocidas de la sierra, con lavadero propio en el valle.',
  ARRAY['Casiterita'],
  NULL, NULL,
  '{"code": "lun-03", "precision": "exacta", "location_note": "Contigua a Agrupa Vicenta, Parque Minero de La Unión", "source": "la-union-catalog"}'::jsonb,
  TRUE
),
(
  'la-union-lun-04', NULL,
  'Corta Brunita',
  ARRAY['Brunita'],
  'Sierra Minera de Cartagena-La Unión',
  'La Unión, Camino del 33 y Grandes Cortas',
  'La Unión', 'Región de Murcia', 'España', 'ES', 'Europe',
  37.605280, -0.887780, NULL,
  'open_pit', 'abandoned', NULL,
  NULL,
  'Gran cráter a cielo abierto de Peñarroya famoso por su laguna ácida y sus raros fosfatos y silicatos secundarios.',
  ARRAY['Plomo', 'Zinc', 'Pirita', 'Vivianita', 'Cronstedtita', 'Ludlamita', 'Siderita', 'Melanterita'],
  NULL, NULL,
  '{"code": "lun-04", "precision": "exacta", "location_note": "Al sur de La Unión, entorno del Lavadero Santa Teresa-Brunita", "source": "la-union-catalog"}'::jsonb,
  TRUE
),
(
  'la-union-lun-05', NULL,
  'Corta Emilia',
  ARRAY['Emilia'],
  'Sierra Minera de Cartagena-La Unión',
  'La Unión, Camino del 33 y Grandes Cortas',
  'La Unión', 'Región de Murcia', 'España', 'ES', 'Europe',
  37.613890, -0.850830, NULL,
  'open_pit', 'abandoned', NULL,
  NULL,
  'Una de las mayores cortas a cielo abierto de la segunda mitad del siglo XX.',
  ARRAY['Plomo', 'Zinc', 'Hierro', 'Cerusita'],
  NULL, NULL,
  '{"code": "lun-05", "precision": "exacta", "location_note": "Bloque central de la sierra, La Unión", "source": "la-union-catalog"}'::jsonb,
  TRUE
),
(
  'la-union-lun-06', NULL,
  'Corta San Valentín',
  ARRAY['San Valentín'],
  'Sierra Minera de Cartagena-La Unión',
  'La Unión, Camino del 33 y Grandes Cortas',
  'La Unión', 'Región de Murcia', 'España', 'ES', 'Europe',
  37.608890, -0.856940, NULL,
  'open_pit', 'abandoned', NULL,
  NULL,
  'Gran corta a cielo abierto muy valorada en coleccionismo por sus carbonatos secundarios.',
  ARRAY['Plomo', 'Zinc', 'Hierro', 'Azurita', 'Calcita', 'Cerusita', 'Hidrozincita'],
  NULL, NULL,
  '{"code": "lun-06", "precision": "exacta", "location_note": "Sector Sancti Spiritu, entre La Unión y Portmán", "source": "la-union-catalog"}'::jsonb,
  TRUE
),
(
  'la-union-lun-07', NULL,
  'Mina la Belleza',
  ARRAY['la Belleza'],
  'Sierra Minera de Cartagena-La Unión',
  'La Unión, Camino del 33 y Grandes Cortas',
  'La Unión', 'Región de Murcia', 'España', 'ES', 'Europe',
  37.618980, -0.876910, NULL,
  'underground', 'historical', NULL,
  NULL,
  'Representa la convivencia histórica directa entre los pozos mineros y el trazado urbano de La Unión.',
  ARRAY['Plomo', 'Hierro'],
  NULL, NULL,
  '{"code": "lun-07", "precision": "exacta", "location_note": "Entorno de la Plaza Dr. Vicente, La Unión", "source": "la-union-catalog"}'::jsonb,
  TRUE
),
(
  'la-union-lun-08', NULL,
  'Corta Tomasa',
  ARRAY['Tomasa'],
  'Sierra Minera de Cartagena-La Unión',
  'La Unión, Camino del 33 y Grandes Cortas',
  'La Unión', 'Región de Murcia', 'España', 'ES', 'Europe',
  37.606500, -0.851500, NULL,
  'open_pit', 'abandoned', NULL,
  NULL,
  'Parte del gran frente de minería a cielo abierto junto a Emilia y San Valentín.',
  ARRAY['Plomo', 'Zinc', 'Hierro'],
  NULL, NULL,
  '{"code": "lun-08", "precision": "aproximada", "location_note": "Sector V Sancti Spiritu, ~0,88 km al sur de Corta Emilia", "source": "la-union-catalog"}'::jsonb,
  TRUE
),
(
  'la-union-crj-01', NULL,
  'Cabezo Rajao (conjunto)',
  ARRAY['Cabezo Rajao'],
  'Sierra Minera de Cartagena-La Unión',
  'Cabezo Rajao y Periferia',
  'La Unión', 'Región de Murcia', 'España', 'ES', 'Europe',
  37.616650, -0.899430, NULL,
  'outcrop', 'historical', NULL,
  NULL,
  'Declarado BIC; núcleo de la minería romana republicana de Carthago Nova con su icónica gran raja y decenas de castilletes decimonónicos.',
  ARRAY['Galena argentífera', 'Plata', 'Esfalerita', 'Pirita'],
  NULL, NULL,
  '{"code": "crj-01", "precision": "exacta", "location_note": "Entre La Unión y Alumbres", "source": "la-union-catalog"}'::jsonb,
  TRUE
),
(
  'la-union-crj-02', NULL,
  'Mina Montserrat (y Lavadero)',
  ARRAY['Mina Montserrat', 'Montserrat'],
  'Sierra Minera de Cartagena-La Unión',
  'Cabezo Rajao y Periferia',
  'La Unión', 'Región de Murcia', 'España', 'ES', 'Europe',
  37.617100, -0.900430, NULL,
  'slag_heap', 'historical', NULL,
  NULL,
  'Uno de los conjuntos extractivos y de lavado más reconocibles del entorno del Cabezo Rajao.',
  ARRAY['Galena argentífera', 'Esfalerita'],
  NULL, NULL,
  '{"code": "crj-02", "precision": "exacta", "location_note": "Perímetro del Cabezo Rajao", "source": "la-union-catalog"}'::jsonb,
  TRUE
),
(
  'la-union-crj-03', NULL,
  'Mina Trinidad',
  ARRAY['Trinidad'],
  'Sierra Minera de Cartagena-La Unión',
  'Cabezo Rajao y Periferia',
  'La Unión', 'Región de Murcia', 'España', 'ES', 'Europe',
  37.622510, -0.894600, NULL,
  'underground', 'historical', NULL,
  NULL,
  'Denunciada en 1881 y operada por Peñarroya; pozo de 310 m con castillete metálico y chimenea de ladrillo.',
  ARRAY['Plomo', 'Zinc'],
  NULL, NULL,
  '{"code": "crj-03", "precision": "exacta", "location_note": "Lugar Mina Trinidad, 1, El Garbanzal (La Unión)", "source": "la-union-catalog"}'::jsonb,
  TRUE
),
(
  'la-union-crj-04', NULL,
  'Mina María Jesús',
  ARRAY['María Jesús'],
  'Sierra Minera de Cartagena-La Unión',
  'Cabezo Rajao y Periferia',
  'La Unión', 'Región de Murcia', 'España', 'ES', 'Europe',
  37.619300, -0.900800, NULL,
  'underground', 'historical', NULL,
  NULL,
  'Famosa por su castillete de madera, casa de máquinas y sala de calderas catalogados en el BIC Sierra Minera.',
  ARRAY['Plomo', 'Plata', 'Zinc'],
  NULL, NULL,
  '{"code": "crj-04", "precision": "exacta", "location_note": "Flanco de Alumbres del Cabezo Rajao (convertida desde UTM ETRS89 30N: 685326, 4165651)", "source": "la-union-catalog"}'::jsonb,
  TRUE
),
(
  'la-union-crj-05', NULL,
  'Mina Lo Veremos',
  ARRAY['Lo Veremos'],
  'Sierra Minera de Cartagena-La Unión',
  'Cabezo Rajao y Periferia',
  'La Unión', 'Región de Murcia', 'España', 'ES', 'Europe',
  37.618240, -0.886950, NULL,
  'underground', 'historical', NULL,
  NULL,
  'Destaca en el inventario BIC por conservar oficinas, tolva y vivienda minera.',
  ARRAY['Plomo', 'Zinc'],
  NULL, NULL,
  '{"code": "crj-05", "precision": "exacta", "location_note": "Sector Lo Tacón, 560 m al NO del apeadero de La Unión Vieja", "source": "la-union-catalog"}'::jsonb,
  TRUE
),
(
  'la-union-ptm-01', NULL,
  'Mina Sancti Spíritu',
  ARRAY['Sancti Spíritu'],
  'Sierra Minera de Cartagena-La Unión',
  'Portmán y Cumbres del Sancti Spíritus',
  'La Unión', 'Región de Murcia', 'España', 'ES', 'Europe',
  37.610560, -0.861110, NULL,
  'underground', 'historical', NULL,
  NULL,
  'Situada en la cota más alta de la sierra, junto a importantes vestigios de minería romana y panorámicas de la cuenca.',
  ARRAY['Plomo', 'Plata', 'Zinc', 'Hierro'],
  NULL, NULL,
  '{"code": "ptm-01", "precision": "exacta", "location_note": "Cerro del Sancti Spíritus, entre La Unión y Portmán", "source": "la-union-catalog"}'::jsonb,
  TRUE
),
(
  'la-union-ptm-02', NULL,
  'Lavadero Roberto',
  ARRAY['Roberto'],
  'Sierra Minera de Cartagena-La Unión',
  'Portmán y Cumbres del Sancti Spíritus',
  'La Unión', 'Región de Murcia', 'España', 'ES', 'Europe',
  37.589340, -0.848640, NULL,
  'slag_heap', 'historical', NULL,
  NULL,
  'Gigantesca planta de flotación de Peñarroya (1957–1990) que empleó a la comarca y causó el aterramiento de la bahía de Portmán.',
  ARRAY['Plomo', 'Zinc', 'Pirita'],
  NULL, NULL,
  '{"code": "ptm-02", "precision": "exacta", "location_note": "Barriada de Transportes, 1D, Portmán", "source": "la-union-catalog"}'::jsonb,
  TRUE
),
(
  'la-union-ptm-03', NULL,
  'Mina Gloria',
  ARRAY['Gloria'],
  'Sierra Minera de Cartagena-La Unión',
  'Portmán y Cumbres del Sancti Spíritus',
  'La Unión', 'Región de Murcia', 'España', 'ES', 'Europe',
  37.597780, -0.876390, NULL,
  'underground', 'historical', NULL,
  NULL,
  'Muy reputada por su historia extractiva en Portmán y por la presencia de especies raras en coleccionismo como la cronstedtita.',
  ARRAY['Plomo', 'Zinc', 'Plata', 'Estaño', 'Cuarzo', 'Clinochlora', 'Chamosita', 'Hemimorfita', 'Cronstedtita'],
  NULL, NULL,
  '{"code": "ptm-03", "precision": "exacta", "location_note": "Vertiente de Portmán", "source": "la-union-catalog"}'::jsonb,
  TRUE
),
(
  'la-union-ptm-04', NULL,
  'Mina Inocente',
  ARRAY['Inocente'],
  'Sierra Minera de Cartagena-La Unión',
  'Portmán y Cumbres del Sancti Spíritus',
  'La Unión', 'Región de Murcia', 'España', 'ES', 'Europe',
  37.592990, -0.881060, NULL,
  'underground', 'historical', NULL,
  NULL,
  'Referente histórico de la minería en la vertiente costera de El Gorguel.',
  ARRAY['Plomo', 'Zinc', 'Hierro'],
  NULL, NULL,
  '{"code": "ptm-04", "precision": "exacta", "location_note": "Rambla del Avenque / El Gorguel", "source": "la-union-catalog"}'::jsonb,
  TRUE
),
(
  'la-union-ptm-05', NULL,
  'Mina San José',
  ARRAY['San José'],
  'Sierra Minera de Cartagena-La Unión',
  'Portmán y Cumbres del Sancti Spíritus',
  'La Unión', 'Región de Murcia', 'España', 'ES', 'Europe',
  37.598500, -0.873000, NULL,
  'underground', 'historical', NULL,
  NULL,
  'Enviaba mineral en ferrocarril al Lavadero Roberto y forma binomio mineralógico con Mina Gloria.',
  ARRAY['Plomo', 'Zinc', 'Hierro', 'Cuarzo', 'Goethita'],
  NULL, NULL,
  '{"code": "ptm-05", "precision": "aproximada", "location_note": "Sector Lomo del Villar, entorno de Mina Gloria (Portmán)", "source": "la-union-catalog"}'::jsonb,
  TRUE
),
(
  'la-union-ptm-06', NULL,
  'Mina Dificultad',
  ARRAY['Dificultad'],
  'Sierra Minera de Cartagena-La Unión',
  'Portmán y Cumbres del Sancti Spíritus',
  'La Unión', 'Región de Murcia', 'España', 'ES', 'Europe',
  37.596000, -0.865000, NULL,
  'underground', 'historical', NULL,
  NULL,
  'Conocida en la bibliografía mineralógica de Portmán por sus formaciones de epsomita.',
  ARRAY['Sulfuros metálicos', 'Epsomita'],
  NULL, NULL,
  '{"code": "ptm-06", "precision": "aproximada", "location_note": "Vertiente de Portmán", "source": "la-union-catalog"}'::jsonb,
  TRUE
)
ON CONFLICT (slug) DO UPDATE SET
  name = EXCLUDED.name,
  alt_names = EXCLUDED.alt_names,
  district = EXCLUDED.district,
  sector = EXCLUDED.sector,
  municipality = EXCLUDED.municipality,
  region = EXCLUDED.region,
  country = EXCLUDED.country,
  country_code = EXCLUDED.country_code,
  continent = EXCLUDED.continent,
  latitude = EXCLUDED.latitude,
  longitude = EXCLUDED.longitude,
  mine_type = EXCLUDED.mine_type,
  status = EXCLUDED.status,
  description = EXCLUDED.description,
  main_minerals = EXCLUDED.main_minerals,
  external_url = EXCLUDED.external_url,
  metadata = EXCLUDED.metadata,
  is_featured_zone = EXCLUDED.is_featured_zone,
  updated_at = NOW();
