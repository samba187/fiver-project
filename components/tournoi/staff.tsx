"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Trophy, RefreshCw, Search, Loader2, X, Check, AlertTriangle, Phone, MessageCircle, Copy, FileText, Eye,
  CheckCircle2, XCircle, Wrench, Hourglass, RotateCcw, Trash2, Pencil, Send, Plus, IdCard, ScanLine, Settings,
  Users, Wallet, ChevronDown, Bell, BellOff, Download, Lock,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { supabase } from "@/lib/supabase";
import { fonctionAbsente, monAccesStaff } from "@/lib/acces-staff";
import { envoyerPiece, nouvelId, telLisible, lienWhatsApp, dateValide, type ChampCorrection, type StatutDossier } from "@/lib/tournoi";
import {
  chargerTournoi, liensPieces, doublonsEntreEquipes, erreurAdmin, LIBELLES_STATUT, COULEURS_STATUT,
  LIBELLES_PAIEMENT, COULEURS_PAIEMENT, etatPushStaff, activerPushStaff, desactiverPushStaff, exportCsv, telecharger,
  type Equipe, type Membre, type Reglages,
} from "@/lib/tournoi-staff";
import { cleEnfant } from "@/lib/tournoi";
import { Licences } from "./licences";
import { ControleEntree } from "./controle";
import { ReglagesTournoi } from "./reglages";

type Onglet = "dossiers" | "licences" | "entree" | "reglages";
type Filtre = "tous" | "a_traiter" | "paiement" | "a_corriger" | "confirme" | "attente" | "refuse";

// Les droits viennent de la base (liste « Accès staff » de Paramètres), pas de l'email :
// n'importe qui peut se créer un compte (ex. page Navette), il ne doit rien voir.
export function TournoiStaff({ lectureSeule = false }: { lectureSeule?: boolean }) {
  const [acces, setAcces] = useState<{ staff: boolean; admin: boolean; email: string } | "sql" | null>(null);
  useEffect(() => {
    (async () => {
      const a = await monAccesStaff();
      if (!a || a.erreur) { setAcces({ staff: false, admin: false, email: a?.email || "" }); return; }
      if (a.sqlManquant) { setAcces("sql"); return; }
      // Tournoi pas encore installé (tables absentes)
      const t = await supabase.rpc("tournoi_infos");
      setAcces(t.error && fonctionAbsente(t.error) ? "sql" : a);
    })();
  }, []);
  if (acces === null) return <div className="flex justify-center p-16"><Loader2 className="h-6 w-6 animate-spin text-white/40" /></div>;
  if (acces === "sql") return (
    <div className="mx-auto max-w-2xl p-4 lg:p-8">
      <p className="rounded-lg border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200">Le tournoi n&apos;est pas encore installé (ou pas à jour) : collez dans Supabase supabase-securite-1-acces-staff.sql puis supabase-migration-tournoi-u13.sql.</p>
    </div>
  );
  if (!acces.staff) return (
    <div className="mx-auto max-w-2xl p-4 lg:p-8" data-testid="sans-acces">
      <h1 className="mb-3 flex items-center gap-2 font-heading text-2xl font-bold uppercase text-white"><Trophy className="h-6 w-6 text-fiver-green" /> Tournoi U13</h1>
      <p className="rounded-lg border border-amber-400/30 bg-amber-400/10 p-4 text-sm text-amber-100">
        Votre compte{acces.email ? ` (${acces.email})` : ""} n&apos;a pas accès aux dossiers du tournoi. Demandez à l&apos;admin de vous ajouter dans Paramètres → Accès staff.
      </p>
    </div>
  );
  return <EspaceTournoi admin={acces.admin && !lectureSeule} />;
}

