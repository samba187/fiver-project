"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, ImageIcon, Loader2, X, FileText, Check, AlertCircle, RefreshCw, SwitchCamera, Crop } from "lucide-react";
import { cn } from "@/lib/utils";
import { envoyerPiece, ErreurPiece, dateValide, nouvelId, type Piece, type Textes } from "@/lib/tournoi";
import { Recadreur, RATIO_PORTRAIT } from "./recadrage";

// Champs du formulaire du tournoi (page coach) : photo envoyée tout de suite, texte, date en 3 listes.

export function Etiquette({ children, obligatoire, facultatif }: { children: React.ReactNode; obligatoire?: boolean; facultatif?: string }) {
  return (
    <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-white/50">
      {children}{obligatoire && <span className="text-red-400"> *</span>}
      {facultatif && <span className="normal-case font-normal text-white/30"> ({facultatif})</span>}
    </p>
  );
}

export function ChampTexte({ label, valeur, onChange, obligatoire, type = "text", placeholder, aide, testId, ltr, maxLength = 60 }: {
  label: string; valeur: string; onChange: (v: string) => void; obligatoire?: boolean; type?: string;
  placeholder?: string; aide?: string; testId?: string; ltr?: boolean; maxLength?: number;
}) {
  return (
    <label className="block">
      <Etiquette obligatoire={obligatoire}>{label}</Etiquette>
      <input
        type={type} value={valeur} onChange={e => onChange(e.target.value)} placeholder={placeholder} maxLength={maxLength}
        data-testid={testId} dir={ltr ? "ltr" : undefined} inputMode={type === "tel" ? "tel" : undefined}
        className={cn("w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2.5 text-base text-white placeholder:text-white/25 focus:border-fiver-green focus:outline-none", ltr && "text-left")}
      />
      {aide && <span className="mt-1 block text-[11px] text-white/35">{aide}</span>}
    </label>
  );
}

/** Date de naissance en 3 listes (jour / mois / année limitée aux années du tournoi) : plus simple au téléphone. */
export function ChampDate({ label, valeur, onChange, anneeMin, anneeMax, t, testId }: {
  label: string; valeur: string; onChange: (v: string) => void; anneeMin: number; anneeMax: number; t: Textes; testId?: string;
}) {
  const [a, m, j] = (valeur || "--").split("-");
  const maj = (na: string, nm: string, nj: string) => onChange(na || nm || nj ? `${na}-${nm}-${nj}` : "");
  const annees: number[] = [];
  for (let y = anneeMax; y >= anneeMin; y--) annees.push(y);
  const sel = "w-full rounded-lg border border-white/10 bg-white/5 px-2 py-2.5 text-base text-white focus:border-fiver-green focus:outline-none [&>option]:bg-neutral-900";
  return (
    <div>
      <Etiquette obligatoire>{label}</Etiquette>
      <div className="grid grid-cols-[1fr_1.6fr_1.2fr] gap-2" data-testid={testId}>
        <select aria-label={t.jour} value={j || ""} onChange={e => maj(a, m, e.target.value)} className={sel}>
          <option value="">{t.jour}</option>
          {Array.from({ length: 31 }, (_, i) => String(i + 1).padStart(2, "0")).map(d => <option key={d} value={d}>{+d}</option>)}
        </select>
        <select aria-label={t.mois} value={m || ""} onChange={e => maj(a, e.target.value, j)} className={sel}>
          <option value="">{t.mois}</option>
          {t.moisNoms.map((nom, i) => <option key={i} value={String(i + 1).padStart(2, "0")}>{nom}</option>)}
        </select>
        <select aria-label={t.annee} value={a || ""} onChange={e => maj(e.target.value, m, j)} className={sel}>
          <option value="">{t.annee}</option>
          {annees.map(y => <option key={y} value={String(y)}>{y}</option>)}
        </select>
      </div>
    </div>
  );
}

