"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ScanLine, Camera, CameraOff, CheckCircle2, XCircle, AlertTriangle, Search, ChevronDown, ImagePlus } from "lucide-react";
import { cn } from "@/lib/utils";
import { supabase } from "@/lib/supabase";
import { liensPieces, type Equipe, type Membre } from "@/lib/tournoi-staff";
import { EditionMembre } from "./edition-membre";

// Jour J : scan du QR code de la licence / du badge, ou liste à cocher en secours.

interface ResultatScan {
  ok: boolean; erreur?: string | null; membre_id?: string; role?: string; nom?: string; prenom?: string; ordre?: number;
  photo?: string | null; equipe?: string; ref?: string; statut?: string; deja_present_at?: string | null;
}

export function ControleEntree({ equipes, admin = false, onRecharger }: { equipes: Equipe[]; admin?: boolean; onRecharger: () => Promise<void> }) {
  const confirmees = useMemo(() => equipes.filter(e => e.statut === "confirme").sort((a, b) => a.nom.localeCompare(b.nom)), [equipes]);
  const total = confirmees.reduce((n, e) => n + e.tournoi_members.length, 0);
  const presents = confirmees.reduce((n, e) => n + e.tournoi_members.filter(m => m.present).length, 0);
  const [resultat, setResultat] = useState<ResultatScan | null>(null);
  const [photoRes, setPhotoRes] = useState<string | null>(null);
  const [camera, setCamera] = useState(false);
  const [erreurCam, setErreurCam] = useState("");
  const [manuel, setManuel] = useState("");
  const [q, setQ] = useState("");
  const [ouverte, setOuverte] = useState<string | null>(null);
  // Admin : changer / recadrer la photo d'une licence sur place
  const [photoDe, setPhotoDe] = useState<Membre | null>(null);
  const membreParId = useMemo(() => new Map(equipes.flatMap(e => e.tournoi_members.map(m => [m.id, m] as const))), [equipes]);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const stopRef = useRef<(() => void) | null>(null);
  const dernier = useRef<{ code: string; t: number }>({ code: "", t: 0 });
  const occupe = useRef(false);

  const traiter = useCallback(async (brut: string) => {
    const code = brut.trim();
    if (!code || occupe.current) return;
    const now = Date.now();
    if (dernier.current.code === code && now - dernier.current.t < 3000) return;
    dernier.current = { code, t: now };
    occupe.current = true;
    const { data, error } = await supabase.rpc("tournoi_scan", { p_qr: code });
    occupe.current = false;
    const r: ResultatScan = error ? { ok: false, erreur: error.message } : (data as ResultatScan);
    setResultat(r);
    setPhotoRes(null);
    if (r.photo) liensPieces([r.photo]).then(l => setPhotoRes(l[r.photo!] || null));
    try { navigator.vibrate?.(r.ok && !r.deja_present_at ? 80 : [60, 60, 60]); } catch { /* rien */ }
    onRecharger();
  }, [onRecharger]);

  const arreter = useCallback(() => {
    stopRef.current?.(); stopRef.current = null;
    streamRef.current?.getTracks().forEach(t => t.stop()); streamRef.current = null;
    setCamera(false);
  }, []);

  useEffect(() => () => arreter(), [arreter]);

  async function demarrer() {
    setErreurCam("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      streamRef.current = stream;
      setCamera(true);
      await new Promise(r => setTimeout(r, 50));
      const video = videoRef.current!;
      video.srcObject = stream;
      video.setAttribute("playsinline", "true");
      await video.play();
      const Detector = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> } }).BarcodeDetector;
      if (Detector) {
        const det = new Detector({ formats: ["qr_code"] });
        let actif = true, last = 0;
        const boucle = async (t: number) => {
          if (!actif) return;
          requestAnimationFrame(boucle);
          if (t - last < 120 || video.readyState < 2) return;
          last = t;
          try { const c = await det.detect(video); if (c[0]?.rawValue) traiter(c[0].rawValue); } catch { /* image suivante */ }
        };
        requestAnimationFrame(boucle);
        stopRef.current = () => { actif = false; };
      } else {
        const { BrowserQRCodeReader } = await import("@zxing/browser");
        const controls = await new BrowserQRCodeReader().decodeFromVideoElement(video, res => { if (res) traiter(res.getText()); });
        stopRef.current = () => controls.stop();
      }
    } catch (e) {
      arreter();
      setErreurCam((e as { name?: string }).name === "NotAllowedError" ? "Accès à la caméra refusé : autorisez-la dans les réglages du navigateur." : "Caméra indisponible sur cet appareil.");
    }
  }

  async function cocher(m: Membre, v: boolean) {
    await supabase.rpc("tournoi_presence", { p_membre: m.id, p_present: v });
    onRecharger();
  }

  const qn = q.trim().toLowerCase();
  const liste = confirmees.filter(e => !qn || e.nom.toLowerCase().includes(qn) || e.tournoi_members.some(m => `${m.prenom} ${m.nom}`.toLowerCase().includes(qn)));

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] p-3">
        <p className="text-sm text-white/60">Présents</p>
        <p className="text-2xl font-black text-fiver-green" data-testid="compteur-presents">{presents} <span className="text-sm text-white/40">/ {total}</span></p>
      </div>

      <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
        {camera ? (
          <div className="relative overflow-hidden rounded-lg bg-black">
            <video ref={videoRef} className="aspect-video w-full object-cover" muted />
            <div className="pointer-events-none absolute inset-0 m-auto h-40 w-40 rounded-xl border-2 border-fiver-green/80" />
            <button onClick={arreter} className="absolute right-2 top-2 flex items-center gap-1 rounded-lg bg-black/70 px-2.5 py-1.5 text-xs text-white"><CameraOff className="h-4 w-4" /> Arrêter</button>
          </div>
        ) : (
          <button onClick={demarrer} className="flex w-full items-center justify-center gap-2 rounded-lg bg-fiver-green py-4 text-base font-bold text-fiver-black">
            <Camera className="h-5 w-5" /> Scanner les licences
          </button>
        )}
        {erreurCam && <p className="mt-2 text-sm text-red-300">{erreurCam}</p>}
        <form onSubmit={ev => { ev.preventDefault(); dernier.current = { code: "", t: 0 }; traiter(manuel); setManuel(""); }} className="mt-2 flex gap-2">
          <input value={manuel} onChange={ev => setManuel(ev.target.value)} placeholder="ou coller le code d'une licence" data-testid="code-manuel"
            className="flex-1 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white placeholder:text-white/30 focus:border-fiver-green focus:outline-none" />
          <button className="rounded-lg bg-white/10 px-3 text-sm text-white/80"><ScanLine className="h-4 w-4" /></button>
        </form>
      </div>

      {resultat && (
        <div className={cn("flex items-center gap-3 rounded-xl border p-3", resultat.ok ? (resultat.deja_present_at ? "border-amber-400/40 bg-amber-400/10" : "border-fiver-green/40 bg-fiver-green/10") : "border-red-500/40 bg-red-500/10")} data-testid="resultat-scan">
          {photoRes && admin && resultat.membre_id && membreParId.get(resultat.membre_id) ? (
            <button onClick={() => setPhotoDe(membreParId.get(resultat.membre_id!)!)} className="relative shrink-0" title="Recadrer ou changer la photo" data-testid="scan-photo">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photoRes} alt="" className="h-20 w-16 rounded-lg object-cover" />
              <span className="absolute bottom-0.5 right-0.5 rounded bg-black/75 p-0.5 text-white"><ImagePlus className="h-3 w-3" /></span>
            </button>
          ) : photoRes
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={photoRes} alt="" className="h-20 w-16 shrink-0 rounded-lg object-cover" />
            : <div className="flex h-20 w-16 shrink-0 items-center justify-center rounded-lg bg-black/30">{resultat.ok ? <CheckCircle2 className="h-8 w-8 text-fiver-green" /> : <XCircle className="h-8 w-8 text-red-300" />}</div>}
          <div className="min-w-0">
            {resultat.nom ? (
              <>
                <p className={cn("text-lg font-black", resultat.ok ? "text-white" : "text-red-200")}>{resultat.ok ? (resultat.deja_present_at ? "⚠️ Déjà entré" : "✅ OK") : "⛔ Équipe non confirmée"}</p>
                <p className="font-semibold text-white">{resultat.prenom} {resultat.nom}</p>
                <p className="text-sm text-white/60">{resultat.role === "joueur" ? `Joueur ${resultat.ordre}` : resultat.role === "responsable" ? "Responsable" : "Adjoint"} · {resultat.equipe} ({resultat.ref})</p>
                {resultat.deja_present_at && <p className="text-xs text-amber-200">Scanné à {new Date(resultat.deja_present_at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })} — vérifiez que c&apos;est bien la même personne (photo).</p>}
                {admin && resultat.membre_id && membreParId.get(resultat.membre_id) && (
                  <button onClick={() => setPhotoDe(membreParId.get(resultat.membre_id!)!)} className="mt-1.5 flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-white/80" data-testid="scan-changer-photo">
                    <ImagePlus className="h-3.5 w-3.5" /> Changer / recadrer la photo
                  </button>
                )}
              </>
            ) : <p className="flex items-center gap-2 text-lg font-bold text-red-200"><AlertTriangle className="h-5 w-5" /> Licence inconnue</p>}
          </div>
        </div>
      )}

      <div>
        <div className="relative mb-2">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/30" />
          <input value={q} onChange={ev => setQ(ev.target.value)} placeholder="Chercher une équipe ou un joueur" className="w-full rounded-lg border border-white/10 bg-white/5 py-2 pl-9 pr-3 text-sm text-white placeholder:text-white/30 focus:border-fiver-green focus:outline-none" />
        </div>
        {confirmees.length === 0 && <p className="py-8 text-center text-sm text-white/40">Aucune équipe confirmée.</p>}
        <div className="space-y-2">
          {liste.map(e => {
            const p = e.tournoi_members.filter(m => m.present).length;
            const open = ouverte === e.id || !!qn;
            return (
              <div key={e.id} className="rounded-xl border border-white/10 bg-white/[0.03]">
                <button onClick={() => setOuverte(open && !qn ? null : e.id)} className="flex w-full items-center justify-between px-3 py-2.5 text-left">
                  <span className="font-semibold text-white">{e.nom} <span className="text-xs font-normal text-white/40">{e.ref}</span></span>
                  <span className="flex items-center gap-2">
                    <span className={cn("rounded-full px-2 py-0.5 text-xs font-bold", p === e.tournoi_members.length ? "bg-fiver-green/15 text-fiver-green" : "bg-white/5 text-white/60")}>{p}/{e.tournoi_members.length}</span>
                    <ChevronDown className={cn("h-4 w-4 text-white/40 transition", open && "rotate-180")} />
                  </span>
                </button>
                {open && (
                  <ul className="border-t border-white/5 px-3 py-2">
                    {e.tournoi_members.map(m => (
                      <li key={m.id}>
                        <label className="flex items-center gap-3 py-1.5 text-sm">
                          <input type="checkbox" checked={m.present} onChange={ev => cocher(m, ev.target.checked)} className="h-5 w-5 accent-[var(--fiver-green)]" data-testid="presence" />
                          <span className="flex-1 text-white/85">{m.role === "joueur" ? `${m.ordre}.` : m.role === "responsable" ? "Resp." : "Adj."} {m.prenom} {m.nom}</span>
                          {m.present_at && <span className="text-[11px] text-white/35">{new Date(m.present_at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}</span>}
                          {admin && (
                            <button type="button" onClick={ev => { ev.preventDefault(); setPhotoDe(m); }} aria-label="Photo de la licence" title="Changer / recadrer la photo" className="rounded-lg bg-white/5 p-1.5 text-white/60" data-testid="liste-changer-photo">
                              <ImagePlus className="h-4 w-4" />
                            </button>
                          )}
                        </label>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      </div>
      {photoDe && (
        <EditionMembre
          membre={photoDe} photoSeule onFermer={() => setPhotoDe(null)}
          onFait={async () => {
            const id = photoDe.id;
            setPhotoDe(null);
            await onRecharger();
            // Le résultat du scan affiche la nouvelle photo
            if (resultat?.membre_id === id) {
              const { data } = await supabase.from("tournoi_members").select("photo").eq("id", id).maybeSingle();
              const ph = (data as { photo: string | null } | null)?.photo;
              if (ph) { setResultat(r => (r ? { ...r, photo: ph } : r)); liensPieces([ph]).then(l => setPhotoRes(l[ph] || null)); }
            }
          }}
        />
      )}
    </div>
  );
}
