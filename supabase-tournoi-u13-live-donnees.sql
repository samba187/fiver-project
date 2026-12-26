-- ============================================================
-- GRAND TOURNOI U13 — Scores en direct : DONNÉES (20 équipes, logos, 48 matchs)
-- ============================================================
-- À coller APRÈS supabase-tournoi-u13-live.sql. Tiré de tournoi-initial.json (module « Scores en direct U13 »).
-- Réexécutable : remet les équipes / horaires / logos du fichier sans effacer les buts déjà saisis.

INSERT INTO live_equipes (id, nom, poule, logo, ordre) VALUES
  ('fiveur-academy-c', 'Fiveur Academy C', 'B', '/tournoi-u13/logos/fiveur.webp', 1),
  ('academy-easy-b', 'Academy Easy B', 'B', '/tournoi-u13/logos/easy.webp', 2),
  ('fiveur-academy-b', 'Fiveur Academy B', 'A', '/tournoi-u13/logos/fiveur.webp', 3),
  ('academy-easy-a', 'Academy Easy A', 'A', '/tournoi-u13/logos/easy.webp', 4),
  ('academie-houssein-b', 'Académie Housseïn B', 'B', '/tournoi-u13/logos/hussein.webp', 5),
  ('fc-noujoum-tarhil', 'Fc Noujoum Tarhil', 'B', '/tournoi-u13/logos/noujoum17.webp', 6),
  ('noujoum-aintalkh', 'Noujoum Aintalkh', 'A', '/tournoi-u13/logos/nat.webp', 7),
  ('equipe-surprise', 'Équipe Surprise', 'A', '/tournoi-u13/logos/surprise.webp', 8),
  ('jeunesse-plus-de-sebkha', 'Jeunesse Plus de Sebkha', 'B', '/tournoi-u13/logos/jeunesse.webp', 9),
  ('fc-bechir-b', 'Fc Bechir B', 'A', '/tournoi-u13/logos/bechir.webp', 10),
  ('fc-ali', 'Fc Ali', 'C', '/tournoi-u13/logos/ali.webp', 11),
  ('socogim-academie-football', 'Socogim Académie Football', 'C', '/tournoi-u13/logos/socogim.webp', 12),
  ('fc-n-a-c', 'Fc N.A.C', 'D', '/tournoi-u13/logos/nac.webp', 13),
  ('academie-houssein-a', 'Académie Housseïn A', 'D', '/tournoi-u13/logos/hussein.webp', 14),
  ('club-zahra-b', 'Club Zahra B', 'C', '/tournoi-u13/logos/zahra.webp', 15),
  ('fc-bechir-a', 'Fc Bechir A', 'C', '/tournoi-u13/logos/bechir.webp', 16),
  ('fiveur-academy-d', 'Fiveur Academy D', 'D', '/tournoi-u13/logos/fiveur.webp', 17),
  ('club-zahra-a', 'Club Zahra A', 'D', '/tournoi-u13/logos/zahra.webp', 18),
  ('medina-3', 'Medina 3', 'D', '/tournoi-u13/logos/medina3.webp', 19),
  ('fiveur-academy-a', 'Fiveur Academy A', 'C', '/tournoi-u13/logos/fiveur.webp', 20)
ON CONFLICT (id) DO UPDATE SET nom = EXCLUDED.nom, poule = EXCLUDED.poule, logo = EXCLUDED.logo, ordre = EXCLUDED.ordre;

