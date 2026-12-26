"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  Trophy, Calendar, MapPin, Users, Wallet, Clock, Phone, ChevronLeft, ChevronRight, Check, Loader2, Send,
  Copy, MessageCircle, Search, Pencil, Trash2, UserPlus, AlertCircle, Smartphone, FolderOpen,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { supabase } from "@/lib/supabase";
import {
  TEXTES, messageErreur, etapeErreur, cleEnfant, heureCloture, nouvelId, prevenirAdmin,
  type Langue, type InfosTournoi, type Piece,
} from "@/lib/tournoi";
import {
  ChampTexte, ChampPhoto, FormJoueur, Etiquette, joueurVide, manquesJoueur, joueurPourServeur, type JoueurSaisie,
} from "./champs";
import { RATIO_CARRE, RATIO_PORTRAIT } from "./recadrage";
import { SuiviDossier } from "./suivi";

const CLE_BROUILLON = "fiveur-tournoi-u13-brouillon";
const CLE_EN_SAISIE = "fiveur-tournoi-u13-en-saisie";
const CLE_DOSSIERS = "fiveur-tournoi-u13-dossiers";
const CLE_LANGUE = "fiveur-tournoi-langue";

interface Brouillon {
  id: string; etape: number;
  nom: string; logo: Piece | null;
  resp: { nom: string; prenom: string; telephone: string; photo: Piece | null };
  avecAdjoint: boolean; adj: { nom: string; prenom: string; photo: Piece | null };
  joueurs: JoueurSaisie[]; enCours: JoueurSaisie; edition: number | null;
  moyen: string; capture: Piece | null;
}
export interface DossierLocal { ref: string; nom: string; code: string; token: string }

const brouillonVide = (): Brouillon => ({
  id: nouvelId(), etape: 0, nom: "", logo: null,
  resp: { nom: "", prenom: "", telephone: "", photo: null },
  avecAdjoint: false, adj: { nom: "", prenom: "", photo: null },
  joueurs: [], enCours: joueurVide(), edition: null, moyen: "", capture: null,
});

function lireLocal<T>(cle: string): T | null {
  try { const v = localStorage.getItem(cle); return v ? JSON.parse(v) as T : null; } catch { return null; }
}
function ecrireLocal(cle: string, v: unknown) {
  try { if (v === null) localStorage.removeItem(cle); else localStorage.setItem(cle, JSON.stringify(v)); } catch { /* stockage plein / navigation privée */ }
}

export function lireDossiersLocaux(): DossierLocal[] { return lireLocal<DossierLocal[]>(CLE_DOSSIERS) || []; }

