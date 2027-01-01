-- ============================================================
-- Migración: 031_security_hardening.sql
-- Ejecutar en: Supabase Dashboard > SQL Editor
-- Endurecimiento Zero Trust de RLS, RPC search_minerals,
-- validaciones de esquema, URLs y límites de longitud.
-- Es idempotente y usa NOT VALID en CHECK constraints sobre
-- tablas existentes para no fallar por datos legacy.
-- ============================================================

-- 1. Endurecer public.specimen_photos
-- Retira el permiso de escritura directa del cliente autenticado:
-- altas, rotaciones y borrados pasan exclusivamente por API routes
-- del servidor con service_role tras verificar propiedad y Drive ID.
ALTER TABLE public.specimen_photos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "photos_owner_all" ON public.specimen_photos;
DROP POLICY IF EXISTS "photos_owner_select" ON public.specimen_photos;
DROP POLICY IF EXISTS "photos_service_role_all" ON public.specimen_photos;

CREATE POLICY "photos_owner_select"
  ON public.specimen_photos FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "photos_service_role_all"
  ON public.specimen_photos FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

ALTER TABLE public.specimen_photos
  DROP CONSTRAINT IF EXISTS chk_specimen_photos_drive_file_id,
  DROP CONSTRAINT IF EXISTS chk_specimen_photos_drive_view_url,
  DROP CONSTRAINT IF EXISTS chk_specimen_photos_caption_len,
  DROP CONSTRAINT IF EXISTS chk_specimen_photos_filename_len;

ALTER TABLE public.specimen_photos
  ADD CONSTRAINT chk_specimen_photos_drive_file_id
    CHECK (drive_file_id ~ '^[A-Za-z0-9_-]{10,128}$') NOT VALID,
  ADD CONSTRAINT chk_specimen_photos_drive_view_url
    CHECK (drive_view_url ~ '^https://') NOT VALID,
  ADD CONSTRAINT chk_specimen_photos_caption_len
    CHECK (caption IS NULL OR char_length(caption) <= 500) NOT VALID,
  ADD CONSTRAINT chk_specimen_photos_filename_len
    CHECK (filename IS NULL OR char_length(filename) <= 255) NOT VALID;

-- 2. Endurecer función RPC public.search_minerals
-- - Fija search_path = public, extensions
-- - Acota page_size a [1, 100] y page_offset >= 0
-- - Trunca search_query y filter_streak a 100 chars y escapa %, _ y \
-- - Revoca ejecución a PUBLIC y anon (solo authenticated y service_role)
CREATE OR REPLACE FUNCTION public.search_minerals(
  search_query text DEFAULT NULL,
  filter_class text DEFAULT NULL,
  filter_system text DEFAULT NULL,
  hardness_min_v numeric DEFAULT NULL,
  hardness_max_v numeric DEFAULT NULL,
  page_size int DEFAULT 20,
  page_offset int DEFAULT 0,
  filter_type text DEFAULT '',
  filter_streak text DEFAULT ''
)
RETURNS TABLE (
  id uuid,
  mindat_id int,
  name text,
  name_es text,
  chemical_formula text,
  hardness_min numeric,
  hardness_max numeric,
  crystal_system text,
  mineral_class text,
  thumbnail_url text,
  streak text,
  parent_mindat_id int,
  is_rock boolean,
  total_count bigint
)
LANGUAGE plpgsql
SET search_path = public, extensions
AS $$
DECLARE
  q text;
  q_escaped text;
  q_unaccent_escaped text;
  t text;
  s text;
  s_escaped text;
  safe_limit int;
  safe_offset int;
BEGIN
  q := left(COALESCE(TRIM(search_query), ''), 100);
  q_escaped := regexp_replace(q, '([\\%_])', '\\\1', 'g');
  q_unaccent_escaped := regexp_replace(unaccent(q), '([\\%_])', '\\\1', 'g');
  t := left(COALESCE(TRIM(filter_type), ''), 20);
  s := left(COALESCE(TRIM(filter_streak), ''), 100);
  s_escaped := regexp_replace(s, '([\\%_])', '\\\1', 'g');

  safe_limit := LEAST(GREATEST(COALESCE(page_size, 20), 1), 100);
  safe_offset := GREATEST(COALESCE(page_offset, 0), 0);

  RETURN QUERY
  WITH matched AS (
    SELECT m.mindat_id, m.parent_mindat_id
    FROM public.minerals m
    LEFT JOIN public.minerals p ON m.parent_mindat_id = p.mindat_id
    WHERE
      (
        q = ''
        OR m.name ILIKE '%' || q_escaped || '%' ESCAPE '\'
        OR unaccent(m.name_es) ILIKE '%' || q_unaccent_escaped || '%' ESCAPE '\'
        OR m.chemical_formula ILIKE '%' || q_escaped || '%' ESCAPE '\'
        OR m.mineral_class ILIKE '%' || q_escaped || '%' ESCAPE '\'
        OR m.crystal_system ILIKE '%' || q_escaped || '%' ESCAPE '\'
      )
      AND (filter_class IS NULL OR m.mineral_class = filter_class)
      AND (filter_system IS NULL OR m.crystal_system = filter_system)
      AND (hardness_min_v IS NULL OR m.hardness_max >= hardness_min_v)
      AND (hardness_max_v IS NULL OR m.hardness_min <= hardness_max_v)
      AND (
        t = ''
        OR (t = 'rock' AND COALESCE(m.is_rock, p.is_rock, FALSE) = TRUE)
        OR (t = 'mineral' AND COALESCE(m.is_rock, p.is_rock, FALSE) = FALSE)
      )
      AND (
        s = ''
        OR COALESCE(m.streak, p.streak, '') ILIKE '%' || s_escaped || '%' ESCAPE '\'
      )
  ),
  representative_ids AS (
    SELECT DISTINCT COALESCE(m.parent_mindat_id, m.mindat_id) AS rep_mindat_id
    FROM matched m
  ),
  filtered AS (
    SELECT rep.*
    FROM public.minerals rep
    JOIN representative_ids r ON rep.mindat_id = r.rep_mindat_id
  )
  SELECT
    f.id, f.mindat_id, f.name, f.name_es, f.chemical_formula,
    f.hardness_min, f.hardness_max, f.crystal_system, f.mineral_class,
    f.thumbnail_url, f.streak, f.parent_mindat_id, f.is_rock,
    (SELECT count(*) FROM filtered) AS total_count
  FROM filtered f
  ORDER BY
    CASE WHEN f.thumbnail_url IS NOT NULL THEN 0 ELSE 1 END,
    COALESCE(f.name_es, f.name) ASC
  LIMIT safe_limit
  OFFSET safe_offset;
