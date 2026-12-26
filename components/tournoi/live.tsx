"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { Trophy, Radio, CalendarClock, ListOrdered, Goal, GitFork, Loader2, WifiOff } from "lucide-react";
import { cn } from "@/lib/utils";
import { useLive } from "@/lib/live-client";
import {
  calculer, enJeu, heureLisible, parHoraire, PHASES, STATUTS, sansNom,
  type Calcul, type LiveEquipe, type LiveMatch, type LiveEtat,
} from "@/lib/live";

type Onglet = "direct" | "matchs" | "classements" | "buteurs" | "finale";

export function LogoEquipe({ equipe, logos, taille = 28 }: { equipe: LiveEquipe | null; logos: Record<string, string>; taille?: number }) {
  const src = equipe && logos[equipe.id];
  const style = { width: taille, height: taille };
  // eslint-disable-next-line @next/next/no-img-element
  if (src) return <img src={src} alt="" style={style} className="shrink-0 rounded-full bg-white object-contain" />;
  const init = equipe ? equipe.nom.split(/\s+/).map(m => m[0]).join("").slice(0, 2).toUpperCase() : "?";
  return <span style={{ ...style, fontSize: taille * 0.38 }} className="flex shrink-0 items-center justify-center rounded-full bg-white/10 font-bold text-white/60">{init}</span>;
}

export function PastilleStatut({ m }: { m: LiveMatch }) {
  if (enJeu(m)) return (
    <span className="inline-flex items-center gap-1 rounded-full bg-red-500/15 px-2 py-0.5 text-[11px] font-bold uppercase text-red-300">
      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-400" /> {m.statut === "mitemps" ? "Mi-temps" : "En direct"}
    </span>
  );
  if (m.statut === "termine") return <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-semibold uppercase text-white/55">Terminé</span>;
  return <span className="rounded-full bg-sky-400/10 px-2 py-0.5 text-[11px] font-semibold uppercase text-sky-300">{STATUTS[m.statut]}</span>;
}

export function infosMatch(m: LiveMatch) {
  return [heureLisible(m.heure), m.terrain && (/^\d+$/.test(m.terrain) ? `Terrain ${m.terrain}` : m.terrain), m.phase === "poule" ? (m.poule ? `Poule ${m.poule}` : "") : PHASES[m.phase]]
    .filter(Boolean).join(" · ");
}

export function CarteMatch({ m, c, logos, buts = true, onClick, testId }: {
  m: LiveMatch; c: Calcul; logos: Record<string, string>; buts?: boolean; onClick?: () => void; testId?: string;
}) {
  const s = c.score(m);
  const v = c.vainqueur(m);
  const joue = m.statut !== "avenir";
  const tab = m.tab_dom != null && m.tab_ext != null;
  const liste = c.butsDe(m);
  const cote = (k: "dom" | "ext") => (
    <div className={cn("flex min-w-0 flex-1 items-center gap-2", k === "ext" && "flex-row-reverse text-right")}>
      <LogoEquipe equipe={c.equipe(m, k)} logos={logos} />
      <span className={cn("line-clamp-2 min-w-0 break-words text-[13px] leading-tight sm:text-sm", v === k ? "font-bold text-white" : v ? "text-white/55" : "font-semibold text-white/90", !c.equipe(m, k) && "italic text-white/45")}>{c.libelle(m, k)}</span>
    </div>
  );
  const Tag = onClick ? "button" : "div";
  return (
    <Tag onClick={onClick} data-testid={testId} data-match={m.id}
      className={cn("block w-full min-w-0 overflow-hidden rounded-xl border bg-white/[0.03] p-3 text-left", enJeu(m) ? "border-red-400/40" : "border-white/10", onClick && "hover:border-white/25")}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="truncate text-[11px] text-white/45">{infosMatch(m)}</span>
        <PastilleStatut m={m} />
      </div>
      <div className="flex items-center gap-2">
        {cote("dom")}
        <div className="shrink-0 text-center">
          {joue
            ? <span className={cn("rounded-lg px-2.5 py-1 font-heading text-xl font-black tabular-nums", enJeu(m) ? "bg-red-500/15 text-white" : "bg-white/10 text-white")} data-testid="score">{s.dom} - {s.ext}</span>
            : <span className="rounded-lg bg-white/5 px-2.5 py-1 text-sm font-bold text-white/70">{heureLisible(m.heure) || "VS"}</span>}
          {tab && <p className="mt-1 text-[10px] text-white/50">t.a.b. {m.tab_dom}-{m.tab_ext}</p>}
        </div>
        {cote("ext")}
      </div>
      {buts && liste.length > 0 && (
        <div className="mt-2 grid grid-cols-2 gap-x-3 border-t border-white/5 pt-2 text-[11px] text-white/60">
          <div className="space-y-0.5">{liste.filter(b => b.cote === "dom").map(b => <p key={b.id}>⚽ {sansNom(b.joueur) ? "But" : b.joueur}{b.csc ? " (csc)" : ""}{b.minute != null ? ` ${b.minute}'` : ""}</p>)}</div>
          <div className="space-y-0.5 text-right">{liste.filter(b => b.cote === "ext").map(b => <p key={b.id}>{sansNom(b.joueur) ? "But" : b.joueur}{b.csc ? " (csc)" : ""}{b.minute != null ? ` ${b.minute}'` : ""} ⚽</p>)}</div>
        </div>
      )}
    </Tag>
  );
}

