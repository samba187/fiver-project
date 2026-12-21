"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Loader2, Search, RefreshCw, AlertCircle, CheckCircle2, Clock, XCircle, Hourglass, Wrench, Send, UserPlus,
  Phone, Check, Image as ImageIcon, FileWarning, LogOut,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { supabase } from "@/lib/supabase";
import {
  TEXTES, messageErreur, cleEnfant, nouvelId, telLisible, prevenirAdmin,
  type Langue, type DossierVue, type Piece, type Correction, type StatutDossier,
} from "@/lib/tournoi";
import { ChampTexte, ChampPhoto, ChampDate, FormJoueur, Etiquette, joueurVide, manquesJoueur, joueurPourServeur, type JoueurSaisie } from "./champs";
import { RATIO_CARRE, RATIO_PORTRAIT } from "./recadrage";

const CLE_DOSSIERS = "fiveur-tournoi-u13-dossiers";

const STYLE_STATUT: Record<StatutDossier, { cls: string; Icone: typeof Clock }> = {
  recu: { cls: "border-sky-400/30 bg-sky-400/10 text-sky-200", Icone: Clock },
  a_corriger: { cls: "border-amber-400/40 bg-amber-400/10 text-amber-200", Icone: Wrench },
  confirme: { cls: "border-fiver-green/40 bg-fiver-green/10 text-fiver-green", Icone: CheckCircle2 },
  attente: { cls: "border-violet-400/30 bg-violet-400/10 text-violet-200", Icone: Hourglass },
  refuse: { cls: "border-red-400/40 bg-red-400/10 text-red-200", Icone: XCircle },
};

type Reponse = string | Piece | JoueurSaisie | null;

