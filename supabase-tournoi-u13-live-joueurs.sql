-- ============================================================
-- GRAND TOURNOI U13 — Scores en direct : liste des joueurs pour choisir le buteur
-- ============================================================
-- À coller APRÈS les 2 SQL des scores en direct. Ajoute seulement une colonne et 3 fonctions, réexécutable.
-- Chaque équipe des scores est liée à son dossier d'inscription : les bénévoles touchent le nom du buteur
-- (liste à jour : un joueur ajouté / retiré par l'admin apparaît / disparaît tout de suite).

ALTER TABLE live_equipes ADD COLUMN IF NOT EXISTS inscription UUID REFERENCES tournoi_teams(id) ON DELETE SET NULL;

-- Joueurs des deux équipes (prénom + nom seulement) : bénévoles avec le code, ou comptes staff
CREATE OR REPLACE FUNCTION live_joueurs(p_code TEXT DEFAULT NULL) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF _live_qui(p_code, NULL) IS NULL THEN RETURN _live_refus(p_code); END IF;
  RETURN jsonb_build_object('joueurs', coalesce((
    SELECT jsonb_object_agg(e.id, coalesce((
      SELECT jsonb_agg(btrim(coalesce(m.prenom, '') || ' ' || coalesce(m.nom, '')) ORDER BY m.ordre, m.created_at)
      FROM tournoi_members m WHERE m.team_id = e.inscription AND m.role = 'joueur'), '[]'::jsonb))
    FROM live_equipes e WHERE e.inscription IS NOT NULL), '{}'::jsonb));
END $$;

-- Admin : dossiers d'inscription disponibles et liens actuels
CREATE OR REPLACE FUNCTION live_inscriptions() RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT est_admin() THEN RAISE EXCEPTION 'INTERDIT'; END IF;
  RETURN jsonb_build_object(
    'dossiers', coalesce((SELECT jsonb_agg(jsonb_build_object('id', t.id, 'nom', t.nom, 'statut', t.statut,
        'joueurs', (SELECT count(*) FROM tournoi_members m WHERE m.team_id = t.id AND m.role = 'joueur')) ORDER BY t.nom)
      FROM tournoi_teams t WHERE t.statut <> 'refuse'), '[]'::jsonb),
    'liens', coalesce((SELECT jsonb_object_agg(id, inscription) FROM live_equipes WHERE inscription IS NOT NULL), '{}'::jsonb));
END $$;

-- Admin : lier une équipe des scores à un dossier (NULL pour délier)
CREATE OR REPLACE FUNCTION live_lier(p_equipe TEXT, p_inscription UUID) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT est_admin() THEN RAISE EXCEPTION 'INTERDIT'; END IF;
  IF p_inscription IS NOT NULL AND NOT EXISTS (SELECT 1 FROM tournoi_teams WHERE id = p_inscription) THEN RAISE EXCEPTION 'INTROUVABLE'; END IF;
  UPDATE live_equipes SET inscription = p_inscription WHERE id = p_equipe;
  IF NOT FOUND THEN RAISE EXCEPTION 'INTROUVABLE'; END IF;
  INSERT INTO live_journal (par, action, detail)
  VALUES (lower(coalesce(auth.jwt() ->> 'email', '')), 'lien', jsonb_build_object('equipe', p_equipe, 'inscription', p_inscription));
  RETURN jsonb_build_object('ok', true);
END $$;

REVOKE EXECUTE ON FUNCTION live_inscriptions(), live_lier(TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION live_inscriptions(), live_lier(TEXT, UUID) TO authenticated;
REVOKE EXECUTE ON FUNCTION live_joueurs(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION live_joueurs(TEXT) TO anon, authenticated;

-- Liens évidents (même nom que le dossier) ; les autres se choisissent dans Scores en direct > Équipes & horaires.
-- Ne remplace pas un lien déjà choisi par l'admin.
UPDATE live_equipes e SET inscription = t.id
FROM (VALUES ('fc-ali', 'fcali'), ('socogim-academie-football', 'socogimacademiefootball'), ('fc-n-a-c', 'fcnac'),
             ('fc-noujoum-tarhil', 'fcnoujoumtarhil'), ('noujoum-aintalkh', 'noujoumaintalkh'),
             ('jeunesse-plus-de-sebkha', 'jeunesseplusdesebkha'), ('club-zahra-a', 'clubzahra'), ('club-zahra-b', 'clubzahrab'),
             ('fc-bechir-a', 'fcbechir'), ('fc-bechir-b', 'fcbechirb'), ('academy-easy-a', 'academyeasy'),
             ('academy-easy-b', 'easyacademieb')) AS v(equipe, nom_norm)
JOIN tournoi_teams t ON t.nom_norm = v.nom_norm
WHERE e.id = v.equipe AND e.inscription IS NULL;

-- Pour vérifier : chaque équipe, son dossier lié et son nombre de joueurs
SELECT e.nom AS equipe, t.nom AS dossier, (SELECT count(*) FROM tournoi_members m WHERE m.team_id = t.id AND m.role = 'joueur') AS joueurs
FROM live_equipes e LEFT JOIN tournoi_teams t ON t.id = e.inscription ORDER BY e.poule, e.nom;