export function TableClassement({ poule, c, logos }: { poule: string; c: Calcul; logos: Record<string, string> }) {
  const lignes = c.classement(poule);
  const finie = c.pouleFinie(poule);
  return (
    <div className="overflow-hidden rounded-xl border border-white/10 bg-white/[0.03]" data-testid={`classement-${poule}`}>
      <div className="flex items-center justify-between border-b border-white/10 px-3 py-2">
        <p className="font-heading text-lg font-bold uppercase text-white">Poule {poule}</p>
        <span className={cn("text-[11px]", finie ? "text-fiver-green" : "text-white/40")}>{finie ? "Terminée" : "Provisoire"}</span>
      </div>
      <table className="w-full text-sm">
        <thead><tr className="text-[11px] uppercase text-white/40">
          <th className="w-7 py-1.5 pl-3 text-left">#</th><th className="text-left">Équipe</th>
          <th className="w-7">J</th><th className="hidden w-7 sm:table-cell">G</th><th className="hidden w-7 sm:table-cell">N</th><th className="hidden w-7 sm:table-cell">P</th>
          <th className="hidden w-9 sm:table-cell">BP</th><th className="hidden w-9 sm:table-cell">BC</th><th className="w-9">Diff</th><th className="w-10 pr-3 text-right">Pts</th>
        </tr></thead>
        <tbody>
          {lignes.map(l => (
            <tr key={l.equipe.id} className={cn("border-t border-white/5", l.rang <= 2 && "bg-fiver-green/[0.06]")} data-testid="ligne-classement">
              <td className={cn("py-2 pl-3 font-bold", l.rang <= 2 ? "text-fiver-green" : "text-white/50")}>{l.rang}</td>
              <td><div className="flex min-w-0 items-center gap-2"><LogoEquipe equipe={l.equipe} logos={logos} taille={22} /><span className="truncate font-semibold text-white">{l.equipe.nom}</span>
                {finie && l.rang <= 2 && <span className="hidden rounded bg-fiver-green/20 px-1 text-[10px] font-bold uppercase text-fiver-green sm:inline">Qualifié</span>}</div></td>
              <td className="text-center text-white/70">{l.j}</td>
              <td className="hidden text-center text-white/60 sm:table-cell">{l.g}</td><td className="hidden text-center text-white/60 sm:table-cell">{l.n}</td><td className="hidden text-center text-white/60 sm:table-cell">{l.p}</td>
              <td className="hidden text-center text-white/60 sm:table-cell">{l.bp}</td><td className="hidden text-center text-white/60 sm:table-cell">{l.bc}</td>
              <td className="text-center text-white/70">{l.diff > 0 ? `+${l.diff}` : l.diff}</td>
              <td className="pr-3 text-right font-black text-white">{l.pts}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export const REGLE_EGALITE = "Victoire 3 pts, nul 1 pt. À égalité de points : 1) différence de buts, 2) confrontation directe, 3) buts marqués. Les 2 premiers de chaque poule vont en quarts de finale.";

export function ScoresEnDirect() {
  const { etat, logos, erreur } = useLive(5000);
  const [onglet, setOnglet] = useState<Onglet>("direct");
  const c = useMemo(() => (etat ? calculer(etat) : null), [etat]);

  const onglets: { id: Onglet; label: string; icone: typeof Radio }[] = [
    { id: "direct", label: "Direct", icone: Radio },
    { id: "matchs", label: "Matchs", icone: CalendarClock },
    { id: "classements", label: "Classements", icone: ListOrdered },
    { id: "buteurs", label: "Buteurs", icone: Goal },
    { id: "finale", label: "Phase finale", icone: GitFork },
  ];

  return (
    <div className="min-h-screen bg-fiver-black text-white">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-fiver-black/95 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 pt-3">
          <Link href="/tournoi-u13" className="shrink-0" aria-label="Tournoi U13">
            <Image src="/images/fiveur-academy-logo.png" alt="Fiveur Academy" width={40} height={40} className="h-10 w-10 rounded-full object-contain" />
          </Link>
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-2 truncate font-heading text-lg font-bold uppercase leading-tight">Tournoi U13 <span className="inline-flex items-center gap-1 rounded bg-red-500/15 px-1.5 text-xs text-red-300"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-400" />Live</span></p>
            <p className="truncate text-[11px] text-white/45">Fiveur Arena · mis à jour automatiquement</p>
          </div>
          <Trophy className="h-6 w-6 shrink-0 text-fiver-green" />
        </div>
        <div className="mx-auto flex max-w-3xl gap-1 overflow-x-auto px-2">
          {onglets.map(o => (
            <button key={o.id} onClick={() => { setOnglet(o.id); window.scrollTo({ top: 0 }); }} data-testid={`onglet-${o.id}`}
              className={cn("flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2.5 text-sm font-semibold", onglet === o.id ? "border-fiver-green text-fiver-green" : "border-transparent text-white/50")}>
              <o.icone className="h-4 w-4" /> {o.label}
            </button>
          ))}
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 pb-16 pt-4">
        {erreur === "reseau" && <p className="mb-3 flex items-center gap-1.5 text-xs text-amber-300"><WifiOff className="h-3.5 w-3.5" /> Connexion perdue, nouvel essai automatique…</p>}
        <div>
          {erreur === "sql" ? <p className="rounded-xl border border-white/10 bg-white/5 p-6 text-center text-white/60">Le direct n&apos;est pas encore ouvert.</p>
            : !etat || !c ? <div className="flex justify-center p-16"><Loader2 className="h-6 w-6 animate-spin text-white/40" /></div>
            : etat.matchs.length === 0 ? <p className="rounded-xl border border-white/10 bg-white/5 p-6 text-center text-white/60" data-testid="live-vide">Le programme des matchs arrive bientôt.</p>
            : <Contenu onglet={onglet} etat={etat} c={c} logos={logos} />}
        </div>
      </main>
    </div>
  );
}

function Titre({ children }: { children: React.ReactNode }) {
  return <h2 className="mb-2 mt-5 text-xs font-bold uppercase tracking-wider text-white/45 first:mt-0">{children}</h2>;
}

function Contenu({ onglet, etat, c, logos }: { onglet: Onglet; etat: LiveEtat; c: Calcul; logos: Record<string, string> }) {
  const [filtre, setFiltre] = useState<string>("tous");
  const tries = useMemo(() => [...etat.matchs].sort(parHoraire), [etat.matchs]);

  if (onglet === "direct") {
    const live = tries.filter(enJeu);
    const avenir = tries.filter(m => m.statut === "avenir").slice(0, 8);
    const finis = tries.filter(m => m.statut === "termine").reverse().slice(0, 8);
    return (
      <div data-testid="vue-direct">
        <Titre>En ce moment</Titre>
        {live.length ? <div className="grid grid-cols-1 gap-2">{live.map(m => <CarteMatch key={m.id} m={m} c={c} logos={logos} testId="match-direct" />)}</div>
          : <p className="rounded-xl border border-white/10 bg-white/[0.03] p-4 text-center text-sm text-white/50">Aucun match en cours.</p>}
        {avenir.length > 0 && <><Titre>Prochains matchs</Titre><div className="grid grid-cols-1 gap-2">{avenir.map(m => <CarteMatch key={m.id} m={m} c={c} logos={logos} />)}</div></>}
        {finis.length > 0 && <><Titre>Derniers résultats</Titre><div className="grid grid-cols-1 gap-2">{finis.map(m => <CarteMatch key={m.id} m={m} c={c} logos={logos} />)}</div></>}
      </div>
    );
  }

  if (onglet === "matchs") {
    const filtres = ["tous", ...c.poules, "finale"];
    const liste = tries.filter(m => filtre === "tous" || (filtre === "finale" ? m.phase !== "poule" : m.phase === "poule" && m.poule === filtre));
    const groupes: { heure: string; matchs: LiveMatch[] }[] = [];
    for (const m of liste) {
      // Pas d'horaire (l'organisation peut ne pas en donner) : regroupé par phase, dans l'ordre du planning
      const h = heureLisible(m.heure) || (m.phase === "poule" ? "Matchs de poule" : PHASES[m.phase]);
      if (groupes.at(-1)?.heure === h) groupes.at(-1)!.matchs.push(m); else groupes.push({ heure: h, matchs: [m] });
    }
    return (
      <div data-testid="vue-matchs">
        <div className="mb-3 flex gap-1.5 overflow-x-auto">
          {filtres.map(f => (
            <button key={f} onClick={() => setFiltre(f)} className={cn("shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold", filtre === f ? "bg-fiver-green text-fiver-black" : "bg-white/5 text-white/60")}>
              {f === "tous" ? "Tous" : f === "finale" ? "Phase finale" : `Poule ${f}`}
            </button>
          ))}
        </div>
        {groupes.map((g, i) => (
          <div key={g.heure + i}>
            <Titre>{g.heure}</Titre>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">{g.matchs.map(m => <CarteMatch key={m.id} m={m} c={c} logos={logos} />)}</div>
          </div>
        ))}
      </div>
    );
  }

  if (onglet === "classements") return (
    <div className="grid grid-cols-1 gap-3" data-testid="vue-classements">
      {c.poules.map(p => <TableClassement key={p} poule={p} c={c} logos={logos} />)}
      <p className="text-xs text-white/40">{REGLE_EGALITE} Seuls les matchs terminés comptent.</p>
    </div>
  );

  if (onglet === "buteurs") return (
    <div data-testid="vue-buteurs">
      {c.buteurs.length === 0 ? <p className="rounded-xl border border-white/10 bg-white/[0.03] p-4 text-center text-sm text-white/50">Pas de buteur enregistré.</p> : (
        <div className="overflow-hidden rounded-xl border border-white/10 bg-white/[0.03]">
          {c.buteurs.map((b, i) => {
            const rang = c.buteurs.findIndex(x => x.buts === b.buts) + 1;
            return (
              <div key={b.joueur + (b.equipe?.id || "") + i} className="flex items-center gap-3 border-t border-white/5 px-3 py-2.5 first:border-t-0" data-testid="ligne-buteur">
                <span className={cn("w-6 text-center font-bold", rang === 1 ? "text-amber-300" : "text-white/45")}>{rang}</span>
                <LogoEquipe equipe={b.equipe} logos={logos} taille={26} />
                <div className="min-w-0 flex-1"><p className="truncate font-semibold text-white">{b.joueur}</p><p className="truncate text-xs text-white/45">{b.equipe?.nom || ""}</p></div>
                <span className="font-heading text-xl font-black text-fiver-green">{b.buts}</span>
              </div>
            );
          })}
        </div>
      )}
      <p className="mt-2 text-xs text-white/40">Les buts contre son camp ne comptent pas.</p>
    </div>
  );

  const ordre: LiveMatch["phase"][] = ["quart", "demi", "troisieme", "finale"];
  const finale = tries.filter(m => m.phase !== "poule");
  return (
    <div data-testid="vue-finale">
      {finale.length === 0 && <p className="rounded-xl border border-white/10 bg-white/[0.03] p-4 text-center text-sm text-white/50">La phase finale sera affichée ici.</p>}
      {ordre.map(ph => {
        const ms = finale.filter(m => m.phase === ph);
        if (!ms.length) return null;
        return (
          <div key={ph}>
            <Titre>{ph === "quart" ? "Quarts de finale" : ph === "demi" ? "Demi-finales" : PHASES[ph]}</Titre>
            <div className={cn("grid grid-cols-1 gap-2", ms.length > 1 && "sm:grid-cols-2")}>{ms.map(m => <CarteMatch key={m.id} m={m} c={c} logos={logos} />)}</div>
          </div>
        );
      })}
    </div>
  );
}
