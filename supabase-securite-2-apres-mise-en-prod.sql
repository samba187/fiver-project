-- ============================================================
-- SÉCURITÉ — ÉTAPE 2 / 2 : à coller SEULEMENT quand le nouveau code est en prod
-- ============================================================
-- La page de réservation du nouveau code passe par les fonctions creneaux_pris / reserver_creneaux.
-- On ferme donc la dernière lecture directe de la table des réservations par le public.
-- (Avant ce fichier, le public ne voyait déjà plus que date / heure / terrain / statut, sans noms ni téléphones.)
-- Réexécutable sans risque.

DO $$ BEGIN
  IF to_regprocedure('public.reserver_creneaux(jsonb)') IS NULL THEN
    RAISE EXCEPTION 'Collez d''abord supabase-securite-1-acces-staff.sql.';
  END IF;
END $$;

DROP POLICY IF EXISTS "transition_lecture" ON reservations;
REVOKE SELECT ON reservations FROM anon;

-- Les demandes passent toutes par reserver_creneaux (numéro bloqué, créneau déjà pris, fiche client).
DROP POLICY IF EXISTS "public_demande" ON reservations;

-- Pour vérifier : il ne doit rester aucune règle ouverte au public sur les réservations
SELECT policyname, roles::text, cmd FROM pg_policies WHERE schemaname = 'public' AND tablename = 'reservations';
