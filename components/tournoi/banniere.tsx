"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Trophy, ChevronRight } from "lucide-react";
import { supabase } from "@/lib/supabase";
import type { InfosTournoi } from "@/lib/tournoi";

// Infos du tournoi partagées par la bannière et le menu (une seule requête par page).
// null tant que ce n'est pas chargé, si le SQL n'est pas installé ou en cas d'erreur.
let cache: Promise<InfosTournoi | null> | null = null;
export function useInfosTournoi() {
  const [infos, setInfos] = useState<InfosTournoi | null>(null);
  useEffect(() => {
    let actif = true;
    if (!cache) {
      cache = Promise.resolve(supabase.rpc("tournoi_infos"))
        .then(({ data, error }) => (!error && data ? (data as InfosTournoi) : null))
        .catch(() => null);
      // Rechargement possible à la prochaine navigation si ça a échoué.
      cache.then((r) => { if (!r) cache = null; });
    }
    cache.then((r) => { if (actif) setInfos(r); });
    return () => { actif = false; };
  }, []);
  return infos;
}

// Bannière du Grand Tournoi U13 sur l'accueil et la page Academy. Disparaît après la clôture
// (ou tant que le SQL du tournoi n'est pas installé).
export function BanniereTournoi() {
  const infos = useInfosTournoi();
  if (infos && !infos.ouvert && autourDuTournoi(infos.date_tournoi)) return (
    <section className="bg-fiver-black px-4 py-4">
      <Link href="/tournoi-u13/live" className="mx-auto flex max-w-5xl items-center gap-4 rounded-2xl border border-red-400/40 bg-gradient-to-r from-red-500/20 via-red-500/10 to-transparent p-4 transition hover:border-red-400" data-testid="banniere-live">
        <div className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-fiver-green text-fiver-black"><Trophy className="h-6 w-6" /><span className="absolute -right-0.5 -top-0.5 h-3 w-3 animate-pulse rounded-full bg-red-500" /></div>
        <div className="min-w-0 flex-1">
          <p className="font-heading text-lg font-bold uppercase leading-tight text-white">Grand Tournoi U13 — en direct</p>
          <p className="text-sm text-white/65">Scores, classements des poules, buteurs et phase finale</p>
        </div>
        <span className="hidden shrink-0 items-center gap-1 rounded-lg bg-fiver-green px-4 py-2 text-sm font-bold uppercase text-fiver-black sm:flex">Suivre le direct <ChevronRight className="h-4 w-4" /></span>
        <ChevronRight className="h-5 w-5 shrink-0 text-fiver-green sm:hidden" />
      </Link>
    </section>
  );
  if (!infos || !infos.ouvert) return null;
  return (
    <section className="bg-fiver-black px-4 py-4">
      <Link href="/tournoi-u13" className="mx-auto flex max-w-5xl items-center gap-4 rounded-2xl border border-fiver-green/40 bg-gradient-to-r from-fiver-green/20 via-fiver-green/10 to-transparent p-4 transition hover:border-fiver-green" data-testid="banniere-tournoi">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-fiver-green text-fiver-black"><Trophy className="h-6 w-6" /></div>
        <div className="min-w-0 flex-1">
          <p className="font-heading text-lg font-bold uppercase leading-tight text-white">Grand Tournoi U13 — inscriptions ouvertes</p>
          <p className="text-sm text-white/65">Samedi 26 décembre · nés en {infos.annee_min === infos.annee_max ? infos.annee_min : `${infos.annee_min}-${infos.annee_max}`} · 5 contre 5 · {infos.places_restantes > 0 ? `plus que ${infos.places_restantes} places` : "liste d'attente"}</p>
        </div>
        <span className="hidden shrink-0 items-center gap-1 rounded-lg bg-fiver-green px-4 py-2 text-sm font-bold uppercase text-fiver-black sm:flex">Inscrire mon équipe <ChevronRight className="h-4 w-4" /></span>
        <ChevronRight className="h-5 w-5 shrink-0 text-fiver-green sm:hidden" />
      </Link>
    </section>
  );
}

/** Du jour du tournoi au lendemain soir : la bannière renvoie vers les scores en direct. */
function autourDuTournoi(date: string) {
  const d = new Date(date).getTime();
  if (isNaN(d)) return false;
  const now = Date.now();
  return now >= d - 12 * 3600e3 && now <= d + 48 * 3600e3;
}