// Photo d'origine (avant recadrage) de chaque photo envoyée pendant la visite : « Recadrer » repart de la photo entière.
const originaux = new Map<string, Blob>();
const estPdf = (f: Blob & { name?: string }) => f.type === "application/pdf" || /\.pdf$/i.test(f.name || "");

/**
 * Photo : appareil photo ou galerie. Envoyée dans le stockage privé dès qu'elle est choisie.
 * recadrage = proportions du cadre (portrait des licences par défaut) : la photo passe par l'écran de recadrage avant l'envoi.
 * chargerOriginal : pour recadrer une photo déjà en ligne (espace staff, qui peut la relire).
 */
export function ChampPhoto({ label, piece, onChange, doc = false, brouillonId, maxMo, t, obligatoire = true, facultatif, testId, compact, recadrage, chargerOriginal, sansSupprimer }: {
  label: string; piece: Piece | null; onChange: (p: Piece | null) => void; doc?: boolean; brouillonId: string;
  maxMo: number; t: Textes; obligatoire?: boolean; facultatif?: boolean; testId?: string; compact?: boolean;
  recadrage?: number; chargerOriginal?: (path: string) => Promise<Blob | null>; sansSupprimer?: boolean;
}) {
  const camera = useRef<HTMLInputElement>(null);
  const galerie = useRef<HTMLInputElement>(null);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState("");
  const [cameraOuverte, setCameraOuverte] = useState(false);
  const [aRecadrer, setARecadrer] = useState<Blob | null>(null);
  const [chargement, setChargement] = useState(false);

  async function choisir(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (f) recevoir(f);
  }

  // Nouvelle photo : d'abord le recadrage si demandé (pas pour un PDF)
  function recevoir(f: File) {
    setErreur("");
    if (recadrage && !estPdf(f)) setARecadrer(f);
    else envoyer(f);
  }

  const peutRecadrer = !!recadrage && !!piece && !piece.pdf && (originaux.has(piece.path) || !!chargerOriginal);
  async function recadrerActuelle() {
    if (!piece) return;
    const o = originaux.get(piece.path);
    if (o) { setARecadrer(o); return; }
    if (!chargerOriginal) return;
    setChargement(true); setErreur("");
    try {
      const b = await chargerOriginal(piece.path);
      if (b) setARecadrer(b); else setErreur(t.erreurs.ENVOI);
    } catch { setErreur(t.erreurs.ENVOI); }
    setChargement(false);
  }

  // Appareil photo DANS la page quand le téléphone le permet : avec l'appli photo du téléphone,
  // Android ferme parfois la page faute de mémoire et le coach revenait à l'accueil.
  function prendrePhoto() {
    if (typeof navigator.mediaDevices?.getUserMedia === "function" && window.isSecureContext) setCameraOuverte(true);
    else camera.current?.click();
  }

  async function envoyer(f: File, original?: Blob) {
    setErreur(""); setEnvoi(true);
    try {
      const p = await envoyerPiece(f, brouillonId, { doc, maxMo });
      if (original) originaux.set(p.path, original);
      onChange(p);
    } catch (err) {
      const code = err instanceof ErreurPiece ? err.message : "ENVOI";
      setErreur(code === "TROP_LOURD" ? `${t.erreurs.TROP_LOURD} (max ${maxMo} Mo)` : (t.erreurs[code] || t.erreurs.ENVOI));
    } finally {
      setEnvoi(false);
    }
  }

  return (
    <div data-testid={testId}>
      <Etiquette obligatoire={obligatoire && !facultatif} facultatif={facultatif ? t.facultatif : undefined}>{label}</Etiquette>
      <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" onChange={choisir} data-role="camera" />
      <input ref={galerie} type="file" accept={doc ? "image/*,application/pdf" : "image/*"} className="hidden" onChange={choisir} data-role="galerie" />
      {envoi ? (
        <div className="flex items-center justify-center gap-2 rounded-lg border border-white/10 bg-white/5 py-3 text-sm text-white/60" data-testid="envoi-photo">
          <Loader2 className="h-4 w-4 animate-spin" /> {t.envoiEnCours}
        </div>
      ) : piece ? (
        <div className="rounded-lg border border-fiver-green/30 bg-fiver-green/5 p-2">
          <div className="flex items-center gap-3">
            {piece.apercu ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={piece.apercu} alt="" className={cn("shrink-0 rounded-md object-cover bg-black", compact ? "h-12 w-12" : "h-16 w-16", recadrage && recadrage < 1 && (compact ? "w-[2.36rem]" : "w-[3.14rem]"))} />
            ) : (
              <div className={cn("flex shrink-0 items-center justify-center rounded-md bg-white/10", compact ? "h-12 w-12" : "h-16 w-16")}><FileText className="h-6 w-6 text-white/60" /></div>
            )}
            <p className="flex min-w-0 flex-1 items-center gap-1 text-sm text-fiver-green"><Check className="h-4 w-4 shrink-0" /> {piece.pdf ? t.pdf : t.photoRecue}</p>
            {!sansSupprimer && <button type="button" aria-label={t.supprimer} onClick={() => onChange(null)} className="rounded-full p-1.5 text-white/50 hover:bg-white/10"><X className="h-4 w-4" /></button>}
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {peutRecadrer && (
              <button type="button" onClick={recadrerActuelle} disabled={chargement} className="flex items-center gap-1 rounded-lg bg-fiver-green/15 px-2.5 py-1.5 text-xs font-semibold text-fiver-green" data-testid="recadrer">
                {chargement ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Crop className="h-3.5 w-3.5" />} {t.recadrer}
              </button>
            )}
            <button type="button" onClick={prendrePhoto} className="flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-white/80" data-testid="reprendre-photo"><Camera className="h-3.5 w-3.5" /> {t.prendrePhoto}</button>
            <button type="button" onClick={() => galerie.current?.click()} className="flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-white/80"><ImageIcon className="h-3.5 w-3.5" /> {t.galerie}</button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={prendrePhoto} data-testid="prendre-photo" className="flex items-center justify-center gap-2 rounded-lg border-2 border-dashed border-white/15 py-3 text-sm font-semibold text-white/70 active:bg-white/5">
            <Camera className="h-5 w-5" /> {t.prendrePhoto}
          </button>
          <button type="button" onClick={() => galerie.current?.click()} className="flex items-center justify-center gap-2 rounded-lg border-2 border-dashed border-white/15 py-3 text-sm font-semibold text-white/70 active:bg-white/5">
            <ImageIcon className="h-5 w-5" /> {t.galerie}
          </button>
        </div>
      )}
      {erreur && <p className="mt-1.5 flex items-center gap-1 text-xs text-red-300"><AlertCircle className="h-3.5 w-3.5" /> {erreur}</p>}
      {cameraOuverte && (
        <CameraPage
          t={t} doc={doc}
          onFermer={() => setCameraOuverte(false)}
          onPhoto={f => { setCameraOuverte(false); recevoir(f); }}
          onSecours={() => { setCameraOuverte(false); camera.current?.click(); }}
        />
      )}
      {aRecadrer && (
        <Recadreur
          fichier={aRecadrer} ratio={recadrage} t={t}
          onAnnuler={() => setARecadrer(null)}
          onIllisible={() => { const o = aRecadrer; setARecadrer(null); if (o instanceof File) envoyer(o); else setErreur(t.erreurs.FORMAT_PHOTO || t.erreurs.ENVOI); }}
          onValider={f => { const o = aRecadrer; setARecadrer(null); envoyer(f, o); }}
        />
      )}
    </div>
  );
}

