import { supabase } from "./supabase";
import { BUCKET_TOURNOI, cleEnfant, type Correction, type StatutDossier, type StatutPaiement } from "./tournoi";

// Espace staff du tournoi : lecture des dossiers, liens temporaires vers les pièces, notifications admin.

export interface Membre {
  id: string; team_id: string; role: "responsable" | "adjoint" | "joueur"; ordre: number;
  nom: string; prenom: string; telephone: string | null; date_naissance: string | null;
  photo: string | null; cni_recto: string | null; cni_verso: string | null;
  verifie: boolean; qr: string; present: boolean; present_at: string | null;
}

export interface Equipe {
  id: string; ref: string; nom: string; logo: string | null; telephone: string; code: string; token: string;
  langue: "fr" | "ar"; statut: StatutDossier; paiement_statut: StatutPaiement; paiement_moyen: string | null;
  paiement_capture: string | null; paiement_motif: string | null; motif: string | null;
  corrections: Correction[]; journal: { t: string; qui: string; action: string; [k: string]: unknown }[];
  version: number; essais: number; created_at: string; updated_at: string; confirme_at: string | null;
  tournoi_members: Membre[];
}

export interface Reglages {
  nom: string; date_tournoi: string; lieu: string; cloture: string; ouvert: boolean;
  annee_min: number; annee_max: number; joueurs_min: number; joueurs_max: number; places: number; frais: number;
  modes: string[]; numero_paiement: string; titulaire: string; contacts: string[];
  taille_max_mo: number; conservation_jours: number; pieces_supprimees_le: string | null;
}

/** Badge de l'organisation (gérant, arbitre, staff…), sans équipe. */
export interface BadgeOrga { id: string; nom: string; prenom: string; fonction: string; photo: string | null; created_at: string }

export const FONCTIONS_ORGA = ["Gérant", "Organisation", "Arbitre", "Staff", "Médical", "Sécurité", "Presse", "Bénévole", "Invité"];

/** null = le SQL v2 (table tournoi_badges) n'est pas encore collé. */
export async function chargerBadges(): Promise<BadgeOrga[] | null> {
  const { data, error } = await supabase.from("tournoi_badges").select("*").order("created_at", { ascending: true });
  if (error) return null;
  return data as BadgeOrga[];
}

export const ordreMembres = (a: Membre, b: Membre) => {
  const r = (m: Membre) => (m.role === "responsable" ? 0 : m.role === "adjoint" ? 1 : 2);
  return r(a) - r(b) || a.ordre - b.ordre;
};

export async function chargerTournoi(): Promise<{ equipes: Equipe[]; reglages: Reglages | null; erreur: string | null }> {
  const [e, r] = await Promise.all([
    supabase.from("tournoi_teams").select("*, tournoi_members(*)").order("created_at", { ascending: true }),
    supabase.from("tournoi_settings").select("*").eq("id", 1).maybeSingle(),
  ]);
  if (e.error) return { equipes: [], reglages: null, erreur: e.error.message };
  const equipes = (e.data as Equipe[]).map(x => ({ ...x, tournoi_members: [...x.tournoi_members].sort(ordreMembres) }));
  return { equipes, reglages: (r.data as Reglages) || null, erreur: null };
}

/** Liens temporaires (10 min) vers les pièces privées. */
export async function liensPieces(paths: (string | null | undefined)[]): Promise<Record<string, string>> {
  const liste = [...new Set(paths.filter((p): p is string => !!p))];
  if (!liste.length) return {};
  const out: Record<string, string> = {};
  for (let i = 0; i < liste.length; i += 100) {
    const { data } = await supabase.storage.from(BUCKET_TOURNOI).createSignedUrls(liste.slice(i, i + 100), 600);
    for (const x of data || []) if (x.signedUrl && x.path) out[x.path] = x.signedUrl;
  }
  return out;
}

