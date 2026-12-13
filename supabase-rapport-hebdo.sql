-- ============================================================
-- RAPPORT HEBDOMADAIRE (e-mail du lundi) : chiffres de la semaine
-- ============================================================
-- À coller dans Supabase > SQL Editor (après supabase-securite-1-acces-staff.sql).
-- Depuis la sécurité, le serveur du site ne peut plus lire les réservations directement.
-- Cette fonction ne renvoie que des TOTAUX (aucun nom, aucun téléphone) et seulement
-- si on lui donne la clé secrète du rapport.
-- Réexécutable sans risque : la clé n'est créée qu'une fois.

-- La clé est gardée sous forme d'empreinte, dans une table que personne ne peut lire depuis le site.
CREATE TABLE IF NOT EXISTS rapport_cle (
  id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  empreinte TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE rapport_cle ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON rapport_cle FROM anon, authenticated;

CREATE OR REPLACE FUNCTION rapport_hebdo(p_cle TEXT) RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_depuis TIMESTAMPTZ := now() - interval '7 days';
BEGIN
  IF p_cle IS NULL OR length(p_cle) < 32 OR NOT EXISTS (
       SELECT 1 FROM rapport_cle WHERE empreinte = encode(sha256(convert_to(p_cle, 'UTF8')), 'hex')) THEN
    RAISE EXCEPTION 'CLE_INVALIDE';
  END IF;
  RETURN jsonb_build_object(
    'depuis', v_depuis,
    'reservations', (SELECT count(*) FROM reservations WHERE created_at >= v_depuis AND status NOT IN ('cancelled', 'deleted')),
    'chiffre_affaires', (SELECT coalesce(sum(total_price), 0) FROM reservations WHERE created_at >= v_depuis AND status NOT IN ('cancelled', 'deleted')),
    'encaisse', (SELECT coalesce(sum(amount_paid), 0) FROM reservations WHERE created_at >= v_depuis AND status NOT IN ('cancelled', 'deleted')),
    'demandes_en_ligne', (SELECT count(*) FROM academy_players WHERE created_at >= v_depuis)
                       + (SELECT count(*) FROM loisirs_children WHERE created_at >= v_depuis),
    'inscrits_academy', (SELECT count(*) FROM academy_registrations WHERE created_at >= v_depuis),
    'equipes_tournoi', CASE WHEN to_regclass('public.tournoi_teams') IS NOT NULL
                         THEN (SELECT count(*) FROM tournoi_teams WHERE created_at >= v_depuis) END
  );
END $$;
REVOKE EXECUTE ON FUNCTION rapport_hebdo(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION rapport_hebdo(TEXT) TO anon, authenticated;

-- Première fois : on fabrique une clé au hasard et on l'affiche UNE SEULE FOIS.
-- → La copier dans Vercel > Settings > Environment Variables, nom : CRON_SECRET (Production).
-- Si elle est perdue : DELETE FROM rapport_cle; puis relancer ce fichier pour en avoir une nouvelle.
DO $$
DECLARE v TEXT;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM rapport_cle) THEN
    v := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
    INSERT INTO rapport_cle (id, empreinte) VALUES (1, encode(sha256(convert_to(v, 'UTF8')), 'hex'));
    CREATE TEMP TABLE IF NOT EXISTS _cle_affichee (cle TEXT);
    INSERT INTO _cle_affichee VALUES (v);
  END IF;
END $$;
CREATE TEMP TABLE IF NOT EXISTS _cle_affichee (cle TEXT);
SELECT coalesce((SELECT cle FROM _cle_affichee),
                'Clé déjà créée avant (gardez celle de Vercel). Pour en refaire une : DELETE FROM rapport_cle; puis relancer.') AS "CRON_SECRET à mettre dans Vercel";
