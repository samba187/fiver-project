"use client";

import { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { nouvelId, TEXTES, dateValide, type Piece } from "@/lib/tournoi";
import { erreurAdmin, liensPieces, telechargerPiece, type Equipe, type Membre } from "@/lib/tournoi-staff";
import { fonctionAbsente } from "@/lib/acces-staff";
import { ChampPhoto, ChampDate, ChampTexte } from "./champs";
import { RATIO_PORTRAIT } from "./recadrage";

// Admin : corriger nom / prénom / date et le portrait de la licence (recadrer, reprendre en direct, galerie).
// Possible à tout moment, y compris pour une équipe confirmée et le jour du tournoi.

export function EditionMembre({ membre, onFermer, onFait, photoSeule = false }: {
  membre: Membre; onFermer: () => void; onFait: () => void; photoSeule?: boolean;
}) {
  const t = TEXTES.fr;
  const [nom, setNom] = useState(membre.nom);
  const [prenom, setPrenom] = useState(membre.prenom);
  const [date, setDate] = useState(membre.date_naissance || "");
  const [piece, setPiece] = useState<Piece | null>(membre.photo ? { path: membre.photo, apercu: "" } : null);
  const [recto, setRecto] = useState<Piece | null>(membre.cni_recto ? { path: membre.cni_recto, apercu: "", pdf: membre.cni_recto.endsWith(".pdf") } : null);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState("");
  const brouillon = useMemo(() => nouvelId(), []);

  // Vignette de la photo actuelle
  useEffect(() => {
    if (!membre.photo) return;
    let actif = true;
    liensPieces([membre.photo]).then(l => {
      if (actif && l[membre.photo!]) setPiece(p => (p && p.path === membre.photo ? { ...p, apercu: l[membre.photo!] } : p));
    });
    return () => { actif = false; };
  }, [membre.photo]);
  // Vignette de la carte d'identité actuelle (image seulement)
  useEffect(() => {
    const c = membre.cni_recto;
    if (!c || photoSeule || !/\.(jpg|png|webp)$/.test(c)) return;
    let actif = true;
    liensPieces([c]).then(l => { if (actif && l[c]) setRecto(p => (p && p.path === c ? { ...p, apercu: l[c] } : p)); });
    return () => { actif = false; };
  }, [membre.cni_recto, photoSeule]);

  const photoChangee = !!piece && piece.path !== membre.photo;

  async function enregistrer() {
    setEnvoi(true); setErreur("");
    const p: Record<string, string> = {};
    if (!photoSeule) {
      if (nom.trim() !== membre.nom) p.nom = nom;
      if (prenom.trim() !== membre.prenom) p.prenom = prenom;
      if (membre.role === "joueur" && date !== (membre.date_naissance || "")) p.date_naissance = date;
    }
    if (photoChangee) p.photo = piece!.path;
    if (!photoSeule && membre.role === "joueur" && recto && recto.path !== membre.cni_recto) p.cni_recto = recto.path;
    if (!Object.keys(p).length) { setEnvoi(false); onFermer(); return; }
    const { error } = await supabase.rpc("tournoi_admin_membre", { p_membre: membre.id, p });
    setEnvoi(false);
    if (error) { setErreur(erreurAdmin(error.message)); return; }
    onFait();
  }

  const inp = "w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white focus:border-fiver-green focus:outline-none";
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/70 sm:items-center" onClick={ev => { ev.stopPropagation(); onFermer(); }}>
      <div className="max-h-full w-full max-w-md space-y-3 overflow-y-auto rounded-t-2xl bg-[#1a1a1a] p-4 sm:rounded-2xl" onClick={ev => ev.stopPropagation()} data-testid="edition-membre">
        <p className="font-semibold text-white">{photoSeule ? "Photo de la licence" : "Modifier"} — {membre.prenom} {membre.nom}</p>
        {!photoSeule && (
          <>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs text-white/50">Nom<input value={nom} onChange={ev => setNom(ev.target.value)} className={inp} /></label>
              <label className="text-xs text-white/50">Prénom<input value={prenom} onChange={ev => setPrenom(ev.target.value)} className={inp} /></label>
            </div>
            {membre.role === "joueur" && <label className="block text-xs text-white/50">Date de naissance<input type="date" value={date} onChange={ev => setDate(ev.target.value)} className={inp} /></label>}
          </>
        )}
        {photoSeule && (
          <div className="flex justify-center">
            {piece?.apercu
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={piece.apercu} alt="" className="h-44 rounded-lg bg-black object-cover" style={{ aspectRatio: "22 / 28" }} data-testid="edition-apercu" />
              : <div className="flex h-44 items-center justify-center rounded-lg border border-dashed border-white/15 text-xs text-white/40" style={{ aspectRatio: "22 / 28" }}>{membre.photo ? <Loader2 className="h-5 w-5 animate-spin" /> : "Pas de photo"}</div>}
          </div>
        )}
        <ChampPhoto
          label="Portrait (licence)" piece={piece} onChange={p => p && setPiece(p)} brouillonId={brouillon} maxMo={5} t={t}
          obligatoire={false} recadrage={RATIO_PORTRAIT} chargerOriginal={telechargerPiece} sansSupprimer testId="edition-photo"
        />
        {!photoSeule && membre.role === "joueur" && (
          <ChampPhoto label="Carte d'identité (recto)" piece={recto} onChange={p => p && setRecto(p)} doc brouillonId={brouillon} maxMo={5} t={t}
            obligatoire={false} sansSupprimer testId="edition-recto" />
        )}
        <p className="text-xs text-white/45">
          {photoChangee ? "Nouvelle photo prête : enregistrez pour mettre la licence à jour (pensez à la réimprimer)." : "« Recadrer » pour centrer la photo actuelle, l'appareil photo pour en prendre une nouvelle sur place, ou « Galerie » pour en choisir une."}
        </p>
        {erreur && <p className="text-sm text-red-300">{erreur}</p>}
        <div className="flex gap-2">
          <button onClick={onFermer} className="rounded-lg border border-white/15 px-4 py-2 text-sm text-white/70">Annuler</button>
          <button onClick={enregistrer} disabled={envoi} className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-fiver-green py-2 text-sm font-bold text-fiver-black disabled:opacity-50" data-testid="edition-enregistrer">
            {envoi && <Loader2 className="h-4 w-4 animate-spin" />} Enregistrer
          </button>
        </div>
      </div>
    </div>
  );
}