export function InscriptionTournoi() {
  const [langue, setLangue] = useState<Langue>("fr");
  const t = TEXTES[langue];
  const [infos, setInfos] = useState<InfosTournoi | null>(null);
  const [erreurInfos, setErreurInfos] = useState(false);
  const [vue, setVue] = useState<"accueil" | "inscription" | "confirmation" | "suivi">("accueil");
  const [b, setB] = useState<Brouillon | null>(null);
  const [aBrouillon, setABrouillon] = useState(false);
  const [resultat, setResultat] = useState<{ ref: string; code: string; token: string; statut: string; nom: string } | null>(null);
  const [tokenSuivi, setTokenSuivi] = useState<string | null>(null);
  const [dossiers, setDossiers] = useState<DossierLocal[]>([]);
  const haut = useRef<HTMLDivElement>(null);

  const chargerInfos = useCallback(async () => {
    const { data, error } = await supabase.rpc("tournoi_infos");
    if (error || !data) { setErreurInfos(true); return; }
    setErreurInfos(false);
    setInfos(data as InfosTournoi);
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const l = params.get("lang") || lireLocal<string>(CLE_LANGUE);
    if (l === "ar" || l === "fr") setLangue(l);
    setABrouillon(!!lireLocal<Brouillon>(CLE_BROUILLON));
    setDossiers(lireDossiersLocaux());
    const tok = params.get("t");
    if (tok) { setTokenSuivi(tok); setVue("suivi"); }
    else if (params.get("suivi") !== null) setVue("suivi");
    else {
      // Page rechargée en pleine saisie (Android ferme parfois la page pendant une photo) :
      // on reprend directement le formulaire là où il en était, au lieu de revenir à l'accueil.
      let enSaisie = false;
      try { enSaisie = sessionStorage.getItem(CLE_EN_SAISIE) === "1"; } catch { /* navigation privée */ }
      const ancien = enSaisie ? lireLocal<Brouillon>(CLE_BROUILLON) : null;
      if (ancien && ancien.resp && Array.isArray(ancien.joueurs)) { setB({ ...brouillonVide(), ...ancien }); setVue("inscription"); }
    }
    chargerInfos();
  }, [chargerInfos]);

  useEffect(() => { ecrireLocal(CLE_LANGUE, langue); document.documentElement.lang = langue; }, [langue]);

  // Saisie en cours dans cet onglet (sert à la reprise automatique ci-dessus)
  useEffect(() => {
    try { if (vue === "inscription") sessionStorage.setItem(CLE_EN_SAISIE, "1"); else sessionStorage.removeItem(CLE_EN_SAISIE); } catch { /* navigation privée */ }
  }, [vue]);

  // Brouillon gardé sur le téléphone à chaque changement
  useEffect(() => { if (b) ecrireLocal(CLE_BROUILLON, b); }, [b]);

  const allerHaut = () => setTimeout(() => haut.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 30);

  function commencer(reprendre: boolean) {
    const ancien = reprendre ? lireLocal<Brouillon>(CLE_BROUILLON) : null;
    if (!reprendre && aBrouillon && !window.confirm(t.confirmerRecommencer)) return;
    const nb = ancien && ancien.resp && Array.isArray(ancien.joueurs) ? { ...brouillonVide(), ...ancien } : brouillonVide();
    setB(nb); setVue("inscription"); allerHaut();
  }

  function apresEnvoi(r: { ref: string; code: string; token: string; statut: string }, nom: string) {
    ecrireLocal(CLE_BROUILLON, null);
    setABrouillon(false);
    const liste = [{ ref: r.ref, nom, code: r.code, token: r.token }, ...lireDossiersLocaux().filter(d => d.ref !== r.ref)].slice(0, 10);
    ecrireLocal(CLE_DOSSIERS, liste);
    setDossiers(liste);
    setResultat({ ...r, nom });
    setB(null);
    setVue("confirmation");
    chargerInfos();
    allerHaut();
    // Prévenir l'admin sur son téléphone (sans bloquer le coach)
    prevenirAdmin(r.ref);
  }

  const ouvrirSuivi = (token: string | null) => {
    setTokenSuivi(token);
    setVue("suivi");
    const u = new URL(window.location.href);
    if (token) u.searchParams.set("t", token); else u.searchParams.delete("t");
    window.history.replaceState(null, "", u.toString());
    allerHaut();
  };

  const retourAccueil = () => {
    const u = new URL(window.location.href);
    u.searchParams.delete("t"); u.searchParams.delete("suivi");
    window.history.replaceState(null, "", u.toString());
    setTokenSuivi(null);
    setABrouillon(!!lireLocal<Brouillon>(CLE_BROUILLON));
    setDossiers(lireDossiersLocaux());
    setVue("accueil");
    chargerInfos();
    allerHaut();
  };

  return (
    <div dir={langue === "ar" ? "rtl" : "ltr"} className="min-h-[100dvh] bg-fiver-black text-white">
      <div ref={haut} />
      <header className="sticky top-0 z-30 border-b border-white/10 bg-fiver-black/95 backdrop-blur">
        <div className="mx-auto flex max-w-lg items-center gap-3 px-4 py-3">
          <button onClick={retourAccueil} className="shrink-0" aria-label={t.accueil}>
            <Image src="/images/fiveur-academy-logo.png" alt="Fiveur Academy" width={40} height={40} className="h-10 w-10 rounded-full object-contain" />
          </button>
          <div className="min-w-0 flex-1">
            <p className="truncate font-heading text-base font-bold uppercase leading-tight text-white">{t.titre}</p>
            <p className="truncate text-[11px] text-white/45">Fiveur Academy · {t.samedi}</p>
          </div>
          <div className="flex shrink-0 overflow-hidden rounded-lg border border-white/15 text-xs font-bold" dir="ltr">
            <button onClick={() => setLangue("fr")} className={cn("px-2.5 py-1.5", langue === "fr" ? "bg-fiver-green text-fiver-black" : "text-white/60")}>FR</button>
            <button onClick={() => setLangue("ar")} className={cn("px-2.5 py-1.5", langue === "ar" ? "bg-fiver-green text-fiver-black" : "text-white/60")}>عربي</button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-lg px-4 pb-16 pt-4">
        {!infos ? (
          <div className="flex flex-col items-center gap-3 py-20 text-white/50">
            {erreurInfos ? (
              <>
                <AlertCircle className="h-8 w-8 text-red-300" />
                <p>{t.erreurs.RESEAU}</p>
                <button onClick={chargerInfos} className="rounded-lg bg-white/10 px-4 py-2 text-sm">{t.actualiser}</button>
              </>
            ) : <Loader2 className="h-8 w-8 animate-spin" />}
          </div>
        ) : vue === "accueil" ? (
          <Accueil infos={infos} langue={langue} aBrouillon={aBrouillon} dossiers={dossiers}
            onInscrire={commencer} onSuivi={ouvrirSuivi} />
        ) : vue === "inscription" && b ? (
          <Formulaire b={b} setB={setB} infos={infos} langue={langue} onEnvoye={apresEnvoi} onHaut={allerHaut} onQuitter={retourAccueil} />
        ) : vue === "confirmation" && resultat ? (
          <Confirmation r={resultat} langue={langue} onSuivi={() => ouvrirSuivi(resultat.token)} onAccueil={retourAccueil} />
        ) : vue === "suivi" ? (
          <SuiviDossier langue={langue} token={tokenSuivi} onToken={ouvrirSuivi} onAccueil={retourAccueil} />
        ) : null}
      </main>
    </div>
  );
}

