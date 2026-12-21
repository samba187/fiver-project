"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Check, Loader2, RotateCw, Crosshair, X, ZoomIn, ZoomOut } from "lucide-react";
import type { Textes } from "@/lib/tournoi";

// Recadrage d'une photo avant l'envoi : on déplace la photo au doigt (ou à la souris),
// on zoome à deux doigts / au curseur / à la molette, on peut la tourner d'un quart de tour.
// Le cadre a les proportions du portrait des licences (22 × 28 mm).

export const RATIO_PORTRAIT = 22 / 28;
export const RATIO_CARRE = 1;

const MARGE = 24;          // espace autour du cadre (px)
const ZOOM_MAX = 5;        // par rapport au remplissage du cadre
const SORTIE_MAX = 900;    // grand côté de l'image produite (px)

interface Source { url: string; l: number; h: number }
interface Vue { z: number; x: number; y: number }   // zoom (1 = le cadre est juste rempli), décalage du centre de la photo (px écran)

function chargerImage(url: string): Promise<HTMLImageElement> {
  return new Promise((ok, ko) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => ko(new Error("IMAGE"));
    img.src = url;
  });
}

function versBlob(c: HTMLCanvasElement, qualite = 0.9): Promise<Blob> {
  return new Promise((ok, ko) => c.toBlob(b => (b ? ok(b) : ko(new Error("CANVAS"))), "image/jpeg", qualite));
}

/** Tourne l'image d'un quart de tour (sens horaire) et renvoie une nouvelle source. */
async function tourner(src: Source): Promise<Source> {
  const img = await chargerImage(src.url);
  const c = document.createElement("canvas");
  c.width = src.h; c.height = src.l;
  const ctx = c.getContext("2d");
  if (!ctx) return src;
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(img, -src.l / 2, -src.h / 2, src.l, src.h);
  const url = URL.createObjectURL(await versBlob(c, 0.95));
  return { url, l: c.width, h: c.height };
}