INSERT INTO live_matchs (id, phase, poule, heure, terrain, dom, ext, ordre) VALUES
  ('T1-01', 'poule', 'B', '09h00', '1', 'fiveur-academy-c', 'academy-easy-b', 1),
  ('T2-01', 'poule', 'C', '09h00', '2', 'fc-ali', 'socogim-academie-football', 2),
  ('T1-02', 'poule', 'A', '09h16', '1', 'fiveur-academy-b', 'academy-easy-a', 3),
  ('T2-02', 'poule', 'D', '09h16', '2', 'fc-n-a-c', 'academie-houssein-a', 4),
  ('T1-03', 'poule', 'B', '09h32', '1', 'academie-houssein-b', 'fc-noujoum-tarhil', 5),
  ('T2-03', 'poule', 'C', '09h32', '2', 'club-zahra-b', 'fc-bechir-a', 6),
  ('T1-04', 'poule', 'A', '09h48', '1', 'noujoum-aintalkh', 'equipe-surprise', 7),
  ('T2-04', 'poule', 'D', '09h48', '2', 'fiveur-academy-d', 'club-zahra-a', 8),
  ('T1-05', 'poule', 'B', '10h04', '1', 'fiveur-academy-c', 'jeunesse-plus-de-sebkha', 9),
  ('T2-05', 'poule', 'D', '10h04', '2', 'academie-houssein-a', 'medina-3', 10),
  ('T1-06', 'poule', 'A', '10h20', '1', 'academy-easy-a', 'fc-bechir-b', 11),
  ('T2-06', 'poule', 'C', '10h20', '2', 'club-zahra-b', 'socogim-academie-football', 12),
  ('T1-07', 'poule', 'B', '10h36', '1', 'academy-easy-b', 'fc-noujoum-tarhil', 13),
  ('T2-07', 'poule', 'C', '10h36', '2', 'fiveur-academy-a', 'fc-bechir-a', 14),
  ('T1-08', 'poule', 'A', '10h52', '1', 'fiveur-academy-b', 'noujoum-aintalkh', 15),
  ('T2-08', 'poule', 'D', '10h52', '2', 'club-zahra-a', 'medina-3', 16),
  ('T1-09', 'poule', 'B', '11h08', '1', 'fiveur-academy-c', 'academie-houssein-b', 17),
  ('T2-09', 'poule', 'C', '11h08', '2', 'club-zahra-b', 'fc-ali', 18),
  ('T1-10', 'poule', 'A', '11h24', '1', 'fc-bechir-b', 'equipe-surprise', 19),
  ('T2-10', 'poule', 'D', '11h24', '2', 'fiveur-academy-d', 'academie-houssein-a', 20),
  ('T1-11', 'poule', 'B', '11h40', '1', 'academy-easy-b', 'jeunesse-plus-de-sebkha', 21),
  ('T2-11', 'poule', 'C', '11h40', '2', 'fiveur-academy-a', 'socogim-academie-football', 22),
  ('T1-12', 'poule', 'A', '11h56', '1', 'academy-easy-a', 'noujoum-aintalkh', 23),
  ('T2-12', 'poule', 'D', '11h56', '2', 'fc-n-a-c', 'medina-3', 24),
  ('T1-13', 'poule', 'B', '12h12', '1', 'fiveur-academy-c', 'fc-noujoum-tarhil', 25),
  ('T2-13', 'poule', 'C', '12h12', '2', 'fc-ali', 'fc-bechir-a', 26),
  ('T1-14', 'poule', 'A', '12h28', '1', 'fiveur-academy-b', 'fc-bechir-b', 27),
  ('T2-14', 'poule', 'D', '12h28', '2', 'club-zahra-a', 'academie-houssein-a', 28),
  ('T1-15', 'poule', 'B', '12h44', '1', 'jeunesse-plus-de-sebkha', 'academie-houssein-b', 29),
  ('T2-15', 'poule', 'C', '12h44', '2', 'fiveur-academy-a', 'club-zahra-b', 30),
  ('T1-16', 'poule', 'A', '13h00', '1', 'academy-easy-a', 'equipe-surprise', 31),
  ('T2-16', 'poule', 'D', '13h00', '2', 'fiveur-academy-d', 'fc-n-a-c', 32),
  ('T1-17', 'poule', 'A', '13h16', '1', 'noujoum-aintalkh', 'fc-bechir-b', 33),
  ('T2-17', 'poule', 'C', '13h16', '2', 'fc-bechir-a', 'socogim-academie-football', 34),
  ('T1-18', 'poule', 'B', '13h32', '1', 'academy-easy-b', 'academie-houssein-b', 35),
  ('T2-18', 'poule', 'C', '13h32', '2', 'fiveur-academy-a', 'fc-ali', 36),
  ('T1-19', 'poule', 'A', '13h48', '1', 'fiveur-academy-b', 'equipe-surprise', 37),
  ('T2-19', 'poule', 'D', '13h48', '2', 'club-zahra-a', 'fc-n-a-c', 38),
  ('T1-20', 'poule', 'B', '14h04', '1', 'jeunesse-plus-de-sebkha', 'fc-noujoum-tarhil', 39),
  ('T2-20', 'poule', 'D', '14h04', '2', 'fiveur-academy-d', 'medina-3', 40),
  ('QF1', 'quart', NULL, '15h30', '1', '1A', '2B', 41),
  ('QF2', 'quart', NULL, '15h30', '2', '1C', '2D', 42),
  ('QF3', 'quart', NULL, '15h50', '1', '1B', '2A', 43),
  ('QF4', 'quart', NULL, '15h50', '2', '1D', '2C', 44),
  ('SF1', 'demi', NULL, '16h15', '1', 'V:QF1', 'V:QF2', 45),
  ('SF2', 'demi', NULL, '16h15', '2', 'V:QF3', 'V:QF4', 46),
  ('P3', 'troisieme', NULL, '16h40', '1', 'P:SF1', 'P:SF2', 47),
  ('F', 'finale', NULL, '17h05', '1', 'V:SF1', 'V:SF2', 48)
ON CONFLICT (id) DO UPDATE SET phase = EXCLUDED.phase, poule = EXCLUDED.poule, heure = EXCLUDED.heure, terrain = EXCLUDED.terrain,
       dom = EXCLUDED.dom, ext = EXCLUDED.ext, ordre = EXCLUDED.ordre, updated_at = now();

UPDATE live_meta SET version = version + 1, logos_version = logos_version + 1, updated_at = now() WHERE id = 1;
INSERT INTO live_journal (par, action, detail) VALUES ('sql', 'config', '{"equipes": 20, "matchs": 48}');

-- Pour vérifier : 20 équipes, 20 logos, 48 matchs, et le code des bénévoles
SELECT (SELECT count(*) FROM live_equipes) AS equipes, (SELECT count(logo) FROM live_equipes) AS logos,
       (SELECT count(*) FROM live_matchs) AS matchs, (SELECT code FROM live_acces WHERE id = 1) AS code_benevoles;
