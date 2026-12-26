-- ============================================================
-- GRAND TOURNOI U13 — Scores en direct
-- ============================================================
-- À coller dans Supabase > SQL Editor. Nouvelles tables uniquement (rien d'existant n'est modifié), réexécutable.
-- Lecture : tout le monde (page publique /tournoi-u13/live).
-- Saisie des buts : page /tournoi-u13/saisie avec le CODE BÉNÉVOLE (pas besoin de compte),
--                   ou un compte de la liste « Accès staff ».
-- Configuration (équipes, poules, horaires, logos, code) : admin seulement.

CREATE TABLE IF NOT EXISTS live_meta (
  id INT PRIMARY KEY CHECK (id = 1),
  version BIGINT NOT NULL DEFAULT 1,        -- change à chaque modification : la page publique ne recharge que si besoin
  logos_version BIGINT NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO live_meta (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- Code des bénévoles (un code tiré au hasard à l'installation ; l'admin peut le changer)
CREATE TABLE IF NOT EXISTS live_acces (
  id INT PRIMARY KEY CHECK (id = 1),
  code TEXT NOT NULL CHECK (code ~ '^[A-Z0-9]{6,20}$'),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO live_acces (id, code) VALUES (1, lpad(floor(random() * 1000000)::int::text, 6, '0')) ON CONFLICT (id) DO NOTHING;

-- Codes faux : au-delà de 20 en 10 minutes depuis une adresse, elle est bloquée 10 minutes ;
-- au-delà de 300 en 10 minutes en tout (attaque), la saisie par code est suspendue (les comptes staff marchent toujours).
CREATE TABLE IF NOT EXISTS live_essais (
  id BIGSERIAL PRIMARY KEY,
  ip TEXT NOT NULL,
  at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS live_essais_ip ON live_essais (ip, at);

CREATE TABLE IF NOT EXISTS live_equipes (
  id TEXT PRIMARY KEY CHECK (id ~ '^[a-z0-9_-]{1,40}$'),
  nom TEXT NOT NULL CHECK (length(nom) BETWEEN 1 AND 60),
  poule TEXT CHECK (poule ~ '^[A-H]$'),
  logo TEXT,
  ordre INT NOT NULL DEFAULT 0
);
-- logo : image du site (/tournoi-u13/logos/...) ou image envoyée par l'admin (data:image/...)
ALTER TABLE live_equipes DROP CONSTRAINT IF EXISTS live_equipes_logo_check;
ALTER TABLE live_equipes ADD CONSTRAINT live_equipes_logo_check CHECK (logo IS NULL
  OR logo ~ '^/tournoi-u13/logos/[a-z0-9_-]{1,40}\.(webp|png|jpg)$' OR (logo LIKE 'data:image/%' AND length(logo) <= 60000));

CREATE TABLE IF NOT EXISTS live_matchs (
  id TEXT PRIMARY KEY CHECK (id ~ '^[A-Za-z0-9_-]{1,40}$'),
  phase TEXT NOT NULL CHECK (phase IN ('poule', 'quart', 'demi', 'troisieme', 'finale')),
  poule TEXT CHECK (poule IS NULL OR poule ~ '^[A-H]$'),
  heure TEXT CHECK (heure IS NULL OR length(heure) <= 10),
  terrain TEXT CHECK (terrain IS NULL OR length(terrain) <= 30),
  -- id d'une équipe, ou pour la phase finale : « 1A » (1er de la poule A), « V:QF1 » (vainqueur), « P:SF1 » (perdant)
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
ALTER TABLE live_acces ENABLE ROW LEVEL SECURITY;
ALTER TABLE live_essais ENABLE ROW LEVEL SECURITY;
ALTER TABLE live_equipes ENABLE ROW LEVEL SECURITY;
ALTER TABLE live_matchs ENABLE ROW LEVEL SECURITY;
ALTER TABLE live_buts ENABLE ROW LEVEL SECURITY;
ALTER TABLE live_journal ENABLE ROW LEVEL SECURITY;

-- ---------- Outils internes ----------
CREATE OR REPLACE FUNCTION _live_maj(p_action TEXT, p_detail JSONB, p_par TEXT, p_logos BOOLEAN DEFAULT false) RETURNS VOID
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE live_meta SET version = version + 1, logos_version = logos_version + (CASE WHEN p_logos THEN 1 ELSE 0 END), updated_at = now() WHERE id = 1;
  INSERT INTO live_journal (par, action, detail) VALUES (p_par, p_action, p_detail);
$$;

CREATE OR REPLACE FUNCTION _live_ip() RETURNS TEXT
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE h JSON;
BEGIN
  BEGIN h := nullif(current_setting('request.headers', true), '')::json; EXCEPTION WHEN OTHERS THEN h := NULL; END;
  RETURN coalesce(nullif(h ->> 'cf-connecting-ip', ''), nullif(h ->> 'x-real-ip', ''),
                  nullif(btrim(split_part(coalesce(h ->> 'x-forwarded-for', ''), ',', 1)), ''), 'inconnue');
END $$;

CREATE OR REPLACE FUNCTION _live_bloque() RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT (SELECT count(*) FROM live_essais WHERE ip = _live_ip() AND at > now() - interval '10 minutes') >= 20
      OR (SELECT count(*) FROM live_essais WHERE at > now() - interval '10 minutes') >= 300
$$;

-- Qui saisit ? Compte staff → son email ; bon code → « Prénom (code) » ; sinon NULL.
CREATE OR REPLACE FUNCTION _live_qui(p_code TEXT, p_nom TEXT) RETURNS TEXT
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_nom TEXT := left(btrim(regexp_replace(coalesce(p_nom, ''), '\s+', ' ', 'g')), 30);
BEGIN
  IF est_staff() THEN RETURN lower(coalesce(auth.jwt() ->> 'email', 'staff')); END IF;
  IF p_code IS NULL OR btrim(p_code) = '' THEN RETURN NULL; END IF;
  IF _live_bloque() THEN RETURN NULL; END IF;
  IF upper(btrim(p_code)) = (SELECT code FROM live_acces WHERE id = 1) THEN
    RETURN coalesce(nullif(v_nom, ''), 'Bénévole') || ' (code)';
  END IF;
  RETURN NULL;
END $$;

-- Refus : on note l'essai (pas d'erreur levée, sinon la note serait annulée) et on dit pourquoi
CREATE OR REPLACE FUNCTION _live_refus(p_code TEXT) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_ip TEXT := _live_ip();
BEGIN
  IF _live_bloque() THEN RETURN jsonb_build_object('erreur', 'BLOQUE'); END IF;
  IF p_code IS NOT NULL AND btrim(p_code) <> '' THEN
    INSERT INTO live_essais (ip) VALUES (v_ip);
    DELETE FROM live_essais WHERE at < now() - interval '1 day';
  END IF;
  RETURN jsonb_build_object('erreur', CASE WHEN _live_bloque() THEN 'BLOQUE' ELSE 'CODE' END);
END $$;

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
                                        'minute', minute, 'csc', csc) ORDER BY created_at, id) FROM live_buts), '[]'::jsonb),
    'logos', CASE WHEN p_logos THEN coalesce((SELECT jsonb_object_agg(id, logo) FROM live_equipes WHERE logo IS NOT NULL), '{}'::jsonb) END
  );
