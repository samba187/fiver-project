-- ============================================================
-- SÉCURITÉ — ÉTAPE 1 / 2 : liste du staff + règles d'accès
-- ============================================================
-- À coller dans Supabase > SQL Editor AVANT le SQL du tournoi et AVANT de mettre le nouveau code en prod.
-- Sans danger pour le site actuel : les pages publiques (réservation, Navette, formulaires) continuent de marcher.
--
-- Ce que ça corrige :
--   * Avant : n'importe quel compte (parent Navette, compte créé par n'importe qui) entrait dans /staff
--     et pouvait lire / modifier / effacer caisse, joueurs, paiements, messages des parents…
--   * Avant : sans compte du tout, on pouvait modifier ou effacer les réservations, les clients,
--     les paramètres (prix, horaires), les inscriptions Academy, les messages du site, les trajets Navette.
--   * Après : seuls les emails de la liste « staff_acces » ont accès à la gestion ;
--     le public ne garde que ce dont les pages publiques ont besoin.
-- Réexécutable sans risque.

-- ---------- 1. La liste ----------
CREATE TABLE IF NOT EXISTS staff_acces (
  email TEXT PRIMARY KEY CHECK (email = lower(email)),
  admin BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE staff_acces ENABLE ROW LEVEL SECURITY;

-- Première installation seulement : les comptes « admin@… » (admin), « staff@… » et les coachs créés
-- depuis Espace Parents. Les autres comptes (parents Navette, anciens comptes clients) n'y sont PAS :
-- un admin peut les ajouter ensuite dans Staff > Paramètres > Accès staff.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM staff_acces) THEN
    INSERT INTO staff_acces (email, admin)
    SELECT lower(email), lower(email) LIKE 'admin@%' FROM auth.users
     WHERE email IS NOT NULL AND (lower(email) LIKE 'admin@%' OR lower(email) LIKE 'staff@%')
    ON CONFLICT (email) DO NOTHING;
    INSERT INTO staff_acces (email, admin)
    SELECT DISTINCT lower(btrim(email)), false FROM staff_comptes WHERE coalesce(btrim(email), '') <> ''
    ON CONFLICT (email) DO NOTHING;
  END IF;
END $$;

-- Qui est connecté et dans la liste. Utilisées par toutes les règles ci-dessous.
CREATE OR REPLACE FUNCTION est_staff() RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() IS NOT NULL
     AND EXISTS (SELECT 1 FROM staff_acces WHERE email = lower(coalesce(auth.jwt() ->> 'email', '')))
$$;
CREATE OR REPLACE FUNCTION est_admin() RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() IS NOT NULL
     AND EXISTS (SELECT 1 FROM staff_acces WHERE email = lower(coalesce(auth.jwt() ->> 'email', '')) AND admin)
$$;
-- Les règles des tables lisibles par le public les évaluent aussi : elles doivent être appelables par tous.
GRANT EXECUTE ON FUNCTION est_staff(), est_admin() TO anon, authenticated;

DROP POLICY IF EXISTS "admin_lecture" ON staff_acces;
CREATE POLICY "admin_lecture" ON staff_acces FOR SELECT TO authenticated USING ((SELECT est_admin()));

