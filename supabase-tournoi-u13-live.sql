-- ============================================================
-- GRAND TOURNOI U13 — Scores en direct
-- ============================================================
-- À coller dans Supabase > SQL Editor. Nouvelles tables uniquement (rien d'existant n'est modifié), réexécutable.
-- Lecture : tout le monde (page publique /tournoi-u13/live), par la fonction live_etat.
-- Saisie des buts / statuts : comptes de la liste « Accès staff » (admin et staff).
-- Configuration (équipes, poules, horaires, logos) : admin seulement.

CREATE TABLE IF NOT EXISTS live_meta (
  id INT PRIMARY KEY CHECK (id = 1),
  version BIGINT NOT NULL DEFAULT 1,        -- change à chaque modification : la page publique ne recharge que si besoin
  logos_version BIGINT NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO live_meta (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS live_equipes (
  id TEXT PRIMARY KEY CHECK (id ~ '^[a-z0-9_-]{1,40}$'),
  nom TEXT NOT NULL CHECK (length(nom) BETWEEN 1 AND 60),
  poule TEXT CHECK (poule ~ '^[A-H]$'),
  logo TEXT CHECK (logo IS NULL OR (logo LIKE 'data:image/%' AND length(logo) <= 60000)),
  ordre INT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS live_matchs (
  id TEXT PRIMARY KEY CHECK (id ~ '^[A-Za-z0-9_-]{1,40}$'),
  phase TEXT NOT NULL CHECK (phase IN ('poule', 'quart', 'demi', 'troisieme', 'finale')),
  poule TEXT CHECK (poule IS NULL OR poule ~ '^[A-H]$'),
  heure TEXT CHECK (heure IS NULL OR length(heure) <= 10),
  terrain TEXT CHECK (terrain IS NULL OR length(terrain) <= 30),
  -- id d'une équipe, ou pour la phase finale : « 1A » (1er de la poule A), « V:QF1 » (vainqueur), « P:DF1 » (perdant)
  dom TEXT NOT NULL CHECK (length(dom) BETWEEN 1 AND 40),
  ext TEXT NOT NULL CHECK (length(ext) BETWEEN 1 AND 40),
  statut TEXT NOT NULL DEFAULT 'avenir' CHECK (statut IN ('avenir', 'encours', 'mitemps', 'termine')),
  tab_dom INT CHECK (tab_dom BETWEEN 0 AND 99),   -- tirs au but (phase finale)
  tab_ext INT CHECK (tab_ext BETWEEN 0 AND 99),
  ordre INT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS live_buts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id TEXT NOT NULL REFERENCES live_matchs(id) ON DELETE CASCADE ON UPDATE CASCADE,
  cote TEXT NOT NULL CHECK (cote IN ('dom', 'ext')),   -- l'équipe à qui le but est compté
  joueur TEXT NOT NULL CHECK (length(joueur) BETWEEN 1 AND 60),
  minute INT CHECK (minute BETWEEN 0 AND 200),
  csc BOOLEAN NOT NULL DEFAULT false,                  -- contre son camp : compte pour l'équipe, pas au classement des buteurs
  par TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS live_buts_match ON live_buts (match_id);

CREATE TABLE IF NOT EXISTS live_journal (
  id BIGSERIAL PRIMARY KEY,
  at TIMESTAMPTZ NOT NULL DEFAULT now(),
  par TEXT,
  action TEXT NOT NULL,
  detail JSONB
);

-- Personne ne lit ni n'écrit directement : tout passe par les fonctions ci-dessous.
ALTER TABLE live_meta ENABLE ROW LEVEL SECURITY;
ALTER TABLE live_equipes ENABLE ROW LEVEL SECURITY;
ALTER TABLE live_matchs ENABLE ROW LEVEL SECURITY;
ALTER TABLE live_buts ENABLE ROW LEVEL SECURITY;
ALTER TABLE live_journal ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION _live_maj(p_action TEXT, p_detail JSONB, p_logos BOOLEAN DEFAULT false) RETURNS VOID
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE live_meta SET version = version + 1, logos_version = logos_version + (CASE WHEN p_logos THEN 1 ELSE 0 END), updated_at = now() WHERE id = 1;
  INSERT INTO live_journal (par, action, detail) VALUES (lower(coalesce(auth.jwt() ->> 'email', '')), p_action, p_detail);
$$;

-- ---------- Lecture publique ----------
-- p_version : la version déjà affichée (rien n'est renvoyé si rien n'a changé). p_logos : renvoyer aussi les logos.
CREATE OR REPLACE FUNCTION live_etat(p_version BIGINT DEFAULT NULL, p_logos BOOLEAN DEFAULT false) RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE mt live_meta;
BEGIN
  SELECT * INTO mt FROM live_meta WHERE id = 1;
  IF p_version IS NOT NULL AND p_version = mt.version AND NOT p_logos THEN
    RETURN jsonb_build_object('version', mt.version, 'logos_version', mt.logos_version, 'inchange', true);
  END IF;
  RETURN jsonb_build_object(
    'version', mt.version, 'logos_version', mt.logos_version, 'maj', mt.updated_at,
    'equipes', coalesce((SELECT jsonb_agg(jsonb_build_object('id', id, 'nom', nom, 'poule', poule, 'ordre', ordre, 'logo', logo IS NOT NULL)
                                          ORDER BY poule NULLS LAST, ordre, nom) FROM live_equipes), '[]'::jsonb),
    'matchs', coalesce((SELECT jsonb_agg(jsonb_build_object('id', id, 'phase', phase, 'poule', poule, 'heure', heure, 'terrain', terrain,
                                          'dom', dom, 'ext', ext, 'statut', statut, 'tab_dom', tab_dom, 'tab_ext', tab_ext, 'ordre', ordre)
                                          ORDER BY ordre, heure, id) FROM live_matchs), '[]'::jsonb),
    'buts', coalesce((SELECT jsonb_agg(jsonb_build_object('id', id, 'match_id', match_id, 'cote', cote, 'joueur', joueur,
                                        'minute', minute, 'csc', csc) ORDER BY created_at) FROM live_buts), '[]'::jsonb),
    'logos', CASE WHEN p_logos THEN coalesce((SELECT jsonb_object_agg(id, logo) FROM live_equipes WHERE logo IS NOT NULL), '{}'::jsonb) END
  );
END $$;

-- ---------- Saisie (staff et admin) ----------
CREATE OR REPLACE FUNCTION live_but(p_match TEXT, p_cote TEXT, p_joueur TEXT, p_minute INT DEFAULT NULL, p_csc BOOLEAN DEFAULT false) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m live_matchs; v_id UUID; v_j TEXT := btrim(regexp_replace(coalesce(p_joueur, ''), '\s+', ' ', 'g'));
BEGIN
  IF NOT est_staff() THEN RAISE EXCEPTION 'INTERDIT'; END IF;
  SELECT * INTO m FROM live_matchs WHERE id = p_match FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'INTROUVABLE'; END IF;
  IF p_cote NOT IN ('dom', 'ext') THEN RAISE EXCEPTION 'CHAMP'; END IF;
  IF v_j = '' OR length(v_j) > 60 THEN RAISE EXCEPTION 'CHAMP:joueur'; END IF;
  IF p_minute IS NOT NULL AND (p_minute < 0 OR p_minute > 200) THEN RAISE EXCEPTION 'CHAMP:minute'; END IF;
  INSERT INTO live_buts (match_id, cote, joueur, minute, csc, par)
  VALUES (m.id, p_cote, v_j, p_minute, coalesce(p_csc, false), lower(coalesce(auth.jwt() ->> 'email', '')))
  RETURNING id INTO v_id;
  -- Premier but d'un match « à venir » : il est forcément commencé
  UPDATE live_matchs SET statut = CASE WHEN statut = 'avenir' THEN 'encours' ELSE statut END, updated_at = now() WHERE id = m.id;
  PERFORM _live_maj('but', jsonb_build_object('match', m.id, 'cote', p_cote, 'joueur', v_j, 'csc', coalesce(p_csc, false), 'id', v_id));
  RETURN v_id;
END $$;

CREATE OR REPLACE FUNCTION live_but_supprimer(p_but UUID) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b live_buts;
BEGIN
  IF NOT est_staff() THEN RAISE EXCEPTION 'INTERDIT'; END IF;
  DELETE FROM live_buts WHERE id = p_but RETURNING * INTO b;
  IF NOT FOUND THEN RETURN; END IF;   -- déjà supprimé (double clic, deux téléphones)
  PERFORM _live_maj('but_supprime', jsonb_build_object('match', b.match_id, 'cote', b.cote, 'joueur', b.joueur));
END $$;

-- p : {statut} et/ou {tab_dom, tab_ext} (null pour effacer les tirs au but)
CREATE OR REPLACE FUNCTION live_match(p_match TEXT, p JSONB) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m live_matchs;
BEGIN
  IF NOT est_staff() THEN RAISE EXCEPTION 'INTERDIT'; END IF;
  SELECT * INTO m FROM live_matchs WHERE id = p_match FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'INTROUVABLE'; END IF;
  IF p ? 'statut' THEN
    IF p ->> 'statut' NOT IN ('avenir', 'encours', 'mitemps', 'termine') THEN RAISE EXCEPTION 'CHAMP:statut'; END IF;
    m.statut := p ->> 'statut';
  END IF;
  IF p ? 'tab_dom' OR p ? 'tab_ext' THEN
    IF m.phase = 'poule' THEN RAISE EXCEPTION 'STATUT'; END IF;
    m.tab_dom := (p ->> 'tab_dom')::int;
    m.tab_ext := (p ->> 'tab_ext')::int;
    IF (m.tab_dom IS NULL) <> (m.tab_ext IS NULL) THEN RAISE EXCEPTION 'CHAMP:tab'; END IF;
  END IF;
  UPDATE live_matchs SET statut = m.statut, tab_dom = m.tab_dom, tab_ext = m.tab_ext, updated_at = now() WHERE id = m.id;
  PERFORM _live_maj('match', jsonb_build_object('match', m.id) || p);
END $$;

-- ---------- Configuration (admin) ----------
-- p = {equipes: [{id, nom, poule, logo?, ordre}], matchs: [{id, phase, poule, heure, terrain, dom, ext, ordre}], effacer_scores?: bool}
-- Remplace la liste : les équipes / matchs absents sont supprimés, les autres mis à jour (les buts déjà saisis sont gardés).
-- « logo » : absent = inchangé, null = supprimé, « data:image/... » = nouveau logo.
CREATE OR REPLACE FUNCTION live_config(p JSONB) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE e JSONB; m JSONB; i INT := 0; v_logos BOOLEAN := false; v_ids TEXT[]; v_mids TEXT[];
BEGIN
  IF NOT est_admin() THEN RAISE EXCEPTION 'INTERDIT'; END IF;
  IF jsonb_typeof(p -> 'equipes') <> 'array' OR jsonb_typeof(p -> 'matchs') <> 'array' THEN RAISE EXCEPTION 'CHAMP:config'; END IF;
  IF jsonb_array_length(p -> 'equipes') > 64 OR jsonb_array_length(p -> 'matchs') > 300 THEN RAISE EXCEPTION 'CHAMP:trop'; END IF;
  PERFORM 1 FROM live_meta WHERE id = 1 FOR UPDATE;

  v_ids := ARRAY(SELECT x ->> 'id' FROM jsonb_array_elements(p -> 'equipes') x);
  v_mids := ARRAY(SELECT x ->> 'id' FROM jsonb_array_elements(p -> 'matchs') x);
  IF (SELECT count(DISTINCT x) FROM unnest(v_ids) x) <> cardinality(v_ids) THEN RAISE EXCEPTION 'DOUBLON:equipe'; END IF;
  IF (SELECT count(DISTINCT x) FROM unnest(v_mids) x) <> cardinality(v_mids) THEN RAISE EXCEPTION 'DOUBLON:match'; END IF;

  IF coalesce((p ->> 'effacer_scores')::boolean, false) THEN
    DELETE FROM live_buts;
    UPDATE live_matchs SET statut = 'avenir', tab_dom = NULL, tab_ext = NULL;
  END IF;

  DELETE FROM live_matchs WHERE id <> ALL (v_mids);
  IF EXISTS (SELECT 1 FROM live_equipes WHERE id <> ALL (v_ids) AND logo IS NOT NULL) THEN v_logos := true; END IF;
  DELETE FROM live_equipes WHERE id <> ALL (v_ids);

  FOR e IN SELECT * FROM jsonb_array_elements(p -> 'equipes') LOOP
    i := i + 1;
    INSERT INTO live_equipes (id, nom, poule, logo, ordre)
    VALUES (e ->> 'id', btrim(e ->> 'nom'), nullif(upper(btrim(coalesce(e ->> 'poule', ''))), ''),
            CASE WHEN e ? 'logo' THEN e ->> 'logo' END, coalesce((e ->> 'ordre')::int, i))
    ON CONFLICT (id) DO UPDATE SET nom = EXCLUDED.nom, poule = EXCLUDED.poule, ordre = EXCLUDED.ordre,
           logo = CASE WHEN e ? 'logo' THEN EXCLUDED.logo ELSE live_equipes.logo END;
    IF e ? 'logo' THEN v_logos := true; END IF;
  END LOOP;

  i := 0;
  FOR m IN SELECT * FROM jsonb_array_elements(p -> 'matchs') LOOP
    i := i + 1;
    INSERT INTO live_matchs (id, phase, poule, heure, terrain, dom, ext, ordre)
    VALUES (m ->> 'id', m ->> 'phase', nullif(upper(btrim(coalesce(m ->> 'poule', ''))), ''), nullif(btrim(coalesce(m ->> 'heure', '')), ''),
            nullif(btrim(coalesce(m ->> 'terrain', '')), ''), m ->> 'dom', m ->> 'ext', coalesce((m ->> 'ordre')::int, i))
    ON CONFLICT (id) DO UPDATE SET phase = EXCLUDED.phase, poule = EXCLUDED.poule, heure = EXCLUDED.heure, terrain = EXCLUDED.terrain,
           dom = EXCLUDED.dom, ext = EXCLUDED.ext, ordre = EXCLUDED.ordre, updated_at = now();
  END LOOP;

  PERFORM _live_maj('config', jsonb_build_object('equipes', cardinality(v_ids), 'matchs', cardinality(v_mids),
                                                 'effacer_scores', coalesce((p ->> 'effacer_scores')::boolean, false)), v_logos);
  RETURN jsonb_build_object('equipes', cardinality(v_ids), 'matchs', cardinality(v_mids));
END $$;

-- Historique (staff) : qui a saisi quoi
CREATE OR REPLACE FUNCTION live_historique(p_limite INT DEFAULT 200) RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT est_staff() THEN RAISE EXCEPTION 'INTERDIT'; END IF;
  RETURN coalesce((SELECT jsonb_agg(to_jsonb(j) ORDER BY j.id DESC) FROM (SELECT * FROM live_journal ORDER BY id DESC LIMIT least(coalesce(p_limite, 200), 1000)) j), '[]'::jsonb);
END $$;

REVOKE EXECUTE ON FUNCTION _live_maj(TEXT, JSONB, BOOLEAN) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION live_but(TEXT, TEXT, TEXT, INT, BOOLEAN), live_but_supprimer(UUID), live_match(TEXT, JSONB),
                           live_config(JSONB), live_historique(INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION live_but(TEXT, TEXT, TEXT, INT, BOOLEAN), live_but_supprimer(UUID), live_match(TEXT, JSONB),
                          live_config(JSONB), live_historique(INT) TO authenticated;
REVOKE EXECUTE ON FUNCTION live_etat(BIGINT, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION live_etat(BIGINT, BOOLEAN) TO anon, authenticated;

-- Pour vérifier : live_etat ouvert à tous (visiteur = true), le reste réservé aux comptes connectés (visiteur = false)
SELECT p.proname AS fonction, has_function_privilege('anon', p.oid, 'EXECUTE') AS visiteur
FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname LIKE 'live\_%' ORDER BY 1;
