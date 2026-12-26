"use client";

import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  Loader2, Plus, Trash2, X, ExternalLink, Upload, Save, Wand2, AlertTriangle, History, Goal, Settings, RefreshCw, Check,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { supabase } from "@/lib/supabase";
import { fonctionAbsente } from "@/lib/acces-staff";
import { useLive, saisir, type AccesSaisie } from "@/lib/live-client";
import {
  calculer, enJeu, erreurLive, lireSource, libelleSource, matchsDePoule, parHoraire, phaseFinaleParDefaut,
  PHASES, STATUTS, type Calcul, type LiveEtat, type LiveMatch, type Phase, type Statut,
} from "@/lib/live";
import { lireImport, slug, type EquipeConfig, type MatchConfig } from "@/lib/live-import";
import { CarteMatch, LogoEquipe, TableClassement, infosMatch, REGLE_EGALITE } from "./live";

type Vue = "saisie" | "classements" | "config" | "historique";

// Code des bénévoles (page /tournoi-u13/saisie) ou null pour un compte staff connecté
const Acces = createContext<{ acces: AccesSaisie; onDeconnecte?: (message: string) => void }>({ acces: null });

export function LiveStaff({ admin, acces = null, onDeconnecte }: { admin: boolean; acces?: AccesSaisie; onDeconnecte?: (message: string) => void }) {
  return <Acces.Provider value={{ acces, onDeconnecte }}><EspaceLive admin={admin} /></Acces.Provider>;
}

function EspaceLive({ admin }: { admin: boolean }) {
  const live = useLive(3000);
  const [vue, setVue] = useState<Vue>("saisie");
  const c = useMemo(() => (live.etat ? calculer(live.etat) : null), [live.etat]);

  if (live.erreur === "sql") return (
    <p className="rounded-lg border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200">
      Les scores en direct ne sont pas encore installés : collez supabase-tournoi-u13-live.sql dans Supabase.
    </p>
  );
  if (!live.etat || !c) return <div className="flex justify-center p-16"><Loader2 className="h-6 w-6 animate-spin text-white/40" /></div>;

  const vues: { id: Vue; label: string; icone: typeof Goal }[] = [
    { id: "saisie", label: "Saisie des buts", icone: Goal },
    { id: "classements", label: "Classements", icone: Check },
    ...(admin ? [{ id: "config" as Vue, label: "Équipes & horaires", icone: Settings }] : []),
    { id: "historique", label: "Historique", icone: History },
  ];
  return (
    <div data-testid="live-staff">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="flex flex-1 gap-1 overflow-x-auto">
          {vues.map(v => (
            <button key={v.id} onClick={() => setVue(v.id)} data-testid={`live-vue-${v.id}`}
              className={cn("flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold", vue === v.id ? "bg-fiver-green text-fiver-black" : "bg-white/5 text-white/60")}>
              <v.icone className="h-3.5 w-3.5" /> {v.label}
            </button>
          ))}
        </div>
        <a href="/tournoi-u13/live" target="_blank" className="flex items-center gap-1 rounded-lg border border-white/10 px-3 py-2 text-xs font-semibold text-white/60 hover:text-white">
          <ExternalLink className="h-3.5 w-3.5" /> Page publique
        </a>
        {live.erreur === "reseau" && <span className="text-xs text-amber-300">Connexion perdue…</span>}
      </div>
      {vue === "saisie" && <Saisie etat={live.etat} c={c} logos={live.logos} recharger={live.recharger} admin={admin} />}
      {vue === "classements" && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {c.poules.map(p => <TableClassement key={p} poule={p} c={c} logos={live.logos} />)}
          <p className="text-xs text-white/40 md:col-span-2">{REGLE_EGALITE}</p>
        </div>
      )}
      {vue === "config" && admin && <Config etat={live.etat} logos={live.logos} recharger={live.recharger} />}
      {vue === "historique" && <Historique etat={live.etat} />}
    </div>
  );
}

// ---------------------------------------------------------------- Saisie

type Filtre = "ajouer" | "encours" | "termine" | "tous";

function Saisie({ etat, c, logos, recharger, admin }: { etat: LiveEtat; c: Calcul; logos: Record<string, string>; recharger: () => Promise<void>; admin: boolean }) {
  const [filtre, setFiltre] = useState<Filtre>("ajouer");
  const [terrain, setTerrain] = useState("");
  const [ouvert, setOuvert] = useState<string | null>(null);
  const terrains = [...new Set(etat.matchs.map(m => m.terrain).filter((t): t is string => !!t))].sort();
  const liste = [...etat.matchs].sort(parHoraire).filter(m =>
    (!terrain || m.terrain === terrain) &&
    (filtre === "tous" || (filtre === "encours" ? enJeu(m) : filtre === "termine" ? m.statut === "termine" : m.statut !== "termine")));
  const match = etat.matchs.find(m => m.id === ouvert) || null;

  if (!etat.matchs.length) return (
    <p className="rounded-xl border border-white/10 bg-white/[0.03] p-6 text-center text-sm text-white/60">
      Aucun match pour l&apos;instant. {admin ? "Importez le fichier du tournoi ou créez les matchs dans « Équipes & horaires »." : "L'admin doit d'abord entrer les équipes et les horaires."}
    </p>
  );
  return (
    <>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {([["ajouer", "À jouer"], ["encours", "En cours"], ["termine", "Terminés"], ["tous", "Tous"]] as [Filtre, string][]).map(([f, l]) => (
          <button key={f} onClick={() => setFiltre(f)} className={cn("rounded-full px-3 py-1.5 text-xs font-semibold", filtre === f ? "bg-white text-fiver-black" : "bg-white/5 text-white/60")}>
            {l}{f === "encours" ? ` (${etat.matchs.filter(enJeu).length})` : ""}
          </button>
        ))}
        {terrains.length > 1 && (
          <select value={terrain} onChange={e => setTerrain(e.target.value)} className="rounded-full bg-white/5 px-3 py-1.5 text-xs text-white/70 [&>option]:bg-neutral-900">
            <option value="">Tous les terrains</option>
            {terrains.map(t => <option key={t} value={t}>{/^\d+$/.test(t) ? `Terrain ${t}` : t}</option>)}
          </select>
        )}
      </div>
      <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
        {liste.map(m => <CarteMatch key={m.id} m={m} c={c} logos={logos} buts={false} onClick={() => setOuvert(m.id)} testId="carte-saisie" />)}
      </div>
      {!liste.length && <p className="p-6 text-center text-sm text-white/50">Aucun match ici.</p>}
      {match && <FeuilleMatch m={match} etat={etat} c={c} logos={logos} recharger={recharger} onFermer={() => setOuvert(null)} />}
    </>
  );
}