function EspaceTournoi({ admin }: { admin: boolean }) {
  const [onglet, setOnglet] = useState<Onglet>("dossiers");
  const [equipes, setEquipes] = useState<Equipe[]>([]);
  const [reglages, setReglages] = useState<Reglages | null>(null);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState("");
  const [ouverte, setOuverte] = useState<string | null>(null);

  const charger = useCallback(async () => {
    const r = await chargerTournoi();
    setChargement(false);
    if (r.erreur) { setErreur(r.erreur.includes("tournoi_") ? "Les tables du tournoi n'existent pas encore : collez le SQL supabase-migration-tournoi-u13.sql dans Supabase." : r.erreur); return; }
    setErreur("");
    setEquipes(r.equipes);
    setReglages(r.reglages);
  }, []);

  useEffect(() => {
    charger();
    const i = setInterval(charger, 30000);
    return () => clearInterval(i);
  }, [charger]);

  const confirmees = equipes.filter(e => e.statut === "confirme").length;
  const aTraiter = equipes.filter(e => e.statut === "recu").length;
  const paiements = equipes.filter(e => e.paiement_statut === "a_verifier" && e.statut !== "refuse").length;
  const equipe = equipes.find(e => e.id === ouverte) || null;

  const onglets: { id: Onglet; label: string; icone: typeof Users }[] = [
    { id: "dossiers", label: "Dossiers", icone: Users },
    { id: "licences", label: "Licences & badges", icone: IdCard },
    { id: "entree", label: "Contrôle à l'entrée", icone: ScanLine },
    ...(admin ? [{ id: "reglages" as Onglet, label: "Réglages", icone: Settings }] : []),
  ];

  return (
    <div className="mx-auto max-w-6xl p-4 lg:p-8">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div>
          <h1 className="flex items-center gap-2 font-heading text-2xl font-bold uppercase text-white"><Trophy className="h-6 w-6 text-fiver-green" /> Tournoi U13</h1>
          <p className="text-sm text-white/45">{reglages ? `${new Date(reglages.date_tournoi).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })} · clôture ${new Date(reglages.cloture).toLocaleString("fr-FR", { timeZone: "UTC", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` : ""}
            {!admin && <span className="ml-2 inline-flex items-center gap-1 rounded bg-white/10 px-1.5 py-0.5 text-[11px] text-white/60"><Lock className="h-3 w-3" /> lecture seule</span>}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <a href="/tournoi-u13" target="_blank" className="rounded-lg border border-white/10 px-3 py-2 text-xs font-semibold text-white/60 hover:text-white">Voir la page coach</a>
          <button onClick={() => { setChargement(true); charger(); }} className="rounded-lg border border-white/10 p-2 text-white/60 hover:text-white" aria-label="Actualiser">
            <RefreshCw className={cn("h-4 w-4", chargement && "animate-spin")} />
          </button>
        </div>
      </div>

      {erreur ? (
        <p className="rounded-lg border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200">{erreur}</p>
      ) : (
        <>
          <div className="mb-4 grid grid-cols-3 gap-2 print:hidden">
            <div className="rounded-xl border border-fiver-green/25 bg-fiver-green/5 p-3">
              <p className="text-[11px] uppercase tracking-wide text-white/45">Confirmées</p>
              <p className="text-2xl font-black text-fiver-green" data-testid="stat-confirmees">{confirmees} <span className="text-sm font-semibold text-white/40">/ {reglages?.places ?? 24}</span></p>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full bg-fiver-green" style={{ width: `${Math.min(100, (confirmees / (reglages?.places || 24)) * 100)}%` }} /></div>
            </div>
            <div className="rounded-xl border border-sky-400/25 bg-sky-400/5 p-3">
              <p className="text-[11px] uppercase tracking-wide text-white/45">À vérifier</p>
              <p className="text-2xl font-black text-sky-300">{aTraiter}</p>
            </div>
            <div className="rounded-xl border border-amber-400/25 bg-amber-400/5 p-3">
              <p className="text-[11px] uppercase tracking-wide text-white/45">Paiements à vérifier</p>
              <p className="text-2xl font-black text-amber-300">{paiements}</p>
            </div>
          </div>

          <div className="mb-4 flex gap-1 overflow-x-auto border-b border-white/10 print:hidden">
            {onglets.map(o => (
              <button key={o.id} onClick={() => setOnglet(o.id)} className={cn("flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2.5 text-sm font-semibold", onglet === o.id ? "border-fiver-green text-fiver-green" : "border-transparent text-white/50 hover:text-white/80")}>
                <o.icone className="h-4 w-4" /> {o.label}
              </button>
            ))}
          </div>

          {onglet === "dossiers" && <ListeDossiers equipes={equipes} onOuvrir={setOuverte} chargement={chargement} />}
          {onglet === "licences" && <Licences equipes={equipes} reglages={reglages} admin={admin} onRecharger={charger} />}
          {onglet === "entree" && <ControleEntree equipes={equipes} onRecharger={charger} />}
          {onglet === "reglages" && admin && reglages && <ReglagesTournoi reglages={reglages} equipes={equipes} onRecharger={charger} />}
        </>
      )}

      {equipe && (
        <FicheEquipe key={equipe.id} equipe={equipe} equipes={equipes} reglages={reglages} admin={admin}
          onFermer={() => setOuverte(null)} onRecharger={charger} />
      )}
      {admin && onglet === "dossiers" && !erreur && <NotifAdmin />}
    </div>
  );
}

// ---------- Liste ----------