/** Appareil photo plein écran dans la page (getUserMedia). En cas de refus : bouton vers l'appareil photo du téléphone. */
function CameraPage({ t, doc, onFermer, onPhoto, onSecours }: {
  t: Textes; doc: boolean; onFermer: () => void; onPhoto: (f: File) => void; onSecours: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const flux = useRef<MediaStream | null>(null);
  const [face, setFace] = useState<"environment" | "user">("environment");
  const [etat, setEtat] = useState<"ouverture" | "pret" | "erreur">("ouverture");
  const [cliche, setCliche] = useState<{ url: string; fichier: File } | null>(null);

  const arreter = () => { flux.current?.getTracks().forEach(tr => tr.stop()); flux.current = null; };

  useEffect(() => {
    let annule = false;
    setEtat("ouverture");
    arreter();
    navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: face }, width: { ideal: 1920 }, height: { ideal: 1440 } },
    }).then(async s => {
      if (annule) { s.getTracks().forEach(tr => tr.stop()); return; }
      flux.current = s;
      if (video.current) {
        video.current.srcObject = s;
        try { await video.current.play(); } catch { /* lecture auto bloquée : l'image s'affiche quand même */ }
      }
      setEtat("pret");
    }).catch(() => { if (!annule) setEtat("erreur"); });
    return () => { annule = true; arreter(); };
  }, [face]);


  // Pas de défilement derrière
  useEffect(() => {
    const avant = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = avant; };
  }, []);

  function declencher() {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const c = document.createElement("canvas");
    c.width = v.videoWidth; c.height = v.videoHeight;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(v, 0, 0, c.width, c.height);
    c.toBlob(b => {
      if (!b) return;
      const fichier = new File([b], `photo-${Date.now()}.jpg`, { type: "image/jpeg" });
      setCliche({ url: URL.createObjectURL(b), fichier });
    }, "image/jpeg", 0.92);
  }

  function recommencer() {
    if (cliche) URL.revokeObjectURL(cliche.url);
    setCliche(null);
  }

  return (
    <div className="fixed inset-0 z-[100] flex flex-col bg-black" role="dialog" aria-modal="true" data-testid="camera-page">
      <div className="flex items-center justify-between p-3">
        <button type="button" onClick={() => { arreter(); onFermer(); }} className="rounded-full bg-white/10 p-2 text-white" aria-label={t.cameraAnnuler}><X className="h-5 w-5" /></button>
        {doc && <p className="px-2 text-center text-xs text-white/70">{t.cameraAideCarte}</p>}
        {!cliche && etat === "pret"
          ? <button type="button" onClick={() => setFace(f => (f === "environment" ? "user" : "environment"))} className="rounded-full bg-white/10 p-2 text-white" aria-label={t.cameraRetourner}><SwitchCamera className="h-5 w-5" /></button>
          : <span className="w-9" />}
      </div>
      <div className="relative flex min-h-0 flex-1 items-center justify-center">
        {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
        <video ref={video} playsInline muted autoPlay className={cn("max-h-full max-w-full", cliche ? "hidden" : etat !== "pret" && "invisible absolute")} />
        {cliche && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={cliche.url} alt="" className="max-h-full max-w-full object-contain" data-testid="camera-cliche" />
        )}
        {etat === "ouverture" && !cliche && <p className="flex items-center gap-2 text-sm text-white/70"><Loader2 className="h-5 w-5 animate-spin" /> {t.cameraOuverture}</p>}
        {etat === "erreur" && (
          <div className="max-w-xs space-y-4 px-4 text-center">
            <p className="text-sm text-white/80">{t.cameraImpossible}</p>
            <button type="button" onClick={onSecours} className="w-full rounded-xl bg-fiver-green py-3 text-sm font-bold text-fiver-black" data-testid="camera-secours">{t.cameraTelephone}</button>
          </div>
        )}
      </div>
      <div className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        {cliche ? (
          <div className="grid grid-cols-2 gap-3">
            <button type="button" onClick={recommencer} className="flex items-center justify-center gap-2 rounded-xl border border-white/20 py-3.5 text-sm font-semibold text-white"><RefreshCw className="h-4 w-4" /> {t.cameraRecommencer}</button>
            <button type="button" onClick={() => { arreter(); onPhoto(cliche.fichier); }} className="flex items-center justify-center gap-2 rounded-xl bg-fiver-green py-3.5 text-sm font-bold text-fiver-black" data-testid="camera-utiliser"><Check className="h-4 w-4" /> {t.cameraUtiliser}</button>
          </div>
        ) : etat === "pret" ? (
          <div className="flex justify-center">
            <button type="button" onClick={declencher} aria-label={t.cameraPrendre} data-testid="camera-declencher" className="h-[72px] w-[72px] rounded-full border-4 border-white bg-white/20 active:bg-white/60" />
          </div>
        ) : null}
      </div>
    </div>
  );
}