END $$;

-- ---------- Saisie (code bénévole ou compte staff) ----------
-- Toutes renvoient {"erreur": "CODE"} (code faux / changé) ou {"erreur": "BLOQUE"} (trop d'essais) au lieu d'agir.
CREATE OR REPLACE FUNCTION live_connexion(p_code TEXT) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF _live_qui(p_code, NULL) IS NULL THEN RETURN _live_refus(p_code); END IF;
  RETURN jsonb_build_object('ok', true);
END $$;

DROP FUNCTION IF EXISTS live_but(TEXT, TEXT, TEXT, INT, BOOLEAN);
CREATE OR REPLACE FUNCTION live_but(p_match TEXT, p_cote TEXT, p_joueur TEXT, p_minute INT DEFAULT NULL, p_csc BOOLEAN DEFAULT false,
                                    p_code TEXT DEFAULT NULL, p_nom TEXT DEFAULT NULL) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m live_matchs; v_id UUID; v_qui TEXT; v_j TEXT := btrim(regexp_replace(coalesce(p_joueur, ''), '\s+', ' ', 'g'));
BEGIN
  v_qui := _live_qui(p_code, p_nom);
  IF v_qui IS NULL THEN RETURN _live_refus(p_code); END IF;
  SELECT * INTO m FROM live_matchs WHERE id = p_match FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'INTROUVABLE'; END IF;
  IF p_cote IS NULL OR p_cote NOT IN ('dom', 'ext') THEN RAISE EXCEPTION 'CHAMP'; END IF;
  IF v_j = '' OR length(v_j) > 60 THEN RAISE EXCEPTION 'CHAMP:joueur'; END IF;
  IF p_minute IS NOT NULL AND (p_minute < 0 OR p_minute > 200) THEN RAISE EXCEPTION 'CHAMP:minute'; END IF;
  INSERT INTO live_buts (match_id, cote, joueur, minute, csc, par)
  VALUES (m.id, p_cote, v_j, p_minute, coalesce(p_csc, false), v_qui)
  RETURNING id INTO v_id;
  -- Premier but d'un match « à venir » : il est forcément commencé
  UPDATE live_matchs SET statut = CASE WHEN statut = 'avenir' THEN 'encours' ELSE statut END, updated_at = now() WHERE id = m.id;
  PERFORM _live_maj('but', jsonb_build_object('match', m.id, 'cote', p_cote, 'joueur', v_j, 'csc', coalesce(p_csc, false), 'id', v_id), v_qui);
  RETURN jsonb_build_object('id', v_id);
END $$;

DROP FUNCTION IF EXISTS live_but_supprimer(UUID);
CREATE OR REPLACE FUNCTION live_but_supprimer(p_but UUID, p_code TEXT DEFAULT NULL, p_nom TEXT DEFAULT NULL) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b live_buts; v_qui TEXT;
BEGIN
  v_qui := _live_qui(p_code, p_nom);
  IF v_qui IS NULL THEN RETURN _live_refus(p_code); END IF;
  DELETE FROM live_buts WHERE id = p_but RETURNING * INTO b;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', true); END IF;   -- déjà supprimé (double clic, deux téléphones)
  PERFORM _live_maj('but_supprime', jsonb_build_object('match', b.match_id, 'cote', b.cote, 'joueur', b.joueur), v_qui);
  RETURN jsonb_build_object('ok', true);
END $$;

-- p : {statut} et/ou {tab_dom, tab_ext} (null pour effacer les tirs au but)
DROP FUNCTION IF EXISTS live_match(TEXT, JSONB);
CREATE OR REPLACE FUNCTION live_match(p_match TEXT, p JSONB, p_code TEXT DEFAULT NULL, p_nom TEXT DEFAULT NULL) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m live_matchs; v_qui TEXT;
BEGIN
  v_qui := _live_qui(p_code, p_nom);
  IF v_qui IS NULL THEN RETURN _live_refus(p_code); END IF;
  SELECT * INTO m FROM live_matchs WHERE id = p_match FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'INTROUVABLE'; END IF;
  IF p IS NULL OR jsonb_typeof(p) <> 'object' THEN RAISE EXCEPTION 'CHAMP'; END IF;
  IF p ? 'statut' THEN
    IF coalesce(p ->> 'statut', '') NOT IN ('avenir', 'encours', 'mitemps', 'termine') THEN RAISE EXCEPTION 'CHAMP:statut'; END IF;
    m.statut := p ->> 'statut';
  END IF;
  IF p ? 'tab_dom' OR p ? 'tab_ext' THEN
    IF m.phase = 'poule' THEN RAISE EXCEPTION 'STATUT'; END IF;
    m.tab_dom := (p ->> 'tab_dom')::int;
    m.tab_ext := (p ->> 'tab_ext')::int;
    IF (m.tab_dom IS NULL) <> (m.tab_ext IS NULL) THEN RAISE EXCEPTION 'CHAMP:tab'; END IF;
  END IF;
  UPDATE live_matchs SET statut = m.statut, tab_dom = m.tab_dom, tab_ext = m.tab_ext, updated_at = now() WHERE id = m.id;
  PERFORM _live_maj('match', jsonb_build_object('match', m.id) || p, v_qui);
  RETURN jsonb_build_object('ok', true);
END $$;

-- Historique : qui a saisi quoi
DROP FUNCTION IF EXISTS live_historique(INT);
CREATE OR REPLACE FUNCTION live_historique(p_limite INT DEFAULT 200, p_code TEXT DEFAULT NULL) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF _live_qui(p_code, NULL) IS NULL THEN RETURN _live_refus(p_code); END IF;
  RETURN jsonb_build_object('lignes', coalesce((SELECT jsonb_agg(to_jsonb(j) ORDER BY j.id DESC)
    FROM (SELECT * FROM live_journal ORDER BY id DESC LIMIT least(greatest(coalesce(p_limite, 200), 1), 1000)) j), '[]'::jsonb));
END $$;

-- ---------- Admin ----------
CREATE OR REPLACE FUNCTION live_code() RETURNS TEXT
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT est_admin() THEN RAISE EXCEPTION 'INTERDIT'; END IF;
  RETURN (SELECT code FROM live_acces WHERE id = 1);
END $$;

-- Changer le code : tous les bénévoles devront entrer le nouveau
CREATE OR REPLACE FUNCTION live_code_definir(p_code TEXT) RETURNS TEXT
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v TEXT := upper(btrim(coalesce(p_code, '')));
BEGIN
  IF NOT est_admin() THEN RAISE EXCEPTION 'INTERDIT'; END IF;
  IF v !~ '^[A-Z0-9]{6,20}$' THEN RAISE EXCEPTION 'CODE_INVALIDE'; END IF;
  UPDATE live_acces SET code = v, updated_at = now() WHERE id = 1;
  DELETE FROM live_essais WHERE true;
  INSERT INTO live_journal (par, action, detail) VALUES (lower(coalesce(auth.jwt() ->> 'email', '')), 'code', NULL);
  RETURN v;
END $$;

-- p = {equipes: [{id, nom, poule, logo?, ordre}], matchs: [{id, phase, poule, heure, terrain, dom, ext, ordre}], effacer_scores?: bool}
-- Remplace la liste : les équipes / matchs absents sont supprimés, les autres mis à jour (les buts déjà saisis sont gardés).
-- « logo » : absent = inchangé, null = supprimé, sinon nouveau logo.
DROP FUNCTION IF EXISTS live_config(JSONB);
CREATE OR REPLACE FUNCTION live_config(p JSONB) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE e JSONB; m JSONB; i INT := 0; v_logos BOOLEAN := false; v_ids TEXT[]; v_mids TEXT[];
BEGIN
  IF NOT est_admin() THEN RAISE EXCEPTION 'INTERDIT'; END IF;
  IF jsonb_typeof(p -> 'equipes') IS DISTINCT FROM 'array' OR jsonb_typeof(p -> 'matchs') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'CHAMP:config'; END IF;
  IF jsonb_array_length(p -> 'equipes') > 64 OR jsonb_array_length(p -> 'matchs') > 300 THEN RAISE EXCEPTION 'CHAMP:trop'; END IF;
  PERFORM 1 FROM live_meta WHERE id = 1 FOR UPDATE;

  v_ids := ARRAY(SELECT x ->> 'id' FROM jsonb_array_elements(p -> 'equipes') x);
  v_mids := ARRAY(SELECT x ->> 'id' FROM jsonb_array_elements(p -> 'matchs') x);
  IF (SELECT count(DISTINCT x) FROM unnest(v_ids) x) <> cardinality(v_ids) THEN RAISE EXCEPTION 'DOUBLON:equipe'; END IF;
  IF (SELECT count(DISTINCT x) FROM unnest(v_mids) x) <> cardinality(v_mids) THEN RAISE EXCEPTION 'DOUBLON:match'; END IF;

  IF coalesce((p ->> 'effacer_scores')::boolean, false) THEN
    -- « WHERE true » : Supabase refuse un DELETE / UPDATE sans WHERE venant du site (safeupdate)
    DELETE FROM live_buts WHERE true;
    UPDATE live_matchs SET statut = 'avenir', tab_dom = NULL, tab_ext = NULL WHERE true;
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
                                                 'effacer_scores', coalesce((p ->> 'effacer_scores')::boolean, false)),
                    lower(coalesce(auth.jwt() ->> 'email', '')), v_logos);
  RETURN jsonb_build_object('equipes', cardinality(v_ids), 'matchs', cardinality(v_mids));