END;
$$;

REVOKE ALL ON FUNCTION public.search_minerals(text, text, text, numeric, numeric, int, int, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_minerals(text, text, text, numeric, numeric, int, int, text, text) TO authenticated, service_role;

-- 3. Endurecer public.mines
-- Reemplazar UNIQUE global de slug por índices únicos parciales (curadas vs por usuario)
ALTER TABLE public.mines
  DROP CONSTRAINT IF EXISTS mines_slug_key;

CREATE UNIQUE INDEX IF NOT EXISTS idx_mines_curated_slug
  ON public.mines (slug)
  WHERE user_id IS NULL AND slug IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_mines_user_slug
  ON public.mines (user_id, slug)
  WHERE user_id IS NOT NULL AND slug IS NOT NULL;

ALTER TABLE public.mines
  DROP CONSTRAINT IF EXISTS chk_mines_external_url,
  DROP CONSTRAINT IF EXISTS chk_mines_name_len,
  DROP CONSTRAINT IF EXISTS chk_mines_description_len,
  DROP CONSTRAINT IF EXISTS chk_mines_geology_len,
  DROP CONSTRAINT IF EXISTS chk_mines_access_notes_len;

ALTER TABLE public.mines
  ADD CONSTRAINT chk_mines_external_url
    CHECK (external_url IS NULL OR external_url ~ '^https?://') NOT VALID,
  ADD CONSTRAINT chk_mines_name_len
    CHECK (char_length(name) <= 200) NOT VALID,
  ADD CONSTRAINT chk_mines_description_len
    CHECK (description IS NULL OR char_length(description) <= 3000) NOT VALID,
  ADD CONSTRAINT chk_mines_geology_len
    CHECK (geology IS NULL OR char_length(geology) <= 2000) NOT VALID,
  ADD CONSTRAINT chk_mines_access_notes_len
    CHECK (access_notes IS NULL OR char_length(access_notes) <= 1000) NOT VALID;

-- 4. Límites de longitud en public.user_profiles y public.user_collection
ALTER TABLE public.user_profiles
  DROP CONSTRAINT IF EXISTS chk_profiles_display_name_len,
  DROP CONSTRAINT IF EXISTS chk_profiles_bio_len,
  DROP CONSTRAINT IF EXISTS chk_profiles_location_len;

ALTER TABLE public.user_profiles
  ADD CONSTRAINT chk_profiles_display_name_len
    CHECK (display_name IS NULL OR char_length(display_name) <= 120) NOT VALID,
  ADD CONSTRAINT chk_profiles_bio_len
    CHECK (bio IS NULL OR char_length(bio) <= 1000) NOT VALID,
  ADD CONSTRAINT chk_profiles_location_len
    CHECK (location IS NULL OR char_length(location) <= 200) NOT VALID;

ALTER TABLE public.user_collection
  DROP CONSTRAINT IF EXISTS chk_collection_specimen_label_len,
  DROP CONSTRAINT IF EXISTS chk_collection_origin_len,
  DROP CONSTRAINT IF EXISTS chk_collection_dimensions_len,
  DROP CONSTRAINT IF EXISTS chk_collection_notes_len;

ALTER TABLE public.user_collection
  ADD CONSTRAINT chk_collection_specimen_label_len
    CHECK (specimen_label IS NULL OR char_length(specimen_label) <= 200) NOT VALID,
  ADD CONSTRAINT chk_collection_origin_len
    CHECK (origin IS NULL OR char_length(origin) <= 300) NOT VALID,
  ADD CONSTRAINT chk_collection_dimensions_len
    CHECK (dimensions IS NULL OR char_length(dimensions) <= 100) NOT VALID,
  ADD CONSTRAINT chk_collection_notes_len
    CHECK (notes IS NULL OR char_length(notes) <= 4000) NOT VALID;

-- 5. Restringir lectura de public.minerals a usuarios autenticados
-- (todas las páginas de catálogo/detalle requieren sesión)
DROP POLICY IF EXISTS "minerals_public_select" ON public.minerals;

CREATE POLICY "minerals_public_select"
  ON public.minerals FOR SELECT
  TO authenticated
  USING (true);
