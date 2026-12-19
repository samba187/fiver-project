-- ============================================================
-- GRAND TOURNOI U13 — mise à jour v2 (réunion des coachs)
-- ============================================================
-- À coller dans Supabase > SQL Editor AVANT de mettre le nouveau code en prod.
-- Sans danger pour le site actuel (les dossiers déjà déposés ne changent pas). Réexécutable.
--   1. Carte d'identité : seul le recto est demandé (le verso devient facultatif)
--   2. Jusqu'à 10 joueurs par équipe
--   3. Badges de l'organisation (gérants, arbitres, staff…) imprimés avec les licences

-- ---------- 1. Verso facultatif ----------
CREATE OR REPLACE FUNCTION _tournoi_valider_joueur(j JSONB, p_ctx TEXT, s tournoi_settings) RETURNS DATE
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE d DATE;
BEGIN
  PERFORM _tournoi_txt(j ->> 'nom', p_ctx || ':nom');
  PERFORM _tournoi_txt(j ->> 'prenom', p_ctx || ':prenom');
  d := _tournoi_date(j ->> 'date_naissance');
  IF d IS NULL THEN RAISE EXCEPTION 'DATE:%', p_ctx; END IF;
  IF extract(year FROM d) < s.annee_min OR extract(year FROM d) > s.annee_max THEN RAISE EXCEPTION 'ANNEE:%', p_ctx; END IF;
  PERFORM _tournoi_piece(j ->> 'photo', false, p_ctx || ':photo');
  PERFORM _tournoi_piece(j ->> 'cni_recto', true, p_ctx || ':recto');
  PERFORM _tournoi_piece(j ->> 'cni_verso', true, p_ctx || ':verso', false);
  RETURN d;
END $$;
REVOKE EXECUTE ON FUNCTION _tournoi_valider_joueur(JSONB, TEXT, tournoi_settings) FROM PUBLIC, anon, authenticated;

-- ---------- 2. 10 joueurs ----------
ALTER TABLE tournoi_settings ALTER COLUMN joueurs_max SET DEFAULT 10;
UPDATE tournoi_settings SET joueurs_max = 10, updated_at = now() WHERE id = 1 AND joueurs_max < 10;
-- Années de naissance élargies : 2011 à 2016 (avant 2013-2014)
UPDATE tournoi_settings SET annee_min = 2011, annee_max = 2016, updated_at = now() WHERE id = 1;

-- ---------- 3. Badges de l'organisation ----------
CREATE TABLE IF NOT EXISTS tournoi_badges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nom TEXT NOT NULL,
  prenom TEXT NOT NULL DEFAULT '',
  fonction TEXT NOT NULL,                  -- Gérant, Organisation, Arbitre, Staff, Médical, Presse…
  photo TEXT,                              -- portrait facultatif (stockage privé tournoi_pieces)
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE tournoi_badges ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "staff_lecture" ON tournoi_badges;
CREATE POLICY "staff_lecture" ON tournoi_badges FOR SELECT TO authenticated USING (_tournoi_staff());

-- Ajouter / modifier un badge (admin). p = {id?, nom, prenom, fonction, photo?}. Renvoie l'id.
CREATE OR REPLACE FUNCTION tournoi_admin_badge(p JSONB) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_id UUID := nullif(p ->> 'id', '')::uuid;
  v_nom TEXT; v_prenom TEXT; v_fonction TEXT; v_photo TEXT;
  v_ancienne TEXT;
BEGIN
  IF NOT _tournoi_admin() THEN RAISE EXCEPTION 'INTERDIT'; END IF;
  v_nom := _tournoi_txt(p ->> 'nom', 'badge:nom');
  v_prenom := btrim(regexp_replace(coalesce(p ->> 'prenom', ''), '\s+', ' ', 'g'));
  IF length(v_prenom) > 60 THEN RAISE EXCEPTION 'CHAMP:badge:prenom'; END IF;
  v_fonction := btrim(regexp_replace(coalesce(p ->> 'fonction', ''), '\s+', ' ', 'g'));
  IF v_fonction = '' OR length(v_fonction) > 30 THEN RAISE EXCEPTION 'CHAMP:badge:fonction'; END IF;
  IF v_id IS NOT NULL THEN
    SELECT photo INTO v_ancienne FROM tournoi_badges WHERE id = v_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'INTROUVABLE'; END IF;
  END IF;
  -- Photo : on garde l'ancienne si on n'en envoie pas une nouvelle ; '' = retirer la photo
  IF NOT p ? 'photo' THEN v_photo := v_ancienne;
  ELSIF coalesce(p ->> 'photo', '') = '' THEN v_photo := NULL;
  ELSIF p ->> 'photo' = v_ancienne THEN v_photo := v_ancienne;
  ELSE
    v_photo := _tournoi_piece(p ->> 'photo', false, 'badge:photo');
    IF EXISTS (SELECT 1 FROM tournoi_badges WHERE photo = v_photo) THEN RAISE EXCEPTION 'PIECE_DEJA_UTILISEE:badge'; END IF;
  END IF;
  IF v_id IS NULL THEN
    IF (SELECT count(*) FROM tournoi_badges) >= 200 THEN RAISE EXCEPTION 'TROP_DE_BADGES'; END IF;
    INSERT INTO tournoi_badges (nom, prenom, fonction, photo) VALUES (v_nom, v_prenom, v_fonction, v_photo) RETURNING id INTO v_id;
  ELSE
    UPDATE tournoi_badges SET nom = v_nom, prenom = v_prenom, fonction = v_fonction, photo = v_photo WHERE id = v_id;
  END IF;
  RETURN v_id;
END $$;

CREATE OR REPLACE FUNCTION tournoi_admin_badge_retirer(p_id UUID) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT _tournoi_admin() THEN RAISE EXCEPTION 'INTERDIT'; END IF;
  DELETE FROM tournoi_badges WHERE id = p_id;
END $$;

-- Après le tournoi : l'effacement des pièces retire aussi les photos des badges
CREATE OR REPLACE FUNCTION tournoi_admin_pieces_effacees() RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT _tournoi_admin() THEN RAISE EXCEPTION 'INTERDIT'; END IF;
  UPDATE tournoi_members SET photo = NULL, cni_recto = NULL, cni_verso = NULL WHERE photo IS NOT NULL OR cni_recto IS NOT NULL OR cni_verso IS NOT NULL;
  UPDATE tournoi_teams SET logo = NULL, paiement_capture = NULL WHERE logo IS NOT NULL OR paiement_capture IS NOT NULL;
  UPDATE tournoi_badges SET photo = NULL WHERE photo IS NOT NULL;
  UPDATE tournoi_settings SET pieces_supprimees_le = now() WHERE id = 1;
END $$;

REVOKE EXECUTE ON FUNCTION tournoi_admin_badge(JSONB), tournoi_admin_badge_retirer(UUID), tournoi_admin_pieces_effacees() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION tournoi_admin_badge(JSONB), tournoi_admin_badge_retirer(UUID), tournoi_admin_pieces_effacees() TO authenticated;

-- Pour vérifier
SELECT joueurs_min, joueurs_max, annee_min, annee_max, (SELECT count(*) FROM tournoi_badges) AS badges FROM tournoi_settings WHERE id = 1;