export function SuiviDossier({ langue, token, onToken, onAccueil }: {
  langue: Langue; token: string | null; onToken: (t: string | null) => void; onAccueil: () => void;
}) {
  const t = TEXTES[langue];
  const [d, setD] = useState<DossierVue | null>(null);
  const [chargement, setChargement] = useState(false);
  const [erreur, setErreur] = useState("");
  const [succes, setSucces] = useState("");
  const brouillonId = useMemo(() => nouvelId(), []);

  // Connexion
  const [nom, setNom] = useState("");
  const [tel, setTel] = useState("");
  const [code, setCode] = useState("");

  const charger = useCallback(async () => {
    if (!token) return;
    setChargement(true); setErreur("");
    const { data, error } = await supabase.rpc("tournoi_suivi", { p_token: token });
    setChargement(false);
    if (error || !data) { setErreur(messageErreur(error?.message || "INTROUVABLE", t)); setD(null); return; }
    setD(data as DossierVue);
  }, [token, t]);

  useEffect(() => { setD(null); setSucces(""); charger(); }, [token]); // eslint-disable-line react-hooks/exhaustive-deps

  async function connexion(e: React.FormEvent) {
    e.preventDefault();
    setErreur("");
    if (!nom.trim() || !tel.trim() || !code.trim()) { setErreur(t.remplirChamp(`${t.nomEquipe}, ${t.telephone}, ${t.code}`)); return; }
    setChargement(true);
    const { data, error } = await supabase.rpc("tournoi_connexion", { p_nom: nom, p_tel: tel, p_code: code.replace(/\D/g, "") });
    setChargement(false);
    const r = data as { ok: boolean; token?: string; erreur?: string } | null;
    if (error || !r) { setErreur(messageErreur(error?.message, t)); return; }
    if (!r.ok || !r.token) { setErreur(messageErreur(r.erreur, t)); return; }
    // Gardé sur ce téléphone pour y revenir en un clic
    try {
      const liste = JSON.parse(localStorage.getItem(CLE_DOSSIERS) || "[]") as { ref: string; nom: string; code: string; token: string }[];
      if (!liste.some(x => x.token === r.token)) localStorage.setItem(CLE_DOSSIERS, JSON.stringify([{ ref: "", nom: nom.trim(), code: code.trim(), token: r.token }, ...liste].slice(0, 10)));
    } catch { /* rien */ }
    onToken(r.token);
  }

  if (!token) {
    return (
      <form onSubmit={connexion} className="space-y-4" data-testid="connexion-suivi">
        <div>
          <p className="font-heading text-2xl font-bold uppercase">{t.connexionTitre}</p>
          <p className="mt-1 text-sm text-white/55">{t.connexionAide}</p>
        </div>
        <div className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <ChampTexte label={t.nomEquipe} valeur={nom} onChange={setNom} obligatoire testId="suivi-nom" />
          <ChampTexte label={t.telephone} type="tel" ltr valeur={tel} onChange={setTel} obligatoire placeholder="48 00 00 00" testId="suivi-tel" maxLength={20} />
          <ChampTexte label={t.code} type="tel" ltr valeur={code} onChange={v => setCode(v.replace(/\D/g, "").slice(0, 6))} obligatoire placeholder="123456" testId="suivi-code" maxLength={6} />
        </div>
        {erreur && <p className="flex items-start gap-2 rounded-lg border border-red-400/30 bg-red-400/10 px-3 py-2.5 text-sm text-red-200" data-testid="erreur"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{erreur}</p>}
        <button type="submit" disabled={chargement} data-testid="voir-dossier" className="flex w-full items-center justify-center gap-2 rounded-xl bg-fiver-green py-3.5 text-sm font-bold uppercase text-fiver-black disabled:opacity-60">
          {chargement ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />} {t.voir}
        </button>
        <p className="text-center text-xs text-white/40">{t.codeOublie}</p>
        <button type="button" onClick={onAccueil} className="w-full py-2 text-sm text-white/50">{t.accueil}</button>
      </form>
    );
  }

  if (!d) {
    return (
      <div className="flex flex-col items-center gap-3 py-16 text-white/50">
        {chargement ? <Loader2 className="h-8 w-8 animate-spin" /> : (
          <>
            <AlertCircle className="h-8 w-8 text-red-300" />
            <p className="text-center text-sm">{erreur}</p>
            <button onClick={charger} className="rounded-lg bg-white/10 px-4 py-2 text-sm">{t.actualiser}</button>
            <button onClick={() => onToken(null)} className="text-sm text-white/50 underline">{t.connexionTitre}</button>
          </>
        )}
      </div>
    );
  }

  const st = STYLE_STATUT[d.statut];
  const joueurs = d.membres.filter(m => m.role === "joueur");
  const encadrement = d.membres.filter(m => m.role !== "joueur");
  const peutAjouter = (d.statut === "recu" || d.statut === "attente") && d.infos.ouvert && joueurs.length < d.infos.joueurs_max;

  return (
    <div className="space-y-4" data-testid="suivi">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-heading text-2xl font-bold uppercase">{d.nom}</p>
          <p className="text-xs text-white/45"><span dir="ltr">{d.ref}</span> · <span dir="ltr">{telLisible(d.telephone)}</span></p>
        </div>
        <button onClick={() => { setSucces(""); charger(); }} aria-label={t.actualiser} className="shrink-0 rounded-lg border border-white/15 p-2 text-white/70">
          <RefreshCw className={cn("h-4 w-4", chargement && "animate-spin")} />
        </button>
      </div>

      <div className={cn("rounded-2xl border p-4", st.cls)} data-testid="statut">
        <p className="flex items-center gap-2 text-lg font-bold"><st.Icone className="h-5 w-5" /> {t.statuts[d.statut]}</p>
        <p className="mt-1 text-sm opacity-90">{t.statutsAide[d.statut]}</p>
        {d.statut === "refuse" && d.motif && <p className="mt-2 rounded-lg bg-black/20 px-3 py-2 text-sm"><b>{t.motifRefus} :</b> {d.motif}</p>}
      </div>

      <div className={cn("flex items-center justify-between rounded-xl border px-3 py-2.5 text-sm",
        d.paiement_statut === "ok" ? "border-fiver-green/30 text-fiver-green" : d.paiement_statut === "refuse" ? "border-red-400/30 text-red-200" : "border-white/10 text-white/70")} data-testid="statut-paiement">
        <span className="font-semibold">{t.paiements[d.paiement_statut]}</span>
        {d.paiement_moyen && <span className="text-xs opacity-70">{d.paiement_moyen}</span>}
      </div>
      {d.paiement_statut === "refuse" && d.paiement_motif && <p className="-mt-2 px-1 text-xs text-red-200/80">{t.motifRefus} : {d.paiement_motif}</p>}

      {succes && <p className="flex items-center gap-2 rounded-lg border border-fiver-green/30 bg-fiver-green/10 px-3 py-2.5 text-sm text-fiver-green" data-testid="succes"><Check className="h-4 w-4" /> {succes}</p>}

      {d.statut === "a_corriger" ? (
        <Corrections d={d} langue={langue} brouillonId={brouillonId} token={token} onFait={v => { setD(v); setSucces(t.correctionsEnvoyees); }} />
      ) : d.paiement_statut === "refuse" && d.statut !== "refuse" ? (
        <NouvelleCapture d={d} langue={langue} brouillonId={brouillonId} token={token} onFait={v => { setD(v); setSucces(t.captureEnvoyee); }} />
      ) : null}

      {peutAjouter && <AjoutJoueur d={d} langue={langue} brouillonId={brouillonId} token={token} onFait={v => { setD(v); setSucces(t.joueurAjoute); }} />}

      <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-white/45">{t.composition}</p>
        <ul className="space-y-1.5 text-sm">
          {encadrement.map(m => (
            <li key={m.id} className="flex items-center justify-between gap-2">
              <span><span className="text-white/45">{m.role === "responsable" ? t.responsable : t.adjoint} :</span> {m.prenom} {m.nom}</span>
              {m.a_photo ? <Check className="h-4 w-4 text-fiver-green" /> : <FileWarning className="h-4 w-4 text-amber-300" />}
            </li>
          ))}
          {joueurs.map(m => {
            const nb = [m.a_photo, m.a_recto].filter(Boolean).length;
            return (
              <li key={m.id} className="flex items-center justify-between gap-2 border-t border-white/5 pt-1.5">
                <span className="min-w-0 truncate">{m.ordre}. {m.prenom} {m.nom} <span className="text-xs text-white/40" dir="ltr">{(m.date_naissance || "").split("-").reverse().join("/")}</span></span>
                <span className={cn("flex shrink-0 items-center gap-1 text-xs", nb === 2 ? "text-fiver-green" : "text-amber-300")}><ImageIcon className="h-3.5 w-3.5" /> {nb}/2</span>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="grid grid-cols-2 gap-2">
        {d.infos.contacts.map(c => (
          <a key={c} href={`tel:+222${c.replace(/\D/g, "")}`} className="flex items-center justify-center gap-1.5 rounded-lg border border-white/10 py-2.5 text-sm font-semibold" dir="ltr">
            <Phone className="h-4 w-4 text-fiver-green" /> {c}
          </a>
        ))}
      </div>
      <div className="flex justify-between text-sm text-white/50">
        <button onClick={onAccueil}>{t.accueil}</button>
        <button onClick={() => onToken(null)} className="flex items-center gap-1"><LogOut className="h-3.5 w-3.5 rtl:-scale-x-100" /> {t.deconnexion}</button>
      </div>
    </div>
  );
}

// ---------- Corrections demandées par l'admin ----------

function Corrections({ d, langue, brouillonId, token, onFait }: { d: DossierVue; langue: Langue; brouillonId: string; token: string; onFait: (v: DossierVue) => void }) {
  const t = TEXTES[langue];
  const [rep, setRep] = useState<Record<string, Reponse>>(() => {
    const init: Record<string, Reponse> = {};
    for (const c of d.corrections) {
      const m = d.membres.find(x => x.id === c.membre_id);
      if (c.champ === "nom" && m) init[c.id] = m.nom;
      else if (c.champ === "prenom" && m) init[c.id] = m.prenom;
      else if (c.champ === "date_naissance" && m) init[c.id] = m.date_naissance || "";
      else if (c.champ === "nom_equipe") init[c.id] = d.nom;
      else if (c.champ === "ajouter_joueur") init[c.id] = joueurVide();
      else init[c.id] = null;
    }
    return init;
  });
  const besoinPaiement = d.paiement_statut === "refuse" && !d.corrections.some(c => c.champ === "paiement");
  const [moyen, setMoyen] = useState(d.paiement_moyen || "");
  const [capturePaie, setCapturePaie] = useState<Piece | null>(null);
  const [erreur, setErreur] = useState("");
  const [envoi, setEnvoi] = useState(false);

  const libelleMembre = (c: Correction) => {
    const m = d.membres.find(x => x.id === c.membre_id);
    if (!m) return "";
    const qui = m.role === "joueur" ? t.joueur(m.ordre) : m.role === "responsable" ? t.responsable : t.adjoint;
    return `${qui} (${m.prenom} ${m.nom})`;
  };

  async function envoyer() {
    setErreur("");
    const membres: Record<string, Record<string, string>> = {};
    const nouveaux: ReturnType<typeof joueurPourServeur>[] = [];
    const p: Record<string, unknown> = {};
    const besoinCapture = besoinPaiement || d.corrections.some(c => c.champ === "paiement");
    for (const c of d.corrections) {
      const v = rep[c.id];
      if (c.champ === "autre" || c.champ === "paiement") continue;
      if (c.champ === "ajouter_joueur") {
        const j = v as JoueurSaisie;
        const m = manquesJoueur(j, t, d.infos.annee_min, d.infos.annee_max);
        if (m) { setErreur(`${t.nouveauJoueur} — ${m}`); return; }
        if (d.membres.some(x => x.role === "joueur" && cleEnfant(x.nom, x.prenom, x.date_naissance) === cleEnfant(j.nom, j.prenom, j.date))) { setErreur(t.dejaDansListe); return; }
        nouveaux.push(joueurPourServeur(j));
        continue;
      }
      if (v === null || v === "" || (typeof v === "string" && !v.trim())) { setErreur(t.remplirChamp(`${t.champs[c.champ]} ${libelleMembre(c)}`)); return; }
      const valeur = typeof v === "string" ? v.trim() : (v as Piece).path;
      if (c.champ === "logo") p.logo = valeur;
      else if (c.champ === "nom_equipe") p.nom_equipe = valeur;
      else if (c.membre_id) membres[c.membre_id] = { ...(membres[c.membre_id] || {}), [c.champ]: valeur };
    }
    if (besoinCapture) {
      if (!moyen) { setErreur(t.erreurs.PAIEMENT_MOYEN); return; }
      if (!capturePaie) { setErreur(t.remplirChamp(t.capture)); return; }
      p.paiement = { moyen, capture: capturePaie.path };
    }
    p.membres = Object.entries(membres).map(([id, champs]) => ({ id, ...champs }));
    if (nouveaux.length) p.nouveaux = nouveaux;
    setEnvoi(true);
    const { data, error } = await supabase.rpc("tournoi_corriger", { p_token: token, p });
    setEnvoi(false);
    if (error || !data) { setErreur(messageErreur(error?.message, t)); return; }
    prevenirAdmin((data as DossierVue).ref);
    onFait(data as DossierVue);
  }

  const besoinCapture = besoinPaiement || d.corrections.some(c => c.champ === "paiement");

  return (
    <div className="space-y-3 rounded-2xl border border-amber-400/30 bg-amber-400/[0.06] p-4" data-testid="corrections">
      <p className="flex items-center gap-2 font-heading text-lg font-bold uppercase text-amber-200"><Wrench className="h-5 w-5" /> {t.aCorriger}</p>
      {d.corrections.map((c, i) => {
        const v = rep[c.id];
        const set = (x: Reponse) => { setErreur(""); setRep(r => ({ ...r, [c.id]: x })); };
        return (
          <div key={c.id} className="space-y-2 rounded-xl border border-white/10 bg-black/20 p-3" data-testid={`correction-${i}`}>
            <p className="text-sm"><span className="font-semibold text-amber-200">{t.champs[c.champ]}{libelleMembre(c) && ` — ${libelleMembre(c)}`}</span></p>
            <p className="rounded-lg bg-white/5 px-3 py-2 text-sm text-white/85">« {c.message} »</p>
            {(c.champ === "photo" || c.champ === "logo") && <ChampPhoto label={t.champs[c.champ]} piece={v as Piece | null} onChange={set} brouillonId={brouillonId} maxMo={d.infos.taille_max_mo} t={t} testId={`rep-${i}`} recadrage={c.champ === "logo" ? RATIO_CARRE : RATIO_PORTRAIT} />}
            {(c.champ === "cni_recto" || c.champ === "cni_verso") && <ChampPhoto label={t.champs[c.champ]} piece={v as Piece | null} onChange={set} doc brouillonId={brouillonId} maxMo={d.infos.taille_max_mo} t={t} testId={`rep-${i}`} />}
            {(c.champ === "nom" || c.champ === "prenom" || c.champ === "nom_equipe") && <ChampTexte label={t.champs[c.champ]} valeur={(v as string) || ""} onChange={set} obligatoire testId={`rep-${i}`} />}
            {c.champ === "date_naissance" && <ChampDate label={t.dateNaissance} valeur={(v as string) || ""} onChange={set} anneeMin={d.infos.annee_min} anneeMax={d.infos.annee_max} t={t} testId={`rep-${i}`} />}
            {c.champ === "ajouter_joueur" && <FormJoueur joueur={v as JoueurSaisie} onChange={set} titre={t.nouveauJoueur} t={t} brouillonId={brouillonId} maxMo={d.infos.taille_max_mo} anneeMin={d.infos.annee_min} anneeMax={d.infos.annee_max} />}
          </div>
        );
      })}
      {besoinCapture && (
        <div className="space-y-2 rounded-xl border border-white/10 bg-black/20 p-3">
          <CapturePaiement d={d} langue={langue} brouillonId={brouillonId} moyen={moyen} setMoyen={setMoyen} capture={capturePaie} setCapture={setCapturePaie} />
        </div>
      )}
      {erreur && <p className="flex items-start gap-2 rounded-lg border border-red-400/30 bg-red-400/10 px-3 py-2.5 text-sm text-red-200" data-testid="erreur"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{erreur}</p>}
      <button onClick={envoyer} disabled={envoi} data-testid="envoyer-corrections" className="flex w-full items-center justify-center gap-2 rounded-xl bg-fiver-green py-3.5 text-sm font-bold uppercase text-fiver-black disabled:opacity-60">
        {envoi ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4 rtl:-scale-x-100" />} {t.envoyerCorrections}
      </button>
    </div>
  );
}

function CapturePaiement({ d, langue, brouillonId, moyen, setMoyen, capture, setCapture }: {
  d: DossierVue; langue: Langue; brouillonId: string; moyen: string; setMoyen: (m: string) => void; capture: Piece | null; setCapture: (p: Piece | null) => void;
}) {
  const t = TEXTES[langue];
  return (
    <>
      <p className="text-sm font-semibold text-white">{t.nouvelleCapture}</p>
      <p className="text-xs text-white/60">{t.envoyerAu(moyen || d.infos.modes.join(" / "))} <b className="text-fiver-green" dir="ltr">{d.infos.numero_paiement}</b> ({d.infos.titulaire}) · {d.infos.frais} MRU · {t.motif} : {d.nom}</p>
      <div>
        <Etiquette obligatoire>{t.moyen}</Etiquette>
        <div className="grid grid-cols-2 gap-2">
          {d.infos.modes.map(m => (
            <button key={m} type="button" onClick={() => setMoyen(m)} className={cn("rounded-lg border py-2.5 text-sm font-bold", moyen === m ? "border-fiver-green bg-fiver-green/10 text-fiver-green" : "border-white/10 text-white/70")}>{m}</button>
          ))}
        </div>
      </div>
      <ChampPhoto label={t.capture} piece={capture} onChange={setCapture} doc brouillonId={brouillonId} maxMo={d.infos.taille_max_mo} t={t} testId="nouvelle-capture" />
    </>
  );
}

function NouvelleCapture({ d, langue, brouillonId, token, onFait }: { d: DossierVue; langue: Langue; brouillonId: string; token: string; onFait: (v: DossierVue) => void }) {
  const t = TEXTES[langue];
  const [moyen, setMoyen] = useState(d.paiement_moyen || "");
  const [capture, setCapture] = useState<Piece | null>(null);
  const [erreur, setErreur] = useState("");
  const [envoi, setEnvoi] = useState(false);
  async function envoyer() {
    setErreur("");
    if (!moyen) { setErreur(t.erreurs.PAIEMENT_MOYEN); return; }
    if (!capture) { setErreur(t.remplirChamp(t.capture)); return; }
    setEnvoi(true);
    const { data, error } = await supabase.rpc("tournoi_corriger", { p_token: token, p: { paiement: { moyen, capture: capture.path } } });
    setEnvoi(false);
    if (error || !data) { setErreur(messageErreur(error?.message, t)); return; }
    prevenirAdmin((data as DossierVue).ref);
    onFait(data as DossierVue);
  }
  return (
    <div className="space-y-3 rounded-2xl border border-red-400/30 bg-red-400/[0.06] p-4" data-testid="nouvelle-capture-bloc">
      <CapturePaiement d={d} langue={langue} brouillonId={brouillonId} moyen={moyen} setMoyen={setMoyen} capture={capture} setCapture={setCapture} />
      {erreur && <p className="text-sm text-red-200" data-testid="erreur">{erreur}</p>}
      <button onClick={envoyer} disabled={envoi} data-testid="envoyer-capture" className="flex w-full items-center justify-center gap-2 rounded-xl bg-fiver-green py-3 text-sm font-bold uppercase text-fiver-black disabled:opacity-60">
        {envoi ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4 rtl:-scale-x-100" />} {t.envoyerCapture}
      </button>
    </div>
  );
}

function AjoutJoueur({ d, langue, brouillonId, token, onFait }: { d: DossierVue; langue: Langue; brouillonId: string; token: string; onFait: (v: DossierVue) => void }) {
  const t = TEXTES[langue];
  const [ouvert, setOuvert] = useState(false);
  const [j, setJ] = useState<JoueurSaisie>(joueurVide());
  const [erreur, setErreur] = useState("");
  const [envoi, setEnvoi] = useState(false);
  async function envoyer() {
    const m = manquesJoueur(j, t, d.infos.annee_min, d.infos.annee_max);
    if (m) { setErreur(m); return; }
    if (d.membres.some(x => x.role === "joueur" && cleEnfant(x.nom, x.prenom, x.date_naissance) === cleEnfant(j.nom, j.prenom, j.date))) { setErreur(t.dejaDansListe); return; }
    setErreur(""); setEnvoi(true);
    const { data, error } = await supabase.rpc("tournoi_corriger", { p_token: token, p: { nouveaux: [joueurPourServeur(j)] } });
    setEnvoi(false);
    if (error || !data) { setErreur(messageErreur(error?.message, t)); return; }
    setJ(joueurVide()); setOuvert(false);
    prevenirAdmin((data as DossierVue).ref);
    onFait(data as DossierVue);
  }
  if (!ouvert) return (
    <button onClick={() => setOuvert(true)} data-testid="ajouter-joueur" className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-white/20 py-3 text-sm font-semibold text-white/70">
      <UserPlus className="h-4 w-4" /> {t.ajouterJoueur}
    </button>
  );
  return (
    <div className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
      <FormJoueur joueur={j} onChange={setJ} titre={t.nouveauJoueur} t={t} brouillonId={brouillonId} maxMo={d.infos.taille_max_mo} anneeMin={d.infos.annee_min} anneeMax={d.infos.annee_max} />
      {erreur && <p className="text-sm text-red-200" data-testid="erreur">{erreur}</p>}
      <div className="flex gap-2">
        <button onClick={() => { setOuvert(false); setErreur(""); }} className="rounded-lg border border-white/15 px-4 py-3 text-sm text-white/70">{t.annuler}</button>
        <button onClick={envoyer} disabled={envoi} data-testid="envoyer-joueur" className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-fiver-green py-3 text-sm font-bold uppercase text-fiver-black disabled:opacity-60">
          {envoi ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} {t.enregistrer}
        </button>
      </div>
    </div>
  );
}
