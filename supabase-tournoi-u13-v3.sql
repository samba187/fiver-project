-- ============================================================
-- GRAND TOURNOI U13 — v3 : l'admin a la main sur les dossiers, même validés
-- ============================================================
-- À coller dans Supabase > SQL Editor. Sans danger pour le site actuel, réexécutable.
--   1. Ajouter un joueur directement (dossier confirmé compris, inscriptions closes comprises)
--   2. Retirer un joueur / l'adjoint même d'une équipe confirmée
--   3. Modifier aussi la carte d'identité (recto) d'un joueur

-- ---------- 1. Ajouter un joueur (admin) ----------
-- p = {nom, prenom, date_naissance, photo?, cni_recto?}. Photo et carte facultatives : elles peuvent être prises sur place.
CREATE OR REPLACE FUNCTION tournoi_admin_ajouter_joueur(p_team UUID, p JSONB) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  s tournoi_settings; t tournoi_teams;
  v_nom TEXT; v_prenom TEXT; v_d DATE; v_photo TEXT; v_recto TEXT;
  v_nb INT; v_ordre INT; v_id UUID;
BEGIN
  IF NOT _tournoi_admin() THEN RAISE EXCEPTION 'INTERDIT'; END IF;
  SELECT * INTO s FROM tournoi_settings WHERE id = 1;
  SELECT * INTO t FROM tournoi_teams WHERE id = p_team FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'INTROUVABLE'; END IF;
  IF t.statut = 'refuse' THEN RAISE EXCEPTION 'STATUT'; END IF;
  v_nom := _tournoi_txt(p ->> 'nom', 'ajout:nom');
  v_prenom := _tournoi_txt(p ->> 'prenom', 'ajout:prenom');
  v_d := _tournoi_date(p ->> 'date_naissance');
  IF v_d IS NULL THEN RAISE EXCEPTION 'DATE:ajout'; END IF;
  IF extract(year FROM v_d) < s.annee_min OR extract(year FROM v_d) > s.annee_max THEN RAISE EXCEPTION 'ANNEE:ajout'; END IF;
  v_photo := _tournoi_piece(p ->> 'photo', false, 'ajout:photo', false);
  v_recto := _tournoi_piece(p ->> 'cni_recto', true, 'ajout:recto', false);
  SELECT count(*), coalesce(max(ordre), 0) INTO v_nb, v_ordre FROM tournoi_members WHERE team_id = t.id AND role = 'joueur';
  IF v_nb >= s.joueurs_max THEN RAISE EXCEPTION 'NB_JOUEURS'; END IF;
  IF EXISTS (SELECT 1 FROM tournoi_members WHERE team_id = t.id AND role = 'joueur'
              AND _tournoi_norm(nom) = _tournoi_norm(v_nom) AND _tournoi_norm(prenom) = _tournoi_norm(v_prenom)
              AND date_naissance = v_d) THEN
    RAISE EXCEPTION 'JOUEUR_DOUBLE:ajout';
  END IF;
  INSERT INTO tournoi_members (team_id, role, ordre, nom, prenom, date_naissance, photo, cni_recto)
  VALUES (t.id, 'joueur', v_ordre + 1, v_nom, v_prenom, v_d, v_photo, v_recto)
  RETURNING id INTO v_id;
  UPDATE tournoi_teams SET version = version + 1, updated_at = now(),
         journal = journal || _tournoi_journal('joueur_ajoute_admin', jsonb_build_object('nom', v_prenom || ' ' || v_nom))
   WHERE id = t.id;
  RETURN v_id;
END $$;

