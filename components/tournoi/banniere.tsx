"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Trophy, ChevronRight } from "lucide-react";
import { supabase } from "@/lib/supabase";
import type { InfosTournoi } from "@/lib/tournoi";

// Bannière du Grand Tournoi U13 sur l'accueil et la page Academy. Disparaît après la clôture
// (ou tant que le SQL du tournoi n'est pas installé).
export function BanniereTournoi() {
  const [infos, setInfos] = useState<InfosTournoi | null>(null);
  useEffect(() => {
    supabase.rpc("tournoi_infos").then(({ data, error }) => { if (!error && data) setInfos(data as InfosTournoi); });
  }, []);
  if (!infos || !infos.ouvert) return null;
  return (
    <section className="bg-fiver-black px-4 py-4">
      <Link href="/tournoi-u13" className="mx-auto flex max-w-5xl items-center gap-4 rounded-2xl border border-fiver-green/40 bg-gradient-to-r from-fiver-green/20 via-fiver-green/10 to-transparent p-4 transition hover:border-fiver-green" data-testid="banniere-tournoi">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-fiver-green text-fiver-black"><Trophy className="h-6 w-6" /></div>
        <div className="min-w-0 flex-1">
          <p className="font-heading text-lg font-bold uppercase leading-tight text-white">Grand Tournoi U13 — inscriptions ouvertes</p>
          <p className="text-sm text-white/65">Samedi 26 décembre · nés en {infos.annee_min}-{infos.annee_max} · 5 contre 5 · {infos.places_restantes > 0 ? `plus que ${infos.places_restantes} places` : "liste d'attente"}</p>
        </div>
        <span className="hidden shrink-0 items-center gap-1 rounded-lg bg-fiver-green px-4 py-2 text-sm font-bold uppercase text-fiver-black sm:flex">Inscrire mon équipe <ChevronRight className="h-4 w-4" /></span>
        <ChevronRight className="h-5 w-5 shrink-0 text-fiver-green sm:hidden" />
      </Link>
    </section>
  );
}
