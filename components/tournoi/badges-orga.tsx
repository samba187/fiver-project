"use client";

import { useState } from "react";
import { Loader2, Pencil, Plus, Trash2, UserRound, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { supabase } from "@/lib/supabase";
import { TEXTES, nouvelId, type Piece } from "@/lib/tournoi";
import { FONCTIONS_ORGA, erreurAdmin, telechargerPiece, type BadgeOrga } from "@/lib/tournoi-staff";
import { ChampPhoto } from "./champs";
import { RATIO_PORTRAIT } from "./recadrage";

// Badges de l'organisation (gérants, arbitres, staff…) : saisis par l'admin, imprimés avec les licences.

const vide = { id: "", nom: "", prenom: "", fonction: FONCTIONS_ORGA[0], autre: "", photo: null as Piece | null, photoInitiale: null as string | null };

export function GestionBadges({ badges, liens, onRecharger }: { badges: BadgeOrga[]; liens: Record<string, string>; onRecharger: () => Promise<void> }) {
  const [f, setF] = useState(vide);
  const [ouvert, setOuvert] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [msg, setMsg] = useState("");
  const [brouillonId] = useState(nouvelId);
  const t = TEXTES.fr;

  const fonction = f.fonction === "autre" ? f.autre.trim() : f.fonction;

  function modifier(b: BadgeOrga) {
    const connue = FONCTIONS_ORGA.includes(b.fonction);
    setF({
      id: b.id, nom: b.nom, prenom: b.prenom, fonction: connue ? b.fonction : "autre", autre: connue ? "" : b.fonction,
      photo: b.photo ? { path: b.photo, apercu: liens[b.photo] || "", pdf: false } : null, photoInitiale: b.photo,
    });
    setMsg(""); setOuvert(true);
  }

  async function enregistrer() {
    if (!f.nom.trim()) { setMsg("Le nom est obligatoire."); return; }
    if (!fonction) { setMsg("Indiquez la fonction."); return; }
    setEnvoi(true); setMsg("");
    const p: Record<string, unknown> = { nom: f.nom.trim(), prenom: f.prenom.trim(), fonction };
    if (f.id) p.id = f.id;
    if ((f.photo?.path || null) !== f.photoInitiale) p.photo = f.photo?.path || "";
    const { error } = await supabase.rpc("tournoi_admin_badge", { p });
    setEnvoi(false);
    if (error) { setMsg(erreurAdmin(error.message)); return; }
    setF(vide); setOuvert(false);
    await onRecharger();
  }

  async function retirer(b: BadgeOrga) {
    if (!window.confirm(`Supprimer le badge de ${b.prenom} ${b.nom} ?`)) return;
    const { error } = await supabase.rpc("tournoi_admin_badge_retirer", { p_id: b.id });
    if (error) { window.alert(erreurAdmin(error.message)); return; }
    await onRecharger();
  }

  const champ = "w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white focus:border-fiver-green focus:outline-none [&>option]:bg-neutral-900";

  return (
    <div className="mb-4 rounded-xl border border-white/10 bg-white/[0.03] p-3 print:hidden" data-testid="gestion-badges">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-white">Badges de l&apos;organisation ({badges.length})</p>
        {!ouvert && (
          <button onClick={() => { setF(vide); setMsg(""); setOuvert(true); }} className="flex items-center gap-1.5 rounded-lg bg-sky-500/20 px-3 py-1.5 text-xs font-bold text-sky-200" data-testid="ajouter-badge">
            <Plus className="h-3.5 w-3.5" /> Ajouter une personne
          </button>
        )}
      </div>

      {ouvert && (
        <div className="mt-3 grid gap-3 rounded-lg border border-white/10 bg-black/30 p-3 sm:grid-cols-2" data-testid="form-badge">
          <label className="text-xs text-white/50">Nom *
            <input value={f.nom} onChange={e => setF({ ...f, nom: e.target.value })} maxLength={60} className={cn(champ, "mt-1")} data-testid="badge-nom" />
          </label>
          <label className="text-xs text-white/50">Prénom
            <input value={f.prenom} onChange={e => setF({ ...f, prenom: e.target.value })} maxLength={60} className={cn(champ, "mt-1")} data-testid="badge-prenom" />
          </label>
          <label className="text-xs text-white/50">Fonction *
            <select value={f.fonction} onChange={e => setF({ ...f, fonction: e.target.value })} className={cn(champ, "mt-1")} data-testid="badge-fonction">
              {FONCTIONS_ORGA.map(x => <option key={x} value={x}>{x}</option>)}
              <option value="autre">Autre…</option>
            </select>
          </label>
          {f.fonction === "autre" && (
            <label className="text-xs text-white/50">Fonction (texte libre) *
              <input value={f.autre} onChange={e => setF({ ...f, autre: e.target.value })} maxLength={30} placeholder="ex. Photographe" className={cn(champ, "mt-1")} data-testid="badge-autre" />
            </label>
          )}
          <div className="sm:col-span-2">
            <ChampPhoto label="Photo (facultatif)" piece={f.photo} onChange={p => setF({ ...f, photo: p })} brouillonId={brouillonId} maxMo={5} t={t} obligatoire={false} compact testId="badge-photo" recadrage={RATIO_PORTRAIT} chargerOriginal={telechargerPiece} />
          </div>
          {msg && <p className="text-xs text-red-300 sm:col-span-2" data-testid="badge-msg">{msg}</p>}
          <div className="flex gap-2 sm:col-span-2">
            <button onClick={enregistrer} disabled={envoi} className="flex items-center gap-1.5 rounded-lg bg-fiver-green px-4 py-2 text-sm font-bold text-fiver-black disabled:opacity-50" data-testid="badge-enregistrer">
              {envoi && <Loader2 className="h-4 w-4 animate-spin" />} {f.id ? "Enregistrer" : "Ajouter"}
            </button>
            <button onClick={() => { setOuvert(false); setF(vide); setMsg(""); }} className="flex items-center gap-1 rounded-lg border border-white/15 px-3 py-2 text-sm text-white/70"><X className="h-4 w-4" /> Annuler</button>
          </div>
        </div>
      )}

      {badges.length > 0 && (
        <ul className="mt-3 divide-y divide-white/5 text-sm">
          {badges.map(b => (
            <li key={b.id} className="flex items-center gap-2 py-1.5" data-testid="ligne-badge">
              {b.photo && liens[b.photo]
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={liens[b.photo]} alt="" className="h-8 w-8 shrink-0 rounded-full object-cover" />
                : <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10"><UserRound className="h-4 w-4 text-white/40" /></span>}
              <span className="min-w-0 flex-1 truncate text-white">{b.prenom} {b.nom} <span className="text-white/40">· {b.fonction}</span></span>
              <button onClick={() => modifier(b)} className="rounded-lg p-1.5 text-white/60 hover:bg-white/10" aria-label="Modifier"><Pencil className="h-4 w-4" /></button>
              <button onClick={() => retirer(b)} className="rounded-lg p-1.5 text-red-300 hover:bg-white/10" aria-label="Supprimer"><Trash2 className="h-4 w-4" /></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Badge imprimé (format carte bancaire), couleur bleue pour la distinguer des licences (vert) et badges d'équipe (orange). */
export function CarteOrga({ b, photo, dateT, nomTournoi }: { b: BadgeOrga; photo?: string; dateT: string; nomTournoi: string }) {
  return (
    <div className="carte-licence relative flex overflow-hidden rounded-[3mm] border border-sky-700 text-black"
      style={{ width: "85.6mm", height: "54mm", fontFamily: "Inter, Arial, sans-serif" }} data-testid="carte-orga">
      <div className="absolute inset-x-0 top-0 flex items-center justify-between bg-sky-700 px-[3mm] text-white" style={{ height: "9mm" }}>
        <div className="flex items-center gap-[1.5mm]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/fiveur-academy-logo.png" alt="" style={{ width: "6.5mm", height: "6.5mm" }} className="rounded-full bg-white object-contain" />
          <div className="leading-none">
            <p style={{ fontSize: "2.9mm" }} className="font-black uppercase tracking-wide">{nomTournoi}</p>
            <p style={{ fontSize: "2mm" }} className="opacity-90">Fiveur Arena · {dateT}</p>
          </div>
        </div>
        <p style={{ fontSize: "2.4mm" }} className="font-black tracking-wider">ORGANISATION</p>
      </div>
      <div className="flex w-full gap-[2.5mm] px-[3mm]" style={{ paddingTop: "11mm" }}>
        <div className="shrink-0 overflow-hidden rounded-[1.5mm] bg-neutral-200" style={{ width: "22mm", height: "28mm" }}>
          {photo
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={photo} alt="" className="h-full w-full object-cover" />
            : <div className="flex h-full w-full items-center justify-center text-neutral-400"><UserRound className="h-7 w-7" /></div>}
        </div>
        <div className="flex min-w-0 flex-1 flex-col">
          <p style={{ fontSize: "4.2mm", lineHeight: 1.05 }} className="mt-[1mm] break-words font-black uppercase">{b.nom}</p>
          <p style={{ fontSize: "3.6mm", lineHeight: 1.1 }} className="break-words font-semibold">{b.prenom}</p>
          <div className="mt-auto pb-[4mm]">
            <p className="inline-block rounded-[1.2mm] bg-sky-700 px-[2.5mm] py-[1mm] font-black uppercase tracking-wide text-white"
              style={{ fontSize: b.fonction.length > 14 ? "3.2mm" : "4.2mm", lineHeight: 1.1 }}>{b.fonction}</p>
          </div>
        </div>
      </div>
      <p style={{ fontSize: "1.6mm" }} className="absolute bottom-[0.8mm] left-[3mm] text-neutral-400">Badge nominatif — à porter visiblement</p>
    </div>
  );
}