function ListeDossiers({ equipes, onOuvrir, chargement }: { equipes: Equipe[]; onOuvrir: (id: string) => void; chargement: boolean }) {
  const [filtre, setFiltre] = useState<Filtre>("tous");
  const [q, setQ] = useState("");
  const doublons = useMemo(() => doublonsEntreEquipes(equipes), [equipes]);

  const filtres: { id: Filtre; label: string; test: (e: Equipe) => boolean }[] = [
    { id: "tous", label: "Tous", test: () => true },
    { id: "a_traiter", label: "À vérifier", test: e => e.statut === "recu" },
    { id: "paiement", label: "Paiement à vérifier", test: e => e.paiement_statut === "a_verifier" && e.statut !== "refuse" },
    { id: "a_corriger", label: "À corriger", test: e => e.statut === "a_corriger" },
    { id: "confirme", label: "Confirmées", test: e => e.statut === "confirme" },
    { id: "attente", label: "Attente", test: e => e.statut === "attente" },
    { id: "refuse", label: "Refusés", test: e => e.statut === "refuse" },
  ];
  const f = filtres.find(x => x.id === filtre)!;
  const qn = q.trim().toLowerCase();
  const liste = equipes.filter(f.test).filter(e => !qn || e.nom.toLowerCase().includes(qn) || e.ref.toLowerCase().includes(qn) || e.telephone.includes(qn.replace(/\D/g, "") || "§")
    || e.tournoi_members.some(m => `${m.prenom} ${m.nom}`.toLowerCase().includes(qn)));

  return (
    <div>
      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/30" />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Équipe, référence, téléphone, joueur…" className="w-full rounded-lg border border-white/10 bg-white/5 py-2 pl-9 pr-3 text-sm text-white placeholder:text-white/30 focus:border-fiver-green focus:outline-none" />
        </div>
      </div>
      <div className="mb-3 flex gap-1.5 overflow-x-auto pb-1">
        {filtres.map(x => {
          const n = equipes.filter(x.test).length;
          return (
            <button key={x.id} onClick={() => setFiltre(x.id)} className={cn("shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold", filtre === x.id ? "bg-fiver-green text-fiver-black" : "bg-white/5 text-white/60 hover:bg-white/10")}>
              {x.label} <span className="opacity-60">{n}</span>
            </button>
          );
        })}
      </div>
      {liste.length === 0 ? (
        <p className="py-12 text-center text-sm text-white/40">{chargement ? "Chargement…" : "Aucun dossier."}</p>
      ) : (
        <div className="grid gap-2 md:grid-cols-2" data-testid="liste-dossiers">
          {liste.map(e => {
            const joueurs = e.tournoi_members.filter(m => m.role === "joueur");
            const verifies = e.tournoi_members.filter(m => m.verifie).length;
            const alerte = joueurs.some(m => doublons.has(cleEnfant(m.nom, m.prenom, m.date_naissance)));
            return (
              <button key={e.id} onClick={() => onOuvrir(e.id)} data-testid={`dossier-${e.ref}`} className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-left transition hover:border-white/25">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-white">{e.nom}</p>
                    <p className="text-xs text-white/40">{e.ref} · {new Date(e.created_at).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })} · {joueurs.length} joueurs</p>
                  </div>
                  <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold", COULEURS_STATUT[e.statut])}>{LIBELLES_STATUT[e.statut]}</span>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className={cn("rounded-full px-2 py-0.5 font-semibold", COULEURS_PAIEMENT[e.paiement_statut])}>{LIBELLES_PAIEMENT[e.paiement_statut]}</span>
                  <span className={cn("rounded-full px-2 py-0.5", verifies === e.tournoi_members.length ? "bg-fiver-green/10 text-fiver-green" : "bg-white/5 text-white/50")}>{verifies}/{e.tournoi_members.length} vérifiés</span>
                  {alerte && <span className="flex items-center gap-1 rounded-full bg-orange-500/15 px-2 py-0.5 font-semibold text-orange-300"><AlertTriangle className="h-3 w-3" /> Enfant dans 2 équipes</span>}
                  {e.langue === "ar" && <span className="rounded-full bg-white/5 px-2 py-0.5 text-white/50">عربي</span>}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ---------- Fiche équipe ----------

const CHAMPS_MEMBRE: { id: ChampCorrection; label: string; joueur?: boolean }[] = [
  { id: "photo", label: "Portrait / photo" }, { id: "cni_recto", label: "Carte recto", joueur: true }, { id: "cni_verso", label: "Carte verso", joueur: true },
  { id: "nom", label: "Nom" }, { id: "prenom", label: "Prénom" }, { id: "date_naissance", label: "Date de naissance", joueur: true },
];
const CHAMPS_EQUIPE: { id: ChampCorrection; label: string }[] = [
  { id: "logo", label: "Logo" }, { id: "nom_equipe", label: "Nom de l'équipe" }, { id: "paiement", label: "Nouvelle capture de paiement" },
  { id: "ajouter_joueur", label: "Ajouter un joueur" }, { id: "autre", label: "Autre remarque" },
];
const MESSAGES_TYPES = ["Photo floue", "Photo illisible", "Ne correspond pas à la carte d'identité", "Mauvaise pièce envoyée", "Photo coupée"];

interface CorrectionBrouillon { membre_id: string | null; champ: ChampCorrection; message: string }

// Messages WhatsApp au coach, dans la langue qu'il a choisie à l'inscription
type TypeMessage = "corrections" | "confirme" | "refuse" | "paiement" | "attente" | "contact";
function messageCoach(e: Equipe, type: TypeMessage, x: { lien: string; date?: string; texte?: string; motif?: string }): string {
  const ar = e.langue === "ar";
  const eq = `${e.nom} (${e.ref})`;
  if (ar) {
    switch (type) {
      case "corrections": return `السلام عليكم، معكم أكاديمية فيفور (دوري تحت 13 سنة). بخصوص فريق ${eq}، يرجى تصحيح ما يلي:\n${x.texte}\n\nصحّحوا مباشرة هنا: ${x.lien}`;
      case "confirme": return `السلام عليكم، معكم أكاديمية فيفور. خبر سار: تم تأكيد مشاركة فريق ${eq} في الدوري الكبير لأقل من 13 سنة يوم ${x.date} في فيفور أرينا. ملفكم: ${x.lien}`;
      case "refuse": return `السلام عليكم، معكم أكاديمية فيفور. تم رفض ملف فريق ${eq} في دوري أقل من 13 سنة. السبب: ${x.motif}`;
      case "paiement": return `السلام عليكم، معكم أكاديمية فيفور. بخصوص فريق ${eq}، لم يتم تأكيد الدفع: ${x.motif}. يرجى إرسال لقطة شاشة جديدة هنا: ${x.lien}`;
      case "attente": return `السلام عليكم، معكم أكاديمية فيفور. فريق ${eq} في قائمة الانتظار لدوري أقل من 13 سنة: سنتصل بكم إذا تحرّر مكان. ملفكم: ${x.lien}`;
      default: return `السلام عليكم، معكم أكاديمية فيفور (دوري أقل من 13 سنة)، بخصوص فريق ${eq}. `;
    }
  }
  switch (type) {
    case "corrections": return `Bonjour, ici la Fiveur Academy (Tournoi U13). Pour l'équipe ${eq}, merci de corriger :\n${x.texte}\n\nCorrigez directement ici : ${x.lien}`;
    case "confirme": return `Bonjour, ici la Fiveur Academy. Bonne nouvelle : l'équipe ${eq} est CONFIRMÉE pour le Grand Tournoi U13 du ${x.date} à la Fiveur Arena. Votre dossier : ${x.lien}`;
    case "refuse": return `Bonjour, ici la Fiveur Academy. Le dossier de l'équipe ${eq} pour le Tournoi U13 a été refusé. Motif : ${x.motif}`;
    case "paiement": return `Bonjour, ici la Fiveur Academy. Pour l'équipe ${eq}, le paiement n'est pas validé : ${x.motif}. Merci de renvoyer une capture ici : ${x.lien}`;
    case "attente": return `Bonjour, ici la Fiveur Academy. L'équipe ${eq} est sur liste d'attente pour le Tournoi U13 : nous vous appelons si une place se libère. Votre dossier : ${x.lien}`;
    default: return `Bonjour, ici la Fiveur Academy (Tournoi U13), au sujet de l'équipe ${eq}. `;
  }
}

function FicheEquipe({ equipe: e, equipes, reglages, admin, onFermer, onRecharger }: {
  equipe: Equipe; equipes: Equipe[]; reglages: Reglages | null; admin: boolean; onFermer: () => void; onRecharger: () => Promise<void>;
}) {
  const [liens, setLiens] = useState<Record<string, string>>({});
  const [action, setAction] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; texte: string; wa?: string } | null>(null);
  const [panier, setPanier] = useState<CorrectionBrouillon[]>([]);
  const [ajout, setAjout] = useState<{ membre: Membre | null } | null>(null);
  const [zoom, setZoom] = useState<string | null>(null);
  const [edition, setEdition] = useState<Membre | null>(null);
  const [journal, setJournal] = useState(false);
  // Cases « vérifié » : affichage immédiat, la base suit
  const [verifs, setVerifs] = useState<Record<string, boolean>>({});
  const doublons = useMemo(() => doublonsEntreEquipes(equipes), [equipes]);
  const lienCoach = typeof window !== "undefined" ? `${window.location.origin}/tournoi-u13?t=${e.token}` : "";
  const responsable = e.tournoi_members.find(m => m.role === "responsable");
  const dateTournoi = reglages ? new Date(reglages.date_tournoi).toLocaleDateString(e.langue === "ar" ? "ar-MR-u-nu-latn" : "fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }) : "";
  const wa = (type: TypeMessage, x: { texte?: string; motif?: string } = {}) => lienWhatsApp(e.telephone, messageCoach(e, type, { lien: lienCoach, date: dateTournoi, ...x }));

  const pathsKey = [e.logo, e.paiement_capture, ...e.tournoi_members.flatMap(m => [m.photo, m.cni_recto, m.cni_verso])].join("|");
  useEffect(() => {
    let actif = true;
    liensPieces(pathsKey.split("|")).then(l => { if (actif) setLiens(l); });
    return () => { actif = false; };
  }, [pathsKey]);

  async function agir(act: string, data: Record<string, unknown> = {}, succes = "", wa?: string) {
    setAction(act); setMessage(null);
    const { error } = await supabase.rpc("tournoi_admin", { p_team: e.id, p_version: e.version, p_action: act, p_data: data });
    setAction("");
    if (error) {
      setMessage({ ok: false, texte: erreurAdmin(error.message) });
      if (error.message.startsWith("VERSION")) await onRecharger();
      return false;
    }
    await onRecharger();
    if (succes) setMessage({ ok: true, texte: succes, wa });
    return true;
  }

  async function verifier(m: Membre, v: boolean) {
    setVerifs(x => ({ ...x, [m.id]: v }));
    const { error } = await supabase.rpc("tournoi_admin_verifier", { p_membre: m.id, p_verifie: v });
    if (error) setMessage({ ok: false, texte: erreurAdmin(error.message) });
    await onRecharger();
    setVerifs(x => { const y = { ...x }; delete y[m.id]; return y; });
  }
  const estVerifie = (m: Membre) => verifs[m.id] ?? m.verifie;

  async function retirer(m: Membre) {
    if (!window.confirm(`Retirer ${m.prenom} ${m.nom} de l'équipe ?`)) return;
    const { error } = await supabase.rpc("tournoi_admin_retirer", { p_membre: m.id });
    if (error) setMessage({ ok: false, texte: erreurAdmin(error.message) });
    await onRecharger();
  }

  const joueurs = e.tournoi_members.filter(m => m.role === "joueur");
  const nonVerifies = e.tournoi_members.filter(m => !estVerifie(m)).length;
  const raisonsBlocage: string[] = [];
  if (e.paiement_statut !== "ok") raisonsBlocage.push("paiement à valider");
  if (nonVerifies) raisonsBlocage.push(`${nonVerifies} membre(s) à cocher « vérifié »`);
  if (reglages && (joueurs.length < reglages.joueurs_min || joueurs.length > reglages.joueurs_max)) raisonsBlocage.push("nombre de joueurs");
  if (e.statut === "a_corriger") raisonsBlocage.push("corrections en attente du coach");
  const confirmees = equipes.filter(x => x.statut === "confirme").length;
  if (reglages && confirmees >= reglages.places && e.statut !== "confirme") raisonsBlocage.push("toutes les places sont prises");

  const texteCorrections = (liste: CorrectionBrouillon[]) => liste.map(c => {
    const m = e.tournoi_members.find(x => x.id === c.membre_id);
    const qui = m ? (m.role === "joueur" ? `Joueur ${m.ordre} (${m.prenom} ${m.nom})` : `${m.role === "responsable" ? "Responsable" : "Adjoint"} (${m.prenom} ${m.nom})`) : "";
    const champ = [...CHAMPS_MEMBRE, ...CHAMPS_EQUIPE].find(x => x.id === c.champ)?.label || c.champ;
    return `- ${qui ? qui + " – " : ""}${champ} : ${c.message}`;
  }).join("\n");

  async function envoyerCorrections() {
    const texte = texteCorrections(panier);
    const ok = await agir("corrections", { corrections: panier }, "Corrections envoyées au coach.",
      wa("corrections", { texte }));
    if (ok) setPanier([]);
  }

  const pieceVue = (path: string | null, label: string, testId?: string) => {
    const url = path ? liens[path] : null;
    const pdf = path?.endsWith(".pdf"), heic = path?.endsWith(".heic");
    return (
      <div className="text-center" data-testid={testId}>
        {!path ? (
          <div className="flex h-24 w-full items-center justify-center rounded-lg border border-dashed border-red-400/40 text-[11px] text-red-300">manquant</div>
        ) : pdf || heic ? (
          <a href={url || "#"} target="_blank" rel="noreferrer" className="flex h-24 w-full flex-col items-center justify-center gap-1 rounded-lg bg-white/10 text-[11px] text-white/70">
            <FileText className="h-6 w-6" /> {pdf ? "PDF" : "HEIC"} — ouvrir
          </a>
        ) : url ? (
          <button onClick={() => setZoom(url)} className="block w-full">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={url} alt={label} className="h-24 w-full rounded-lg bg-black object-cover" />
          </button>
        ) : <div className="h-24 w-full animate-pulse rounded-lg bg-white/5" />}
        <p className="mt-1 text-[10px] uppercase tracking-wide text-white/40">{label}</p>
      </div>
    );
  };

  const blocMembre = (m: Membre) => {
    const d = m.role === "joueur" && reglages ? dateValide(m.date_naissance || "", reglages.annee_min, reglages.annee_max) : "ok";
    const autres = m.role === "joueur" ? (doublons.get(cleEnfant(m.nom, m.prenom, m.date_naissance)) || []).filter(x => x.teamId !== e.id) : [];
    return (
      <div className={cn("rounded-xl border p-3", estVerifie(m) ? "border-fiver-green/30 bg-fiver-green/[0.04]" : "border-white/10 bg-white/[0.03]")} data-testid={`membre-${m.role}-${m.ordre}`}>
        <div className="mb-2 flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wide text-white/40">{m.role === "joueur" ? `Joueur ${m.ordre}` : m.role === "responsable" ? "Responsable" : "Adjoint"}</p>
            <p className="font-semibold text-white">{m.prenom} {m.nom}</p>
            {m.role === "joueur" && (
              <p className={cn("text-xs", d === "ok" ? "text-white/55" : "text-red-300")}>
                Né(e) le {(m.date_naissance || "?").split("-").reverse().join("/")} {d !== "ok" && "— HORS CATÉGORIE"}
              </p>
            )}
            {m.role === "responsable" && <p className="text-xs text-white/55">{telLisible(m.telephone)}</p>}
          </div>
          <label className={cn("flex shrink-0 items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold", estVerifie(m) ? "bg-fiver-green/15 text-fiver-green" : "bg-white/5 text-white/60", !admin && "opacity-70")}>
            <input type="checkbox" checked={estVerifie(m)} disabled={!admin || e.statut === "confirme"} onChange={ev => verifier(m, ev.target.checked)} className="h-4 w-4 accent-[var(--fiver-green)]" data-testid="verifie" />
            Vérifié
          </label>
        </div>
        {autres.length > 0 && (
          <p className="mb-2 flex items-center gap-1.5 rounded-lg bg-orange-500/15 px-2 py-1.5 text-xs font-semibold text-orange-200" data-testid="alerte-doublon">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" /> Aussi inscrit dans : {autres.map(x => `${x.equipe} (${x.ref})`).join(", ")}
          </p>
        )}
        <div className={cn("grid gap-2", m.role === "joueur" ? "grid-cols-3" : "grid-cols-3")}>
          {pieceVue(m.photo, "Portrait")}
          {m.role === "joueur" && pieceVue(m.cni_recto, "Carte recto")}
          {m.role === "joueur" && pieceVue(m.cni_verso, "Carte verso")}
        </div>
        {admin && e.statut !== "confirme" && e.statut !== "refuse" && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            <button onClick={() => setAjout({ membre: m })} className="flex items-center gap-1 rounded-lg bg-amber-500/15 px-2.5 py-1.5 text-xs font-semibold text-amber-200" data-testid="demander-correction"><Wrench className="h-3.5 w-3.5" /> Correction</button>
            <button onClick={() => setEdition(m)} className="flex items-center gap-1 rounded-lg bg-white/5 px-2.5 py-1.5 text-xs text-white/70"><Pencil className="h-3.5 w-3.5" /> Modifier</button>
            {m.role !== "responsable" && <button onClick={() => retirer(m)} className="flex items-center gap-1 rounded-lg bg-white/5 px-2.5 py-1.5 text-xs text-red-300"><Trash2 className="h-3.5 w-3.5" /> Retirer</button>}
          </div>
        )}
        {admin && e.statut === "confirme" && (
          <div className="mt-2"><button onClick={() => setEdition(m)} className="flex items-center gap-1 rounded-lg bg-white/5 px-2.5 py-1.5 text-xs text-white/70"><Pencil className="h-3.5 w-3.5" /> Modifier la licence</button></div>
        )}
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/70 print:hidden" onClick={onFermer}>
      <div className="h-full w-full max-w-3xl overflow-y-auto bg-[#111] shadow-2xl" onClick={ev => ev.stopPropagation()} data-testid="fiche-equipe">
        <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-white/10 bg-[#111]/95 px-4 py-3 backdrop-blur">
          <div className="flex min-w-0 items-center gap-3">
            {e.logo && liens[e.logo] && !e.logo.endsWith(".heic") ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={liens[e.logo]} alt="" className="h-11 w-11 shrink-0 rounded-full bg-black object-cover" />
            ) : <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/10 font-bold text-white/60">{e.nom.charAt(0).toUpperCase()}</div>}
            <div className="min-w-0">
              <p className="truncate font-heading text-xl font-bold uppercase text-white">{e.nom}</p>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="text-white/40">{e.ref}</span>
                <span className={cn("rounded-full px-2 py-0.5 font-bold", COULEURS_STATUT[e.statut])} data-testid="fiche-statut">{LIBELLES_STATUT[e.statut]}</span>
                <span className={cn("rounded-full px-2 py-0.5 font-semibold", COULEURS_PAIEMENT[e.paiement_statut])} data-testid="fiche-paiement">{LIBELLES_PAIEMENT[e.paiement_statut]}</span>
              </div>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button onClick={() => { setMessage(null); onRecharger(); }} className="rounded-lg p-2 text-white/60 hover:bg-white/10" aria-label="Actualiser la fiche"><RefreshCw className="h-4 w-4" /></button>
            <button onClick={onFermer} className="rounded-lg p-2 text-white/60 hover:bg-white/10" aria-label="Fermer"><X className="h-5 w-5" /></button>
          </div>
        </div>

        <div className="space-y-4 p-4">
          {message && (
            <div className={cn("rounded-lg border px-3 py-2.5 text-sm", message.ok ? "border-fiver-green/30 bg-fiver-green/10 text-fiver-green" : "border-red-500/30 bg-red-500/10 text-red-200")} data-testid="message-admin">
              <p>{message.texte}</p>
              {message.wa && <a href={message.wa} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-[#25D366] px-3 py-1.5 text-xs font-bold text-white"><MessageCircle className="h-4 w-4" /> Prévenir le coach sur WhatsApp</a>}
            </div>
          )}

          {/* Actions principales */}
          {admin && (
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <div className="flex flex-wrap gap-2">
                {(e.statut === "recu" || e.statut === "attente") && (
                  <button disabled={!!action || raisonsBlocage.length > 0} data-testid="confirmer"
                    onClick={() => agir("confirmer", {}, `${e.nom} est confirmée !`, wa("confirme"))}
                    className="flex items-center gap-1.5 rounded-lg bg-fiver-green px-3 py-2 text-sm font-bold text-fiver-black disabled:bg-white/10 disabled:text-white/35">
                    {action === "confirmer" ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />} Confirmer l&apos;inscription
                  </button>
                )}
                {e.statut !== "refuse" && e.statut !== "attente" && e.statut !== "confirme" && (
                  <button disabled={!!action} onClick={() => agir("attente", {}, "Équipe mise en liste d'attente.", wa("attente"))} className="flex items-center gap-1.5 rounded-lg bg-violet-500/15 px-3 py-2 text-sm font-semibold text-violet-200"><Hourglass className="h-4 w-4" /> Liste d&apos;attente</button>
                )}
                {(e.statut === "confirme" || e.statut === "attente" || e.statut === "refuse" || e.statut === "a_corriger") && (
                  <button disabled={!!action} onClick={() => { if (window.confirm(e.statut === "confirme" ? "Annuler la confirmation et remettre le dossier en vérification ? (libère une place)" : "Remettre le dossier en vérification ?")) agir("remettre", {}, "Dossier remis en vérification."); }}
                    className="flex items-center gap-1.5 rounded-lg bg-white/5 px-3 py-2 text-sm text-white/70" data-testid="remettre"><RotateCcw className="h-4 w-4" /> {e.statut === "confirme" ? "Déconfirmer" : "Remettre en vérification"}</button>
                )}
                {e.statut !== "refuse" && (
                  <button disabled={!!action} data-testid="refuser" onClick={() => {
                    const motif = window.prompt("Motif du refus (visible par le coach) :");
                    if (motif && motif.trim()) agir("refuser", { motif: motif.trim() }, "Dossier refusé.", wa("refuse", { motif: motif.trim() }));
                  }} className="flex items-center gap-1.5 rounded-lg bg-red-500/10 px-3 py-2 text-sm font-semibold text-red-300"><XCircle className="h-4 w-4" /> Refuser</button>
                )}
              </div>
              {(e.statut === "recu" || e.statut === "attente") && raisonsBlocage.length > 0 && (
                <p className="mt-2 text-xs text-white/45" data-testid="raisons-blocage">Pour confirmer : {raisonsBlocage.join(" · ")}</p>
              )}
            </div>
          )}

          {e.statut === "refuse" && e.motif && <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-200">Motif du refus : {e.motif}</p>}
          {e.statut === "a_corriger" && e.corrections.length > 0 && (
            <div className="rounded-xl border border-amber-400/30 bg-amber-400/5 p-3 text-sm">
              <p className="mb-1 font-semibold text-amber-200">Corrections demandées (en attente du coach) :</p>
              <pre className="whitespace-pre-wrap font-sans text-xs text-white/70">{texteCorrections(e.corrections)}</pre>
            </div>
          )}

          {/* Panier de corrections */}
          {panier.length > 0 && (
            <div className="rounded-xl border border-amber-400/40 bg-amber-400/10 p-3" data-testid="panier">
              <p className="mb-2 text-sm font-semibold text-amber-100">Corrections à envoyer ({panier.length})</p>
              <ul className="mb-2 space-y-1 text-xs text-white/80">
                {panier.map((c, i) => (
                  <li key={i} className="flex items-start justify-between gap-2">
                    <span>{texteCorrections([c]).slice(2)}</span>
                    <button onClick={() => setPanier(panier.filter((_, k) => k !== i))} className="text-white/40 hover:text-red-300"><X className="h-3.5 w-3.5" /></button>
                  </li>
                ))}
              </ul>
              <button onClick={envoyerCorrections} disabled={!!action} data-testid="envoyer-corrections" className="flex items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-2 text-sm font-bold text-black">
                {action === "corrections" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Envoyer les corrections au coach
              </button>
            </div>
          )}

          {/* Paiement */}
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
            <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-white"><Wallet className="h-4 w-4 text-fiver-green" /> Paiement — {reglages?.frais ?? 500} MRU par {e.paiement_moyen || "?"}</p>
            <div className="flex flex-wrap items-start gap-3">
              <div className="w-40">{pieceVue(e.paiement_capture, "Capture", "capture-paiement")}</div>
              <div className="flex-1 space-y-2 text-sm">
                {e.paiement_motif && <p className="text-xs text-red-300">Motif : {e.paiement_motif}</p>}
                <p className="text-xs text-white/45">Vérifiez que l&apos;argent est bien arrivé sur {reglages?.numero_paiement} avant de valider.</p>
                {admin && e.statut !== "confirme" && e.statut !== "refuse" && (
                  <div className="flex flex-wrap gap-2">
                    {e.paiement_statut !== "ok" && e.paiement_capture && (
                      <button disabled={!!action} onClick={() => agir("paiement_ok", {}, "Paiement validé.")} data-testid="paiement-ok" className="flex items-center gap-1.5 rounded-lg bg-fiver-green/15 px-3 py-2 text-sm font-semibold text-fiver-green"><Check className="h-4 w-4" /> Paiement OK</button>
                    )}
                    {e.paiement_capture && (
                      <button disabled={!!action} data-testid="paiement-pas-ok" onClick={() => {
                        const motif = window.prompt("Pourquoi le paiement n'est pas OK ? (visible par le coach)", "Paiement non reçu");
                        if (motif !== null) agir("paiement_refuse", { motif }, "Paiement refusé : le coach doit renvoyer une capture.", wa("paiement", { motif: motif || (e.langue === "ar" ? "لم يصل المبلغ" : "paiement non reçu") }));
                      }} className="flex items-center gap-1.5 rounded-lg bg-red-500/10 px-3 py-2 text-sm font-semibold text-red-300"><X className="h-4 w-4" /> Pas OK</button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Contact */}
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-white/60">Coach : <b className="text-white">{responsable ? `${responsable.prenom} ${responsable.nom}` : "?"}</b> · {telLisible(e.telephone)}</span>
              <a href={`tel:+222${e.telephone}`} className="flex items-center gap-1 rounded-lg bg-white/5 px-2.5 py-1.5 text-xs text-white/80"><Phone className="h-3.5 w-3.5" /> Appeler</a>
              <a href={wa("contact")} target="_blank" rel="noreferrer" className="flex items-center gap-1 rounded-lg bg-[#25D366]/20 px-2.5 py-1.5 text-xs font-semibold text-[#25D366]"><MessageCircle className="h-3.5 w-3.5" /> WhatsApp</a>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-white/50">
              <span>Code de suivi du coach : <b className="font-mono text-white/80" data-testid="code-coach">{e.code}</b></span>
              <button onClick={() => navigator.clipboard?.writeText(lienCoach)} className="flex items-center gap-1 rounded bg-white/5 px-2 py-1"><Copy className="h-3 w-3" /> Lien du coach</button>
              {e.essais >= 10 && <span className="text-red-300">(10 mauvais codes : bloqué 30 min — envoyez-lui plutôt le lien)</span>}
              <span>· Langue : {e.langue === "ar" ? "arabe" : "français"}</span>
            </div>
          </div>

          {/* Membres */}
          <div className="grid gap-3 md:grid-cols-2">
            {e.tournoi_members.map(m => <div key={m.id}>{blocMembre(m)}</div>)}
          </div>
          {admin && e.statut !== "confirme" && e.statut !== "refuse" && (
            <button onClick={() => setAjout({ membre: null })} className="flex items-center gap-1.5 rounded-lg border border-dashed border-amber-400/40 px-3 py-2 text-sm text-amber-200" data-testid="correction-equipe">
              <Plus className="h-4 w-4" /> Autre correction (logo, nom d&apos;équipe, paiement, joueur à ajouter…)
            </button>
          )}

          <div className="rounded-xl border border-white/10">
            <button onClick={() => setJournal(!journal)} className="flex w-full items-center justify-between px-3 py-2 text-xs font-semibold uppercase tracking-wide text-white/45">
              Historique <ChevronDown className={cn("h-4 w-4 transition", journal && "rotate-180")} />
            </button>
            {journal && (
              <ul className="space-y-1 px-3 pb-3 text-xs text-white/55">
                {[...e.journal].reverse().map((j, i) => (
                  <li key={i}>{new Date(j.t).toLocaleString("fr-FR")} — <b>{j.action}</b> par {String(j.qui).split("@")[0]}{j.motif ? ` : ${String(j.motif)}` : ""}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      {zoom && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/95 p-2" onClick={ev => { ev.stopPropagation(); setZoom(null); }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={zoom} alt="" className="max-h-full max-w-full object-contain" />
          <button className="absolute right-3 top-3 rounded-full bg-white/10 p-2 text-white"><X className="h-5 w-5" /></button>
          <a href={zoom} target="_blank" rel="noreferrer" onClick={ev => ev.stopPropagation()} className="absolute bottom-3 right-3 flex items-center gap-1 rounded-lg bg-white/10 px-3 py-2 text-xs text-white"><Eye className="h-4 w-4" /> Ouvrir en grand</a>
        </div>
      )}
      {ajout && (
        <AjoutCorrection membre={ajout.membre} paiementOk={e.paiement_statut === "ok"} onAnnuler={() => setAjout(null)}
          onAjouter={c => { setPanier([...panier, c]); setAjout(null); }} />
      )}
      {edition && <EditionMembre membre={edition} onFermer={() => setEdition(null)} onFait={async () => { setEdition(null); await onRecharger(); setMessage({ ok: true, texte: "Membre modifié." }); }} />}
    </div>
  );
}

function AjoutCorrection({ membre, paiementOk, onAnnuler, onAjouter }: {
  membre: Membre | null; paiementOk: boolean; onAnnuler: () => void; onAjouter: (c: CorrectionBrouillon) => void;
}) {
  const champs = membre ? CHAMPS_MEMBRE.filter(c => !c.joueur || membre.role === "joueur") : CHAMPS_EQUIPE.filter(c => c.id !== "paiement" || !paiementOk);
  const [champ, setChamp] = useState<ChampCorrection>(champs[0].id);
  const [msg, setMsg] = useState("");
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/70 sm:items-center" onClick={ev => { ev.stopPropagation(); onAnnuler(); }}>
      <div className="w-full max-w-md space-y-3 rounded-t-2xl bg-[#1a1a1a] p-4 sm:rounded-2xl" onClick={ev => ev.stopPropagation()} data-testid="ajout-correction">
        <p className="font-semibold text-white">Demander une correction{membre ? ` — ${membre.role === "joueur" ? `Joueur ${membre.ordre}` : membre.role} (${membre.prenom} ${membre.nom})` : " — équipe"}</p>
        <div className="flex flex-wrap gap-1.5">
          {champs.map(c => (
            <button key={c.id} onClick={() => setChamp(c.id)} className={cn("rounded-full px-3 py-1.5 text-xs font-semibold", champ === c.id ? "bg-amber-400 text-black" : "bg-white/5 text-white/70")}>{c.label}</button>
          ))}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {MESSAGES_TYPES.map(m => <button key={m} onClick={() => setMsg(m)} className="rounded bg-white/5 px-2 py-1 text-[11px] text-white/60 hover:bg-white/10">{m}</button>)}
        </div>
        <textarea value={msg} onChange={ev => setMsg(ev.target.value)} rows={2} placeholder="Message pour le coach (ex. photo floue)" data-testid="message-correction"
          className="w-full resize-none rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white placeholder:text-white/30 focus:border-amber-400 focus:outline-none" />
        <div className="flex gap-2">
          <button onClick={onAnnuler} className="rounded-lg border border-white/15 px-4 py-2 text-sm text-white/70">Annuler</button>
          <button disabled={!msg.trim()} onClick={() => onAjouter({ membre_id: membre?.id ?? null, champ, message: msg.trim() })} data-testid="ajouter-correction"
            className="flex-1 rounded-lg bg-amber-400 py-2 text-sm font-bold text-black disabled:opacity-40">Ajouter à la liste</button>
        </div>
      </div>
    </div>
  );
}

function EditionMembre({ membre, onFermer, onFait }: { membre: Membre; onFermer: () => void; onFait: () => void }) {
  const [nom, setNom] = useState(membre.nom);
  const [prenom, setPrenom] = useState(membre.prenom);
  const [date, setDate] = useState(membre.date_naissance || "");
  const [photo, setPhoto] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState("");
  const brouillon = useMemo(() => nouvelId(), []);
  async function choisir(ev: React.ChangeEvent<HTMLInputElement>) {
    const f = ev.target.files?.[0]; ev.target.value = "";
    if (!f) return;
    setEnvoi(true); setErreur("");
    try { setPhoto((await envoyerPiece(f, brouillon, { doc: false, maxMo: 5 })).path); } catch { setErreur("Envoi de la photo impossible."); }
    setEnvoi(false);
  }
  async function enregistrer() {
    setEnvoi(true); setErreur("");
    const p: Record<string, string> = {};
    if (nom.trim() !== membre.nom) p.nom = nom;
    if (prenom.trim() !== membre.prenom) p.prenom = prenom;
    if (membre.role === "joueur" && date !== (membre.date_naissance || "")) p.date_naissance = date;
    if (photo) p.photo = photo;
    const { error } = await supabase.rpc("tournoi_admin_membre", { p_membre: membre.id, p });
    setEnvoi(false);
    if (error) { setErreur(erreurAdmin(error.message)); return; }
    onFait();
  }
  const inp = "w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white focus:border-fiver-green focus:outline-none";
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/70 sm:items-center" onClick={ev => { ev.stopPropagation(); onFermer(); }}>
      <div className="w-full max-w-md space-y-3 rounded-t-2xl bg-[#1a1a1a] p-4 sm:rounded-2xl" onClick={ev => ev.stopPropagation()}>
        <p className="font-semibold text-white">Modifier — {membre.prenom} {membre.nom}</p>
        <div className="grid grid-cols-2 gap-2">
          <label className="text-xs text-white/50">Nom<input value={nom} onChange={ev => setNom(ev.target.value)} className={inp} /></label>
          <label className="text-xs text-white/50">Prénom<input value={prenom} onChange={ev => setPrenom(ev.target.value)} className={inp} /></label>
        </div>
        {membre.role === "joueur" && <label className="block text-xs text-white/50">Date de naissance<input type="date" value={date} onChange={ev => setDate(ev.target.value)} className={inp} /></label>}
        <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-white/15 px-3 py-2 text-sm text-white/70">
          <input type="file" accept="image/*" className="hidden" onChange={choisir} />
          {envoi ? <Loader2 className="h-4 w-4 animate-spin" /> : photo ? <Check className="h-4 w-4 text-fiver-green" /> : <Pencil className="h-4 w-4" />}
          {photo ? "Nouveau portrait prêt" : "Remplacer le portrait (licence)"}
        </label>
        {erreur && <p className="text-sm text-red-300">{erreur}</p>}
        <div className="flex gap-2">
          <button onClick={onFermer} className="rounded-lg border border-white/15 px-4 py-2 text-sm text-white/70">Annuler</button>
          <button onClick={enregistrer} disabled={envoi} className="flex-1 rounded-lg bg-fiver-green py-2 text-sm font-bold text-fiver-black disabled:opacity-50">Enregistrer</button>
        </div>
      </div>
    </div>
  );
}

// ---------- Notifications sur le téléphone de l'admin ----------

function NotifAdmin() {
  const [etat, setEtat] = useState<string>("");
  const [occupe, setOccupe] = useState(false);
  useEffect(() => { etatPushStaff().then(setEtat).catch(() => setEtat("indisponible")); }, []);
  if (!etat || etat === "indisponible") return null;
  return (
    <div className="mt-6 flex flex-wrap items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-sm text-white/70">
      {etat === "actif" ? <Bell className="h-4 w-4 text-fiver-green" /> : <BellOff className="h-4 w-4 text-white/40" />}
      <span className="flex-1">
        {etat === "actif" ? "Notifications activées sur ce téléphone : vous êtes prévenu à chaque nouveau dossier."
          : etat === "iphone_a_installer" ? "Sur iPhone : ajoutez le site à l'écran d'accueil (Partager → Sur l'écran d'accueil), ouvrez-le depuis l'icône puis activez les notifications."
          : etat === "refuse" ? "Notifications bloquées dans les réglages du navigateur."
          : "Être prévenu sur ce téléphone à chaque nouveau dossier ?"}
      </span>
      {(etat === "a_activer" || etat === "actif") && (
        <button disabled={occupe} onClick={async () => {
          setOccupe(true);
          try { setEtat(etat === "actif" ? await desactiverPushStaff() : await activerPushStaff()); } catch { setEtat("a_activer"); window.alert("Activation impossible."); }
          setOccupe(false);
        }} className={cn("rounded-lg px-3 py-1.5 text-xs font-bold", etat === "actif" ? "bg-white/10 text-white/70" : "bg-fiver-green text-fiver-black")}>
          {occupe ? <Loader2 className="h-4 w-4 animate-spin" /> : etat === "actif" ? "Désactiver" : "Activer"}
        </button>
      )}
    </div>
  );
}

