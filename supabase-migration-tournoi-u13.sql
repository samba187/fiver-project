-- ============================================================
-- GRAND TOURNOI U13 — inscriptions en ligne des équipes
-- À coller dans Supabase > SQL Editor. Peut être relancé sans risque.
-- N'ajoute que des tables / fonctions "tournoi_*" et un stockage privé :
-- rien d'existant n'est modifié.
-- ============================================================

-- ---------- Réglages (une seule ligne) ----------
CREATE TABLE IF NOT EXISTS tournoi_settings (
  id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  nom TEXT NOT NULL DEFAULT 'Grand Tournoi U13',
  date_tournoi DATE NOT NULL DEFAULT '2026-12-26',
  lieu TEXT NOT NULL DEFAULT 'Fiveur Arena, Cité Concorde, Nouakchott',
  cloture TIMESTAMPTZ NOT NULL DEFAULT '2026-12-20 23:59:59+00',  -- Nouakchott = heure UTC
  ouvert BOOLEAN NOT NULL DEFAULT true,
  annee_min INT NOT NULL DEFAULT 2013,
  annee_max INT NOT NULL DEFAULT 2014,
  joueurs_min INT NOT NULL DEFAULT 5,
  joueurs_max INT NOT NULL DEFAULT 9,
  places INT NOT NULL DEFAULT 24,
  frais INT NOT NULL DEFAULT 500,
  modes TEXT[] NOT NULL DEFAULT ARRAY['Bankily', 'Masrvi'],
  numero_paiement TEXT NOT NULL DEFAULT '48 86 92 79',
  titulaire TEXT NOT NULL DEFAULT 'Fiveur Academy',
  contacts TEXT[] NOT NULL DEFAULT ARRAY['48 81 38 22', '48 86 92 79'],
  taille_max_mo INT NOT NULL DEFAULT 5,
  conservation_jours INT NOT NULL DEFAULT 90,
  pieces_supprimees_le TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO tournoi_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- ---------- Équipes (un dossier = une équipe) ----------
CREATE SEQUENCE IF NOT EXISTS tournoi_ref_seq;
CREATE TABLE IF NOT EXISTS tournoi_teams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ref TEXT UNIQUE NOT NULL DEFAULT ('U13-' || lpad(nextval('tournoi_ref_seq')::text, 3, '0')),
  nom TEXT NOT NULL,
  nom_norm TEXT NOT NULL,
  logo TEXT,
  telephone TEXT NOT NULL,                 -- téléphone du responsable, 8 chiffres
  code TEXT NOT NULL,                      -- code de suivi à 6 chiffres donné au coach
  token TEXT UNIQUE NOT NULL,              -- lien personnel de suivi
  langue TEXT NOT NULL DEFAULT 'fr',
  statut TEXT NOT NULL DEFAULT 'recu' CHECK (statut IN ('recu', 'a_corriger', 'confirme', 'attente', 'refuse')),
  paiement_statut TEXT NOT NULL DEFAULT 'a_verifier' CHECK (paiement_statut IN ('a_verifier', 'ok', 'refuse')),
  paiement_moyen TEXT,
  paiement_capture TEXT,
  paiement_motif TEXT,
  motif TEXT,                              -- motif du refus
  corrections JSONB NOT NULL DEFAULT '[]', -- [{id, membre_id, champ, message}]
  journal JSONB NOT NULL DEFAULT '[]',
  version INT NOT NULL DEFAULT 1,          -- deux admins en même temps : un seul gagne
  essais INT NOT NULL DEFAULT 0,           -- mauvais codes de suivi
  essai_at TIMESTAMPTZ,                    -- dernier mauvais code (blocage 30 min après 10 erreurs)
  notifie BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  confirme_at TIMESTAMPTZ
);
-- Même nom d'équipe + même téléphone : refusé (sauf si l'ancien dossier a été refusé)
CREATE UNIQUE INDEX IF NOT EXISTS tournoi_teams_unique_nom_tel ON tournoi_teams (nom_norm, telephone) WHERE statut <> 'refuse';

-- ---------- Membres : responsable, adjoint, joueurs ----------
CREATE TABLE IF NOT EXISTS tournoi_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID NOT NULL REFERENCES tournoi_teams(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('responsable', 'adjoint', 'joueur')),
  ordre INT NOT NULL DEFAULT 0,
  nom TEXT NOT NULL,
  prenom TEXT NOT NULL,
  telephone TEXT,
  date_naissance DATE,
  photo TEXT,                              -- portrait (licence / badge)
  cni_recto TEXT,
  cni_verso TEXT,
  verifie BOOLEAN NOT NULL DEFAULT false,  -- contrôlé par l'admin
  qr TEXT UNIQUE NOT NULL DEFAULT replace(gen_random_uuid()::text, '-', ''),
  present BOOLEAN NOT NULL DEFAULT false,  -- contrôle à l'entrée
  present_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tournoi_members_team ON tournoi_members (team_id);
ALTER TABLE tournoi_teams ADD COLUMN IF NOT EXISTS essai_at TIMESTAMPTZ;
-- Identifiant du brouillon du téléphone : si le réseau coupe après l'envoi, renvoyer le même dossier
-- redonne le code au lieu de « équipe déjà inscrite ».
ALTER TABLE tournoi_teams ADD COLUMN IF NOT EXISTS cle_envoi TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS tournoi_teams_cle_envoi ON tournoi_teams (cle_envoi) WHERE cle_envoi IS NOT NULL;