export function Recadreur({ fichier, ratio = RATIO_PORTRAIT, t, onAnnuler, onValider, onIllisible }: {
  fichier: Blob; ratio?: number; t: Textes;
  onAnnuler: () => void; onValider: (f: File) => void;
  /** L'image ne peut pas être lue par le navigateur (HEIC…) : on laisse l'appelant décider. */
  onIllisible?: () => void;
}) {
  const zone = useRef<HTMLDivElement>(null);
  const [taille, setTaille] = useState({ l: 0, h: 0 });
  const [src, setSrc] = useState<Source | null>(null);
  const [vue, setVue] = useState<Vue>({ z: 1, x: 0, y: 0 });
  const [occupe, setOccupe] = useState(false);
  const urls = useRef<string[]>([]);
  const doigts = useRef(new Map<number, { x: number; y: number }>());
  const geste = useRef<{ dist: number; z: number; mx: number; my: number; x: number; y: number } | null>(null);

  // Charge la photo
  useEffect(() => {
    let annule = false;
    const url = URL.createObjectURL(fichier);
    urls.current.push(url);
    chargerImage(url)
      .then(img => { if (!annule) setSrc({ url, l: img.naturalWidth, h: img.naturalHeight }); })
      .catch(() => { if (!annule) (onIllisible || onAnnuler)(); });
    return () => { annule = true; };
  }, [fichier]); // eslint-disable-line react-hooks/exhaustive-deps

  // Libère les images en mémoire à la fermeture
  useEffect(() => () => { urls.current.forEach(u => URL.revokeObjectURL(u)); }, []);

  // Pas de défilement derrière
  useEffect(() => {
    const avant = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = avant; };
  }, []);

  useLayoutEffect(() => {
    const el = zone.current;
    if (!el) return;
    const maj = () => setTaille({ l: el.clientWidth, h: el.clientHeight });
    maj();
    const ro = new ResizeObserver(maj);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Cadre : le plus grand rectangle aux bonnes proportions qui tient dans la zone
  const dispoL = Math.max(taille.l - 2 * MARGE, 40), dispoH = Math.max(taille.h - 2 * MARGE, 40);
  const cadre = dispoL / dispoH > ratio ? { l: dispoH * ratio, h: dispoH } : { l: dispoL, h: dispoL / ratio };
  const remplir = src ? Math.max(cadre.l / src.l, cadre.h / src.h) : 1;      // échelle « la photo remplit le cadre »
  const contenir = src ? Math.min(cadre.l / src.l, cadre.h / src.h) : 1;     // échelle « toute la photo est visible »
  const zMin = contenir / remplir;

  // Garde la photo dans les limites : elle couvre le cadre, ou reste dedans si on a dézoomé
  const borner = useCallback((v: Vue): Vue => {
    if (!src) return v;
    const z = Math.min(ZOOM_MAX, Math.max(zMin, v.z));
    const e = remplir * z;
    const bx = Math.abs(src.l * e - cadre.l) / 2, by = Math.abs(src.h * e - cadre.h) / 2;
    return { z, x: Math.min(bx, Math.max(-bx, v.x)), y: Math.min(by, Math.max(-by, v.y)) };
  }, [src, zMin, remplir, cadre.l, cadre.h]);

  // Quand la zone change de taille (rotation du téléphone), on reste dans les limites
  useEffect(() => { setVue(v => borner(v)); }, [borner]);

  function zoomer(nz: number) { setVue(v => borner({ ...v, z: nz, x: v.x * (Math.min(ZOOM_MAX, Math.max(zMin, nz)) / v.z), y: v.y * (Math.min(ZOOM_MAX, Math.max(zMin, nz)) / v.z) })); }

  function bas(ev: React.PointerEvent) {
    (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
    doigts.current.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    debutGeste();
  }
  function debutGeste() {
    const pts = [...doigts.current.values()];
    if (!pts.length) { geste.current = null; return; }
    const mx = pts.reduce((s, p) => s + p.x, 0) / pts.length, my = pts.reduce((s, p) => s + p.y, 0) / pts.length;
    const dist = pts.length > 1 ? Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) : 0;
    geste.current = { dist, z: vue.z, mx, my, x: vue.x, y: vue.y };
  }
  function bouge(ev: React.PointerEvent) {
    if (!doigts.current.has(ev.pointerId) || !geste.current) return;
    doigts.current.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    const pts = [...doigts.current.values()];
    const g = geste.current;
    const mx = pts.reduce((s, p) => s + p.x, 0) / pts.length, my = pts.reduce((s, p) => s + p.y, 0) / pts.length;
    let z = g.z;
    if (pts.length > 1 && g.dist > 0) z = g.z * (Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) / g.dist);
    const zb = Math.min(ZOOM_MAX, Math.max(zMin, z));
    setVue(borner({ z: zb, x: g.x * (zb / g.z) + (mx - g.mx), y: g.y * (zb / g.z) + (my - g.my) }));
  }
  function haut(ev: React.PointerEvent) {
    doigts.current.delete(ev.pointerId);
    debutGeste();
  }
  function molette(ev: React.WheelEvent) {
    zoomer(vue.z * (ev.deltaY < 0 ? 1.1 : 1 / 1.1));
  }

  async function quartDeTour() {
    if (!src || occupe) return;
    setOccupe(true);
    try {
      const s = await tourner(src);
      urls.current.push(s.url);
      setSrc(s);
      setVue({ z: 1, x: 0, y: 0 });
    } finally { setOccupe(false); }
  }

  async function valider() {
    if (!src || occupe) return;
    setOccupe(true);
    try {
      const img = await chargerImage(src.url);
      const e = remplir * vue.z;                                   // px écran par px de la photo
      const gauche = (src.l * e) / 2 - cadre.l / 2 - vue.x;        // bord gauche du cadre, en px écran depuis le bord de la photo
      const hautC = (src.h * e) / 2 - cadre.h / 2 - vue.y;
      const sx = gauche / e, sy = hautC / e, sl = cadre.l / e, sh = cadre.h / e;
      // Taille de sortie : la résolution réelle, sans dépasser SORTIE_MAX
      const k = Math.min(1, SORTIE_MAX / Math.max(sl, sh));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(sl * k)); c.height = Math.max(1, Math.round(sh * k));
      const ctx = c.getContext("2d");
      if (!ctx) throw new Error("CANVAS");
      ctx.fillStyle = "#ffffff";                                   // si on a dézoomé : fond blanc autour
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, sx, sy, sl, sh, 0, 0, c.width, c.height);
      onValider(new File([await versBlob(c)], `recadree-${Date.now()}.jpg`, { type: "image/jpeg" }));
    } catch {
      setOccupe(false);
    }
  }

  const e = remplir * vue.z;
  const pct = Math.round(((Math.log(vue.z) - Math.log(zMin)) / (Math.log(ZOOM_MAX) - Math.log(zMin) || 1)) * 100);

  return (
    <div className="fixed inset-0 z-[110] flex flex-col bg-black" role="dialog" aria-modal="true" data-testid="recadreur">
      <div className="flex items-center justify-between gap-2 p-3">
        <button type="button" onClick={onAnnuler} className="rounded-full bg-white/10 p-2 text-white" aria-label={t.cameraAnnuler} data-testid="recadrer-annuler"><X className="h-5 w-5" /></button>
        <p className="text-center text-sm font-semibold text-white">{t.recadrerTitre}</p>
        <button type="button" onClick={quartDeTour} disabled={!src || occupe} className="rounded-full bg-white/10 p-2 text-white disabled:opacity-40" aria-label={t.recadrerTourner} data-testid="recadrer-tourner"><RotateCw className="h-5 w-5" /></button>
      </div>
      <p className="px-4 pb-2 text-center text-xs text-white/60">{t.recadrerAide}</p>
      <div
        ref={zone}
        className="relative min-h-0 flex-1 cursor-grab touch-none select-none overflow-hidden active:cursor-grabbing"
        onPointerDown={bas} onPointerMove={bouge} onPointerUp={haut} onPointerCancel={haut} onWheel={molette}
        data-testid="recadrer-zone"
      >
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={src.url} alt="" draggable={false}
            className="pointer-events-none absolute left-1/2 top-1/2 max-w-none"
            style={{ width: src.l * e, height: src.h * e, transform: `translate(calc(-50% + ${vue.x}px), calc(-50% + ${vue.y}px))` }}
          />
        ) : (
          <p className="absolute inset-0 flex items-center justify-center gap-2 text-sm text-white/70"><Loader2 className="h-5 w-5 animate-spin" /></p>
        )}
        {/* Cadre : tout ce qui est en dehors est assombri */}
        <div
          className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-md border-2 border-white"
          style={{ width: cadre.l, height: cadre.h, boxShadow: "0 0 0 9999px rgba(0,0,0,0.6)" }}
          data-testid="recadrer-cadre"
        >
          {/* Repères : yeux vers le tiers haut */}
          <div className="absolute inset-x-0 top-1/3 border-t border-dashed border-white/40" />
          <div className="absolute inset-y-0 left-1/2 border-l border-dashed border-white/25" />
        </div>
      </div>
      <div className="space-y-3 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => zoomer(vue.z / 1.25)} className="rounded-full bg-white/10 p-2 text-white" aria-label="-"><ZoomOut className="h-4 w-4" /></button>
          <input
            type="range" min={0} max={100} value={Number.isFinite(pct) ? pct : 0}
            onChange={ev => zoomer(Math.exp(Math.log(zMin) + (Number(ev.target.value) / 100) * (Math.log(ZOOM_MAX) - Math.log(zMin))))}
            className="flex-1 accent-[var(--fiver-green)]" aria-label={t.recadrerZoom} data-testid="recadrer-zoom"
          />
          <button type="button" onClick={() => zoomer(vue.z * 1.25)} className="rounded-full bg-white/10 p-2 text-white" aria-label="+"><ZoomIn className="h-4 w-4" /></button>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <button type="button" onClick={() => setVue({ z: 1, x: 0, y: 0 })} className="flex items-center justify-center gap-2 rounded-xl border border-white/20 py-3.5 text-sm font-semibold text-white" data-testid="recadrer-centrer">
            <Crosshair className="h-4 w-4" /> {t.recadrerCentrer}
          </button>
          <button type="button" onClick={valider} disabled={!src || occupe} className="flex items-center justify-center gap-2 rounded-xl bg-fiver-green py-3.5 text-sm font-bold text-fiver-black disabled:opacity-50" data-testid="recadrer-valider">
            {occupe ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} {t.recadrerValider}
          </button>
        </div>
      </div>
    </div>
  );
}
