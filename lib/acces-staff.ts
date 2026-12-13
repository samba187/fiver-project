import { supabase } from "@/lib/supabase";

// Qui a le droit d'entrer dans /staff : les emails de la liste « staff_acces » (gérée dans Paramètres → Accès staff).
// Être connecté ne suffit pas : n'importe qui peut se créer un compte (ex. inscription Navette).
export interface AccesStaff {
  staff: boolean;
  admin: boolean;
  email: string;
  /** Le SQL supabase-securite-1-acces-staff.sql n'est pas encore collé : ancien fonctionnement (« admin » dans l'email) */
  sqlManquant?: boolean;
  /** Vérification impossible (réseau) : ne pas déconnecter, proposer de réessayer */
  erreur?: boolean;
}

export async function monAccesStaff(): Promise<AccesStaff | null> {
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) return null;
  const email = (u.user.email || "").toLowerCase();
  const { data, error } = await supabase.rpc("staff_mon_acces");
  if (error) {
    if (fonctionAbsente(error)) return { staff: true, admin: email.includes("admin"), email, sqlManquant: true };
    return { staff: false, admin: false, email, erreur: true };
  }
  const a = data as { staff: boolean; admin: boolean; email: string };
  return { staff: !!a.staff, admin: !!a.staff && !!a.admin, email: a.email || email };
}

/** La fonction SQL n'existe pas (SQL pas encore collé dans Supabase) */
export function fonctionAbsente(error: { code?: string; message?: string }) {
  return error.code === "PGRST202" || error.code === "42883" || /could not find the function|schema cache|does not exist/i.test(error.message || "");
}

export async function deconnecterStaff() {
  await supabase.auth.signOut();
  document.cookie = "fiver_session=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT;";
}

const ERREURS: Record<string, string> = {
  INTERDIT: "Réservé aux admins.",
  EMAIL_INVALIDE: "Email invalide.",
  EMAIL_PARENT: "C'est un compte Navette de parent : il ne peut pas avoir accès à l'espace staff.",
  ACCES_SOI: "Vous ne pouvez pas modifier votre propre accès.",
};

export function erreurAcces(message: string) {
  const code = Object.keys(ERREURS).find(k => message.includes(k));
  if (code) return ERREURS[code];
  if (/staff_acces|staff_gerer_acces|schema cache|does not exist/i.test(message)) return "Collez d'abord le fichier supabase-securite-1-acces-staff.sql dans Supabase.";
  return "Erreur : " + message;
}