-- ---------- Notifications sur le téléphone de l'admin ----------
CREATE TABLE IF NOT EXISTS tournoi_push (
  id SERIAL PRIMARY KEY,
  email TEXT DEFAULT lower(auth.jwt() ->> 'email'),
  endpoint TEXT UNIQUE NOT NULL,
  abonnement JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------- Qui a accès au tournoi côté staff ----------
-- Être connecté ne suffit PAS : n'importe qui peut se créer un compte (ex. page Navette).
-- Seuls les emails de cette liste voient les dossiers ; admin = peut agir. Géré dans Staff > Tournoi U13 > Réglages.
CREATE TABLE IF NOT EXISTS tournoi_acces (
  email TEXT PRIMARY KEY CHECK (email = lower(email)),
  admin BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE tournoi_acces ENABLE ROW LEVEL SECURITY;
-- Première installation seulement : les comptes staff déjà existants (tous sauf les comptes Navette des parents).
-- Un email contenant « admin » devient admin, comme pour la connexion staff.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM tournoi_acces) THEN
    INSERT INTO tournoi_acces (email, admin)
    SELECT DISTINCT lower(email), lower(email) LIKE '%admin%' FROM auth.users
     WHERE email IS NOT NULL AND lower(email) NOT LIKE '%@transport.fiveur.com'
    ON CONFLICT (email) DO NOTHING;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION _tournoi_staff() RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() IS NOT NULL
     AND EXISTS (SELECT 1 FROM tournoi_acces WHERE email = lower(coalesce(auth.jwt() ->> 'email', '')))
$$;

CREATE OR REPLACE FUNCTION _tournoi_admin() RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() IS NOT NULL
     AND EXISTS (SELECT 1 FROM tournoi_acces WHERE email = lower(coalesce(auth.jwt() ->> 'email', '')) AND admin)
$$;

-- ---------- Sécurité ----------
-- Personne n'écrit directement : tout passe par les fonctions ci-dessous.
-- Le staff de la liste lit (lecture seule) ; le public et les autres comptes ne voient rien.
ALTER TABLE tournoi_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE tournoi_teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE tournoi_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE tournoi_push ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "staff_lecture" ON tournoi_settings;
CREATE POLICY "staff_lecture" ON tournoi_settings FOR SELECT TO authenticated USING (_tournoi_staff());
DROP POLICY IF EXISTS "staff_lecture" ON tournoi_teams;
CREATE POLICY "staff_lecture" ON tournoi_teams FOR SELECT TO authenticated USING (_tournoi_staff());
DROP POLICY IF EXISTS "staff_lecture" ON tournoi_members;
CREATE POLICY "staff_lecture" ON tournoi_members FOR SELECT TO authenticated USING (_tournoi_staff());
DROP POLICY IF EXISTS "admin_lecture" ON tournoi_acces;
CREATE POLICY "admin_lecture" ON tournoi_acces FOR SELECT TO authenticated USING (_tournoi_admin());
-- Chacun ne gère que ses propres abonnements aux notifications
DROP POLICY IF EXISTS "staff_push" ON tournoi_push;
CREATE POLICY "staff_push" ON tournoi_push FOR ALL TO authenticated
  USING (_tournoi_staff() AND email = lower(auth.jwt() ->> 'email'))
  WITH CHECK (_tournoi_staff() AND email = lower(auth.jwt() ->> 'email'));

-- ---------- Stockage PRIVÉ des photos et cartes d'identité ----------
-- Le coach peut envoyer un fichier mais ne peut rien lire. Le staff lit via des liens temporaires.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('tournoi_pieces', 'tournoi_pieces', false, 5242880,
        ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "tournoi_depot" ON storage.objects;
CREATE POLICY "tournoi_depot" ON storage.objects FOR INSERT TO anon, authenticated
  WITH CHECK (bucket_id = 'tournoi_pieces' AND name ~ '^u/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp|heic|pdf)$');
DROP POLICY IF EXISTS "tournoi_lecture_staff" ON storage.objects;
CREATE POLICY "tournoi_lecture_staff" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'tournoi_pieces' AND _tournoi_staff());
DROP POLICY IF EXISTS "tournoi_suppression_admin" ON storage.objects;
CREATE POLICY "tournoi_suppression_admin" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'tournoi_pieces' AND _tournoi_admin());

-- ============================================================
-- Fonctions internes
-- ============================================================

-- Nom comparable : minuscules, sans accents, sans espaces / tirets / ponctuation,
-- lettres arabes unifiées (أ إ آ -> ا, ة -> ه, ى -> ي, sans voyelles courtes ni tatweel)
CREATE OR REPLACE FUNCTION _tournoi_norm(p TEXT) RETURNS TEXT
LANGUAGE sql IMMUTABLE AS $$
  SELECT regexp_replace(
           translate(lower(coalesce(p, '')),
                     'àâäáãåçéèêëíìîïñóòôöõúùûüýÿأإآةى',
                     'aaaaaaceeeeiiiinooooouuuuyyاااهي'),
           '[\s\-''’`.,_/()ـًٌٍَُِّْ]+', '', 'g')
$$;

-- Téléphone mauritanien : 8 chiffres (+222 / 00222 retirés). NULL si invalide.
CREATE OR REPLACE FUNCTION _tournoi_tel(p TEXT) RETURNS TEXT
LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE d TEXT := regexp_replace(coalesce(p, ''), '\D', '', 'g');
BEGIN
  IF length(d) = 13 AND d LIKE '00222%' THEN d := substr(d, 6); END IF;
  IF length(d) = 11 AND d LIKE '222%' THEN d := substr(d, 4); END IF;
  IF d ~ '^[2-9][0-9]{7}$' THEN RETURN d; END IF;
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION _tournoi_date(p TEXT) RETURNS DATE
LANGUAGE plpgsql IMMUTABLE AS $$
BEGIN
  IF p IS NULL OR p !~ '^\d{4}-\d{2}-\d{2}$' THEN RETURN NULL; END IF;
  RETURN p::date;
EXCEPTION WHEN others THEN RETURN NULL;
END $$;

-- Texte obligatoire (nom, prénom) : 1 à 60 caractères
CREATE OR REPLACE FUNCTION _tournoi_txt(p TEXT, p_ctx TEXT) RETURNS TEXT
LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE v TEXT := btrim(regexp_replace(coalesce(p, ''), '\s+', ' ', 'g'));
BEGIN
  IF v = '' OR length(v) > 60 THEN RAISE EXCEPTION 'CHAMP:%', p_ctx; END IF;
  RETURN v;
END $$;

-- Pièce envoyée : chemin attendu, fichier vraiment présent dans le stockage, pas déjà utilisé ailleurs.
-- p_doc = true : carte d'identité / capture de paiement (PDF et HEIC acceptés) ; false : photo (licence / badge).
CREATE OR REPLACE FUNCTION _tournoi_piece(p_path TEXT, p_doc BOOLEAN, p_ctx TEXT, p_obligatoire BOOLEAN DEFAULT true) RETURNS TEXT
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF p_path IS NULL OR p_path = '' THEN
    IF p_obligatoire THEN RAISE EXCEPTION 'PIECE_MANQUANTE:%', p_ctx; END IF;
    RETURN NULL;
  END IF;
  IF p_path !~ '^u/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp|heic|pdf)$' THEN RAISE EXCEPTION 'PIECE_INVALIDE:%', p_ctx; END IF;
  IF NOT p_doc AND p_path !~ '\.(jpg|png|webp)$' THEN RAISE EXCEPTION 'PIECE_FORMAT:%', p_ctx; END IF;
  IF NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'tournoi_pieces' AND name = p_path) THEN
    RAISE EXCEPTION 'PIECE_ABSENTE:%', p_ctx;
  END IF;
  IF EXISTS (SELECT 1 FROM tournoi_teams WHERE logo = p_path OR paiement_capture = p_path)
     OR EXISTS (SELECT 1 FROM tournoi_members WHERE photo = p_path OR cni_recto = p_path OR cni_verso = p_path) THEN
    RAISE EXCEPTION 'PIECE_DEJA_UTILISEE:%', p_ctx;
  END IF;
  RETURN p_path;
END $$;

CREATE OR REPLACE FUNCTION _tournoi_journal(p_action TEXT, p_details JSONB DEFAULT '{}') RETURNS JSONB
LANGUAGE sql STABLE AS $$
  SELECT jsonb_build_array(jsonb_build_object('t', now(), 'qui', coalesce(auth.jwt() ->> 'email', 'coach'), 'action', p_action) || coalesce(p_details, '{}'))
$$;

