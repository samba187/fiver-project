"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Loader2, LogOut, KeyRound } from "lucide-react";
import { saisir, type AccesSaisie } from "@/lib/live-client";
import { LiveStaff } from "./live-staff";

const CLE = "fiveur-live-saisie";

// Page des bénévoles : code donné par l'admin + prénom, pas de compte. Le code reste en mémoire sur le téléphone.
export function SaisieBenevole() {
  const [acces, setAcces] = useState<AccesSaisie | undefined>(undefined);
  const [message, setMessage] = useState("");
  useEffect(() => {
    try { const v = JSON.parse(localStorage.getItem(CLE) || "null"); setAcces(v && v.code ? v : null); } catch { setAcces(null); }
  }, []);
  const deconnecter = useCallback((msg = "") => {
    try { localStorage.removeItem(CLE); } catch { /* navigation privée */ }
    setAcces(null); setMessage(msg);
  }, []);

  return (
    <div className="min-h-[100dvh] bg-fiver-black text-white">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-fiver-black/95 backdrop-blur">
        <div className="mx-auto flex max-w-4xl items-center gap-3 px-4 py-3">
          <Link href="/tournoi-u13/live" className="shrink-0" aria-label="Scores en direct">
            <Image src="/images/fiveur-academy-logo.png" alt="Fiveur Academy" width={36} height={36} className="h-9 w-9 rounded-full object-contain" />
          </Link>
          <div className="min-w-0 flex-1">
            <p className="truncate font-heading text-base font-bold uppercase leading-tight">Saisie des scores · U13</p>
            {acces && <p className="truncate text-[11px] text-white/45">Connecté : {acces.nom}</p>}
          </div>
          {acces && (
            <button onClick={() => { if (window.confirm("Se déconnecter de la saisie ?")) deconnecter(); }} className="flex items-center gap-1 rounded-lg border border-white/15 px-2.5 py-1.5 text-xs text-white/70" data-testid="saisie-deconnexion">
              <LogOut className="h-3.5 w-3.5" /> Quitter
            </button>
          )}
        </div>
      </header>
      <main className="mx-auto max-w-4xl px-4 pb-16 pt-4">
        {acces === undefined ? <div className="flex justify-center p-16"><Loader2 className="h-6 w-6 animate-spin text-white/40" /></div>
          : acces === null ? <Connexion message={message} onConnecte={a => { try { localStorage.setItem(CLE, JSON.stringify(a)); } catch { /* */ } setAcces(a); setMessage(""); }} />
          : <LiveStaff admin={false} acces={acces} onDeconnecte={deconnecter} />}
      </main>
    </div>
  );
}

function Connexion({ message, onConnecte }: { message: string; onConnecte: (a: { code: string; nom: string }) => void }) {
  const [code, setCode] = useState("");
  const [nom, setNom] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState(message);
  async function valider(e: React.FormEvent) {
    e.preventDefault();
    const c = code.trim().toUpperCase(), n = nom.trim();
    if (!n) { setErreur("Entrez votre prénom (il apparaît dans l'historique des saisies)."); return; }
    if (!c) { setErreur("Entrez le code donné par l'organisation."); return; }
    setEnvoi(true); setErreur("");
    const r = await saisir("live_connexion", { p_code: c }, null);
    setEnvoi(false);
    if (r.erreur) { setErreur(r.erreur === "Votre compte n'a pas le droit de saisir les scores." ? "Code incorrect." : r.erreur); return; }
    onConnecte({ code: c, nom: n.slice(0, 30) });
  }
  const inp = "w-full rounded-xl border border-white/15 bg-white/5 px-4 py-3.5 text-lg text-white focus:border-fiver-green focus:outline-none";
  return (
    <form onSubmit={valider} className="mx-auto mt-6 max-w-sm space-y-3" data-testid="saisie-connexion">
      <div className="flex items-center gap-2 text-fiver-green"><KeyRound className="h-5 w-5" /><p className="font-heading text-2xl font-bold uppercase">Bénévoles</p></div>
      <p className="text-sm text-white/60">Entrez le code donné par l&apos;organisation pour saisir les buts. Pas besoin de compte.</p>
      <input value={nom} onChange={e => setNom(e.target.value)} placeholder="Votre prénom" maxLength={30} autoComplete="given-name" className={inp} data-testid="saisie-nom" />
      <input value={code} onChange={e => setCode(e.target.value.toUpperCase().replace(/\s/g, ""))} placeholder="Code" inputMode="numeric" autoComplete="off" maxLength={20} className={`${inp} font-mono tracking-[0.3em]`} data-testid="saisie-code" />
      {erreur && <p className="text-sm text-red-300" data-testid="saisie-erreur">{erreur}</p>}
      <button disabled={envoi} className="flex w-full items-center justify-center gap-2 rounded-xl bg-fiver-green py-4 text-base font-bold uppercase text-fiver-black disabled:opacity-50" data-testid="saisie-entrer">
        {envoi && <Loader2 className="h-5 w-5 animate-spin" />} Entrer
      </button>
    </form>
  );
}
