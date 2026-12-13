"use client";

import { useState } from "react";
import { Save, Loader2, Download, Trash2, AlertTriangle } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { BUCKET_TOURNOI } from "@/lib/tournoi";
import { erreurAdmin, exportCsv, telecharger, type Equipe, type Reglages } from "@/lib/tournoi-staff";

// Réglages admin du tournoi + export Excel + suppression des pièces d'identité après le tournoi.

export function ReglagesTournoi({ reglages: r, equipes, onRecharger }: { reglages: Reglages; equipes: Equipe[]; onRecharger: () => Promise<void> }) {
  const clotureLocale = new Date(r.cloture).toISOString().slice(0, 16); // Nouakchott = UTC
  const [f, setF] = useState({
    ouvert: r.ouvert, cloture: clotureLocale, frais: String(r.frais), places: String(r.places),
    annee_min: String(r.annee_min), annee_max: String(r.annee_max), joueurs_min: String(r.joueurs_min), joueurs_max: String(r.joueurs_max),
    numero_paiement: r.numero_paiement, titulaire: r.titulaire, modes: r.modes.join(", "),
    taille_max_mo: String(r.taille_max_mo), conservation_jours: String(r.conservation_jours),
  });
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [purge, setPurge] = useState("");
  const [purgeEtat, setPurgeEtat] = useState("");
  const maj = (k: keyof typeof f, v: string | boolean) => setF({ ...f, [k]: v });

  async function enregistrer() {
    setMsg(null);
    const nombres = [f.frais, f.places, f.annee_min, f.annee_max, f.joueurs_min, f.joueurs_max, f.taille_max_mo, f.conservation_jours];
    if (!f.cloture || nombres.some(n => n.trim() === "" || !Number.isInteger(+n))) { setMsg({ ok: false, t: "Remplissez tous les champs (nombres entiers)." }); return; }
    setEnvoi(true);
    const { error } = await supabase.rpc("tournoi_admin_reglages", { p: {
      ouvert: f.ouvert, cloture: `${f.cloture.slice(0, 16)}:59+00:00`, frais: +f.frais, places: +f.places,
      annee_min: +f.annee_min, annee_max: +f.annee_max, joueurs_min: +f.joueurs_min, joueurs_max: +f.joueurs_max,
      numero_paiement: f.numero_paiement, titulaire: f.titulaire,
      modes: f.modes.split(",").map(x => x.trim()).filter(Boolean),
      taille_max_mo: +f.taille_max_mo, conservation_jours: +f.conservation_jours,
    } });
    setEnvoi(false);
    if (error) { setMsg({ ok: false, t: erreurAdmin(error.message) }); return; }
    setMsg({ ok: true, t: "Réglages enregistrés." });
    onRecharger();
  }

  async function purger() {
    if (purge !== "SUPPRIMER") return;
    setPurgeEtat("Recherche des fichiers…");
    const { data, error } = await supabase.rpc("tournoi_admin_pieces");
    if (error) { setPurgeEtat(erreurAdmin(error.message)); return; }
    const paths = (data as string[]) || [];
    let faits = 0;
    for (let i = 0; i < paths.length; i += 100) {
      const { error: e } = await supabase.storage.from(BUCKET_TOURNOI).remove(paths.slice(i, i + 100));
      if (e) { setPurgeEtat(`Erreur après ${faits} fichiers : ${e.message}. Relancez.`); return; }
      faits += Math.min(100, paths.length - i);
      setPurgeEtat(`${faits} / ${paths.length} fichiers supprimés…`);
    }
    const { error: fin } = await supabase.rpc("tournoi_admin_pieces_effacees");
    if (fin) { setPurgeEtat(`Fichiers supprimés mais dossiers non mis à jour : ${erreurAdmin(fin.message)}. Relancez.`); return; }
    setPurgeEtat(`Terminé : ${paths.length} fichiers supprimés (photos, cartes d'identité, captures).`);
    setPurge("");
    onRecharger();
  }

  const finConservation = new Date(new Date(r.date_tournoi).getTime() + r.conservation_jours * 86400000);
  const inp = "mt-1 w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white focus:border-fiver-green focus:outline-none";
  const champ = (k: keyof typeof f, label: string, type = "text") => (
    <label className="text-xs text-white/50">{label}<input type={type} value={String(f[k])} onChange={ev => maj(k, ev.target.value)} className={inp} /></label>
  );

  return (
    <div className="space-y-6">
      <div className="space-y-3 rounded-xl border border-white/10 bg-white/[0.03] p-4">
        <p className="font-semibold text-white">Inscriptions</p>
        <label className="flex items-center gap-2 text-sm text-white/80">
          <input type="checkbox" checked={f.ouvert} onChange={ev => maj("ouvert", ev.target.checked)} className="h-4 w-4 accent-[var(--fiver-green)]" />
          Inscriptions ouvertes (décochez pour fermer tout de suite)
        </label>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {champ("cloture", "Clôture (heure de Nouakchott)", "datetime-local")}
          {champ("places", "Places (équipes confirmées)", "number")}
          {champ("frais", "Frais par équipe (MRU)", "number")}
          {champ("taille_max_mo", "Taille max photo (Mo, ≤ 5)", "number")}
          {champ("annee_min", "Année de naissance min", "number")}
          {champ("annee_max", "Année de naissance max", "number")}
          {champ("joueurs_min", "Joueurs min", "number")}
          {champ("joueurs_max", "Joueurs max", "number")}
        </div>
        <p className="pt-2 font-semibold text-white">Paiement</p>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {champ("modes", "Moyens (séparés par des virgules)")}
          {champ("numero_paiement", "Numéro")}
          {champ("titulaire", "Titulaire")}
        </div>
        {champ("conservation_jours", "Conservation des pièces après le tournoi (jours)", "number")}
        {msg && <p className={msg.ok ? "text-sm text-fiver-green" : "text-sm text-red-300"}>{msg.t}</p>}
        <button onClick={enregistrer} disabled={envoi} className="flex items-center gap-2 rounded-lg bg-fiver-green px-4 py-2 text-sm font-bold text-fiver-black disabled:opacity-50">
          {envoi ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Enregistrer
        </button>
      </div>

      <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 text-sm text-white/60" data-testid="acces-staff-lien">
        Qui voit les dossiers : les comptes de la liste <b className="text-white/80">Accès staff</b>, gérée dans{" "}
        <a href="/staff/parametres" className="font-semibold text-fiver-green underline">Paramètres</a>. Admin = peut agir ; Gestion = lecture seule et contrôle à l&apos;entrée.
      </div>

      <div className="space-y-2 rounded-xl border border-white/10 bg-white/[0.03] p-4">
        <p className="font-semibold text-white">Export Excel</p>
        <p className="text-xs text-white/50">Toutes les équipes et tous les joueurs (sans les photos) : pour préparer les poules, l&apos;arbitrage, les feuilles de match.</p>
        <button onClick={() => telecharger(`tournoi-u13-${new Date().toISOString().slice(0, 10)}.csv`, exportCsv(equipes))} className="flex items-center gap-2 rounded-lg bg-white/10 px-4 py-2 text-sm font-semibold text-white">
          <Download className="h-4 w-4" /> Télécharger (.csv, s&apos;ouvre dans Excel)
        </button>
      </div>

      <div className="space-y-2 rounded-xl border border-red-500/30 bg-red-500/5 p-4">
        <p className="flex items-center gap-2 font-semibold text-red-200"><AlertTriangle className="h-4 w-4" /> Après le tournoi : supprimer les pièces</p>
        <p className="text-xs text-white/55">
          Supprime définitivement toutes les photos, cartes d&apos;identité, logos et captures du tournoi. Les noms restent (pour l&apos;historique et l&apos;export).
          Les licences n&apos;auront plus de photo. Conservation prévue jusqu&apos;au <b>{finConservation.toLocaleDateString("fr-FR")}</b>.
          {r.pieces_supprimees_le && <> Dernière suppression : {new Date(r.pieces_supprimees_le).toLocaleString("fr-FR")}.</>}
        </p>
        <div className="flex flex-wrap gap-2">
          <input value={purge} onChange={ev => setPurge(ev.target.value)} placeholder="Tapez SUPPRIMER" className="rounded-lg border border-red-500/30 bg-black/30 px-3 py-2 text-sm text-white placeholder:text-white/30" />
          <button onClick={purger} disabled={purge !== "SUPPRIMER"} className="flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-30">
            <Trash2 className="h-4 w-4" /> Supprimer toutes les pièces
          </button>
        </div>
        {purgeEtat && <p className="text-sm text-white/70">{purgeEtat}</p>}
      </div>
    </div>
  );
}