CREATE OR REPLACE FUNCTION _tournoi_confirmees() RETURNS INT
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT count(*)::int FROM tournoi_teams WHERE statut = 'confirme'
$$;

CREATE OR REPLACE FUNCTION _tournoi_infos_json(s tournoi_settings) RETURNS JSONB
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'nom', s.nom, 'date_tournoi', s.date_tournoi, 'lieu', s.lieu, 'cloture', s.cloture,
    'ouvert', s.ouvert AND now() <= s.cloture,
    'annee_min', s.annee_min, 'annee_max', s.annee_max,
    'joueurs_min', s.joueurs_min, 'joueurs_max', s.joueurs_max,
    'places', s.places, 'confirmees', _tournoi_confirmees(),
    'places_restantes', greatest(s.places - _tournoi_confirmees(), 0),
    'frais', s.frais, 'modes', to_jsonb(s.modes), 'numero_paiement', s.numero_paiement,
    'titulaire', s.titulaire, 'contacts', to_jsonb(s.contacts), 'taille_max_mo', s.taille_max_mo,
    'maintenant', now())
$$;

-- Ce que le coach voit de son dossier (jamais les chemins des pièces)
CREATE OR REPLACE FUNCTION _tournoi_vue(p_id UUID) RETURNS JSONB
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'ref', t.ref, 'nom', t.nom, 'telephone', t.telephone, 'langue', t.langue,
    'statut', t.statut, 'paiement_statut', t.paiement_statut, 'paiement_moyen', t.paiement_moyen,
    'paiement_motif', t.paiement_motif, 'motif', t.motif, 'corrections', t.corrections,
    'a_logo', t.logo IS NOT NULL, 'created_at', t.created_at, 'updated_at', t.updated_at,
    'membres', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'id', m.id, 'role', m.role, 'ordre', m.ordre, 'nom', m.nom, 'prenom', m.prenom,
        'date_naissance', m.date_naissance, 'a_photo', m.photo IS NOT NULL,
        'a_recto', m.cni_recto IS NOT NULL, 'a_verso', m.cni_verso IS NOT NULL)
        ORDER BY CASE m.role WHEN 'responsable' THEN 0 WHEN 'adjoint' THEN 1 ELSE 2 END, m.ordre)
      FROM tournoi_members m WHERE m.team_id = t.id), '[]'::jsonb),
    'infos', _tournoi_infos_json(s))
  FROM tournoi_teams t, tournoi_settings s WHERE t.id = p_id AND s.id = 1
$$;

-- Vérifie un joueur (nom, prénom, date dans les années du tournoi, 3 pièces). Renvoie sa date de naissance.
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
  PERFORM _tournoi_piece(j ->> 'cni_verso', true, p_ctx || ':verso');
  RETURN d;
END $$;

-- ============================================================
-- Public (coach, sans compte)
-- ============================================================

CREATE OR REPLACE FUNCTION tournoi_infos() RETURNS JSONB
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT _tournoi_infos_json(s) FROM tournoi_settings s WHERE s.id = 1
$$;

-- Dépôt d'un dossier complet. Erreurs : codes courts (ex. "ANNEE:joueur:3") traduits par la page.
CREATE OR REPLACE FUNCTION tournoi_deposer(p JSONB) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  s tournoi_settings;
  v_nom TEXT;
  v_tel TEXT;
  r JSONB := coalesce(p -> 'responsable', '{}');
  a JSONB := p -> 'adjoint';
  v_joueurs JSONB := coalesce(p -> 'joueurs', '[]');
  j JSONB; i INT; n INT;
  v_dates DATE[] := '{}';
  v_cles TEXT[] := '{}'; v_cle TEXT;
  v_paths TEXT[] := '{}';
  v_moyen TEXT := p #>> '{paiement,moyen}';
  v_id UUID; v_ref TEXT; v_code TEXT; v_token TEXT;
  v_statut TEXT := 'recu';
  v_cle_envoi TEXT := p ->> 'cle_envoi';
  t tournoi_teams;
