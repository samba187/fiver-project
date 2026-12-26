"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { fonctionAbsente } from "@/lib/acces-staff";
import type { LiveEtat } from "@/lib/live";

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