// ---------- Accueil ----------

function Accueil({ infos, langue, aBrouillon, dossiers, onInscrire, onSuivi }: {
  infos: InfosTournoi; langue: Langue; aBrouillon: boolean; dossiers: DossierLocal[];
  onInscrire: (reprendre: boolean) => void; onSuivi: (token: string | null) => void;
}) {
  const t = TEXTES[langue];
  const pct = Math.min(100, Math.round((infos.confirmees / Math.max(infos.places, 1)) * 100));
  return (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-2xl border border-fiver-green/25 bg-gradient-to-br from-fiver-green/15 via-fiver-green/5 to-transparent p-5">
        <div className="flex items-center gap-2 text-fiver-green"><Trophy className="h-5 w-5" /><span className="text-xs font-bold uppercase tracking-widest">{t.sousTitre}</span></div>
        <h1 className="mt-2 font-heading text-3xl font-bold uppercase leading-none text-white">{t.titre}</h1>
        <ul className="mt-4 space-y-2 text-sm text-white/80">
          <li className="flex items-start gap-2"><Calendar className="mt-0.5 h-4 w-4 shrink-0 text-fiver-green" />{t.samedi}</li>
          <li className="flex items-start gap-2"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-fiver-green" />{t.lieu}</li>
          <li className="flex items-start gap-2"><Users className="mt-0.5 h-4 w-4 shrink-0 text-fiver-green" />{t.nes(infos.annee_min, infos.annee_max)} · {t.regle5} · {t.joueursParEquipe(infos.joueurs_min, infos.joueurs_max)}</li>
          <li className="flex items-start gap-2"><Wallet className="mt-0.5 h-4 w-4 shrink-0 text-fiver-green" />{t.frais(infos.frais)} · {infos.modes.join(" / ")}</li>
          <li className="flex items-start gap-2"><Clock className="mt-0.5 h-4 w-4 shrink-0 text-fiver-green" />{t.cloture(heureCloture(infos.cloture, langue))}</li>
        </ul>
        <div className="mt-4">
          <div className="flex items-center justify-between text-xs font-semibold">
            <span className={cn(infos.places_restantes <= 5 ? "text-amber-300" : "text-white/70")}>{t.plusQue(infos.places_restantes)}</span>
            <span className="text-white/45" dir="ltr">{infos.confirmees} / {infos.places}</span>
          </div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-white/10" dir="ltr">
            <div className="h-full rounded-full bg-fiver-green" style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-1.5 text-[11px] text-white/40">{t.priorite}</p>
        </div>
      </div>

      {infos.ouvert ? (
        aBrouillon ? (
          <div className="grid gap-2">
            <button onClick={() => onInscrire(true)} data-testid="reprendre" className="flex items-center justify-center gap-2 rounded-xl bg-fiver-green py-4 text-base font-bold uppercase tracking-wide text-fiver-black">
              <Pencil className="h-5 w-5" /> {t.reprendre}
            </button>
            <button onClick={() => onInscrire(false)} className="rounded-xl border border-white/15 py-3 text-sm font-semibold text-white/70">{t.recommencer}</button>
          </div>
        ) : (
          <button onClick={() => onInscrire(false)} data-testid="inscrire" className="flex w-full items-center justify-center gap-2 rounded-xl bg-fiver-green py-4 text-base font-bold uppercase tracking-wide text-fiver-black">
            <UserPlus className="h-5 w-5" /> {t.inscrire}
          </button>
        )
      ) : (
        <p className="rounded-xl border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-center text-sm font-semibold text-amber-200">{t.fermees}</p>
      )}

      {!infos.ouvert && (
        <Link href="/tournoi-u13/live" data-testid="lien-live" className="flex w-full items-center justify-center gap-2 rounded-xl border border-red-400/40 bg-red-500/15 py-4 text-base font-bold uppercase tracking-wide text-white">
          <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-red-400" /> {langue === "ar" ? "النتائج مباشرة" : "Scores en direct"}
        </Link>
      )}

      <button onClick={() => onSuivi(null)} data-testid="suivre" className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 py-3.5 text-sm font-bold uppercase tracking-wide text-white">
        <Search className="h-4 w-4" /> {t.suivre}
      </button>

      {dossiers.length > 0 && (
        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
          <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-white/45"><FolderOpen className="h-3.5 w-3.5" /> {t.mesDossiers}</p>
          <div className="grid gap-1.5">
            {dossiers.map(d => (
              <button key={d.token} onClick={() => onSuivi(d.token)} className="flex items-center justify-between rounded-lg bg-white/5 px-3 py-2.5 text-start text-sm">
                <span className="font-semibold text-white">{d.nom}</span>
                <span className="text-xs text-white/40" dir="ltr">{d.ref}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-sm">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-white/45">{t.contacts}</p>
        <div className="grid grid-cols-2 gap-2">
          {infos.contacts.map(c => (
            <a key={c} href={`tel:+222${c.replace(/\D/g, "")}`} className="flex items-center justify-center gap-1.5 rounded-lg bg-white/5 py-2.5 font-semibold text-white" dir="ltr">
              <Phone className="h-4 w-4 text-fiver-green" /> {c}
            </a>
          ))}
        </div>
        <p className="mt-3 text-[11px] text-white/35">{t.licence}</p>
      </div>
    </div>
  );
}

// ---------- Formulaire en 4 étapes ----------

function Formulaire({ b, setB, infos, langue, onEnvoye, onHaut, onQuitter }: {
  b: Brouillon; setB: (b: Brouillon) => void; infos: InfosTournoi; langue: Langue;
  onEnvoye: (r: { ref: string; code: string; token: string; statut: string }, nom: string) => void;
  onHaut: () => void; onQuitter: () => void;
}) {
  const t = TEXTES[langue];
  const [erreur, setErreur] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const maj = (p: Partial<Brouillon>) => setB({ ...b, ...p });
  const maxMo = infos.taille_max_mo;
  const aller = (etape: number) => { setErreur(""); maj({ etape }); onHaut(); };

  function verifierEtape(e: number): string | null {
    if (e === 0 && !b.nom.trim()) return t.remplirChamp(t.nomEquipe);
    if (e === 1) {
      const m: string[] = [];
      if (!b.resp.nom.trim()) m.push(t.nom);
      if (!b.resp.prenom.trim()) m.push(t.prenom);
      if (!b.resp.telephone.trim()) m.push(t.telephone);
      if (!b.resp.photo) m.push(t.photo);
      if (m.length) return `${t.responsable} — ${t.remplirChamp(m.join(", "))}`;
      const d = b.resp.telephone.replace(/\D/g, "").replace(/^(00)?222(?=\d{8}$)/, "");
      if (!/^[2-9]\d{7}$/.test(d)) return t.erreurs.TELEPHONE;
      if (b.avecAdjoint) {
        const a: string[] = [];
        if (!b.adj.nom.trim()) a.push(t.nom);
        if (!b.adj.prenom.trim()) a.push(t.prenom);
        if (!b.adj.photo) a.push(t.photo);
        if (a.length) return `${t.adjoint} — ${t.remplirChamp(a.join(", "))}`;
      }
    }
    if (e === 2 && b.joueurs.length < infos.joueurs_min) return t.manqueJoueurs(infos.joueurs_min - b.joueurs.length);
    return null;
  }

  function suivant() {
    const e = verifierEtape(b.etape);
    if (e) { setErreur(e); return; }
    aller(b.etape + 1);
  }

  // --- Joueurs ---
  const enCoursVide = !b.enCours.nom && !b.enCours.prenom && !b.enCours.date && !b.enCours.photo && !b.enCours.recto && !b.enCours.verso;
  function validerJoueur() {
    const m = manquesJoueur(b.enCours, t, infos.annee_min, infos.annee_max);
    if (m) { setErreur(m); return; }
    const cle = cleEnfant(b.enCours.nom, b.enCours.prenom, b.enCours.date);
    if (b.joueurs.some((j, i) => i !== b.edition && cleEnfant(j.nom, j.prenom, j.date) === cle)) { setErreur(t.dejaDansListe); return; }
    const joueurs = [...b.joueurs];
    if (b.edition !== null) joueurs[b.edition] = b.enCours; else joueurs.push(b.enCours);
    setErreur("");
    maj({ joueurs, enCours: joueurVide(), edition: null });
    onHaut();
  }
  function modifierJoueur(i: number) { setErreur(""); maj({ enCours: { ...b.joueurs[i] }, edition: i }); onHaut(); }
  function supprimerJoueur(i: number) {
    if (!window.confirm(t.confirmerSupprimer)) return;
    maj({ joueurs: b.joueurs.filter((_, k) => k !== i), edition: b.edition === i ? null : b.edition, enCours: b.edition === i ? joueurVide() : b.enCours });
  }
  const formOuvert = b.edition !== null || b.joueurs.length < infos.joueurs_max;

  async function envoyer() {
    if (!b.moyen || !infos.modes.includes(b.moyen)) { setErreur(t.erreurs.PAIEMENT_MOYEN); return; }
    if (!b.capture) { setErreur(t.remplirChamp(t.capture)); return; }
    for (let e = 0; e < 3; e++) { const m = verifierEtape(e); if (m) { setErreur(m); maj({ etape: e }); return; } }
    setErreur(""); setEnvoi(true);
    const p = {
      cle_envoi: b.id, nom: b.nom.trim(), langue, logo: b.logo?.path ?? null,
      responsable: { nom: b.resp.nom.trim(), prenom: b.resp.prenom.trim(), telephone: b.resp.telephone, photo: b.resp.photo?.path ?? null },
      adjoint: b.avecAdjoint ? { nom: b.adj.nom.trim(), prenom: b.adj.prenom.trim(), photo: b.adj.photo?.path ?? null } : null,
      joueurs: b.joueurs.map(joueurPourServeur),
      paiement: { moyen: b.moyen, capture: b.capture.path },
    };
    const { data, error } = await supabase.rpc("tournoi_deposer", { p });
    setEnvoi(false);
    if (error || !data) {
      const code = error?.message || "";
      setErreur(messageErreur(code, t));
      const e = etapeErreur(code);
      if (e !== null && e !== 3) maj({ etape: e });
      return;
    }
    onEnvoye(data as { ref: string; code: string; token: string; statut: string }, b.nom.trim());
  }

  const [copie, setCopie] = useState("");
  const copier = (txt: string, cle: string) => {
    navigator.clipboard?.writeText(txt).then(() => { setCopie(cle); setTimeout(() => setCopie(""), 1500); }).catch(() => {});
  };

  return (
    <div className="space-y-4">
      {/* Étapes */}
      <ol className="grid grid-cols-4 gap-1.5" data-testid="etapes">
        {t.etapes.map((nom, i) => (
          <li key={i}>
            <button type="button" disabled={i > b.etape} onClick={() => aller(i)} className="w-full text-start">
              <div className={cn("h-1.5 rounded-full", i <= b.etape ? "bg-fiver-green" : "bg-white/10")} />
              <p className={cn("mt-1 truncate text-[11px] font-semibold", i === b.etape ? "text-fiver-green" : i < b.etape ? "text-white/70" : "text-white/30")}>{i + 1}. {nom}</p>
            </button>
          </li>
        ))}
      </ol>

      <div className="space-y-4 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
        {b.etape === 0 && (
          <>
            <p className="font-heading text-xl font-bold uppercase">{t.equipe}</p>
            <ChampTexte label={t.nomEquipe} valeur={b.nom} onChange={v => maj({ nom: v })} obligatoire testId="equipe-nom" />
            <ChampPhoto label={t.logo} piece={b.logo} onChange={p => maj({ logo: p })} facultatif brouillonId={b.id} maxMo={maxMo} t={t} testId="equipe-logo" recadrage={RATIO_CARRE} />
          </>
        )}

        {b.etape === 1 && (
          <>
            <p className="font-heading text-xl font-bold uppercase">{t.responsable}</p>
            <div className="grid grid-cols-2 gap-2">
              <ChampTexte label={t.nom} valeur={b.resp.nom} onChange={v => maj({ resp: { ...b.resp, nom: v } })} obligatoire testId="resp-nom" />
              <ChampTexte label={t.prenom} valeur={b.resp.prenom} onChange={v => maj({ resp: { ...b.resp, prenom: v } })} obligatoire testId="resp-prenom" />
            </div>
            <ChampTexte label={t.telephone} type="tel" ltr valeur={b.resp.telephone} onChange={v => maj({ resp: { ...b.resp, telephone: v } })} obligatoire placeholder="48 00 00 00" aide={t.telAide} testId="resp-tel" maxLength={20} />
            <ChampPhoto label={t.photo} piece={b.resp.photo} onChange={p => maj({ resp: { ...b.resp, photo: p } })} brouillonId={b.id} maxMo={maxMo} t={t} testId="resp-photo" recadrage={RATIO_PORTRAIT} />

            <label className="flex items-center gap-3 rounded-lg border border-white/10 bg-white/5 px-3 py-3">
              <input type="checkbox" checked={b.avecAdjoint} onChange={e => maj({ avecAdjoint: e.target.checked })} className="h-5 w-5 accent-[var(--fiver-green)]" data-testid="avec-adjoint" />
              <span className="text-sm font-semibold">{t.avecAdjoint} <span className="font-normal text-white/40">({t.facultatif})</span></span>
            </label>
            {b.avecAdjoint && (
              <div className="space-y-3 border-s-2 border-fiver-green/40 ps-3">
                <p className="font-heading text-lg font-bold uppercase">{t.adjoint}</p>
                <div className="grid grid-cols-2 gap-2">
                  <ChampTexte label={t.nom} valeur={b.adj.nom} onChange={v => maj({ adj: { ...b.adj, nom: v } })} obligatoire testId="adj-nom" />
                  <ChampTexte label={t.prenom} valeur={b.adj.prenom} onChange={v => maj({ adj: { ...b.adj, prenom: v } })} obligatoire testId="adj-prenom" />
                </div>
                <ChampPhoto label={t.photo} piece={b.adj.photo} onChange={p => maj({ adj: { ...b.adj, photo: p } })} brouillonId={b.id} maxMo={maxMo} t={t} testId="adj-photo" recadrage={RATIO_PORTRAIT} />
              </div>
            )}
          </>
        )}

        {b.etape === 2 && (
          <>
            <div className="flex items-center justify-between">
              <p className="font-heading text-xl font-bold uppercase">{t.etapes[2]}</p>
              <span className={cn("rounded-full px-2.5 py-1 text-xs font-bold", b.joueurs.length >= infos.joueurs_min ? "bg-fiver-green/15 text-fiver-green" : "bg-white/10 text-white/60")} data-testid="compteur-joueurs">
                {t.joueursValides(b.joueurs.length, infos.joueurs_max)}
              </span>
            </div>
            {b.joueurs.length > 0 && (
              <ul className="space-y-1.5" data-testid="liste-joueurs">
                {b.joueurs.map((j, i) => (
                  <li key={j.id} className={cn("flex items-center gap-2 rounded-lg border px-2 py-2", b.edition === i ? "border-fiver-green/50 bg-fiver-green/10" : "border-white/10 bg-white/5")}>
                    {j.photo?.apercu
                      // eslint-disable-next-line @next/next/no-img-element
                      ? <img src={j.photo.apercu} alt="" className="h-10 w-10 shrink-0 rounded-full object-cover" />
                      : <div className="h-10 w-10 shrink-0 rounded-full bg-white/10" />}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{i + 1}. {j.prenom} {j.nom}</p>
                      <p className="text-[11px] text-white/45" dir="ltr">{j.date.split("-").reverse().join("/")}</p>
                    </div>
                    <button type="button" onClick={() => modifierJoueur(i)} aria-label={t.modifier} className="rounded-lg p-2 text-white/60 hover:bg-white/10"><Pencil className="h-4 w-4" /></button>
                    <button type="button" onClick={() => supprimerJoueur(i)} aria-label={t.supprimer} className="rounded-lg p-2 text-red-300/80 hover:bg-white/10"><Trash2 className="h-4 w-4" /></button>
                  </li>
                ))}
              </ul>
            )}
            {formOuvert ? (
              <div className="rounded-xl border border-white/10 bg-black/20 p-3">
                <FormJoueur joueur={b.enCours} onChange={j => maj({ enCours: j })} t={t} brouillonId={b.id} maxMo={maxMo}
                  anneeMin={infos.annee_min} anneeMax={infos.annee_max}
                  titre={b.edition !== null ? `${t.modifier} — ${t.joueur(b.edition + 1)}` : t.joueur(b.joueurs.length + 1)} />
                <div className="mt-3 flex gap-2">
                  {b.edition !== null && (
                    <button type="button" onClick={() => { setErreur(""); maj({ enCours: joueurVide(), edition: null }); }} className="rounded-lg border border-white/15 px-4 py-3 text-sm font-semibold text-white/70">{t.annuler}</button>
                  )}
                  <button type="button" onClick={validerJoueur} data-testid="valider-joueur" className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-white py-3 text-sm font-bold uppercase text-fiver-black">
                    <Check className="h-4 w-4" /> {b.edition !== null ? t.enregistrer : t.validerJoueur}
                  </button>
                </div>
              </div>
            ) : (
              <p className="rounded-lg bg-white/5 px-3 py-2 text-center text-xs text-white/50">{t.maxAtteint}</p>
            )}
          </>
        )}

        {b.etape === 3 && (
          <>
            <p className="font-heading text-xl font-bold uppercase">{t.paiement}</p>
            <div className="flex items-center justify-between rounded-lg bg-white/5 px-3 py-2.5 text-sm">
              <span className="min-w-0 truncate"><span className="font-semibold">{b.nom}</span> · {t.resume(b.joueurs.length)}</span>
              <span className="shrink-0 font-bold text-fiver-green">{t.aPayer} : {infos.frais} MRU</span>
            </div>
            <div>
              <Etiquette obligatoire>{t.moyen}</Etiquette>
              <div className="grid grid-cols-2 gap-2">
                {infos.modes.map(m => (
                  <button key={m} type="button" onClick={() => maj({ moyen: m })} data-testid={`moyen-${m}`}
                    className={cn("rounded-lg border py-3 text-sm font-bold", b.moyen === m ? "border-fiver-green bg-fiver-green/10 text-fiver-green" : "border-white/10 text-white/70")}>
                    {m}
                  </button>
                ))}
              </div>
            </div>
            {b.moyen && (
              <div className="space-y-2 rounded-lg border border-fiver-green/25 bg-fiver-green/5 p-3">
                <p className="text-xs text-white/60">{t.envoyerAu(b.moyen)}</p>
                <div className="flex items-center justify-between gap-2">
                  <p className="flex items-center gap-2 text-2xl font-black tracking-wider text-fiver-green" dir="ltr"><Smartphone className="h-5 w-5" /> {infos.numero_paiement}</p>
                  <button type="button" onClick={() => copier(infos.numero_paiement.replace(/\s/g, ""), "num")} className="flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-semibold">
                    {copie === "num" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} {copie === "num" ? t.copie : t.copier}
                  </button>
                </div>
                <p className="text-xs text-white/60">{t.titulaire} : <span className="font-semibold text-white">{infos.titulaire}</span></p>
                <div className="flex items-center justify-between gap-2 text-xs text-white/60">
                  <span>{t.motif} : <span className="font-semibold text-white">{b.nom}</span></span>
                  <button type="button" onClick={() => copier(b.nom, "motif")} className="flex items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-[11px] font-semibold">
                    {copie === "motif" ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />} {copie === "motif" ? t.copie : t.copier}
                  </button>
                </div>
              </div>
            )}
            <ChampPhoto label={t.capture} piece={b.capture} onChange={p => maj({ capture: p })} doc brouillonId={b.id} maxMo={maxMo} t={t} testId="capture" />
            <p className="text-[11px] text-white/40">{t.captureAide}</p>
          </>
        )}
      </div>

      {erreur && (
        <p className="flex items-start gap-2 rounded-lg border border-red-400/30 bg-red-400/10 px-3 py-2.5 text-sm text-red-200" data-testid="erreur">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {erreur}
        </p>
      )}

      <div className="flex gap-2">
        <button type="button" onClick={() => (b.etape === 0 ? onQuitter() : aller(b.etape - 1))} className="flex items-center gap-1 rounded-xl border border-white/15 px-4 py-3.5 text-sm font-semibold text-white/70">
          <ChevronLeft className="h-4 w-4 rtl:rotate-180" /> {b.etape === 0 ? t.accueil : t.retour}
        </button>
        {b.etape < 2 && (
          <button type="button" onClick={suivant} data-testid="suivant" className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-fiver-green py-3.5 text-sm font-bold uppercase text-fiver-black">
            {t.suivant} <ChevronRight className="h-4 w-4 rtl:rotate-180" />
          </button>
        )}
        {b.etape === 2 && (
          <button type="button" onClick={() => {
            if (!enCoursVide && b.joueurs.length < infos.joueurs_max) { setErreur(`${t.validerJoueur} ?`); return; }
            suivant();
          }} disabled={b.joueurs.length < infos.joueurs_min} data-testid="terminer"
            className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-fiver-green py-3.5 text-sm font-bold uppercase text-fiver-black disabled:bg-white/10 disabled:text-white/40">
            {b.joueurs.length < infos.joueurs_min ? t.manqueJoueurs(infos.joueurs_min - b.joueurs.length) : t.terminer}
          </button>
        )}
        {b.etape === 3 && (
          <button type="button" onClick={envoyer} disabled={envoi} data-testid="envoyer"
            className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-fiver-green py-3.5 text-sm font-bold uppercase text-fiver-black disabled:opacity-60">
            {envoi ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4 rtl:-scale-x-100" />} {envoi ? t.envoiDossier : t.envoyerDossier}
          </button>
        )}
      </div>
      <p className="text-center text-[11px] text-white/35">{t.brouillonGarde}</p>
    </div>
  );
}

// ---------- Confirmation ----------

function Confirmation({ r, langue, onSuivi, onAccueil }: {
  r: { ref: string; code: string; token: string; statut: string; nom: string }; langue: Langue; onSuivi: () => void; onAccueil: () => void;
}) {
  const t = TEXTES[langue];
  const lien = useMemo(() => `${window.location.origin}/tournoi-u13?t=${r.token}`, [r.token]);
  const [copie, setCopie] = useState(false);
  return (
    <div className="space-y-4" data-testid="confirmation">
      <div className="rounded-2xl border border-fiver-green/30 bg-fiver-green/10 p-5 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-fiver-green text-fiver-black"><Check className="h-8 w-8" /></div>
        <p className="mt-3 font-heading text-2xl font-bold uppercase">{t.merci}</p>
        <p className="mt-1 text-sm text-white/70">{r.nom} · <span dir="ltr">{r.ref}</span></p>
        <p className={cn("mt-3 rounded-lg px-3 py-2 text-sm", r.statut === "attente" ? "bg-amber-400/15 text-amber-100" : "bg-white/5 text-white/75")}>
          {r.statut === "attente" ? t.attenteMsg : t.recuMsg}
        </p>
      </div>
      <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 text-center">
        <p className="text-xs font-semibold uppercase tracking-wide text-white/50">{t.codeSuivi}</p>
        <p className="mt-1 font-mono text-5xl font-black tracking-[0.25em] text-fiver-green" dir="ltr" data-testid="code-suivi">{r.code}</p>
        <p className="mt-3 text-xs text-white/55">{t.gardezCode}</p>
      </div>
      <div className="space-y-2">
        <a href={`https://wa.me/?text=${encodeURIComponent(t.waTexte(r.nom, r.ref, r.code, lien))}`} target="_blank" rel="noreferrer"
          className="flex items-center justify-center gap-2 rounded-xl bg-[#25D366] py-3.5 text-sm font-bold text-white">
          <MessageCircle className="h-5 w-5" /> {t.envoyerWhatsApp}
        </a>
        <button onClick={() => navigator.clipboard?.writeText(lien).then(() => { setCopie(true); setTimeout(() => setCopie(false), 1500); }).catch(() => {})}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 py-3 text-sm font-semibold">
          {copie ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {copie ? t.copie : t.copierLien}
        </button>
        <button onClick={onSuivi} className="flex w-full items-center justify-center gap-2 rounded-xl bg-white py-3 text-sm font-bold uppercase text-fiver-black">
          <Search className="h-4 w-4" /> {t.voirDossier}
        </button>
        <button onClick={onAccueil} className="w-full py-2 text-sm text-white/50">{t.accueil}</button>
      </div>
    </div>
  );
}

