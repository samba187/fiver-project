"use client";

import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { Printer, Loader2, IdCard, Crop } from "lucide-react";
import { cn } from "@/lib/utils";
import { chargerBadges, liensPieces, type BadgeOrga, type Equipe, type Membre, type Reglages } from "@/lib/tournoi-staff";
import { CarteOrga, GestionBadges } from "./badges-orga";
import { EditionMembre } from "./edition-membre";

// Licences joueurs + badges responsable / adjoint des équipes confirmées + badges de l'organisation.
// Sur les licences : l'année de naissance seulement (ni date complète, ni carte d'identité, ni téléphone).
// Impression : planche A4 de cartes au format carte bancaire (85,6 × 54 mm), « Enregistrer en PDF » possible.

export function Licences({ equipes, reglages, admin, onRecharger }: { equipes: Equipe[]; reglages: Reglages | null; admin: boolean; onRecharger: () => Promise<void> }) {
  const [photoDe, setPhotoDe] = useState<Membre | null>(null);
  const confirmees = useMemo(() => equipes.filter(e => e.statut === "confirme").sort((a, b) => a.nom.localeCompare(b.nom)), [equipes]);
  const [choix, setChoix] = useState<string>("toutes");
  const [quoi, setQuoi] = useState<"tout" | "joueurs" | "badges" | "orga">("tout");
  const [liens, setLiens] = useState<Record<string, string>>({});
  const [qrs, setQrs] = useState<Record<string, string>>({});
  const [pret, setPret] = useState(false);
  const [badges, setBadges] = useState<BadgeOrga[] | null>([]);

  const rechargerBadges = async () => { setBadges(await chargerBadges()); };
  useEffect(() => { rechargerBadges(); }, []);

  const selection = choix === "toutes" ? confirmees : confirmees.filter(e => e.id === choix);
  const cartes = quoi === "orga" ? [] : selection.flatMap(e => e.tournoi_members
    .filter(m => quoi === "tout" || (quoi === "joueurs" ? m.role === "joueur" : m.role !== "joueur"))
    .map(m => ({ e, m })));
  // Badges de l'organisation : avec « Tout » (toutes les équipes) ou seuls
  const cartesOrga = (quoi === "orga" || (quoi === "tout" && choix === "toutes")) ? (badges || []) : [];
  const cle = cartes.map(c => c.m.id + (c.m.photo || "")).join("|") + "#" + cartesOrga.map(b => b.id + (b.photo || "")).join("|");

  useEffect(() => {
    let actif = true;
    setPret(false);
    (async () => {
      const l = await liensPieces([...cartes.flatMap(c => [c.m.photo, c.e.logo]), ...(badges || []).map(b => b.photo)]);
      const q: Record<string, string> = {};
      await Promise.all(cartes.map(async c => { q[c.m.qr] = await QRCode.toDataURL(`FIVEUR-U13:${c.m.qr}`, { margin: 0, width: 220, errorCorrectionLevel: "M" }); }));
      if (actif) { setLiens(l); setQrs(q); setPret(true); }
    })();
    return () => { actif = false; };
  }, [cle]); // eslint-disable-line react-hooks/exhaustive-deps

  const dateT = reglages ? new Date(reglages.date_tournoi).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" }) : "";

  const nomTournoi = reglages?.nom || "Grand Tournoi U13";
  const total = cartes.length + cartesOrga.length;

  return (
    <div>
      <style>{`
        @media print {
          @page { size: A4; margin: 8mm; }
          body * { visibility: hidden !important; }
          .zone-licences, .zone-licences * { visibility: visible !important; }
          .zone-licences { position: absolute; left: 0; top: 0; width: 100%; background: white; }
          .carte-licence { break-inside: avoid; }
        }
      `}</style>
      <div className="mb-4 flex flex-wrap items-end gap-2 print:hidden">
        {quoi !== "orga" && <label className="text-xs text-white/50">Équipe
          <select value={choix} onChange={ev => setChoix(ev.target.value)} className="mt-1 block rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white [&>option]:bg-neutral-900" data-testid="choix-equipe-licence">
            <option value="toutes">Toutes les équipes confirmées ({confirmees.length})</option>
            {confirmees.map(e => <option key={e.id} value={e.id}>{e.nom} ({e.ref})</option>)}
          </select>
        </label>}
        <div className="flex overflow-hidden rounded-lg border border-white/10 text-xs font-semibold">
          {(["tout", "joueurs", "badges", "orga"] as const).map(q => (
            <button key={q} onClick={() => setQuoi(q)} data-testid={`mode-${q}`} className={cn("px-3 py-2", quoi === q ? "bg-fiver-green text-fiver-black" : "text-white/60")}>
              {q === "tout" ? "Tout" : q === "joueurs" ? "Licences joueurs" : q === "badges" ? "Badges encadrement" : "Badges organisation"}
            </button>
          ))}
        </div>
        <button onClick={() => window.print()} disabled={!pret || total === 0} data-testid="imprimer" className="flex items-center gap-2 rounded-lg bg-fiver-green px-4 py-2 text-sm font-bold text-fiver-black disabled:opacity-50">
          {pret ? <Printer className="h-4 w-4" /> : <Loader2 className="h-4 w-4 animate-spin" />} Imprimer / PDF ({total})
        </button>
        <p className="w-full text-xs text-white/40">
          Astuce : dans la fenêtre d&apos;impression, choisissez « Enregistrer en PDF ». Cartes au format carte bancaire, à découper.
          {admin && " Pour corriger un nom ou une photo : Dossiers → équipe → « Modifier la licence »."}
        </p>
      </div>

      {quoi === "orga" && admin && badges && <GestionBadges badges={badges} liens={liens} onRecharger={rechargerBadges} />}
      {quoi === "orga" && badges === null && (
        <p className="mb-4 rounded-lg bg-amber-500/10 p-3 text-sm text-amber-200 print:hidden">Les badges de l&apos;organisation ne sont pas encore installés : collez le fichier supabase-tournoi-u13-v2.sql dans Supabase.</p>
      )}

      {total === 0 ? (
        <p className="py-12 text-center text-sm text-white/40 print:hidden" data-testid="aucune-carte">
          {quoi === "orga"
            ? (admin ? "Aucun badge pour l'instant : ajoutez les gérants, arbitres, staff… ci-dessus." : "Aucun badge de l'organisation pour l'instant.")
            : "Aucune équipe confirmée pour l'instant : les licences apparaissent ici dès qu'une équipe est confirmée."}
        </p>
      ) : (
        <div className="zone-licences rounded-xl bg-white p-3 print:rounded-none print:p-0" data-testid="planche-licences">
          <div className="grid grid-cols-1 justify-items-center gap-3 sm:grid-cols-2 print:grid-cols-2 print:gap-[4mm]">
            {cartes.map(({ e, m }) => (
              <Carte key={m.id} e={e} m={m} photo={m.photo ? liens[m.photo] : undefined} logo={e.logo ? liens[e.logo] : undefined} qr={qrs[m.qr]} dateT={dateT} nomTournoi={nomTournoi} onPhoto={admin ? () => setPhotoDe(m) : undefined} />
            ))}
            {cartesOrga.map(b => (
              <CarteOrga key={b.id} b={b} photo={b.photo ? liens[b.photo] : undefined} dateT={dateT} nomTournoi={nomTournoi} />
            ))}
          </div>
        </div>
      )}
      {photoDe && (
        <EditionMembre membre={photoDe} photoSeule onFermer={() => setPhotoDe(null)}
          onFait={async () => { setPhotoDe(null); await onRecharger(); }} />
      )}
    </div>
  );
}