// ---------- Joueur ----------

export interface JoueurSaisie {
  id: string; nom: string; prenom: string; date: string;
  photo: Piece | null; recto: Piece | null; verso: Piece | null;
}

export const joueurVide = (): JoueurSaisie => ({ id: nouvelId(), nom: "", prenom: "", date: "", photo: null, recto: null, verso: null });

/** Ce qui manque pour valider un joueur (vide = complet). */
export function manquesJoueur(j: JoueurSaisie, t: Textes, anneeMin: number, anneeMax: number): string | null {
  const manque: string[] = [];
  if (!j.nom.trim()) manque.push(t.nom);
  if (!j.prenom.trim()) manque.push(t.prenom);
  if (!j.date) manque.push(t.dateNaissance);
  if (!j.photo) manque.push(t.portrait);
  if (!j.recto) manque.push(t.recto);
  if (manque.length) return t.remplirChamp(manque.join(", "));
  const d = dateValide(j.date, anneeMin, anneeMax);
  if (d === "date") return t.dateInvalide;
  if (d === "annee") return t.horsCategorie(anneeMin, anneeMax);
  return null;
}

export function FormJoueur({ joueur, onChange, titre, t, brouillonId, maxMo, anneeMin, anneeMax }: {
  joueur: JoueurSaisie; onChange: (j: JoueurSaisie) => void; titre: string; t: Textes;
  brouillonId: string; maxMo: number; anneeMin: number; anneeMax: number;
}) {
  const maj = (p: Partial<JoueurSaisie>) => onChange({ ...joueur, ...p });
  return (
    <div className="space-y-3" data-testid="form-joueur">
      <p className="font-heading text-lg font-bold uppercase text-white">{titre}</p>
      <div className="grid grid-cols-2 gap-2">
        <ChampTexte label={t.nom} valeur={joueur.nom} onChange={v => maj({ nom: v })} obligatoire testId="joueur-nom" />
        <ChampTexte label={t.prenom} valeur={joueur.prenom} onChange={v => maj({ prenom: v })} obligatoire testId="joueur-prenom" />
      </div>
      <ChampDate label={t.dateNaissance} valeur={joueur.date} onChange={v => maj({ date: v })} anneeMin={anneeMin} anneeMax={anneeMax} t={t} testId="joueur-date" />
      <ChampPhoto label={t.portrait} piece={joueur.photo} onChange={p => maj({ photo: p })} brouillonId={brouillonId} maxMo={maxMo} t={t} testId="joueur-photo" recadrage={RATIO_PORTRAIT} />
      <ChampPhoto label={t.recto} piece={joueur.recto} onChange={p => maj({ recto: p })} doc brouillonId={brouillonId} maxMo={maxMo} t={t} testId="joueur-recto" />
    </div>
  );
}

export function joueurPourServeur(j: JoueurSaisie) {
  return {
    nom: j.nom.trim(), prenom: j.prenom.trim(), date_naissance: j.date,
    photo: j.photo?.path ?? null, cni_recto: j.recto?.path ?? null, cni_verso: j.verso?.path ?? null,
  };
}