/** Relit une pièce privée (pour la recadrer). Espace staff uniquement. */
export async function telechargerPiece(path: string): Promise<Blob | null> {
  const l = await liensPieces([path]);
  if (!l[path]) return null;
  const r = await fetch(l[path]);
  return r.ok ? await r.blob() : null;
}

/** Enfants présents dans plusieurs équipes (même nom + prénom + date) : alerte pour l'admin. */
export function doublonsEntreEquipes(equipes: Equipe[]): Map<string, { equipe: string; ref: string; teamId: string }[]> {
  const parCle = new Map<string, { equipe: string; ref: string; teamId: string }[]>();
  for (const e of equipes) {
    if (e.statut === "refuse") continue;
    for (const m of e.tournoi_members) {
      if (m.role !== "joueur") continue;
      const k = cleEnfant(m.nom, m.prenom, m.date_naissance);
      parCle.set(k, [...(parCle.get(k) || []), { equipe: e.nom, ref: e.ref, teamId: e.id }]);
    }
  }
  for (const [k, v] of parCle) if (new Set(v.map(x => x.teamId)).size < 2) parCle.delete(k);
  return parCle;
}

export const ERREURS_ADMIN: Record<string, string> = {
  VERSION: "Le dossier a été modifié entre-temps (par le coach ou un autre admin). Il a été rechargé : vérifiez puis recommencez.",
  INTERDIT: "Action réservée à l'admin.",
  PAIEMENT_NON_VERIFIE: "Validez d'abord le paiement (Paiement OK).",
  NON_VERIFIES: "Cochez « vérifié » pour chaque membre avant de confirmer.",
  COMPLET: "Les places sont toutes prises : confirmation impossible. Mettez l'équipe en liste d'attente.",
  NB_JOUEURS: "Nombre de joueurs hors limites (maximum atteint, voir Réglages).",
  STATUT: "Action impossible dans l'état actuel du dossier.",
  MOTIF_OBLIGATOIRE: "Le motif est obligatoire.",
  PAS_DE_CAPTURE: "Aucune capture de paiement dans le dossier.",
  CORRECTIONS_VIDES: "Ajoutez au moins une correction.",
  MESSAGE_VIDE: "Chaque correction doit avoir un message.",
  EQUIPE_EXISTE: "Une autre équipe active a déjà ce nom et ce téléphone.",
  RESPONSABLE: "Le responsable ne peut pas être retiré.",
  REGLAGES_INVALIDES: "Réglages incohérents (années, nombre de joueurs, places, taille…).",
  MEMBRE_INTROUVABLE: "Membre introuvable (rechargez la page).",
  DATE: "Date invalide.",
  CHAMP: "Champ vide ou trop long.",
  TROP_DE_BADGES: "200 badges maximum.",
  INTROUVABLE: "Introuvable (rechargez la page).",
  PIECE_DEJA_UTILISEE: "Cette photo est déjà utilisée ailleurs : reprenez-en une.",
  PIECE_ABSENTE: "La photo n'a pas été reçue : renvoyez-la.",
  PIECE_INVALIDE: "Photo invalide : reprenez-la.",
  PIECE_FORMAT: "Format de photo non reconnu : reprenez-la avec l'appareil photo.",
  ANNEE: "Année de naissance en dehors des années autorisées (voir Réglages).",
  JOUEUR_DOUBLE: "Ce joueur est déjà dans l'équipe (même nom, prénom et date).",
};

export function erreurAdmin(msg: string | undefined): string {
  const code = (msg || "").split(":")[0];
  return ERREURS_ADMIN[code] || msg || "Erreur inconnue";
}

