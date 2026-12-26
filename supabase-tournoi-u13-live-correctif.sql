-- ============================================================
-- GRAND TOURNOI U13 — Scores en direct : CORRECTIF « DELETE requires a WHERE clause »
-- ============================================================
-- Supabase refuse un DELETE / UPDATE sans WHERE venant du site : « Remettre les scores à zéro » et
-- « Changer le code » échouaient. Ce SQL corrige les 2 fonctions et remet les scores à zéro tout de suite
-- (buts effacés, matchs « à venir » ; équipes, logos, planning, liens et code gardés). Réexécutable.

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

-- Remise à zéro des scores maintenant
DELETE FROM live_buts WHERE true;
UPDATE live_matchs SET statut = 'avenir', tab_dom = NULL, tab_ext = NULL, updated_at = now() WHERE true;
UPDATE live_meta SET version = version + 1, updated_at = now() WHERE id = 1;
INSERT INTO live_journal (par, action, detail) VALUES ('sql', 'config', '{"equipes": 20, "matchs": 48, "effacer_scores": true}');

-- Pour vérifier : 0 but, 0 match commencé, 48 matchs, 12 liens
SELECT (SELECT count(*) FROM live_buts) AS buts, (SELECT count(*) FROM live_matchs WHERE statut <> 'avenir') AS matchs_commences,
       (SELECT count(*) FROM live_matchs) AS matchs, (SELECT count(*) FROM live_equipes WHERE inscription IS NOT NULL) AS liens;
