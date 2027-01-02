-- ============================================================
-- Migración: 034_enrich_la_union_and_missing_mindat_links.sql
-- Añade enlaces verificados de Mindat.org API v1 y metadatos
-- (mindat_loc_id, mindat_txt, mindat_scope) a las 41 minas sin
-- external_url (39 de Sierra Minera de La Unión + Peña del Águila
-- + Sierra de los Frailes). Mantiene intacta la web oficial de
-- Mina Agrupa Vicenta (la-union-lun-01).
-- Idempotente y preserva las claves existentes en metadata.
-- ============================================================

WITH updates (slug, external_url, mindat_loc_id, mindat_txt, mindat_scope) AS (VALUES
  ('la-union-csg-01', 'https://www.mindat.org/loc-65193.html', 65193, 'Victoria mine, Cabezo de San Ginés, El Estrecho de San Ginés, Cartagena, Murcia, Spain', 'mine'),
  ('la-union-csg-02', 'https://www.mindat.org/loc-65192.html', 65192, 'Precaución Mine, Cabezo de San Ginés, El Estrecho de San Ginés, Cartagena, Murcia, Spain', 'mine'),
  ('la-union-csg-03', 'https://www.mindat.org/loc-65200.html', 65200, 'Haití mine, Cabezo de San Ginés, San Ginés de la Jara, Cartagena, Murcia, Spain', 'mine'),
  ('la-union-csg-04', 'https://www.mindat.org/loc-65201.html', 65201, 'Tercera Esperanza Mine (Esperanza Mine), Cabezo de San Ginés, San Ginés de la Jara, Cartagena, Murcia, Spain', 'mine'),
  ('la-union-llb-03', 'https://www.mindat.org/loc-306899.html', 306899, 'El Lirio Mine, Llano del Beal, Cartagena, Murcia, Spain', 'mine'),
  ('la-union-llb-04', 'https://www.mindat.org/loc-65199.html', 65199, 'Sultana open pit (Sultana Mine), Cabezo de Ponce, Llano del Beal, Cartagena, Murcia, Spain', 'mine'),
  ('la-union-llb-05', 'https://www.mindat.org/loc-18783.html', 18783, 'Los Blancos Quarry, Llano del Beal, Cartagena, Murcia, Spain', 'mine'),
  ('la-union-llb-06', 'https://www.mindat.org/loc-11558.html', 11558, 'Catón Mine (Grupo Minero Los Pajaritos), Barranco Los Pajaritos-Cabezo de Don Juan, Llano del Beal, Cartagena, Murcia, Spain', 'mine'),
  ('la-union-llb-08', 'https://www.mindat.org/loc-65203.html', 65203, 'La Paz Nueva mine, Llano del Beal, Cartagena, Murcia, Spain', 'mine'),
  ('la-union-llb-09', 'https://www.mindat.org/loc-443082.html', 443082, 'Julio César mine, Llano del Beal, Cartagena, Murcia, Spain', 'mine'),
  ('la-union-llb-10', 'https://www.mindat.org/loc-226006.html', 226006, 'Rómulo Mine (Cueva de los Biterminados), Collado La Mina, Llano del Beal, Cartagena, Murcia, Spain', 'mine'),
  ('la-union-llb-13', 'https://www.mindat.org/loc-65202.html', 65202, 'Pagana Mine, Llano del Beal, Cartagena, Murcia, Spain', 'mine'),
  ('la-union-llb-14', 'https://www.mindat.org/loc-275907.html', 275907, 'Cabezo de Ponce, Llano del Beal, Cartagena, Murcia, Spain', 'zone'),
  ('la-union-lun-04', 'https://www.mindat.org/loc-65194.html', 65194, 'Brunita open pit (Brunita Quarry), La Unión, Murcia, Spain', 'mine'),
  ('la-union-lun-05', 'https://www.mindat.org/loc-65198.html', 65198, 'Emilia open pit, Llano del Beal, Cartagena, Murcia, Spain', 'mine'),
  ('la-union-lun-06', 'https://www.mindat.org/loc-11533.html', 11533, 'San Valentín Mine, La Unión, Murcia, Spain', 'mine'),
  ('la-union-lun-08', 'https://www.mindat.org/loc-65195.html', 65195, 'Tomasa Mine, La Fortuna, La Unión, Murcia, Spain', 'mine'),
  ('la-union-crj-01', 'https://www.mindat.org/loc-65219.html', 65219, 'Cabezo Rajado, La Unión, Murcia, Spain', 'mine'),
  ('la-union-crj-02', 'https://www.mindat.org/loc-65224.html', 65224, 'Montserrat mine, Cabezo Rajado, La Unión, Murcia, Spain', 'mine'),
  ('la-union-crj-04', 'https://www.mindat.org/loc-65225.html', 65225, 'Maria Jesus mine, Cabezo Rajado, La Unión, Murcia, Spain', 'mine'),
  ('la-union-crj-05', 'https://www.mindat.org/loc-65289.html', 65289, 'Lo Veremos Nuevo Mine, Lo Tacón Mines, La Unión, Murcia, Spain', 'mine'),
  ('la-union-ptm-01', 'https://www.mindat.org/loc-240220.html', 240220, 'Sancti Spiritu, La Unión, Murcia, Spain', 'mine'),
  ('la-union-ptm-02', 'https://www.mindat.org/loc-65197.html', 65197, 'Lavadero Roberto, Portman, La Unión, Murcia, Spain', 'mine'),
  ('la-union-ptm-03', 'https://www.mindat.org/loc-242065.html', 242065, 'Gloria Mine, Portman, La Unión, Murcia, Spain', 'mine'),
  ('la-union-ptm-05', 'https://www.mindat.org/loc-242066.html', 242066, 'San José, Portman, La Unión, Murcia, Spain', 'mine'),
  ('la-union-ptm-06', 'https://www.mindat.org/loc-312429.html', 312429, 'Dificultad Mine, Portman, La Unión, Murcia, Spain', 'mine'),
  ('la-union-crj-03', 'https://www.mindat.org/loc-65219.html', 65219, 'Cabezo Rajado, La Unión, Murcia, Spain', 'zone'),
  ('la-union-csg-05', 'https://www.mindat.org/loc-230155.html', 230155, 'Sierra Minera de Cartagena-La Unión, Murcia, Spain', 'zone'),
  ('la-union-csg-06', 'https://www.mindat.org/loc-230155.html', 230155, 'Sierra Minera de Cartagena-La Unión, Murcia, Spain', 'zone'),
  ('la-union-csg-07', 'https://www.mindat.org/loc-230155.html', 230155, 'Sierra Minera de Cartagena-La Unión, Murcia, Spain', 'zone'),
  ('la-union-llb-01', 'https://www.mindat.org/loc-230155.html', 230155, 'Sierra Minera de Cartagena-La Unión, Murcia, Spain', 'zone'),
  ('la-union-llb-02', 'https://www.mindat.org/loc-230155.html', 230155, 'Sierra Minera de Cartagena-La Unión, Murcia, Spain', 'zone'),
  ('la-union-llb-07', 'https://www.mindat.org/loc-230155.html', 230155, 'Sierra Minera de Cartagena-La Unión, Murcia, Spain', 'zone'),
  ('la-union-llb-11', 'https://www.mindat.org/loc-230155.html', 230155, 'Sierra Minera de Cartagena-La Unión, Murcia, Spain', 'zone'),
  ('la-union-llb-12', 'https://www.mindat.org/loc-230155.html', 230155, 'Sierra Minera de Cartagena-La Unión, Murcia, Spain', 'zone'),
  ('la-union-lun-02', 'https://www.mindat.org/loc-230155.html', 230155, 'Sierra Minera de Cartagena-La Unión, Murcia, Spain', 'zone'),
  ('la-union-lun-03', 'https://www.mindat.org/loc-230155.html', 230155, 'Sierra Minera de Cartagena-La Unión, Murcia, Spain', 'zone'),
  ('la-union-lun-07', 'https://www.mindat.org/loc-230155.html', 230155, 'Sierra Minera de Cartagena-La Unión, Murcia, Spain', 'zone'),
  ('la-union-ptm-04', 'https://www.mindat.org/loc-230155.html', 230155, 'Sierra Minera de Cartagena-La Unión, Murcia, Spain', 'zone'),
  ('la-union-pda-01', 'https://www.mindat.org/loc-230155.html', 230155, 'Sierra Minera de Cartagena-La Unión, Murcia, Spain', 'zone'),
  ('col-es-los-frailes-almeria', 'https://www.mindat.org/loc-105692.html', 105692, 'Cabo de Gata volcanic complex, Níjar, Almería, Andalusia, Spain', 'zone')
)
UPDATE public.mines m
SET
  external_url = u.external_url,
  metadata = COALESCE(m.metadata, '{}'::jsonb) || jsonb_build_object(
    'mindat_loc_id', u.mindat_loc_id,
    'mindat_txt', u.mindat_txt,
    'mindat_scope', u.mindat_scope
  ),
  updated_at = NOW()
FROM updates u
WHERE m.slug = u.slug
  AND m.user_id IS NULL;