// Admin : ajouter un joueur directement, à tout moment (équipe confirmée et inscriptions closes comprises).
// Photo et carte facultatives : elles peuvent être prises sur place le jour du tournoi.
export function AjoutJoueur({ equipe, anneeMin, anneeMax, onFermer, onFait }: {
  equipe: Equipe; anneeMin: number; anneeMax: number; onFermer: () => void; onFait: (nom: string) => void;
}) {
  const t = TEXTES.fr;
  const [nom, setNom] = useState("");
  const [prenom, setPrenom] = useState("");
  const [date, setDate] = useState("");
  const [photo, setPhoto] = useState<Piece | null>(null);
  const [recto, setRecto] = useState<Piece | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState("");
  const brouillon = useMemo(() => nouvelId(), []);

  async function enregistrer() {
    setErreur("");
    if (!nom.trim() || !prenom.trim()) { setErreur("Nom et prénom obligatoires."); return; }
    const d = dateValide(date, anneeMin, anneeMax);
    if (d === "date") { setErreur("Date de naissance incomplète."); return; }
    if (d === "annee") { setErreur(`Année de naissance entre ${anneeMin} et ${anneeMax}.`); return; }
    setEnvoi(true);
    const p: Record<string, string> = { nom, prenom, date_naissance: date };
    if (photo) p.photo = photo.path;
    if (recto) p.cni_recto = recto.path;
    const { error } = await supabase.rpc("tournoi_admin_ajouter_joueur", { p_team: equipe.id, p });
    setEnvoi(false);
    if (error) { setErreur(fonctionAbsente(error) ? "Il manque la mise à jour SQL v3 dans Supabase (supabase-tournoi-u13-v3.sql)." : erreurAdmin(error.message)); return; }
    onFait(`${prenom.trim()} ${nom.trim()}`);
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/70 sm:items-center" onClick={ev => { ev.stopPropagation(); onFermer(); }}>
      <div className="max-h-full w-full max-w-md space-y-3 overflow-y-auto rounded-t-2xl bg-[#1a1a1a] p-4 sm:rounded-2xl" onClick={ev => ev.stopPropagation()} data-testid="ajout-joueur">
        <p className="font-semibold text-white">Ajouter un joueur — {equipe.nom}</p>
        <div className="grid grid-cols-2 gap-2">
          <ChampTexte label="Nom" valeur={nom} onChange={v => { setNom(v); setErreur(""); }} obligatoire testId="ajout-nom" />
          <ChampTexte label="Prénom" valeur={prenom} onChange={v => { setPrenom(v); setErreur(""); }} obligatoire testId="ajout-prenom" />
        </div>
        <ChampDate label="Date de naissance" valeur={date} onChange={v => { setDate(v); setErreur(""); }} anneeMin={anneeMin} anneeMax={anneeMax} t={t} testId="ajout-date" />
        <ChampPhoto label="Portrait (licence)" piece={photo} onChange={setPhoto} brouillonId={brouillon} maxMo={5} t={t}
          facultatif recadrage={RATIO_PORTRAIT} testId="ajout-photo" />
        <ChampPhoto label="Carte d'identité (recto)" piece={recto} onChange={setRecto} doc brouillonId={brouillon} maxMo={5} t={t}
          facultatif testId="ajout-recto" />
        <p className="text-xs text-white/45">La photo et la carte peuvent être ajoutées plus tard (clic sur la photo du joueur).{equipe.statut === "confirme" ? " Pensez à imprimer sa licence." : ""}</p>
        {erreur && <p className="text-sm text-red-300" data-testid="ajout-erreur">{erreur}</p>}
        <div className="flex gap-2">
          <button onClick={onFermer} className="rounded-lg border border-white/15 px-4 py-2 text-sm text-white/70">Annuler</button>
          <button onClick={enregistrer} disabled={envoi} className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-fiver-green py-2 text-sm font-bold text-fiver-black disabled:opacity-50" data-testid="ajout-enregistrer">
            {envoi && <Loader2 className="h-4 w-4 animate-spin" />} Ajouter à l'équipe
          </button>
        </div>
      </div>
    </div>
  );
}