function Carte({ e, m, photo, logo, qr, dateT, nomTournoi, onPhoto }: { e: Equipe; m: Membre; photo?: string; logo?: string; qr?: string; dateT: string; nomTournoi: string; onPhoto?: () => void }) {
  const annee = m.role === "joueur" ? (m.date_naissance || "").slice(0, 4) : "";
  const badge = m.role !== "joueur";
  const role = m.role === "joueur" ? "JOUEUR" : m.role === "responsable" ? "RESPONSABLE" : "ADJOINT";
  return (
    <div className={cn("carte-licence relative flex overflow-hidden rounded-[3mm] border text-black", badge ? "border-amber-500" : "border-emerald-600")}
      style={{ width: "85.6mm", height: "54mm", fontFamily: "Inter, Arial, sans-serif" }} data-testid="carte-licence">
      <div className={cn("absolute inset-x-0 top-0 flex items-center justify-between px-[3mm] text-white", badge ? "bg-amber-500" : "bg-emerald-600")} style={{ height: "9mm" }}>
        <div className="flex items-center gap-[1.5mm]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/fiveur-academy-logo.png" alt="" style={{ width: "6.5mm", height: "6.5mm" }} className="rounded-full bg-white object-contain" />
          <div className="leading-none">
            <p style={{ fontSize: "2.9mm" }} className="font-black uppercase tracking-wide">{nomTournoi}</p>
            <p style={{ fontSize: "2mm" }} className="opacity-90">Fiveur Arena · {dateT}</p>
          </div>
        </div>
        <p style={{ fontSize: "2.4mm" }} className="font-black tracking-wider">{badge ? "BADGE" : "LICENCE"}</p>
      </div>
      <div className="flex w-full gap-[2.5mm] px-[3mm]" style={{ paddingTop: "11mm" }}>
        <div className="relative shrink-0 overflow-hidden rounded-[1.5mm] bg-neutral-200" style={{ width: "22mm", height: "28mm" }}>
          {photo
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={photo} alt="" className="h-full w-full object-cover" />
            : <div className="flex h-full w-full items-center justify-center text-neutral-400"><IdCard className="h-6 w-6" /></div>}
          {onPhoto && (
            // Admin, à l'écran seulement : recadrer / changer la photo (invisible à l'impression)
            <button type="button" onClick={onPhoto} title="Recadrer ou changer la photo" data-testid="carte-photo"
              className="group absolute inset-0 flex items-end justify-center print:hidden">
              <span className="mb-[1mm] flex items-center gap-0.5 rounded bg-black/70 px-1 py-0.5 text-[9px] font-semibold text-white opacity-80 group-hover:opacity-100">
                <Crop className="h-2.5 w-2.5" /> Modifier
              </span>
            </button>
          )}
        </div>
        <div className="flex min-w-0 flex-1 flex-col">
          <p style={{ fontSize: "2.2mm" }} className={cn("font-bold tracking-wide", badge ? "text-amber-600" : "text-emerald-700")}>{role}{m.role === "joueur" ? ` N° ${m.ordre}` : ""}</p>
          <p style={{ fontSize: "4mm", lineHeight: 1.05 }} className="mt-[0.5mm] break-words font-black uppercase">{m.nom}</p>
          <p style={{ fontSize: "3.4mm", lineHeight: 1.1 }} className="break-words font-semibold">{m.prenom}</p>
          {annee && <p style={{ fontSize: "2.6mm" }} className="mt-[0.6mm] font-bold text-emerald-700" data-testid="annee-naissance">Né en {annee}</p>}
          <div className="mt-auto flex items-center gap-[1.5mm] pb-[3mm]">
            {logo
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={logo} alt="" style={{ width: "6mm", height: "6mm" }} className="rounded-full object-cover" />
              : null}
            <div className="min-w-0">
              <p style={{ fontSize: "2mm" }} className="text-neutral-500">Équipe</p>
              <p style={{ fontSize: e.nom.length > 18 ? "2.5mm" : "3mm", lineHeight: 1.05 }} className="line-clamp-2 break-words font-bold">{e.nom}</p>
            </div>
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-center justify-end pb-[3mm]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {qr ? <img src={qr} alt="QR" style={{ width: "17mm", height: "17mm" }} /> : <div style={{ width: "17mm", height: "17mm" }} className="bg-neutral-100" />}
          <p style={{ fontSize: "1.8mm" }} className="mt-[0.5mm] text-neutral-500">{e.ref}</p>
        </div>
      </div>
      <p style={{ fontSize: "1.6mm" }} className="absolute bottom-[0.8mm] left-[3mm] text-neutral-400">Licence propre au tournoi — non fédérale</p>
    </div>
  );
}