-- Ce que le compte connecté peut faire (les pages /staff s'en servent pour s'afficher ou refuser l'entrée)
CREATE OR REPLACE FUNCTION staff_mon_acces() RETURNS JSONB
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object('staff', est_staff(), 'admin', est_admin(), 'email', lower(coalesce(auth.jwt() ->> 'email', '')))
$$;

-- Ajouter / modifier / retirer un email (admin). On ne peut pas se retirer soi-même ni s'enlever le rôle admin.
CREATE OR REPLACE FUNCTION staff_gerer_acces(p_email TEXT, p_admin BOOLEAN, p_retirer BOOLEAN DEFAULT false) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v TEXT := lower(btrim(coalesce(p_email, '')));
BEGIN
  IF NOT est_admin() THEN RAISE EXCEPTION 'INTERDIT'; END IF;
  IF v !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN RAISE EXCEPTION 'EMAIL_INVALIDE'; END IF;
  IF v LIKE '%@transport.fiveur.com' THEN RAISE EXCEPTION 'EMAIL_PARENT'; END IF;
  IF v = lower(coalesce(auth.jwt() ->> 'email', '')) THEN RAISE EXCEPTION 'ACCES_SOI'; END IF;
  IF p_retirer THEN
    DELETE FROM staff_acces WHERE email = v;
    -- Ses abonnements aux notifications du tournoi partent avec lui
    IF to_regclass('public.tournoi_push') IS NOT NULL THEN
      EXECUTE 'DELETE FROM tournoi_push WHERE lower(email) = $1' USING v;
    END IF;
  ELSE
    INSERT INTO staff_acces (email, admin) VALUES (v, coalesce(p_admin, false))
    ON CONFLICT (email) DO UPDATE SET admin = EXCLUDED.admin;
  END IF;
END $$;
REVOKE EXECUTE ON FUNCTION staff_mon_acces(), staff_gerer_acces(TEXT, BOOLEAN, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION staff_mon_acces(), staff_gerer_acces(TEXT, BOOLEAN, BOOLEAN) TO authenticated;

-- Un coach créé depuis Espace Parents > Coachs entre automatiquement dans la liste
CREATE OR REPLACE FUNCTION _staff_compte_ajoute() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF coalesce(btrim(NEW.email), '') <> '' AND est_admin() THEN
    INSERT INTO staff_acces (email, admin) VALUES (lower(btrim(NEW.email)), false) ON CONFLICT (email) DO NOTHING;
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION _staff_compte_ajoute() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_staff_compte_ajoute ON staff_comptes;
CREATE TRIGGER trg_staff_compte_ajoute AFTER INSERT ON staff_comptes FOR EACH ROW EXECUTE FUNCTION _staff_compte_ajoute();

-- ---------- 2. Tables réservées au staff ----------
-- Toutes les règles « tout compte connecté » deviennent « staff de la liste ».
DO $$
DECLARE r RECORD;
BEGIN
  -- On enlève les anciennes règles trop larges (les règles publiques utiles sont recréées plus bas)
  FOR r IN SELECT tablename, policyname FROM pg_policies WHERE schemaname = 'public' AND tablename IN (
    'academy_annonces', 'academy_evaluations', 'academy_galerie', 'academy_images', 'academy_payments_history',
    'academy_players', 'academy_presences', 'academy_preuves_paiement', 'academy_registrations',
    'academy_seance_presences', 'cash_entries', 'clients', 'contacts', 'inscriptions', 'loisirs_children',
    'parent_comptes', 'parent_messages', 'parent_push', 'reservations', 'saisons', 'settings',
    'sport_feminin_inscriptions', 'sport_feminin_payments_history', 'staff_comptes', 'transport_bookings',
    'transport_parents', 'transport_payments_history', 'user_profiles')
  LOOP
    EXECUTE format('DROP POLICY %I ON %I', r.policyname, r.tablename);
  END LOOP;
  -- Le staff de la liste gère tout
  FOR r IN SELECT c.relname AS t FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname IN (
    'academy_annonces', 'academy_evaluations', 'academy_galerie', 'academy_images', 'academy_payments_history',
    'academy_players', 'academy_presences', 'academy_preuves_paiement', 'academy_registrations',
    'academy_seance_presences', 'cash_entries', 'clients', 'contacts', 'inscriptions', 'loisirs_children',
    'parent_comptes', 'parent_messages', 'parent_push', 'reservations', 'saisons', 'settings',
    'sport_feminin_inscriptions', 'sport_feminin_payments_history', 'staff_comptes', 'transport_bookings',
    'transport_parents', 'transport_payments_history', 'user_profiles')
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', r.t);
    EXECUTE format('CREATE POLICY "staff_tout" ON %I FOR ALL TO authenticated USING ((SELECT est_staff())) WITH CHECK ((SELECT est_staff()))', r.t);
  END LOOP;
END $$;

-- ---------- 3. Ce que le public garde (pages du site) ----------
-- Formulaires : on peut envoyer, pas relire ni modifier.
DO $$ BEGIN
  IF to_regclass('public.contacts') IS NOT NULL THEN
    CREATE POLICY "public_envoi" ON contacts FOR INSERT TO anon, authenticated WITH CHECK (true); END IF;
  IF to_regclass('public.academy_players') IS NOT NULL THEN
    CREATE POLICY "public_envoi" ON academy_players FOR INSERT TO anon, authenticated WITH CHECK (true); END IF;
  IF to_regclass('public.loisirs_children') IS NOT NULL THEN
    CREATE POLICY "public_envoi" ON loisirs_children FOR INSERT TO anon, authenticated WITH CHECK (true); END IF;
  IF to_regclass('public.sport_feminin_inscriptions') IS NOT NULL THEN
    CREATE POLICY "public_envoi" ON sport_feminin_inscriptions FOR INSERT TO anon, authenticated WITH CHECK (true); END IF;
END $$;

-- Paramètres (horaires, prix, planning) : lisibles par tous, modifiables par le staff seulement.
CREATE POLICY "public_lecture" ON settings FOR SELECT TO anon, authenticated USING (true);

-- Parent Navette : uniquement SA fiche et SES trajets.
CREATE POLICY "parent_sa_fiche" ON transport_parents FOR SELECT TO authenticated USING (user_id = auth.uid());
-- (inscription : la fiche est créée juste après le compte ; si la session n'est pas encore ouverte, on l'accepte quand même)
CREATE POLICY "parent_creer_fiche" ON transport_parents FOR INSERT TO anon, authenticated
  WITH CHECK (user_id IS NOT NULL AND (auth.uid() IS NULL OR user_id = auth.uid()) AND coalesce(statut, 'en_attente') = 'en_attente');
CREATE POLICY "parent_modifier_fiche" ON transport_parents FOR UPDATE TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "parent_ses_trajets" ON transport_bookings FOR SELECT TO authenticated
  USING (parent_id IN (SELECT id FROM transport_parents WHERE user_id = auth.uid()));
CREATE POLICY "parent_reserver_trajet" ON transport_bookings FOR INSERT TO authenticated
  WITH CHECK (statut = 'en_attente' AND parent_id IN (SELECT id FROM transport_parents WHERE user_id = auth.uid()));
CREATE POLICY "parent_annuler_trajet" ON transport_bookings FOR DELETE TO authenticated
  USING (statut = 'en_attente' AND parent_id IN (SELECT id FROM transport_parents WHERE user_id = auth.uid()));

-- Anciens comptes clients : chacun ne voit / ne modifie que son profil.
CREATE POLICY "client_son_profil" ON user_profiles FOR SELECT TO authenticated USING (id = auth.uid());
CREATE POLICY "client_creer_profil" ON user_profiles FOR INSERT TO authenticated WITH CHECK (id = auth.uid());
CREATE POLICY "client_modifier_profil" ON user_profiles FOR UPDATE TO authenticated USING (id = auth.uid()) WITH CHECK (id = auth.uid());

-- Réservation de terrain : le public crée une demande « en attente », sans pouvoir modifier ni effacer.
CREATE POLICY "public_demande" ON reservations FOR INSERT TO anon, authenticated
  WITH CHECK (status = 'pending' AND coalesce(payment_confirmed, false) = false AND coalesce(amount_paid, 0) = 0);

-- ---------- 4. Transition (retirée à l'ÉTAPE 2, une fois le nouveau code en prod) ----------
-- La page de réservation actuelle lit encore la table pour afficher les créneaux pris.
-- En attendant, le public ne voit plus que la date, l'heure, le terrain et le statut : plus les noms ni les téléphones.
-- (Clients et inscriptions Academy ne sont plus lisibles du tout : la page actuelle s'en passe sans erreur.)
REVOKE SELECT ON reservations FROM anon;
GRANT SELECT (id, date, time, pitch, status) ON reservations TO anon;
CREATE POLICY "transition_lecture" ON reservations FOR SELECT TO anon USING (true);

-- ---------- 5. Fonctions pour les pages publiques (utilisées par le nouveau code) ----------
-- Créneaux déjà pris un jour donné (sans nom ni téléphone)
CREATE OR REPLACE FUNCTION creneaux_pris(p_date DATE, p_terrain TEXT DEFAULT NULL)
RETURNS TABLE ("time" TEXT, pitch TEXT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT r.time, r.pitch FROM reservations r
   WHERE r.date = p_date AND (p_terrain IS NULL OR r.pitch = p_terrain)
     AND r.status NOT IN ('cancelled', 'deleted')
$$;

-- Réserver un ou plusieurs créneaux (abonnement) d'un coup : numéro bloqué, créneau déjà pris et fiche client
-- sont gérés ici, côté serveur. Renvoie {ok:true} ou {erreur:'BLOQUE'|'PRIS'|'FERME'|'INVALIDE', date}.
CREATE OR REPLACE FUNCTION reserver_creneaux(p JSONB) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_nom TEXT := btrim(coalesce(p->>'nom', ''));
  v_tel TEXT := regexp_replace(coalesce(p->>'telephone', ''), '\D', '', 'g');
  v_email TEXT := nullif(btrim(coalesce(p->>'email', '')), '');
  v_heure TEXT := coalesce(p->>'heure', '');
  v_terrain TEXT := coalesce(p->>'terrain', '');
  v_dates DATE[];
  v_acompte INT := greatest(coalesce((p->>'acompte')::int, 0), 0);
  v_groupe UUID;
  v_client clients;
  d DATE;
BEGIN
  SELECT array_agg(DISTINCT x::date ORDER BY x::date) INTO v_dates FROM jsonb_array_elements_text(coalesce(p->'dates', '[]'::jsonb)) x;
  IF length(v_nom) < 2 OR length(v_nom) > 100 OR length(v_tel) < 8 OR length(v_tel) > 15
     OR v_heure !~ '^\d{2}h-\d{2}h$' OR v_terrain NOT IN ('Terrain 1', 'Terrain 2')
     OR v_dates IS NULL OR array_length(v_dates, 1) > 12 OR v_dates[1] < current_date - 1 THEN
    RETURN jsonb_build_object('erreur', 'INVALIDE');
  END IF;
  -- Terrain en maintenance ou jour de fermeture exceptionnelle (Paramètres)
  IF EXISTS (SELECT 1 FROM settings WHERE key = 'pitch_' || right(v_terrain, 1) || '_status' AND value <> 'available')
     OR EXISTS (SELECT 1 FROM settings, unnest(string_to_array(value, ',')) f
                 WHERE key = 'closed_dates' AND btrim(f) = ANY (v_dates::text[])) THEN
    RETURN jsonb_build_object('erreur', 'FERME');
  END IF;
  IF EXISTS (SELECT 1 FROM clients WHERE coalesce(is_banned, false)
              AND (phone = v_tel OR tel8(phone) = tel8(v_tel))) THEN
    RETURN jsonb_build_object('erreur', 'BLOQUE');
  END IF;
  -- Deux personnes qui réservent le même créneau au même moment : une seule passe
  PERFORM pg_advisory_xact_lock(hashtext('reservation:' || v_terrain || ':' || v_heure));
  FOREACH d IN ARRAY v_dates LOOP
    IF EXISTS (SELECT 1 FROM reservations WHERE date = d AND time = v_heure AND pitch = v_terrain
                AND status NOT IN ('cancelled', 'deleted')) THEN
      RETURN jsonb_build_object('erreur', 'PRIS', 'date', d);
    END IF;
  END LOOP;
  IF array_length(v_dates, 1) > 1 THEN v_groupe := gen_random_uuid(); END IF;
  INSERT INTO reservations (name, phone, email, date, time, pitch, status, payment_method, amount_paid,
                            payment_confirmed, is_recurring, recurrence_group, deposit_amount)
  SELECT v_nom, v_tel, v_email, x, v_heure, v_terrain, 'pending', 'Sur place', 0,
         false, v_groupe IS NOT NULL, v_groupe, v_acompte
    FROM unnest(v_dates) x;
  -- Fiche client (même logique qu'avant : nombre de réservations, dernière date, nom)
  SELECT * INTO v_client FROM clients WHERE phone = v_tel ORDER BY id LIMIT 1 FOR UPDATE;
  IF FOUND THEN
    UPDATE clients SET total_bookings = coalesce(total_bookings, 0) + array_length(v_dates, 1),
                       last_booking = v_dates[1], name = v_nom WHERE id = v_client.id;
  ELSE
    INSERT INTO clients (name, phone, total_bookings, last_booking) VALUES (v_nom, v_tel, array_length(v_dates, 1), v_dates[1]);
  END IF;
  RETURN jsonb_build_object('ok', true, 'nb', array_length(v_dates, 1));
END $$;

-- Inscription Navette : retrouver l'enfant inscrit à l'Academy avec ce numéro (prénom + nom seulement)
CREATE OR REPLACE FUNCTION navette_enfant(p_telephone TEXT) RETURNS JSONB
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object('id', id, 'prenom', prenom, 'nom', nom) FROM academy_registrations
   WHERE length(regexp_replace(coalesce(p_telephone, ''), '\D', '', 'g')) >= 8
     AND (telephone_parent = p_telephone OR tel8(telephone_parent) = tel8(p_telephone))
   ORDER BY saison DESC NULLS LAST, id DESC LIMIT 1
$$;
GRANT EXECUTE ON FUNCTION creneaux_pris(DATE, TEXT), reserver_creneaux(JSONB), navette_enfant(TEXT) TO anon, authenticated;

-- ---------- 6. Fonctions existantes trop permissives ----------
-- Changer le mot de passe d'un parent : réservé aux admins (avant : n'importe quel compte connecté)
CREATE OR REPLACE FUNCTION public.admin_parent_mot_de_passe(p_parent_id uuid, p_mot_de_passe text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'extensions' AS $function$
BEGIN
  IF NOT est_admin() THEN RAISE EXCEPTION 'NON_AUTORISE'; END IF;
  IF length(coalesce(p_mot_de_passe, '')) < 6 THEN RAISE EXCEPTION 'MOT_DE_PASSE_COURT'; END IF;
  UPDATE parent_secrets SET mot_de_passe_hash = crypt(p_mot_de_passe, gen_salt('bf')), echecs = 0, bloque_jusqua = NULL
  WHERE parent_id = p_parent_id;
  DELETE FROM parent_sessions WHERE parent_id = p_parent_id;
END $function$;
REVOKE EXECUTE ON FUNCTION admin_parent_mot_de_passe(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION admin_parent_mot_de_passe(uuid, text) TO authenticated;

-- ---------- 7. Fichiers (photos, reçus) ----------
-- Les liens publics des photos continuent de marcher (dossiers publics) et l'envoi de la photo de maison
-- à l'inscription Navette aussi. On ferme : la liste complète des fichiers, l'effacement des photos Navette
-- par n'importe qui, et l'envoi / effacement des photos Academy et des reçus par n'importe quel compte.
DROP POLICY IF EXISTS "Allow public read access for receipts" ON storage.objects;
DROP POLICY IF EXISTS "Allow authenticated insert for receipts" ON storage.objects;
DROP POLICY IF EXISTS "Allow authenticated update for receipts" ON storage.objects;
DROP POLICY IF EXISTS "Delete Access Photos" ON storage.objects;
DROP POLICY IF EXISTS "Insert Access Photos" ON storage.objects;
DROP POLICY IF EXISTS "Update Access Photos" ON storage.objects;
DROP POLICY IF EXISTS "Transport Photos Delete" ON storage.objects;
-- Lister tous les fichiers (photos d'enfants, de maisons) n'est plus possible ; les liens directs restent valides
DROP POLICY IF EXISTS "Public Access Photos" ON storage.objects;
DROP POLICY IF EXISTS "Transport Photos Public Read" ON storage.objects;
DROP POLICY IF EXISTS "staff_fichiers" ON storage.objects;
CREATE POLICY "staff_fichiers" ON storage.objects FOR ALL TO authenticated
  USING (bucket_id IN ('academy_photos', 'academy_receipts', 'transport_photos') AND (SELECT est_staff()))
  WITH CHECK (bucket_id IN ('academy_photos', 'academy_receipts', 'transport_photos') AND (SELECT est_staff()));

-- ---------- Pour vérifier ----------
-- 1) Les comptes qui ont accès à l'espace staff (admin = tout ; sinon = espace Gestion)
SELECT 'ACCÈS STAFF' AS liste, email, CASE WHEN admin THEN 'admin' ELSE 'gestion' END AS role FROM staff_acces
UNION ALL
-- 2) Les comptes existants qui N'ONT PLUS accès (hors parents Navette). Ajoutez-les dans Paramètres si besoin.
SELECT 'SANS ACCÈS', lower(email), to_char(last_sign_in_at, 'DD/MM/YYYY') FROM auth.users
 WHERE email IS NOT NULL AND lower(email) NOT LIKE '%@transport.fiveur.com'
   AND lower(email) NOT IN (SELECT email FROM staff_acces)
ORDER BY 1, 3, 2;