export const LIBELLES_STATUT: Record<StatutDossier, string> = {
  recu: "Reçu — à vérifier", a_corriger: "À corriger", confirme: "Confirmée", attente: "Liste d'attente", refuse: "Refusé",
};
export const COULEURS_STATUT: Record<StatutDossier, string> = {
  recu: "bg-sky-500/15 text-sky-300", a_corriger: "bg-amber-500/15 text-amber-300", confirme: "bg-fiver-green/15 text-fiver-green",
  attente: "bg-violet-500/15 text-violet-300", refuse: "bg-red-500/15 text-red-300",
};
export const LIBELLES_PAIEMENT: Record<StatutPaiement, string> = { a_verifier: "Paiement à vérifier", ok: "Paiement OK", refuse: "Paiement pas OK" };
export const COULEURS_PAIEMENT: Record<StatutPaiement, string> = {
  a_verifier: "bg-amber-500/15 text-amber-300", ok: "bg-fiver-green/15 text-fiver-green", refuse: "bg-red-500/15 text-red-300",
};

// ---------- Notifications sur le téléphone de l'admin ----------

const CLE_PUBLIQUE = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || "";
function cleEnOctets(base64: string) {
  const b = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from([...atob(b)].map(c => c.charCodeAt(0)));
}
export type EtatPushStaff = "indisponible" | "iphone_a_installer" | "refuse" | "a_activer" | "actif";

export async function etatPushStaff(): Promise<EtatPushStaff> {
  if (typeof window === "undefined" || !CLE_PUBLIQUE) return "indisponible";
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const installe = window.matchMedia?.("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  if (ios && !installe) return "iphone_a_installer";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "indisponible";
  if (Notification.permission === "denied") return "refuse";
  const reg = await navigator.serviceWorker.getRegistration("/staff/").catch(() => undefined);
  const ab = reg?.active?.scriptURL.includes("sw-staff") ? await reg.pushManager.getSubscription().catch(() => null) : null;
  return ab && Notification.permission === "granted" ? "actif" : "a_activer";
}

export async function activerPushStaff(): Promise<EtatPushStaff> {
  const reg = await navigator.serviceWorker.register("/sw-staff.js", { scope: "/staff/" });
  for (let i = 0; i < 50 && !reg.active; i++) await new Promise(r => setTimeout(r, 100));
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return permission === "denied" ? "refuse" : "a_activer";
  const ab = (await reg.pushManager.getSubscription())
    || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: cleEnOctets(CLE_PUBLIQUE) });
  const json = ab.toJSON();
  const { error } = await supabase.from("tournoi_push").upsert({ endpoint: json.endpoint, abonnement: json }, { onConflict: "endpoint" });
  if (error) throw error;
  return "actif";
}

export async function desactiverPushStaff(): Promise<EtatPushStaff> {
  const reg = await navigator.serviceWorker.getRegistration("/staff/");
  const ab = await reg?.pushManager.getSubscription();
  if (ab) {
    await supabase.from("tournoi_push").delete().eq("endpoint", ab.endpoint);
    await ab.unsubscribe();
  }
  return "a_activer";
}

export function telecharger(nom: string, contenu: string, type = "text/csv;charset=utf-8") {
  const blob = new Blob(["﻿" + contenu], { type });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = nom;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

export function exportCsv(equipes: Equipe[]): string {
  const sep = ";";
  const q = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const lignes = [["Référence", "Équipe", "Statut", "Paiement", "Moyen", "Téléphone responsable", "Rôle", "N°", "Nom", "Prénom", "Date de naissance", "Vérifié", "Présent", "Déposé le", "Confirmé le"].map(q).join(sep)];
  for (const e of equipes) {
    for (const m of e.tournoi_members) {
      lignes.push([
        e.ref, e.nom, LIBELLES_STATUT[e.statut], LIBELLES_PAIEMENT[e.paiement_statut], e.paiement_moyen, e.telephone,
        m.role, m.role === "joueur" ? m.ordre : "", m.nom, m.prenom, m.date_naissance ? m.date_naissance.split("-").reverse().join("/") : "",
        m.verifie ? "oui" : "non", m.present ? "oui" : "non",
        new Date(e.created_at).toLocaleString("fr-FR"), e.confirme_at ? new Date(e.confirme_at).toLocaleString("fr-FR") : "",
      ].map(q).join(sep));
    }
  }
  return lignes.join("\r\n");
}