function FeuilleMatch({ m, etat, c, logos, recharger, onFermer }: {
  m: LiveMatch; etat: LiveEtat; c: Calcul; logos: Record<string, string>; recharger: () => Promise<void>; onFermer: () => void;
}) {
  const [ajout, setAjout] = useState<"dom" | "ext" | null>(null);
  const [joueur, setJoueur] = useState("");
  const [minute, setMinute] = useState("");
  const [csc, setCsc] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState("");
  const [tab, setTab] = useState({ dom: m.tab_dom?.toString() ?? "", ext: m.tab_ext?.toString() ?? "" });
  const champ = useRef<HTMLInputElement>(null);
  const s = c.score(m);
  const eqDom = c.equipe(m, "dom"), eqExt = c.equipe(m, "ext");
  const connues = !!eqDom && !!eqExt;
  const buts = c.butsDe(m);

  const { acces, onDeconnecte } = useContext(Acces);
  // Joueurs inscrits (dossiers liés par l'admin) : à toucher pour choisir le buteur
  const [effectifs, setEffectifs] = useState<Record<string, string[]>>({});
  useEffect(() => {
    let actif = true;
    saisir("live_joueurs", {}, acces, false).then(r => { if (actif && r.data?.joueurs) setEffectifs(r.data.joueurs as Record<string, string[]>); });
    return () => { actif = false; };
  }, [acces]);
  // csc : le buteur est un joueur de l'équipe adverse
  const equipeDuButeur = ajout ? c.equipe(m, csc ? (ajout === "dom" ? "ext" : "dom") : ajout) : null;
  const effectif = (equipeDuButeur && effectifs[equipeDuButeur.id]) || [];

  // Clavier seulement s'il n'y a pas de liste de joueurs (sinon il cache les noms)
  useEffect(() => { if (ajout && !(c.equipe(m, ajout) && effectifs[c.equipe(m, ajout)!.id]?.length)) champ.current?.focus(); }, [ajout]); // eslint-disable-line react-hooks/exhaustive-deps

  // Noms déjà saisis pour cette équipe (autres matchs) : proposés pendant la frappe
  const suggestions = useMemo(() => {
    if (!ajout) return [];
    const eq = c.equipe(m, ajout);
    if (!eq) return [];
    const noms = new Set<string>();
    for (const b of etat.buts) {
      if (b.csc) continue;
      const mm = etat.matchs.find(x => x.id === b.match_id);
      if (mm && c.equipe(mm, b.cote)?.id === eq.id) noms.add(b.joueur);
    }
    return [...noms].sort();
  }, [ajout, etat, c, m]);

  async function rpc(fn: string, args: Record<string, unknown>) {
    setEnvoi(true); setErreur("");
    const r = await saisir(fn, args, acces);
    setEnvoi(false);
    if (r.erreur) {
      if (r.deconnecte && onDeconnecte) { onDeconnecte(r.erreur); return false; }
      setErreur(r.erreur); return false;
    }
    await recharger();
    return true;
  }
  async function ajouterBut() {
    if (!ajout || !joueur.trim()) { setErreur("Nom du buteur obligatoire."); return; }
    const min = minute.trim() ? parseInt(minute, 10) : null;
    if (min != null && (isNaN(min) || min < 0 || min > 200)) { setErreur("Minute invalide."); return; }
    if (await rpc("live_but", { p_match: m.id, p_cote: ajout, p_joueur: joueur.trim(), p_minute: min, p_csc: csc })) {
      setAjout(null); setJoueur(""); setMinute(""); setCsc(false);
    }
  }
  async function supprimer(id: string, nom: string) {
    if (!window.confirm(`Supprimer le but de ${nom} ?`)) return;
    await rpc("live_but_supprimer", { p_but: id });
  }
  async function statut(st: Statut) {
    if (st === "termine" && m.phase !== "poule" && s.dom === s.ext && (m.tab_dom == null || m.tab_dom === m.tab_ext)) {
      if (!window.confirm("Égalité : saisissez d'abord les tirs au but, sinon on ne connaît pas le qualifié. Terminer quand même ?")) return;
    }
    await rpc("live_match", { p_match: m.id, p: { statut: st } });
  }
  async function enregistrerTab() {
    const d = tab.dom.trim() === "" ? null : parseInt(tab.dom, 10), x = tab.ext.trim() === "" ? null : parseInt(tab.ext, 10);
    if ((d == null) !== (x == null) || (d != null && (isNaN(d) || isNaN(x!)))) { setErreur("Tirs au but : remplissez les deux cases (ou aucune)."); return; }
    if (d != null && d === x) { setErreur("Les tirs au but ne peuvent pas finir à égalité."); return; }
    await rpc("live_match", { p_match: m.id, p: { tab_dom: d, tab_ext: x } });
  }

  const colonne = (k: "dom" | "ext") => (
    <div className="flex flex-col items-center gap-2 text-center">
      <LogoEquipe equipe={c.equipe(m, k)} logos={logos} taille={48} />
      <p className={cn("min-h-[2.5rem] text-sm font-bold leading-tight", c.equipe(m, k) ? "text-white" : "italic text-white/45")}>{c.libelle(m, k)}</p>
      <button disabled={!connues || envoi} onClick={() => { setAjout(k); setErreur(""); setCsc(false); }} data-testid={`but-${k}`}
        className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-fiver-green py-3.5 text-sm font-black uppercase text-fiver-black disabled:opacity-30">
        <Plus className="h-5 w-5" /> But
      </button>
    </div>
  );

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/75 sm:items-center" onClick={onFermer}>
      <div className="max-h-full w-full max-w-lg space-y-3 overflow-y-auto rounded-t-2xl bg-[#161616] p-4 sm:rounded-2xl" onClick={e => e.stopPropagation()} data-testid="feuille-match">
        <div className="flex items-center justify-between gap-2">
          <p className="truncate text-xs text-white/50">{m.id} · {infosMatch(m)}</p>
          <button onClick={onFermer} className="rounded-lg p-1.5 text-white/60 hover:bg-white/10" aria-label="Fermer"><X className="h-5 w-5" /></button>
        </div>
        <div className="grid grid-cols-[1fr_auto_1fr] items-start gap-3">
          {colonne("dom")}
          <div className="pt-3 text-center">
            <p className="font-heading text-5xl font-black tabular-nums text-white" data-testid="score-feuille">{s.dom}-{s.ext}</p>
            {m.tab_dom != null && <p className="text-xs text-white/50">t.a.b. {m.tab_dom}-{m.tab_ext}</p>}
            <p className={cn("mt-1 text-xs font-bold uppercase", enJeu(m) ? "text-red-300" : "text-white/45")}>{STATUTS[m.statut]}</p>
          </div>
          {colonne("ext")}
        </div>
        {!connues && <p className="rounded-lg bg-amber-400/10 p-2.5 text-xs text-amber-200">Les équipes de ce match ne sont pas encore connues (poule ou match précédent pas terminé). L&apos;admin peut les choisir dans « Équipes & horaires ».</p>}

        {ajout && (
          <div className="space-y-2 rounded-xl border border-fiver-green/40 bg-fiver-green/5 p-3" data-testid="form-but">
            <p className="text-sm font-semibold text-white">But pour <span className="text-fiver-green">{c.libelle(m, ajout)}</span></p>
            <input ref={champ} value={joueur} onChange={e => setJoueur(e.target.value)} list="buteurs-connus" placeholder={effectif.length ? "…ou tapez un autre nom" : csc ? "Nom du joueur adverse qui a marqué" : "Nom du buteur"} maxLength={60}
              onKeyDown={e => { if (e.key === "Enter") ajouterBut(); }} data-testid="but-joueur"
              className="w-full rounded-lg border border-white/15 bg-white/5 px-3 py-3 text-base text-white focus:border-fiver-green focus:outline-none" />
            <datalist id="buteurs-connus">{suggestions.filter(n => !effectif.includes(n)).map(n => <option key={n} value={n} />)}</datalist>
            {effectif.length > 0 && (
              <div data-testid="liste-joueurs">
                <p className="mb-1 text-[11px] text-white/45">{csc ? `Joueur de ${equipeDuButeur?.nom} qui a marqué contre son camp :` : "Touchez le buteur :"}</p>
                <div className="grid grid-cols-2 gap-1.5">
                  {effectif.map(n => (
                    <button key={n} type="button" onClick={() => setJoueur(n)} data-testid="choix-joueur"
                      className={cn("min-w-0 truncate rounded-lg border px-2 py-2.5 text-left text-sm font-semibold",
                        joueur === n ? "border-fiver-green bg-fiver-green text-fiver-black" : "border-white/10 bg-white/5 text-white")}>{n}</button>
                  ))}
                </div>
              </div>
            )}
            <div className="flex items-center gap-3">
              <input value={minute} onChange={e => setMinute(e.target.value.replace(/\D/g, "").slice(0, 3))} inputMode="numeric" placeholder="Minute (facultatif)" data-testid="but-minute"
                className="w-40 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-sm text-white focus:border-fiver-green focus:outline-none" />
              <label className="flex items-center gap-2 text-xs text-white/70"><input type="checkbox" checked={csc} onChange={e => { setCsc(e.target.checked); if (Object.values(effectifs).some(l => l.includes(joueur))) setJoueur(""); }} data-testid="but-csc" /> Contre son camp</label>
            </div>
            <div className="flex gap-2">
              <button onClick={() => setAjout(null)} className="rounded-lg border border-white/15 px-4 py-2.5 text-sm text-white/70">Annuler</button>
              <button onClick={ajouterBut} disabled={envoi} data-testid="but-valider" className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-fiver-green py-2.5 text-sm font-bold text-fiver-black disabled:opacity-50">
                {envoi && <Loader2 className="h-4 w-4 animate-spin" />} Valider le but
              </button>
            </div>
          </div>
        )}
        {erreur && <p className="text-sm text-red-300" data-testid="feuille-erreur">{erreur}</p>}

        <div className="rounded-xl border border-white/10">
          <p className="border-b border-white/10 px-3 py-2 text-xs font-semibold uppercase text-white/45">Buts ({buts.length})</p>
          {buts.length === 0 && <p className="px-3 py-3 text-sm text-white/40">Aucun but.</p>}
          {buts.map(b => (
            <div key={b.id} className={cn("flex items-center gap-2 border-t border-white/5 px-3 py-2 first:border-t-0", b.cote === "ext" && "flex-row-reverse text-right")} data-testid="ligne-but">
              <span className="min-w-0 flex-1 truncate text-sm text-white">⚽ {b.joueur}{b.csc && <span className="text-white/50"> (csc)</span>}{b.minute != null && <span className="text-white/50"> {b.minute}&apos;</span>}</span>
              <button onClick={() => supprimer(b.id, b.joueur)} disabled={envoi} className="rounded p-1.5 text-red-300/70 hover:bg-red-500/10" aria-label="Supprimer le but" data-testid="but-supprimer"><Trash2 className="h-4 w-4" /></button>
            </div>
          ))}
        </div>

        {m.phase !== "poule" && (s.dom === s.ext || m.tab_dom != null) && (
          <div className="flex items-center gap-2 rounded-xl border border-white/10 p-3" data-testid="tab">
            <span className="text-xs font-semibold text-white/60">Tirs au but</span>
            <input value={tab.dom} onChange={e => setTab({ ...tab, dom: e.target.value.replace(/\D/g, "").slice(0, 2) })} inputMode="numeric" className="w-12 rounded-lg border border-white/15 bg-white/5 px-2 py-2 text-center text-white" data-testid="tab-dom" />
            <span className="text-white/40">-</span>
            <input value={tab.ext} onChange={e => setTab({ ...tab, ext: e.target.value.replace(/\D/g, "").slice(0, 2) })} inputMode="numeric" className="w-12 rounded-lg border border-white/15 bg-white/5 px-2 py-2 text-center text-white" data-testid="tab-ext" />
            <button onClick={enregistrerTab} disabled={envoi} className="ml-auto rounded-lg bg-white/10 px-3 py-2 text-xs font-semibold text-white" data-testid="tab-valider">Enregistrer</button>
          </div>
        )}

        <div className="grid grid-cols-4 gap-1.5">
          {(["avenir", "encours", "mitemps", "termine"] as Statut[]).map(st => (
            <button key={st} onClick={() => statut(st)} disabled={envoi || m.statut === st} data-testid={`statut-${st}`}
              className={cn("rounded-lg py-2.5 text-xs font-bold", m.statut === st ? (st === "termine" ? "bg-white text-fiver-black" : st === "avenir" ? "bg-sky-400/30 text-sky-100" : "bg-red-500/80 text-white") : "bg-white/5 text-white/60")}>
              {STATUTS[st]}
            </button>
          ))}
        </div>
        <p className="text-[11px] text-white/40">Le classement ne compte que les matchs « Terminé ». Le premier but met le match « En cours » tout seul.</p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Configuration (admin)

const POULES = ["A", "B", "C", "D", "E", "F", "G", "H"];
const inp = "rounded-lg border border-white/10 bg-white/5 px-2 py-1.5 text-sm text-white focus:border-fiver-green focus:outline-none [&>option]:bg-neutral-900";

async function logoEnDataUrl(f: File): Promise<string> {
  const url = URL.createObjectURL(f);
  try {
    const img = await new Promise<HTMLImageElement>((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = url; });
    for (const [taille, qualite] of [[160, 0.85], [128, 0.8], [96, 0.7]] as const) {
      const cv = document.createElement("canvas");
      cv.width = cv.height = taille;
      const ctx = cv.getContext("2d")!;
      const r = Math.min(taille / (img.naturalWidth || taille), taille / (img.naturalHeight || taille));
      const w = (img.naturalWidth || taille) * r, h = (img.naturalHeight || taille) * r;
      ctx.drawImage(img, (taille - w) / 2, (taille - h) / 2, w, h);
      let d = cv.toDataURL("image/webp", qualite);
      if (!d.startsWith("data:image/webp")) d = cv.toDataURL("image/png");
      if (d.length <= 58000) return d;
    }
    throw new Error("Logo trop lourd");
  } finally { URL.revokeObjectURL(url); }
}

function Config({ etat, logos, recharger }: { etat: LiveEtat; logos: Record<string, string>; recharger: () => Promise<void> }) {
  const depuisEtat = () => ({
    equipes: etat.equipes.map(e => ({ id: e.id, nom: e.nom, poule: e.poule, ordre: e.ordre })) as EquipeConfig[],
    matchs: etat.matchs.map(m => ({ id: m.id, phase: m.phase, poule: m.poule, heure: m.heure, terrain: m.terrain, dom: m.dom, ext: m.ext, ordre: m.ordre })) as MatchConfig[],
  });
  const [cfg, setCfg] = useState(depuisEtat);
  const [nouveauxLogos, setNouveauxLogos] = useState<Record<string, string | null>>({});
  const [modifie, setModifie] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  const [apercu, setApercu] = useState<{ equipes: EquipeConfig[]; matchs: MatchConfig[]; alertes: string[]; logos: Record<string, string> } | null>(null);
  const [effacer, setEffacer] = useState(false);

  // Si quelqu'un d'autre enregistre pendant qu'on ne modifie rien : on suit
  useEffect(() => { if (!modifie) setCfg(depuisEtat()); }, [etat.version]); // eslint-disable-line react-hooks/exhaustive-deps

  const maj = (f: (c: typeof cfg) => typeof cfg) => { setCfg(f); setModifie(true); setMessage(null); };
  const logoDe = (id: string) => (id in nouveauxLogos ? nouveauxLogos[id] : logos[id]) || null;
  const butsParMatch = useMemo(() => { const n = new Map<string, number>(); etat.buts.forEach(b => n.set(b.match_id, (n.get(b.match_id) || 0) + 1)); return n; }, [etat.buts]);

  async function importer(fichiers: FileList | null) {
    if (!fichiers?.length) return;
    setMessage(null);
    const liste = [...fichiers];
    const json = liste.find(f => /\.json$/i.test(f.name) || f.type.includes("json"));
    if (!json) { setMessage({ ok: false, texte: "Choisissez le fichier tournoi-initial.json (et les logos en même temps si vous voulez)." }); return; }
    try {
      const imp = lireImport(JSON.parse(await json.text()));
      const images = liste.filter(f => f.type.startsWith("image/") || /\.(png|jpe?g|webp|svg|gif)$/i.test(f.name));
      const base = (s: string) => s.split(/[\\/]/).pop()!.replace(/\.[a-z0-9]+$/i, "").toLowerCase();
      const lg: Record<string, string> = {};
      for (const e of imp.equipes) {
        const f = images.find(i => (e.logoFichier && base(i.name) === base(e.logoFichier)) || base(i.name) === e.id || slug(base(i.name)) === slug(e.nom));
        if (f) { try { lg[e.id] = await logoEnDataUrl(f); } catch { imp.alertes.push(`Logo illisible ou trop lourd : ${f.name}`); } }
      }
      const sansLogo = images.length ? imp.equipes.filter(e => !lg[e.id]).map(e => e.nom) : [];
      if (images.length && sansLogo.length) imp.alertes.push(`Pas de logo trouvé pour : ${sansLogo.join(", ")}.`);
      setApercu({ ...imp, logos: lg });
    } catch (e) {
      setMessage({ ok: false, texte: `Fichier illisible : ${(e as Error).message}` });
    }
  }
  function appliquerImport() {
    if (!apercu) return;
    // Les logos de l'import remplacent ceux des équipes ; les équipes sans logo dans l'import gardent le leur
    const nl: Record<string, string | null> = {};
    for (const e of apercu.equipes) if (apercu.logos[e.id]) nl[e.id] = apercu.logos[e.id];
    setNouveauxLogos(nl);
    maj(() => ({ equipes: apercu.equipes.map(({ logoFichier: _l, ...e }) => e), matchs: apercu.matchs }));
    setApercu(null);
  }

  async function choisirLogo(id: string, f: File | undefined) {
    if (!f) return;
    try { const d = await logoEnDataUrl(f); setNouveauxLogos(n => ({ ...n, [id]: d })); setModifie(true); }
    catch { setMessage({ ok: false, texte: "Logo illisible ou trop lourd." }); }
  }

  function ajouterEquipe() {
    maj(c => {
      let id = "equipe-" + (c.equipes.length + 1);
      while (c.equipes.some(e => e.id === id)) id += "x";
      return { ...c, equipes: [...c.equipes, { id, nom: "", poule: null, ordre: c.equipes.length + 1 }] };
    });
  }
  function genererPoules() {
    maj(c => {
      const ajout: MatchConfig[] = [];
      let n = c.matchs.length;
      for (const p of POULES) {
        if (c.matchs.some(m => m.phase === "poule" && m.poule === p)) continue;
        const ids = c.equipes.filter(e => e.poule === p).map(e => e.id);
        if (ids.length < 2) continue;
        matchsDePoule(ids).forEach(([a, b], i) => ajout.push({ id: `${p}${i + 1}`, phase: "poule", poule: p, heure: null, terrain: null, dom: a, ext: b, ordre: ++n }));
      }
      return { ...c, matchs: [...c.matchs, ...ajout] };
    });
  }
  function ajouterFinale() {
    maj(c => ({ ...c, matchs: [...c.matchs.filter(m => !phaseFinaleParDefaut(0).some(f => f.id === m.id)), ...phaseFinaleParDefaut(c.matchs.length)] }));
  }
  function ajouterMatch() {
    maj(c => {
      let i = c.matchs.length + 1;
      while (c.matchs.some(m => m.id === `M${i}`)) i++;
      return { ...c, matchs: [...c.matchs, { id: `M${i}`, phase: "poule", poule: "A", heure: null, terrain: null, dom: "", ext: "", ordre: c.matchs.length + 1 }] };
    });
  }

  const problemes = useMemo(() => {
    const p: string[] = [];
    const ids = new Set(cfg.equipes.map(e => e.id));
    const idsM = new Set(cfg.matchs.map(m => m.id));
    cfg.equipes.forEach(e => { if (!e.nom.trim()) p.push(`Une équipe n'a pas de nom (${e.id}).`); });
    cfg.matchs.forEach(m => {
      for (const v of [m.dom, m.ext]) {
        if (!v) { p.push(`Match ${m.id} : équipe à choisir.`); continue; }
        if (ids.has(v)) continue;
        const s = lireSource(v);
        if (!s || (s.type !== "rang" && !idsM.has(s.match))) p.push(`Match ${m.id} : « ${v} » inconnu.`);
      }
      if (m.dom && m.dom === m.ext) p.push(`Match ${m.id} : une équipe contre elle-même.`);
    });
    const perdus = etat.matchs.filter(m => !idsM.has(m.id) && butsParMatch.get(m.id)).map(m => m.id);
    if (perdus.length) p.push(`⚠️ Les buts déjà saisis des matchs supprimés seront perdus : ${perdus.join(", ")}.`);
    return p;
  }, [cfg, etat.matchs, butsParMatch]);
  const bloquants = problemes.filter(x => !x.startsWith("⚠️"));

  async function enregistrer() {
    if (bloquants.length) { setMessage({ ok: false, texte: "Corrigez d'abord les problèmes listés." }); return; }
    if (effacer && window.prompt("Tous les buts et statuts seront effacés. Tapez EFFACER pour confirmer.") !== "EFFACER") return;
    if (problemes.length && !effacer && !window.confirm(problemes.filter(x => x.startsWith("⚠️")).join("\n") + "\n\nEnregistrer quand même ?")) return;
    setEnvoi(true); setMessage(null);
    const p = {
      equipes: cfg.equipes.map((e, i) => ({ id: e.id, nom: e.nom.trim(), poule: e.poule, ordre: i + 1, ...(e.id in nouveauxLogos ? { logo: nouveauxLogos[e.id] } : {}) })),
      matchs: cfg.matchs.map((m, i) => ({ ...m, ordre: i + 1 })),
      effacer_scores: effacer,
    };
    const { error } = await supabase.rpc("live_config", { p });
    setEnvoi(false);
    if (error) { setMessage({ ok: false, texte: erreurLive(error.message) }); return; }
    setModifie(false); setNouveauxLogos({}); setEffacer(false);
    await recharger();
    setMessage({ ok: true, texte: `Enregistré : ${p.equipes.length} équipes, ${p.matchs.length} matchs. La page publique est à jour.` });
  }

  const optionsCote = (m: MatchConfig) => {
    const equipes = m.phase === "poule" && m.poule ? cfg.equipes.filter(e => e.poule === m.poule) : cfg.equipes;
    const sources: string[] = [];
    if (m.phase !== "poule") {
      for (const p of POULES.filter(p => cfg.equipes.some(e => e.poule === p))) sources.push(`1${p}`, `2${p}`);
      for (const x of cfg.matchs.filter(x => x.phase !== "poule" && x.id !== m.id)) sources.push(`V:${x.id}`, `P:${x.id}`);
    }
    return { equipes, sources };
  };
  const selectCote = (m: MatchConfig, k: "dom" | "ext") => {
    const { equipes, sources } = optionsCote(m);
    const v = m[k];
    return (
      <select value={v} onChange={e => maj(c => ({ ...c, matchs: c.matchs.map(x => x.id === m.id ? { ...x, [k]: e.target.value } : x) }))} className={cn(inp, "min-w-0 flex-1")}>
        <option value="">—</option>
        {sources.length > 0 && <optgroup label="Selon les résultats">{sources.map(s => <option key={s} value={s}>{libelleSource(s)}</option>)}</optgroup>}
        <optgroup label="Équipe">{equipes.map(e => <option key={e.id} value={e.id}>{e.nom || e.id}</option>)}</optgroup>
        {v && !equipes.some(e => e.id === v) && !sources.includes(v) && <option value={v}>{cfg.equipes.find(e => e.id === v)?.nom || libelleSource(v)}</option>}
      </select>
    );
  };

  return (
    <div className="space-y-4" data-testid="live-config">
      <CodeBenevoles />
      <LiensInscriptions etat={etat} />
      <section className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
        <p className="mb-1 font-semibold text-white">Importer le fichier du tournoi</p>
        <p className="mb-2 text-xs text-white/50">Sélectionnez <b>tournoi-initial.json</b> et, en même temps, les images du dossier <b>logos</b> (sélection multiple). Rien n&apos;est enregistré avant votre confirmation.</p>
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-white/10 px-3 py-2 text-sm font-semibold text-white">
          <Upload className="h-4 w-4" /> Choisir les fichiers
          <input type="file" multiple accept=".json,application/json,image/*" className="hidden" onChange={e => { importer(e.target.files); e.target.value = ""; }} data-testid="import-fichiers" />
        </label>
        {apercu && (
          <div className="mt-3 space-y-2 rounded-lg border border-fiver-green/30 bg-fiver-green/5 p-3 text-sm" data-testid="import-apercu">
            <p className="font-semibold text-white">
              {apercu.equipes.length} équipes · {[...new Set(apercu.equipes.map(e => e.poule).filter(Boolean))].length} poules · {apercu.matchs.filter(m => m.phase === "poule").length} matchs de poule · {apercu.matchs.filter(m => m.phase !== "poule").length} de phase finale · {Object.keys(apercu.logos).length} logos
            </p>
            <div className="grid gap-1 text-xs text-white/70 sm:grid-cols-2">
              {POULES.filter(p => apercu.equipes.some(e => e.poule === p)).map(p => (
                <p key={p}><b className="text-white">Poule {p} :</b> {apercu.equipes.filter(e => e.poule === p).map(e => e.nom).join(", ")}</p>
              ))}
            </div>
            {apercu.alertes.map((a, i) => <p key={i} className="flex gap-1.5 text-xs text-amber-200"><AlertTriangle className="h-3.5 w-3.5 shrink-0" /> {a}</p>)}
            <div className="flex gap-2">
              <button onClick={() => setApercu(null)} className="rounded-lg border border-white/15 px-3 py-2 text-xs text-white/70">Annuler</button>
              <button onClick={appliquerImport} className="rounded-lg bg-fiver-green px-3 py-2 text-xs font-bold text-fiver-black" data-testid="import-appliquer">Utiliser ces données (puis Enregistrer)</button>
            </div>
          </div>
        )}
      </section>

      <section className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
        <div className="mb-2 flex items-center justify-between">
          <p className="font-semibold text-white">Équipes ({cfg.equipes.length})</p>
          <button onClick={ajouterEquipe} className="flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-white"><Plus className="h-3.5 w-3.5" /> Équipe</button>
        </div>
        <div className="grid gap-1.5 md:grid-cols-2">
          {cfg.equipes.map(e => (
            <div key={e.id} className="flex items-center gap-2" data-testid="config-equipe">
              <label className="cursor-pointer" title="Changer le logo">
                {logoDe(e.id)
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={logoDe(e.id)!} alt="" className="h-8 w-8 rounded-full bg-white object-contain" />
                  : <span className="flex h-8 w-8 items-center justify-center rounded-full border border-dashed border-white/25 text-white/40"><Upload className="h-3.5 w-3.5" /></span>}
                <input type="file" accept="image/*" className="hidden" onChange={ev => { choisirLogo(e.id, ev.target.files?.[0]); ev.target.value = ""; }} />
              </label>
              <input value={e.nom} onChange={ev => maj(c => ({ ...c, equipes: c.equipes.map(x => x.id === e.id ? { ...x, nom: ev.target.value } : x) }))} placeholder="Nom de l'équipe" maxLength={60} className={cn(inp, "min-w-0 flex-1")} />
              <select value={e.poule || ""} onChange={ev => maj(c => ({ ...c, equipes: c.equipes.map(x => x.id === e.id ? { ...x, poule: ev.target.value || null } : x) }))} className={cn(inp, "w-16")}>
                <option value="">—</option>{POULES.map(p => <option key={p} value={p}>{p}</option>)}
              </select>
              <button onClick={() => { if (window.confirm(`Supprimer ${e.nom || "cette équipe"} ?`)) maj(c => ({ ...c, equipes: c.equipes.filter(x => x.id !== e.id) })); }} className="p-1 text-red-300/70" aria-label="Supprimer"><Trash2 className="h-4 w-4" /></button>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <p className="font-semibold text-white">Matchs ({cfg.matchs.length})</p>
          <div className="flex flex-wrap gap-1.5">
            <button onClick={genererPoules} className="flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-white" title="Chacun contre chacun, pour les poules qui n'ont pas encore de match"><Wand2 className="h-3.5 w-3.5" /> Matchs de poule</button>
            <button onClick={ajouterFinale} className="flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-white" title="Quarts 1A-2B, 1C-2D (15h30), 1B-2A, 1D-2C (15h50), demies, 3e place, finale"><Wand2 className="h-3.5 w-3.5" /> Phase finale</button>
            <button onClick={ajouterMatch} className="flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-white"><Plus className="h-3.5 w-3.5" /> Match</button>
          </div>
        </div>
        <div className="space-y-1.5">
          {cfg.matchs.map(m => (
            <div key={m.id} className="flex flex-wrap items-center gap-1.5 rounded-lg bg-white/[0.02] p-1.5" data-testid="config-match" data-match={m.id}>
              <span className="w-10 shrink-0 text-xs font-bold text-white/60">{m.id}</span>
              <select value={m.phase} onChange={e => maj(c => ({ ...c, matchs: c.matchs.map(x => x.id === m.id ? { ...x, phase: e.target.value as Phase, poule: e.target.value === "poule" ? (x.poule || "A") : null } : x) }))} className={cn(inp, "w-28")}>
                {(Object.keys(PHASES) as Phase[]).map(p => <option key={p} value={p}>{p === "troisieme" ? "3e place" : PHASES[p]}</option>)}
              </select>
              {m.phase === "poule" && (
                <select value={m.poule || ""} onChange={e => maj(c => ({ ...c, matchs: c.matchs.map(x => x.id === m.id ? { ...x, poule: e.target.value || null } : x) }))} className={cn(inp, "w-14")}>
                  {POULES.map(p => <option key={p} value={p}>{p}</option>)}
                </select>
              )}
              <input value={m.heure || ""} onChange={e => maj(c => ({ ...c, matchs: c.matchs.map(x => x.id === m.id ? { ...x, heure: e.target.value.slice(0, 10) || null } : x) }))} placeholder="9:00" className={cn(inp, "w-16")} aria-label="Heure" />
              <input value={m.terrain || ""} onChange={e => maj(c => ({ ...c, matchs: c.matchs.map(x => x.id === m.id ? { ...x, terrain: e.target.value.slice(0, 30) || null } : x) }))} placeholder="Terrain" className={cn(inp, "w-20")} aria-label="Terrain" />
              <div className="flex min-w-[16rem] flex-1 items-center gap-1">{selectCote(m, "dom")}<span className="text-xs text-white/40">vs</span>{selectCote(m, "ext")}</div>
              {!!butsParMatch.get(m.id) && <span className="text-[10px] text-white/40">{butsParMatch.get(m.id)} but(s)</span>}
              <button onClick={() => maj(c => ({ ...c, matchs: c.matchs.filter(x => x.id !== m.id) }))} className="p-1 text-red-300/70" aria-label="Supprimer le match"><Trash2 className="h-4 w-4" /></button>
            </div>
          ))}
        </div>
      </section>

      <div className="sticky bottom-0 space-y-2 rounded-xl border border-white/10 bg-[#141414]/95 p-3 backdrop-blur">
        {problemes.slice(0, 6).map((p, i) => <p key={i} className={cn("text-xs", p.startsWith("⚠️") ? "text-amber-200" : "text-red-300")}>{p}</p>)}
        {problemes.length > 6 && <p className="text-xs text-red-300">… et {problemes.length - 6} autre(s).</p>}
        {message && <p className={cn("text-sm", message.ok ? "text-fiver-green" : "text-red-300")} data-testid="config-message">{message.texte}</p>}
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs text-white/50"><input type="checkbox" checked={effacer} onChange={e => { setEffacer(e.target.checked); setModifie(true); }} /> Remettre tous les scores à zéro</label>
          {modifie && <button onClick={() => { setCfg(depuisEtat()); setNouveauxLogos({}); setModifie(false); setEffacer(false); setMessage(null); }} className="ml-auto flex items-center gap-1 rounded-lg border border-white/15 px-3 py-2 text-xs text-white/70"><RefreshCw className="h-3.5 w-3.5" /> Annuler les changements</button>}
          <button onClick={enregistrer} disabled={envoi || !modifie} data-testid="config-enregistrer" className={cn("flex items-center gap-1.5 rounded-lg bg-fiver-green px-4 py-2 text-sm font-bold text-fiver-black disabled:opacity-40", !modifie && "ml-auto")}>
            {envoi ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Enregistrer
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Code des bénévoles (admin)

function CodeBenevoles() {
  const [code, setCode] = useState<string | null>(null);
  const [nouveau, setNouveau] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const lien = typeof window !== "undefined" ? `${window.location.origin}/tournoi-u13/saisie` : "/tournoi-u13/saisie";
  useEffect(() => { supabase.rpc("live_code").then(({ data, error }) => { if (!error) setCode(data as string); }); }, []);
  async function changer(v: string) {
    const c = v.trim().toUpperCase();
    if (!/^[A-Z0-9]{6,20}$/.test(c)) { setMessage({ ok: false, texte: "6 à 20 chiffres ou lettres, sans espace." }); return; }
    if (!window.confirm(`Nouveau code : ${c}\nLes bénévoles déjà connectés devront entrer ce nouveau code. Continuer ?`)) return;
    setEnvoi(true);
    const { data, error } = await supabase.rpc("live_code_definir", { p_code: c });
    setEnvoi(false);
    if (error) { setMessage({ ok: false, texte: erreurLive(error.message) }); return; }
    setCode(data as string); setNouveau("");
    setMessage({ ok: true, texte: "Code changé. Envoyez-le aux bénévoles." });
  }
  const aleatoire = () => String(Math.floor(Math.random() * 1e6)).padStart(6, "0");
  const texteWa = `Saisie des scores du tournoi U13 :\n${lien}\nCode : ${code}`;
  return (
    <section className="rounded-xl border border-fiver-green/30 bg-fiver-green/5 p-3" data-testid="code-benevoles">
      <p className="font-semibold text-white">Code des bénévoles (saisie des scores sans compte)</p>
      <p className="mt-0.5 text-xs text-white/55">Les bénévoles ouvrent <b className="text-white/80">{lien.replace(/^https?:\/\//, "")}</b>, tapent ce code et leur prénom. Pas de compte à créer.</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <span className="rounded-lg bg-black/40 px-3 py-1.5 font-mono text-2xl font-black tracking-[0.25em] text-fiver-green" data-testid="code-actuel">{code ?? "…"}</span>
        {code && <a href={`https://wa.me/?text=${encodeURIComponent(texteWa)}`} target="_blank" rel="noreferrer" className="rounded-lg bg-[#25D366]/20 px-3 py-2 text-xs font-semibold text-[#7ef0a6]">Envoyer par WhatsApp</a>}
        {code && <button onClick={() => navigator.clipboard?.writeText(texteWa)} className="rounded-lg bg-white/10 px-3 py-2 text-xs font-semibold text-white">Copier lien + code</button>}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <input value={nouveau} onChange={e => setNouveau(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 20))} placeholder="Nouveau code" className={cn(inp, "w-36 font-mono")} data-testid="code-nouveau" />
        <button onClick={() => changer(nouveau)} disabled={envoi || !nouveau} className="rounded-lg bg-white/10 px-3 py-2 text-xs font-semibold text-white disabled:opacity-40" data-testid="code-changer">Changer</button>
        <button onClick={() => changer(aleatoire())} disabled={envoi} className="rounded-lg border border-white/15 px-3 py-2 text-xs text-white/70">Nouveau code au hasard</button>
      </div>
      <p className="mt-1 text-[11px] text-white/40">Changer le code déconnecte tous les bénévoles (utile si le code a circulé).</p>
      {message && <p className={cn("mt-1 text-xs", message.ok ? "text-fiver-green" : "text-red-300")}>{message.texte}</p>}
    </section>
  );
}

// ---------------------------------------------------------------- Lien équipes ↔ dossiers d'inscription (admin)

type Dossier = { id: string; nom: string; statut: string; joueurs: number };

function LiensInscriptions({ etat }: { etat: LiveEtat }) {
  const [dossiers, setDossiers] = useState<Dossier[] | null>(null);
  const [liens, setLiens] = useState<Record<string, string>>({});
  const [erreur, setErreur] = useState("");
  const [ouvert, setOuvert] = useState(false);
  useEffect(() => {
    supabase.rpc("live_inscriptions").then(({ data, error }) => {
      if (error) { setErreur(fonctionAbsente(error) ? "Collez supabase-tournoi-u13-live-joueurs.sql dans Supabase pour avoir la liste des joueurs." : erreurLive(error.message)); return; }
      setDossiers(data.dossiers); setLiens(data.liens || {});
    });
  }, []);
  async function lier(equipe: string, dossier: string) {
    setErreur("");
    const { error } = await supabase.rpc("live_lier", { p_equipe: equipe, p_inscription: dossier || null });
    if (error) { setErreur(erreurLive(error.message)); return; }
    setLiens(l => { const n = { ...l }; if (dossier) n[equipe] = dossier; else delete n[equipe]; return n; });
  }
  const sansLien = etat.equipes.filter(e => !liens[e.id]).length;
  return (
    <section className="rounded-xl border border-white/10 bg-white/[0.03] p-3" data-testid="liens-inscriptions">
      <button onClick={() => setOuvert(o => !o)} className="flex w-full items-center justify-between text-left">
        <span>
          <span className="block font-semibold text-white">Joueurs pour choisir le buteur</span>
          <span className="block text-xs text-white/50">{dossiers ? `${etat.equipes.length - sansLien}/${etat.equipes.length} équipes liées à leur dossier d'inscription` : "…"}</span>
        </span>
        <span className="text-xs text-fiver-green">{ouvert ? "Fermer" : "Voir"}</span>
      </button>
      {erreur && <p className="mt-2 text-xs text-red-300">{erreur}</p>}
      {ouvert && dossiers && (
        <div className="mt-2 space-y-1.5">
          <p className="text-[11px] text-white/45">Équipe liée : les bénévoles touchent le nom du buteur (liste à jour si vous ajoutez / retirez un joueur). Sans lien : ils tapent le nom.</p>
          {etat.equipes.map(e => (
            <div key={e.id} className="flex flex-wrap items-center gap-2" data-testid="lien-equipe" data-equipe={e.id}>
              <span className="min-w-0 flex-1 truncate text-sm text-white">{e.nom}</span>
              <select value={liens[e.id] || ""} onChange={ev => lier(e.id, ev.target.value)} className={cn(inp, "w-full sm:w-64")} data-testid="lien-select">
                <option value="">— pas de dossier (nom à taper)</option>
                {dossiers.map(d => <option key={d.id} value={d.id}>{d.nom} · {d.joueurs} joueurs{d.statut !== "confirme" ? " (pas encore validé)" : ""}</option>)}
              </select>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- Historique

type Entree = { id: number; at: string; par: string | null; action: string; detail: Record<string, unknown> | null };

function Historique({ etat }: { etat: LiveEtat }) {
  const [lignes, setLignes] = useState<Entree[] | null>(null);
  const [erreur, setErreur] = useState("");
  const c = useMemo(() => calculer(etat), [etat]);
  const { acces, onDeconnecte } = useContext(Acces);
  useEffect(() => {
    saisir("live_historique", { p_limite: 300 }, acces, false).then(r => {
      if (r.deconnecte && onDeconnecte) onDeconnecte(r.erreur || "");
      else if (r.erreur) setErreur(r.erreur); else setLignes((r.data?.lignes as Entree[]) || []);
    });
  }, [etat.version, acces, onDeconnecte]);
  if (erreur) return <p className="text-sm text-red-300">{erreur}</p>;
  if (!lignes) return <div className="flex justify-center p-8"><Loader2 className="h-5 w-5 animate-spin text-white/40" /></div>;
  const texte = (l: Entree) => {
    const d = l.detail || {};
    const mt = etat.matchs.find(m => m.id === d.match);
    const nomCote = mt && d.cote ? c.libelle(mt, d.cote as "dom" | "ext") : "";
    switch (l.action) {
      case "but": return `But de ${d.joueur}${d.csc ? " (csc)" : ""} pour ${nomCote} — match ${d.match}`;
      case "but_supprime": return `But de ${d.joueur} supprimé — match ${d.match}`;
      case "match": return `Match ${d.match} : ${d.statut ? STATUTS[d.statut as Statut] : ""}${d.tab_dom !== undefined ? ` tirs au but ${d.tab_dom ?? "–"}-${d.tab_ext ?? "–"}` : ""}`;
      case "code": return "Code des bénévoles changé";
      case "lien": return `Équipe ${etat.equipes.find(e => e.id === d.equipe)?.nom ?? d.equipe} ${d.inscription ? "liée à son dossier d'inscription" : "déliée de son dossier"}`;
      case "config": return `Configuration enregistrée (${d.equipes} équipes, ${d.matchs} matchs)${d.effacer_scores ? " — scores remis à zéro" : ""}`;
      default: return l.action;
    }
  };
  return (
    <div className="overflow-hidden rounded-xl border border-white/10" data-testid="live-historique">
      {lignes.length === 0 && <p className="p-4 text-sm text-white/50">Rien pour l&apos;instant.</p>}
      {lignes.map(l => (
        <div key={l.id} className="flex gap-3 border-t border-white/5 px-3 py-2 text-sm first:border-t-0">
          <span className="w-12 shrink-0 text-xs text-white/40">{new Date(l.at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" })}</span>
          <span className="min-w-0 flex-1 break-words text-white/80">{texte(l)}
            {l.par && <span className="block text-[11px] text-white/40">par {l.par.split("@")[0]}</span>}</span>
        </div>
      ))}
    </div>
  );
}

