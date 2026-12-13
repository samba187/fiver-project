"use client";

import { useRef, useState } from "react";
import { Camera, ImageIcon, Loader2, X, FileText, Check, AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { envoyerPiece, ErreurPiece, dateValide, nouvelId, type Piece, type Textes } from "@/lib/tournoi";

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

/** Photo : appareil photo ou galerie. Envoyée dans le stockage privé dès qu'elle est choisie. */
export function ChampPhoto({ label, piece, onChange, doc = false, brouillonId, maxMo, t, obligatoire = true, facultatif, testId, compact }: {
  label: string; piece: Piece | null; onChange: (p: Piece | null) => void; doc?: boolean; brouillonId: string;
  maxMo: number; t: Textes; obligatoire?: boolean; facultatif?: boolean; testId?: string; compact?: boolean;
}) {
  const camera = useRef<HTMLInputElement>(null);
  const galerie = useRef<HTMLInputElement>(null);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState("");

  async function choisir(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    setErreur(""); setEnvoi(true);
    try {
      onChange(await envoyerPiece(f, brouillonId, { doc, maxMo }));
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
        <div className="flex items-center gap-3 rounded-lg border border-fiver-green/30 bg-fiver-green/5 p-2">
          {piece.apercu ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={piece.apercu} alt="" className={cn("shrink-0 rounded-md object-cover bg-black", compact ? "h-12 w-12" : "h-16 w-16")} />
          ) : (
            <div className={cn("flex shrink-0 items-center justify-center rounded-md bg-white/10", compact ? "h-12 w-12" : "h-16 w-16")}><FileText className="h-6 w-6 text-white/60" /></div>
          )}
          <p className="flex flex-1 items-center gap-1 text-sm text-fiver-green"><Check className="h-4 w-4" /> {piece.pdf ? t.pdf : t.photoRecue}</p>
          <button type="button" onClick={() => galerie.current?.click()} className="rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-white/80">{t.changer}</button>
          <button type="button" aria-label={t.supprimer} onClick={() => onChange(null)} className="rounded-full p-1.5 text-white/50 hover:bg-white/10"><X className="h-4 w-4" /></button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={() => camera.current?.click()} className="flex items-center justify-center gap-2 rounded-lg border-2 border-dashed border-white/15 py-3 text-sm font-semibold text-white/70 active:bg-white/5">
            <Camera className="h-5 w-5" /> {t.prendrePhoto}
          </button>
          <button type="button" onClick={() => galerie.current?.click()} className="flex items-center justify-center gap-2 rounded-lg border-2 border-dashed border-white/15 py-3 text-sm font-semibold text-white/70 active:bg-white/5">
            <ImageIcon className="h-5 w-5" /> {t.galerie}
          </button>
        </div>
      )}
      {erreur && <p className="mt-1.5 flex items-center gap-1 text-xs text-red-300"><AlertCircle className="h-3.5 w-3.5" /> {erreur}</p>}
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
  if (!j.verso) manque.push(t.verso);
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
      <ChampPhoto label={t.portrait} piece={joueur.photo} onChange={p => maj({ photo: p })} brouillonId={brouillonId} maxMo={maxMo} t={t} testId="joueur-photo" />
      <ChampPhoto label={t.recto} piece={joueur.recto} onChange={p => maj({ recto: p })} doc brouillonId={brouillonId} maxMo={maxMo} t={t} testId="joueur-recto" />
      <ChampPhoto label={t.verso} piece={joueur.verso} onChange={p => maj({ verso: p })} doc brouillonId={brouillonId} maxMo={maxMo} t={t} testId="joueur-verso" />
    </div>
  );
}

export function joueurPourServeur(j: JoueurSaisie) {
  return {
    nom: j.nom.trim(), prenom: j.prenom.trim(), date_naissance: j.date,
    photo: j.photo?.path ?? null, cni_recto: j.recto?.path ?? null, cni_verso: j.verso?.path ?? null,
  };
}