BEGIN
  -- Même brouillon déjà reçu (réponse perdue sur un réseau qui coupe) : on redonne le dossier
  IF v_cle_envoi !~ '^[0-9a-f-]{36}$' THEN v_cle_envoi := NULL; END IF;
  IF v_cle_envoi IS NOT NULL THEN
    SELECT * INTO t FROM tournoi_teams WHERE cle_envoi = v_cle_envoi;
    IF FOUND THEN
      RETURN jsonb_build_object('ref', t.ref, 'code', t.code, 'token', t.token, 'statut', t.statut, 'deja', true);
    END IF;
  END IF;

  SELECT * INTO s FROM tournoi_settings WHERE id = 1;
  IF NOT s.ouvert OR now() > s.cloture THEN RAISE EXCEPTION 'CLOTURE'; END IF;

  -- Équipe et responsable
  v_nom := _tournoi_txt(p ->> 'nom', 'equipe:nom');
  PERFORM _tournoi_piece(p ->> 'logo', false, 'equipe:logo', false);
  PERFORM _tournoi_txt(r ->> 'nom', 'responsable:nom');
  PERFORM _tournoi_txt(r ->> 'prenom', 'responsable:prenom');
  v_tel := _tournoi_tel(r ->> 'telephone');
  IF v_tel IS NULL THEN RAISE EXCEPTION 'TELEPHONE'; END IF;
  PERFORM _tournoi_piece(r ->> 'photo', false, 'responsable:photo');

  -- Adjoint facultatif : si présent, tout est obligatoire
  IF a IS NOT NULL AND jsonb_typeof(a) = 'object' THEN
    PERFORM _tournoi_txt(a ->> 'nom', 'adjoint:nom');
    PERFORM _tournoi_txt(a ->> 'prenom', 'adjoint:prenom');
    PERFORM _tournoi_piece(a ->> 'photo', false, 'adjoint:photo');
  ELSE
    a := NULL;
  END IF;

  -- Joueurs
  IF jsonb_typeof(v_joueurs) <> 'array' THEN RAISE EXCEPTION 'NB_JOUEURS'; END IF;
  n := jsonb_array_length(v_joueurs);
  IF n < s.joueurs_min OR n > s.joueurs_max THEN RAISE EXCEPTION 'NB_JOUEURS'; END IF;
  FOR i IN 0 .. n - 1 LOOP
    j := v_joueurs -> i;
    v_dates := v_dates || _tournoi_valider_joueur(j, 'joueur:' || (i + 1), s);
    v_cle := _tournoi_norm(j ->> 'nom') || '|' || _tournoi_norm(j ->> 'prenom') || '|' || (j ->> 'date_naissance');
    IF v_cle = ANY (v_cles) THEN RAISE EXCEPTION 'JOUEUR_DOUBLE:joueur:%', i + 1; END IF;
    v_cles := v_cles || v_cle;
    v_paths := v_paths || ARRAY[j ->> 'photo', j ->> 'cni_recto', j ->> 'cni_verso'];
  END LOOP;

  -- Paiement : capture obligatoire (ne confirme rien, l'admin vérifie la réception)
  IF v_moyen IS NULL OR NOT (v_moyen = ANY (s.modes)) THEN RAISE EXCEPTION 'PAIEMENT_MOYEN'; END IF;
  PERFORM _tournoi_piece(p #>> '{paiement,capture}', true, 'paiement:capture');

  -- Une même photo ne peut pas servir deux fois dans le dossier
  v_paths := v_paths || ARRAY[p ->> 'logo', r ->> 'photo', a ->> 'photo', p #>> '{paiement,capture}'];
  IF (SELECT count(x) <> count(DISTINCT x) FROM unnest(v_paths) x) THEN RAISE EXCEPTION 'PIECE_DEJA_UTILISEE:dossier'; END IF;

  -- Garde-fou : 5 dossiers en cours maximum par téléphone
  IF (SELECT count(*) FROM tournoi_teams WHERE telephone = v_tel AND statut <> 'refuse') >= 5 THEN RAISE EXCEPTION 'TROP_EQUIPES'; END IF;

  -- 24 équipes déjà confirmées : le dossier part en liste d'attente
  IF _tournoi_confirmees() >= s.places THEN v_statut := 'attente'; END IF;

  v_code := lpad((floor(random() * 1000000))::int::text, 6, '0');
  v_token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  BEGIN
    INSERT INTO tournoi_teams (nom, nom_norm, logo, telephone, code, token, langue, statut, paiement_moyen, paiement_capture, journal, cle_envoi)
    VALUES (v_nom, _tournoi_norm(v_nom), nullif(p ->> 'logo', ''), v_tel, v_code, v_token,
            CASE WHEN p ->> 'langue' = 'ar' THEN 'ar' ELSE 'fr' END, v_statut,
            v_moyen, p #>> '{paiement,capture}', _tournoi_journal('depot', jsonb_build_object('joueurs', n)), v_cle_envoi)
    RETURNING id, ref INTO v_id, v_ref;
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'EQUIPE_EXISTE';
  END;

  INSERT INTO tournoi_members (team_id, role, ordre, nom, prenom, telephone, photo)
  VALUES (v_id, 'responsable', 0, _tournoi_txt(r ->> 'nom', 'x'), _tournoi_txt(r ->> 'prenom', 'x'), v_tel, r ->> 'photo');
  IF a IS NOT NULL THEN
    INSERT INTO tournoi_members (team_id, role, ordre, nom, prenom, photo)
    VALUES (v_id, 'adjoint', 0, _tournoi_txt(a ->> 'nom', 'x'), _tournoi_txt(a ->> 'prenom', 'x'), a ->> 'photo');
  END IF;
  FOR i IN 0 .. n - 1 LOOP
    j := v_joueurs -> i;
    INSERT INTO tournoi_members (team_id, role, ordre, nom, prenom, date_naissance, photo, cni_recto, cni_verso)
    VALUES (v_id, 'joueur', i + 1, _tournoi_txt(j ->> 'nom', 'x'), _tournoi_txt(j ->> 'prenom', 'x'), v_dates[i + 1],
            j ->> 'photo', j ->> 'cni_recto', j ->> 'cni_verso');
  END LOOP;

  RETURN jsonb_build_object('ref', v_ref, 'code', v_code, 'token', v_token, 'statut', v_statut);
END $$;

-- Retrouver son dossier : nom de l'équipe + téléphone + code. 10 mauvais codes = bloqué 30 minutes
-- (le lien personnel, lui, marche toujours : le staff peut le renvoyer).
CREATE OR REPLACE FUNCTION tournoi_connexion(p_nom TEXT, p_tel TEXT, p_code TEXT) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t tournoi_teams;
BEGIN
  SELECT * INTO t FROM tournoi_teams
   WHERE nom_norm = _tournoi_norm(p_nom) AND telephone = _tournoi_tel(p_tel)
   ORDER BY (statut <> 'refuse') DESC, created_at DESC LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'erreur', 'INTROUVABLE'); END IF;
  IF t.essais >= 10 AND t.essai_at > now() - interval '30 minutes' THEN RETURN jsonb_build_object('ok', false, 'erreur', 'BLOQUE'); END IF;
  IF coalesce(btrim(p_code), '') <> t.code THEN
    UPDATE tournoi_teams SET essais = CASE WHEN essais >= 10 THEN 1 ELSE essais + 1 END, essai_at = now() WHERE id = t.id;
    RETURN jsonb_build_object('ok', false, 'erreur', 'CODE');
  END IF;
  UPDATE tournoi_teams SET essais = 0 WHERE id = t.id;
  RETURN jsonb_build_object('ok', true, 'token', t.token);
END $$;

CREATE OR REPLACE FUNCTION tournoi_suivi(p_token TEXT) RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id UUID;
BEGIN
  SELECT id INTO v_id FROM tournoi_teams WHERE token = p_token AND length(p_token) = 64;
  IF v_id IS NULL THEN RAISE EXCEPTION 'INTROUVABLE'; END IF;
  RETURN _tournoi_vue(v_id);
END $$;

-- Corrections envoyées par le coach depuis « Suivi du dossier ».
-- p = { membres: [{id, nom?, prenom?, date_naissance?, photo?, cni_recto?, cni_verso?}],
--       nouveaux: [{nom, prenom, date_naissance, photo, cni_recto, cni_verso}],
--       logo?, nom_equipe?, paiement?: {moyen, capture} }
CREATE OR REPLACE FUNCTION tournoi_corriger(p_token TEXT, p JSONB) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  s tournoi_settings;
  t tournoi_teams;
  m tournoi_members;
  e JSONB; c JSONB;
  v_dossier BOOLEAN;     -- modifie équipe / joueurs
  v_paie BOOLEAN := p ? 'paiement';
  v_nb INT; v_max_ordre INT; v_d DATE; i INT;
  v_champ TEXT;
  v_joueurs_modifies BOOLEAN := false;
BEGIN
  SELECT * INTO s FROM tournoi_settings WHERE id = 1;
  SELECT * INTO t FROM tournoi_teams WHERE token = p_token AND length(p_token) = 64 FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'INTROUVABLE'; END IF;
  v_dossier := coalesce(jsonb_array_length(p -> 'membres'), 0) > 0 OR coalesce(jsonb_array_length(p -> 'nouveaux'), 0) > 0
               OR p ? 'logo' OR p ? 'nom_equipe';
  -- Rien à envoyer : accepté seulement pour répondre à des remarques « autre » (ex. « appelez-nous »)
  IF NOT v_dossier AND NOT v_paie AND t.statut <> 'a_corriger' THEN RAISE EXCEPTION 'RIEN'; END IF;

  -- Dossier modifiable : pas confirmé ni refusé ; après la clôture, seulement si l'admin a demandé une correction
  IF v_dossier THEN
    IF t.statut NOT IN ('recu', 'a_corriger', 'attente') THEN RAISE EXCEPTION 'NON_MODIFIABLE'; END IF;
    IF t.statut <> 'a_corriger' AND (NOT s.ouvert OR now() > s.cloture) THEN RAISE EXCEPTION 'CLOTURE'; END IF;
  END IF;
  -- Nouvelle capture : seulement si le paiement n'est pas déjà validé
  IF v_paie THEN
    IF t.statut = 'refuse' OR t.paiement_statut = 'ok' THEN RAISE EXCEPTION 'PAIEMENT_NON_MODIFIABLE'; END IF;
    IF NOT ((p #>> '{paiement,moyen}') = ANY (s.modes)) THEN RAISE EXCEPTION 'PAIEMENT_MOYEN'; END IF;
    PERFORM _tournoi_piece(p #>> '{paiement,capture}', true, 'paiement:capture');
  END IF;

  -- Chaque correction demandée par l'admin doit recevoir une réponse
  IF t.statut = 'a_corriger' THEN
    FOR c IN SELECT * FROM jsonb_array_elements(t.corrections) LOOP
      v_champ := c ->> 'champ';
      IF v_champ = 'autre' THEN CONTINUE; END IF;
      IF v_champ = 'ajouter_joueur' THEN
        IF coalesce(jsonb_array_length(p -> 'nouveaux'), 0) = 0 THEN RAISE EXCEPTION 'CORRECTION_MANQUANTE:%', c ->> 'id'; END IF;
      ELSIF v_champ = 'logo' THEN
        IF NOT p ? 'logo' THEN RAISE EXCEPTION 'CORRECTION_MANQUANTE:%', c ->> 'id'; END IF;
      ELSIF v_champ = 'nom_equipe' THEN
        IF NOT p ? 'nom_equipe' THEN RAISE EXCEPTION 'CORRECTION_MANQUANTE:%', c ->> 'id'; END IF;
      ELSIF v_champ = 'paiement' THEN
        IF NOT v_paie THEN RAISE EXCEPTION 'CORRECTION_MANQUANTE:%', c ->> 'id'; END IF;
      ELSIF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(coalesce(p -> 'membres', '[]')) x
                        WHERE x ->> 'id' = c ->> 'membre_id' AND x ? v_champ) THEN
        RAISE EXCEPTION 'CORRECTION_MANQUANTE:%', c ->> 'id';
      END IF;
    END LOOP;
  END IF;

  -- Équipe
  IF p ? 'nom_equipe' THEN
    BEGIN
      UPDATE tournoi_teams SET nom = _tournoi_txt(p ->> 'nom_equipe', 'equipe:nom'), nom_norm = _tournoi_norm(p ->> 'nom_equipe') WHERE id = t.id;
    EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'EQUIPE_EXISTE';
    END;
  END IF;
  IF p ? 'logo' THEN
    UPDATE tournoi_teams SET logo = _tournoi_piece(p ->> 'logo', false, 'equipe:logo') WHERE id = t.id;
  END IF;

  -- Membres existants
  FOR e IN SELECT * FROM jsonb_array_elements(coalesce(p -> 'membres', '[]')) LOOP
    SELECT * INTO m FROM tournoi_members WHERE id = nullif(e ->> 'id', '')::uuid AND team_id = t.id;
    IF NOT FOUND THEN RAISE EXCEPTION 'MEMBRE_INTROUVABLE'; END IF;
    IF e ? 'nom' THEN m.nom := _tournoi_txt(e ->> 'nom', m.role || ':' || m.ordre || ':nom'); END IF;
    IF e ? 'prenom' THEN m.prenom := _tournoi_txt(e ->> 'prenom', m.role || ':' || m.ordre || ':prenom'); END IF;
    IF e ? 'date_naissance' AND m.role = 'joueur' THEN
      v_d := _tournoi_date(e ->> 'date_naissance');
      IF v_d IS NULL THEN RAISE EXCEPTION 'DATE:joueur:%', m.ordre; END IF;
      IF extract(year FROM v_d) < s.annee_min OR extract(year FROM v_d) > s.annee_max THEN RAISE EXCEPTION 'ANNEE:joueur:%', m.ordre; END IF;
      m.date_naissance := v_d;
    END IF;
    IF e ? 'photo' THEN m.photo := _tournoi_piece(e ->> 'photo', false, m.role || ':' || m.ordre || ':photo'); END IF;
    IF m.role = 'joueur' AND e ? 'cni_recto' THEN m.cni_recto := _tournoi_piece(e ->> 'cni_recto', true, 'joueur:' || m.ordre || ':recto'); END IF;
    IF m.role = 'joueur' AND e ? 'cni_verso' THEN m.cni_verso := _tournoi_piece(e ->> 'cni_verso', true, 'joueur:' || m.ordre || ':verso'); END IF;
    UPDATE tournoi_members SET nom = m.nom, prenom = m.prenom, date_naissance = m.date_naissance,
           photo = m.photo, cni_recto = m.cni_recto, cni_verso = m.cni_verso, verifie = false
     WHERE id = m.id;
    IF m.role = 'joueur' THEN v_joueurs_modifies := true; END IF;
  END LOOP;

  -- Nouveaux joueurs
  SELECT count(*), coalesce(max(ordre), 0) INTO v_nb, v_max_ordre FROM tournoi_members WHERE team_id = t.id AND role = 'joueur';
  IF v_nb + coalesce(jsonb_array_length(p -> 'nouveaux'), 0) > s.joueurs_max THEN RAISE EXCEPTION 'NB_JOUEURS'; END IF;
  i := 0;
  FOR e IN SELECT * FROM jsonb_array_elements(coalesce(p -> 'nouveaux', '[]')) LOOP
    i := i + 1;
    v_d := _tournoi_valider_joueur(e, 'nouveau:' || i, s);
    INSERT INTO tournoi_members (team_id, role, ordre, nom, prenom, date_naissance, photo, cni_recto, cni_verso)
    VALUES (t.id, 'joueur', v_max_ordre + i, _tournoi_txt(e ->> 'nom', 'x'), _tournoi_txt(e ->> 'prenom', 'x'), v_d,
            e ->> 'photo', e ->> 'cni_recto', e ->> 'cni_verso');
    v_joueurs_modifies := true;
  END LOOP;

  -- Un même enfant deux fois dans l'équipe : refusé
  IF v_joueurs_modifies AND EXISTS (
       SELECT 1 FROM tournoi_members WHERE team_id = t.id AND role = 'joueur'
        GROUP BY _tournoi_norm(nom), _tournoi_norm(prenom), date_naissance HAVING count(*) > 1) THEN
    RAISE EXCEPTION 'JOUEUR_DOUBLE:dossier';
  END IF;

  IF v_paie THEN
    UPDATE tournoi_teams SET paiement_statut = 'a_verifier', paiement_motif = NULL,
           paiement_moyen = p #>> '{paiement,moyen}', paiement_capture = p #>> '{paiement,capture}' WHERE id = t.id;
  END IF;

  UPDATE tournoi_teams SET
    statut = CASE WHEN statut = 'a_corriger' THEN (CASE WHEN _tournoi_confirmees() >= s.places THEN 'attente' ELSE 'recu' END) ELSE statut END,
    corrections = CASE WHEN statut = 'a_corriger' THEN '[]'::jsonb ELSE corrections END,
    version = version + 1, updated_at = now(), notifie = false,
    journal = journal || _tournoi_journal('correction_coach', jsonb_build_object('paiement', v_paie, 'dossier', v_dossier))
  WHERE id = t.id;

  RETURN _tournoi_vue(t.id);
END $$;

-- Notification à l'admin juste après un dépôt / une correction (appelée par le site, une seule fois par envoi)
CREATE OR REPLACE FUNCTION tournoi_notif_abonnements(p_ref TEXT) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t tournoi_teams;
BEGIN
  SELECT * INTO t FROM tournoi_teams WHERE ref = p_ref AND notifie = false AND updated_at > now() - interval '15 minutes' FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  UPDATE tournoi_teams SET notifie = true WHERE id = t.id;
  RETURN jsonb_build_object(
    'ref', t.ref, 'nom', t.nom, 'nouveau', t.version = 1,
    'joueurs', (SELECT count(*) FROM tournoi_members WHERE team_id = t.id AND role = 'joueur'),
    'abonnements', coalesce((SELECT jsonb_agg(jsonb_build_object('id', id, 'abonnement', abonnement))
                             FROM tournoi_push p
                            WHERE EXISTS (SELECT 1 FROM tournoi_acces a WHERE a.email = lower(p.email) AND a.admin)), '[]'::jsonb));
END $$;

CREATE OR REPLACE FUNCTION tournoi_push_oublier(p_endpoint TEXT) RETURNS VOID
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  DELETE FROM tournoi_push WHERE endpoint = p_endpoint
$$;

-- ============================================================
-- Admin (liste tournoi_acces) — le staff ne fait que lire
-- ============================================================

-- Actions sur un dossier. p_version = version lue par l'admin : si quelqu'un a modifié entre-temps -> VERSION.
CREATE OR REPLACE FUNCTION tournoi_admin(p_team UUID, p_version INT, p_action TEXT, p_data JSONB DEFAULT '{}') RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  s tournoi_settings;
  t tournoi_teams;
  v_motif TEXT := btrim(coalesce(p_data ->> 'motif', ''));
  c JSONB; v_corr JSONB := '[]';
  v_nb INT;
BEGIN
  IF NOT _tournoi_admin() THEN RAISE EXCEPTION 'INTERDIT'; END IF;
  -- Les confirmations passent une par une (verrou sur les réglages) : jamais de 25e équipe
  IF p_action = 'confirmer' THEN
    SELECT * INTO s FROM tournoi_settings WHERE id = 1 FOR UPDATE;
  ELSE
    SELECT * INTO s FROM tournoi_settings WHERE id = 1;
  END IF;
  SELECT * INTO t FROM tournoi_teams WHERE id = p_team FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'INTROUVABLE'; END IF;
  IF t.version <> p_version THEN RAISE EXCEPTION 'VERSION'; END IF;

  IF p_action = 'paiement_ok' THEN
    IF t.paiement_capture IS NULL THEN RAISE EXCEPTION 'PAS_DE_CAPTURE'; END IF;
    UPDATE tournoi_teams SET paiement_statut = 'ok', paiement_motif = NULL WHERE id = t.id;

  ELSIF p_action = 'paiement_refuse' THEN
    IF t.statut = 'confirme' THEN RAISE EXCEPTION 'STATUT'; END IF;
    -- La capture est retirée du dossier (gardée dans le journal) : le coach doit en renvoyer une
    UPDATE tournoi_teams SET paiement_statut = 'refuse', paiement_capture = NULL,
           paiement_motif = coalesce(nullif(v_motif, ''), 'Paiement non reçu'),
           journal = journal || _tournoi_journal('ancienne_capture', jsonb_build_object('capture', t.paiement_capture))
     WHERE id = t.id;

  ELSIF p_action = 'corrections' THEN
    IF t.statut IN ('confirme', 'refuse') THEN RAISE EXCEPTION 'STATUT'; END IF;
    IF jsonb_typeof(p_data -> 'corrections') <> 'array' OR jsonb_array_length(p_data -> 'corrections') = 0 THEN RAISE EXCEPTION 'CORRECTIONS_VIDES'; END IF;
    FOR c IN SELECT * FROM jsonb_array_elements(p_data -> 'corrections') LOOP
      IF btrim(coalesce(c ->> 'message', '')) = '' THEN RAISE EXCEPTION 'MESSAGE_VIDE'; END IF;
      IF c ->> 'champ' IN ('photo', 'cni_recto', 'cni_verso', 'nom', 'prenom', 'date_naissance') THEN
        IF NOT EXISTS (SELECT 1 FROM tournoi_members WHERE id = nullif(c ->> 'membre_id', '')::uuid AND team_id = t.id) THEN RAISE EXCEPTION 'MEMBRE_INTROUVABLE'; END IF;
        IF c ->> 'champ' IN ('cni_recto', 'cni_verso', 'date_naissance')
           AND NOT EXISTS (SELECT 1 FROM tournoi_members WHERE id = (c ->> 'membre_id')::uuid AND role = 'joueur') THEN RAISE EXCEPTION 'CHAMP_INVALIDE'; END IF;
      ELSIF c ->> 'champ' NOT IN ('logo', 'nom_equipe', 'paiement', 'ajouter_joueur', 'autre') THEN
        RAISE EXCEPTION 'CHAMP_INVALIDE';
      END IF;
      v_corr := v_corr || jsonb_build_array(jsonb_build_object(
        'id', replace(gen_random_uuid()::text, '-', ''), 'membre_id', nullif(c ->> 'membre_id', ''),
        'champ', c ->> 'champ', 'message', btrim(c ->> 'message')));
    END LOOP;
    -- Demander une nouvelle capture = paiement refusé
    -- (même si le paiement était validé : sinon le coach ne pourrait jamais répondre)
    IF EXISTS (SELECT 1 FROM jsonb_array_elements(v_corr) x WHERE x ->> 'champ' = 'paiement') THEN
      UPDATE tournoi_teams SET paiement_statut = 'refuse', paiement_capture = NULL,
             paiement_motif = (SELECT x ->> 'message' FROM jsonb_array_elements(v_corr) x WHERE x ->> 'champ' = 'paiement' LIMIT 1),
             journal = journal || _tournoi_journal('ancienne_capture', jsonb_build_object('capture', t.paiement_capture))
       WHERE id = t.id;
    END IF;
    UPDATE tournoi_teams SET statut = 'a_corriger', corrections = v_corr WHERE id = t.id;

  ELSIF p_action = 'confirmer' THEN
    IF t.statut NOT IN ('recu', 'attente') THEN RAISE EXCEPTION 'STATUT'; END IF;
    IF t.paiement_statut <> 'ok' THEN RAISE EXCEPTION 'PAIEMENT_NON_VERIFIE'; END IF;
    SELECT count(*) INTO v_nb FROM tournoi_members WHERE team_id = t.id AND role = 'joueur';
    IF v_nb < s.joueurs_min OR v_nb > s.joueurs_max THEN RAISE EXCEPTION 'NB_JOUEURS'; END IF;
    IF EXISTS (SELECT 1 FROM tournoi_members WHERE team_id = t.id AND NOT verifie) THEN RAISE EXCEPTION 'NON_VERIFIES'; END IF;
    IF (SELECT count(*) FROM tournoi_teams WHERE statut = 'confirme') >= s.places THEN RAISE EXCEPTION 'COMPLET'; END IF;
    UPDATE tournoi_teams SET statut = 'confirme', confirme_at = now(), motif = NULL WHERE id = t.id;

  ELSIF p_action = 'refuser' THEN
    IF v_motif = '' THEN RAISE EXCEPTION 'MOTIF_OBLIGATOIRE'; END IF;
    UPDATE tournoi_teams SET statut = 'refuse', motif = v_motif, corrections = '[]' WHERE id = t.id;

  ELSIF p_action = 'attente' THEN
    IF t.statut = 'refuse' THEN RAISE EXCEPTION 'STATUT'; END IF;
    UPDATE tournoi_teams SET statut = 'attente', confirme_at = NULL, corrections = '[]' WHERE id = t.id;

  ELSIF p_action = 'remettre' THEN
    -- Retour en traitement (déconfirmer, sortir de l'attente, annuler un refus)
    BEGIN
      UPDATE tournoi_teams SET statut = 'recu', motif = NULL, confirme_at = NULL, corrections = '[]' WHERE id = t.id;
    EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'EQUIPE_EXISTE';
    END;

  ELSE
    RAISE EXCEPTION 'ACTION_INCONNUE';
  END IF;

  UPDATE tournoi_teams SET version = version + 1, updated_at = now(),
         journal = journal || _tournoi_journal(p_action, CASE WHEN v_motif <> '' THEN jsonb_build_object('motif', v_motif) ELSE '{}'::jsonb END)
   WHERE id = t.id RETURNING * INTO t;
  RETURN jsonb_build_object('version', t.version, 'statut', t.statut, 'paiement_statut', t.paiement_statut);
END $$;

-- Case « vérifié » d'un membre (carte lisible, nom et date concordent, portrait = photo de la carte)
CREATE OR REPLACE FUNCTION tournoi_admin_verifier(p_membre UUID, p_verifie BOOLEAN) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT _tournoi_admin() THEN RAISE EXCEPTION 'INTERDIT'; END IF;
  UPDATE tournoi_members SET verifie = p_verifie WHERE id = p_membre;
  IF NOT FOUND THEN RAISE EXCEPTION 'MEMBRE_INTROUVABLE'; END IF;
END $$;

-- Modifier un membre (licence / badge) : nom, prénom, date, portrait (chemin déjà envoyé dans le stockage)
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
  UPDATE tournoi_members SET nom = m.nom, prenom = m.prenom, date_naissance = m.date_naissance, photo = m.photo WHERE id = m.id;
  UPDATE tournoi_teams SET version = version + 1, updated_at = now(),
         journal = journal || _tournoi_journal('membre_modifie', jsonb_build_object('membre', m.id))
   WHERE id = m.team_id;
END $$;

-- Retirer un joueur ou l'adjoint (ex. enfant hors catégorie). Le responsable ne peut pas être retiré.
CREATE OR REPLACE FUNCTION tournoi_admin_retirer(p_membre UUID) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m tournoi_members; t tournoi_teams;
BEGIN
  IF NOT _tournoi_admin() THEN RAISE EXCEPTION 'INTERDIT'; END IF;
  SELECT * INTO m FROM tournoi_members WHERE id = p_membre;
  IF NOT FOUND THEN RAISE EXCEPTION 'MEMBRE_INTROUVABLE'; END IF;
  IF m.role = 'responsable' THEN RAISE EXCEPTION 'RESPONSABLE'; END IF;
  SELECT * INTO t FROM tournoi_teams WHERE id = m.team_id FOR UPDATE;
  IF t.statut = 'confirme' THEN RAISE EXCEPTION 'STATUT'; END IF;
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

CREATE OR REPLACE FUNCTION tournoi_admin_reglages(p JSONB) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s tournoi_settings;
BEGIN
  IF NOT _tournoi_admin() THEN RAISE EXCEPTION 'INTERDIT'; END IF;
  SELECT * INTO s FROM tournoi_settings WHERE id = 1 FOR UPDATE;
  IF p ? 'cloture' THEN s.cloture := (p ->> 'cloture')::timestamptz; END IF;
  IF p ? 'ouvert' THEN s.ouvert := (p ->> 'ouvert')::boolean; END IF;
  IF p ? 'annee_min' THEN s.annee_min := (p ->> 'annee_min')::int; END IF;
  IF p ? 'annee_max' THEN s.annee_max := (p ->> 'annee_max')::int; END IF;
  IF p ? 'joueurs_min' THEN s.joueurs_min := (p ->> 'joueurs_min')::int; END IF;
  IF p ? 'joueurs_max' THEN s.joueurs_max := (p ->> 'joueurs_max')::int; END IF;
  IF p ? 'places' THEN s.places := (p ->> 'places')::int; END IF;
  IF p ? 'frais' THEN s.frais := (p ->> 'frais')::int; END IF;
  IF p ? 'numero_paiement' THEN s.numero_paiement := btrim(p ->> 'numero_paiement'); END IF;
  IF p ? 'titulaire' THEN s.titulaire := btrim(p ->> 'titulaire'); END IF;
  IF p ? 'modes' THEN s.modes := ARRAY(SELECT jsonb_array_elements_text(p -> 'modes')); END IF;
  IF p ? 'taille_max_mo' THEN s.taille_max_mo := (p ->> 'taille_max_mo')::int; END IF;
  IF p ? 'conservation_jours' THEN s.conservation_jours := (p ->> 'conservation_jours')::int; END IF;
  IF s.annee_min > s.annee_max OR s.joueurs_min < 1 OR s.joueurs_min > s.joueurs_max OR s.places < 1
     OR s.frais < 0 OR s.taille_max_mo NOT BETWEEN 1 AND 5 OR coalesce(array_length(s.modes, 1), 0) = 0 THEN
    RAISE EXCEPTION 'REGLAGES_INVALIDES';
  END IF;
  UPDATE tournoi_settings SET cloture = s.cloture, ouvert = s.ouvert, annee_min = s.annee_min, annee_max = s.annee_max,
         joueurs_min = s.joueurs_min, joueurs_max = s.joueurs_max, places = s.places, frais = s.frais,
         numero_paiement = s.numero_paiement, titulaire = s.titulaire, modes = s.modes,
         taille_max_mo = s.taille_max_mo, conservation_jours = s.conservation_jours, updated_at = now()
   WHERE id = 1;
END $$;

-- Après le tournoi : liste de toutes les pièces à effacer du stockage, puis on les retire des dossiers.
CREATE OR REPLACE FUNCTION tournoi_admin_pieces() RETURNS TEXT[]
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT _tournoi_admin() THEN RAISE EXCEPTION 'INTERDIT'; END IF;
  RETURN ARRAY(SELECT name FROM storage.objects WHERE bucket_id = 'tournoi_pieces' ORDER BY name);
END $$;

CREATE OR REPLACE FUNCTION tournoi_admin_pieces_effacees() RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT _tournoi_admin() THEN RAISE EXCEPTION 'INTERDIT'; END IF;
  UPDATE tournoi_members SET photo = NULL, cni_recto = NULL, cni_verso = NULL WHERE photo IS NOT NULL OR cni_recto IS NOT NULL OR cni_verso IS NOT NULL;
  UPDATE tournoi_teams SET logo = NULL, paiement_capture = NULL WHERE logo IS NOT NULL OR paiement_capture IS NOT NULL;
  UPDATE tournoi_settings SET pieces_supprimees_le = now() WHERE id = 1;
END $$;

-- ============================================================
-- Jour J (admin et staff) : contrôle à l'entrée
-- ============================================================

CREATE OR REPLACE FUNCTION tournoi_presence(p_membre UUID, p_present BOOLEAN) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT _tournoi_staff() THEN RAISE EXCEPTION 'INTERDIT'; END IF;
  UPDATE tournoi_members SET present = p_present, present_at = CASE WHEN p_present THEN now() END WHERE id = p_membre;
  IF NOT FOUND THEN RAISE EXCEPTION 'MEMBRE_INTROUVABLE'; END IF;
END $$;

-- Scan du QR code d'une licence / d'un badge : renvoie la personne et la marque présente si l'équipe est confirmée
CREATE OR REPLACE FUNCTION tournoi_scan(p_qr TEXT) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m tournoi_members; t tournoi_teams; v_deja TIMESTAMPTZ;
BEGIN
  IF NOT _tournoi_staff() THEN RAISE EXCEPTION 'INTERDIT'; END IF;
  SELECT * INTO m FROM tournoi_members WHERE qr = regexp_replace(coalesce(p_qr, ''), '^.*[:/]', '') FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'erreur', 'INCONNU'); END IF;
  SELECT * INTO t FROM tournoi_teams WHERE id = m.team_id;
  v_deja := m.present_at;
  IF t.statut = 'confirme' AND NOT m.present THEN
    UPDATE tournoi_members SET present = true, present_at = now() WHERE id = m.id;
  END IF;
  RETURN jsonb_build_object('ok', t.statut = 'confirme', 'erreur', CASE WHEN t.statut <> 'confirme' THEN 'NON_CONFIRMEE' END,
    'membre_id', m.id, 'role', m.role, 'nom', m.nom, 'prenom', m.prenom, 'ordre', m.ordre, 'photo', m.photo,
    'equipe', t.nom, 'ref', t.ref, 'statut', t.statut, 'deja_present_at', v_deja);
END $$;

-- ============================================================
-- Accès staff
-- ============================================================

-- Ce que le compte connecté peut faire dans le tournoi (la page staff s'en sert pour s'afficher)
CREATE OR REPLACE FUNCTION tournoi_mon_acces() RETURNS JSONB
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object('staff', _tournoi_staff(), 'admin', _tournoi_admin(), 'email', lower(coalesce(auth.jwt() ->> 'email', '')))
$$;

-- Ajouter / modifier / retirer un email de la liste (admin). On ne peut ni se retirer soi-même ni s'enlever le rôle admin.
CREATE OR REPLACE FUNCTION tournoi_admin_acces(p_email TEXT, p_admin BOOLEAN, p_retirer BOOLEAN DEFAULT false) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v TEXT := lower(btrim(coalesce(p_email, '')));
BEGIN
  IF NOT _tournoi_admin() THEN RAISE EXCEPTION 'INTERDIT'; END IF;
  IF v !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN RAISE EXCEPTION 'EMAIL_INVALIDE'; END IF;
  IF v LIKE '%@transport.fiveur.com' THEN RAISE EXCEPTION 'EMAIL_PARENT'; END IF;
  IF v = lower(coalesce(auth.jwt() ->> 'email', '')) THEN RAISE EXCEPTION 'ACCES_SOI'; END IF;
  IF p_retirer THEN
    DELETE FROM tournoi_acces WHERE email = v;
    DELETE FROM tournoi_push WHERE lower(email) = v;
  ELSE
    INSERT INTO tournoi_acces (email, admin) VALUES (v, coalesce(p_admin, false))
    ON CONFLICT (email) DO UPDATE SET admin = EXCLUDED.admin;
  END IF;
END $$;

-- Droits d'exécution : les fonctions internes ne sont pas appelables depuis le site
REVOKE EXECUTE ON FUNCTION _tournoi_norm(TEXT), _tournoi_tel(TEXT), _tournoi_date(TEXT), _tournoi_txt(TEXT, TEXT),
  _tournoi_piece(TEXT, BOOLEAN, TEXT, BOOLEAN), _tournoi_journal(TEXT, JSONB), _tournoi_confirmees(),
  _tournoi_infos_json(tournoi_settings), _tournoi_vue(UUID), _tournoi_valider_joueur(JSONB, TEXT, tournoi_settings)
  FROM PUBLIC, anon, authenticated;
-- _tournoi_staff / _tournoi_admin servent aux règles de lecture : les comptes connectés doivent pouvoir les évaluer
REVOKE EXECUTE ON FUNCTION _tournoi_staff(), _tournoi_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION _tournoi_staff(), _tournoi_admin() TO authenticated;
REVOKE EXECUTE ON FUNCTION tournoi_admin(UUID, INT, TEXT, JSONB), tournoi_admin_verifier(UUID, BOOLEAN),
  tournoi_admin_membre(UUID, JSONB), tournoi_admin_retirer(UUID), tournoi_admin_reglages(JSONB),
  tournoi_admin_pieces(), tournoi_admin_pieces_effacees(), tournoi_presence(UUID, BOOLEAN), tournoi_scan(TEXT),
  tournoi_mon_acces(), tournoi_admin_acces(TEXT, BOOLEAN, BOOLEAN)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION tournoi_infos(), tournoi_deposer(JSONB), tournoi_connexion(TEXT, TEXT, TEXT),
  tournoi_suivi(TEXT), tournoi_corriger(TEXT, JSONB), tournoi_notif_abonnements(TEXT), tournoi_push_oublier(TEXT)
  TO anon, authenticated;
GRANT EXECUTE ON FUNCTION tournoi_admin(UUID, INT, TEXT, JSONB), tournoi_admin_verifier(UUID, BOOLEAN),
  tournoi_admin_membre(UUID, JSONB), tournoi_admin_retirer(UUID), tournoi_admin_reglages(JSONB),
  tournoi_admin_pieces(), tournoi_admin_pieces_effacees(), tournoi_presence(UUID, BOOLEAN), tournoi_scan(TEXT),
  tournoi_mon_acces(), tournoi_admin_acces(TEXT, BOOLEAN, BOOLEAN)
  TO authenticated;

-- Pour vérifier : comptes qui ont accès au tournoi (admin = peut agir, sinon lecture seule)
SELECT email, admin FROM tournoi_acces ORDER BY admin DESC, email;