END $$;

-- ---------- Droits ----------
DROP FUNCTION IF EXISTS _live_maj(TEXT, JSONB, BOOLEAN);
REVOKE EXECUTE ON FUNCTION _live_maj(TEXT, JSONB, TEXT, BOOLEAN), _live_ip(), _live_bloque(), _live_qui(TEXT, TEXT), _live_refus(TEXT) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION live_config(JSONB), live_code(), live_code_definir(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION live_config(JSONB), live_code(), live_code_definir(TEXT) TO authenticated;
REVOKE EXECUTE ON FUNCTION live_etat(BIGINT, BOOLEAN), live_connexion(TEXT), live_but(TEXT, TEXT, TEXT, INT, BOOLEAN, TEXT, TEXT),
                           live_but_supprimer(UUID, TEXT, TEXT), live_match(TEXT, JSONB, TEXT, TEXT), live_historique(INT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION live_etat(BIGINT, BOOLEAN), live_connexion(TEXT), live_but(TEXT, TEXT, TEXT, INT, BOOLEAN, TEXT, TEXT),
                          live_but_supprimer(UUID, TEXT, TEXT), live_match(TEXT, JSONB, TEXT, TEXT), live_historique(INT, TEXT) TO anon, authenticated;

-- Pour vérifier : le code des bénévoles (à donner aux personnes qui saisissent les scores)
SELECT code AS code_benevoles FROM live_acces WHERE id = 1;
