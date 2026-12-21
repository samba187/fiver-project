"use client";

import { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { nouvelId, TEXTES, type Piece } from "@/lib/tournoi";
import { erreurAdmin, liensPieces, telechargerPiece, type Membre } from "@/lib/tournoi-staff";
import { ChampPhoto } from "./champs";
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
