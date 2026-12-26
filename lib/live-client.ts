"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { fonctionAbsente } from "@/lib/acces-staff";
import { erreurLive, type LiveEtat } from "@/lib/live";

/** Charge l'état du direct et le tient à jour (toutes les `intervalle` ms, seulement si quelque chose a changé). */
export function useLive(intervalle = 5000) {
  const [etat, setEtat] = useState<LiveEtat | null>(null);
  const [logos, setLogos] = useState<Record<string, string>>({});
  const [erreur, setErreur] = useState<"" | "sql" | "reseau">("");
  const vu = useRef<{ version: number | null; logos: number | null }>({ version: null, logos: null });
  const enCours = useRef(false);

  const charger = useCallback(async (force = false) => {
    if (enCours.current && !force) return;
    enCours.current = true;
    try {
      const avecLogos = vu.current.logos === null;
      const { data, error } = await supabase.rpc("live_etat", { p_version: force ? null : vu.current.version, p_logos: avecLogos });
      if (error) { setErreur(fonctionAbsente(error) ? "sql" : "reseau"); return; }
      setErreur("");
      const d = data as LiveEtat & { inchange?: boolean; logos?: Record<string, string> | null };
      if (d.logos) { setLogos(d.logos); vu.current.logos = d.logos_version; }
      else if (vu.current.logos !== null && d.logos_version !== vu.current.logos) {
        vu.current.logos = null; // logos changés : on les redemande au prochain passage
        setTimeout(() => charger(true), 0);
      }
      if (!d.inchange) { vu.current.version = d.version; setEtat(d); }
    } catch {
      setErreur("reseau");
    } finally {
      enCours.current = false;
    }
  }, []);

  useEffect(() => {
    charger(true);
    const i = setInterval(() => { if (document.visibilityState === "visible") charger(); }, intervalle);
    const vis = () => { if (document.visibilityState === "visible") charger(); };
    document.addEventListener("visibilitychange", vis);
    window.addEventListener("online", vis);
    return () => { clearInterval(i); document.removeEventListener("visibilitychange", vis); window.removeEventListener("online", vis); };
  }, [charger, intervalle]);

  return { etat, logos, erreur, recharger: () => charger(true) };
}

/** Saisie sans compte : le code des bénévoles + le prénom de la personne (pour l'historique). null = compte staff connecté. */
export type AccesSaisie = { code: string; nom: string } | null;

const MESSAGES: Record<string, string> = {
  CODE: "Code incorrect, ou changé par l'admin : entrez le nouveau code.",
  BLOQUE: "Trop de codes faux : saisie par code bloquée 10 minutes (l'admin peut changer le code pour débloquer).",
};

/** Appel d'une fonction de saisie. `deconnecte` : le code n'est plus bon, il faut le redemander. */
export async function saisir(fn: string, args: Record<string, unknown>, acces: AccesSaisie, avecNom = true):
  Promise<{ data?: Record<string, unknown>; erreur?: string; deconnecte?: boolean }> {
  try {
    const { data, error } = await supabase.rpc(fn, acces ? { ...args, p_code: acces.code, ...(avecNom ? { p_nom: acces.nom } : {}) } : args);
    if (error) return { erreur: fonctionAbsente(error) ? "La mise à jour SQL des scores en direct manque dans Supabase." : erreurLive(error.message) };
    const d = data as Record<string, unknown> | null;
    if (d && typeof d === "object" && typeof d.erreur === "string") {
      const code = d.erreur;
      if (!acces && code === "CODE") return { erreur: "Votre compte n'a pas le droit de saisir les scores." };
      return { erreur: MESSAGES[code] || code, deconnecte: code === "CODE" };
    }
    return { data: d || {} };
  } catch {
    return { erreur: "Pas de connexion : vérifiez le réseau et réessayez." };
  }
}