-- ---------- 2. Retirer : aussi pour une équipe confirmée ----------
CREATE OR REPLACE FUNCTION tournoi_admin_retirer(p_membre UUID) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m tournoi_members; t tournoi_teams;
BEGIN
  IF NOT _tournoi_admin() THEN RAISE EXCEPTION 'INTERDIT'; END IF;
  SELECT * INTO m FROM tournoi_members WHERE id = p_membre;
  IF NOT FOUND THEN RAISE EXCEPTION 'MEMBRE_INTROUVABLE'; END IF;
  IF m.role = 'responsable' THEN RAISE EXCEPTION 'RESPONSABLE'; END IF;
  SELECT * INTO t FROM tournoi_teams WHERE id = m.team_id FOR UPDATE;
  DELETE FROM tournoi_members WHERE id = m.id;
  -- Les corrections demandées pour cette personne n'ont plus lieu d'être (sinon le coach serait bloqué)
  UPDATE tournoi_teams SET corrections = coalesce((SELECT jsonb_agg(x) FROM jsonb_array_elements(corrections) x
                                                    WHERE x ->> 'membre_id' IS DISTINCT FROM m.id::text), '[]'::jsonb)
   WHERE id = t.id;
  UPDATE tournoi_teams SET statut = CASE WHEN _tournoi_confirmees() >= (SELECT places FROM tournoi_settings WHERE id = 1) THEN 'attente' ELSE 'recu' END
   WHERE id = t.id AND statut = 'a_corriger' AND corrections = '[]'::jsonb;
  UPDATE tournoi_teams SET version = version + 1, updated_at = now(),
         journal = journal || _tournoi_journal('membre_retire', jsonb_build_object('nom', m.prenom || ' ' || m.nom))
   WHERE id = t.id;
END $$;

-- ---------- 3. Modifier : nom, prénom, date, photo et carte (recto) ----------
CREATE OR REPLACE FUNCTION tournoi_admin_membre(p_membre UUID, p JSONB) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m tournoi_members;
BEGIN
  IF NOT _tournoi_admin() THEN RAISE EXCEPTION 'INTERDIT'; END IF;
  SELECT * INTO m FROM tournoi_members WHERE id = p_membre FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'MEMBRE_INTROUVABLE'; END IF;
  IF p ? 'nom' THEN m.nom := _tournoi_txt(p ->> 'nom', 'nom'); END IF;
  IF p ? 'prenom' THEN m.prenom := _tournoi_txt(p ->> 'prenom', 'prenom'); END IF;
  IF p ? 'date_naissance' AND m.role = 'joueur' THEN
    m.date_naissance := _tournoi_date(p ->> 'date_naissance');
    IF m.date_naissance IS NULL THEN RAISE EXCEPTION 'DATE:admin'; END IF;
  END IF;
  IF p ? 'photo' THEN m.photo := _tournoi_piece(p ->> 'photo', false, 'admin:photo'); END IF;
  IF p ? 'cni_recto' AND m.role = 'joueur' THEN m.cni_recto := _tournoi_piece(p ->> 'cni_recto', true, 'admin:recto'); END IF;
  UPDATE tournoi_members SET nom = m.nom, prenom = m.prenom, date_naissance = m.date_naissance, photo = m.photo, cni_recto = m.cni_recto
   WHERE id = m.id;
  UPDATE tournoi_teams SET version = version + 1, updated_at = now(),
         journal = journal || _tournoi_journal('membre_modifie', jsonb_build_object('membre', m.id))
   WHERE id = m.team_id;
END $$;

REVOKE EXECUTE ON FUNCTION tournoi_admin_ajouter_joueur(UUID, JSONB), tournoi_admin_retirer(UUID), tournoi_admin_membre(UUID, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION tournoi_admin_ajouter_joueur(UUID, JSONB), tournoi_admin_retirer(UUID), tournoi_admin_membre(UUID, JSONB) TO authenticated;

-- Pour vérifier : 3 lignes, « connecte » = true, « visiteur » = false
SELECT p.proname AS fonction, has_function_privilege('authenticated', p.oid, 'EXECUTE') AS connecte, has_function_privilege('anon', p.oid, 'EXECUTE') AS visiteur
FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN ('tournoi_admin_ajouter_joueur', 'tournoi_admin_retirer', 'tournoi_admin_membre');
