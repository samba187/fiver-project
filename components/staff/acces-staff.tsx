"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, UserPlus, ShieldCheck, Briefcase } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { erreurAcces, monAccesStaff } from "@/lib/acces-staff";

// Qui entre dans l'espace staff. Être connecté ne suffit pas : n'importe qui peut se créer un compte
// (ex. inscription Navette). Admin = tout l'espace admin ; Gestion = espace Gestion (réservations, caisse,
// séances…) et tournoi en lecture seule.
export function AccesStaff() {
  const [moi, setMoi] = useState("");
  const [liste, setListe] = useState<{ email: string; admin: boolean }[] | null>(null);
  const [email, setEmail] = useState("");
  const [nouvelAdmin, setNouvelAdmin] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [envoi, setEnvoi] = useState(false);

  const charger = useCallback(async () => {
    const { data, error } = await supabase.from("staff_acces").select("email, admin").order("admin", { ascending: false }).order("email");
    if (error) { setMsg({ ok: false, t: erreurAcces(error.message) }); setListe([]); return; }
    setListe(data || []);
  }, []);
  useEffect(() => {
    monAccesStaff().then(a => setMoi(a?.email || ""));
    charger();
  }, [charger]);

  async function changer(mail: string, admin: boolean, retirer = false) {
    if (retirer && !confirm(`Retirer l'accès à l'espace staff pour ${mail} ?`)) return;
    setEnvoi(true); setMsg(null);
    const { error } = await supabase.rpc("staff_gerer_acces", { p_email: mail, p_admin: admin, p_retirer: retirer });
    setEnvoi(false);
    if (error) { setMsg({ ok: false, t: erreurAcces(error.message) }); return; }
    setMsg({ ok: true, t: retirer ? `${mail} n'a plus accès.` : `${mail} : ${admin ? "admin" : "gestion"}.` });
    if (!retirer && mail === email.trim().toLowerCase()) { setEmail(""); setNouvelAdmin(false); }
    charger();
  }

  return (
    <div className="rounded-lg border border-white/5 bg-white/[0.02] p-5" data-testid="acces-staff">
      <h2 className="font-[var(--font-heading)] text-sm font-semibold uppercase tracking-wide text-white">Accès staff</h2>
      <p className="mb-4 mt-1 text-xs text-white/40">
        Seuls ces comptes entrent dans l&apos;espace staff. <b className="text-white/60">Admin</b> : tout l&apos;espace admin.
        {" "}<b className="text-white/60">Gestion</b> : réservations, caisse, séances, joueurs, accueil, et le tournoi en lecture seule.
        Le compte doit exister : les coachs créés dans Espace Parents → Coachs sont ajoutés automatiquement.
      </p>
      {liste === null ? <Loader2 className="h-4 w-4 animate-spin text-white/40" /> : (
        <ul className="mb-3 divide-y divide-white/5 rounded-md border border-white/10">
          {liste.map(a => (
            <li key={a.email} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm" data-testid="acces-ligne">
              <span className="min-w-0 flex-1 truncate text-white/85">{a.email}{a.email === moi && <span className="ml-1 text-xs text-white/40">(vous)</span>}</span>
              <span className={a.admin ? "flex items-center gap-1 rounded-full bg-fiver-green/15 px-2 py-0.5 text-[11px] font-bold text-fiver-green" : "flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-[11px] text-white/60"}>
                {a.admin ? <><ShieldCheck className="h-3 w-3" /> Admin</> : <><Briefcase className="h-3 w-3" /> Gestion</>}
              </span>
              {a.email !== moi && (
                <>
                  <button disabled={envoi} onClick={() => changer(a.email, !a.admin)} className="rounded-md bg-white/10 px-2 py-1 text-xs text-white/80 disabled:opacity-40">{a.admin ? "Passer en gestion" : "Passer admin"}</button>
                  <button disabled={envoi} onClick={() => changer(a.email, a.admin, true)} className="rounded-md bg-red-500/15 px-2 py-1 text-xs text-red-300 disabled:opacity-40">Retirer</button>
                </>
              )}
            </li>
          ))}
          {liste.length === 0 && <li className="px-3 py-2 text-sm text-white/40">Aucun compte.</li>}
        </ul>
      )}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <input value={email} onChange={ev => setEmail(ev.target.value)} placeholder="email du compte" type="email" className="flex-1 rounded-sm border border-white/10 bg-white/5 px-3 py-2 text-sm text-white placeholder:text-white/30 focus:border-fiver-green focus:outline-none" data-testid="acces-email" />
        <label className="flex items-center gap-1.5 text-xs text-white/70"><input type="checkbox" checked={nouvelAdmin} onChange={ev => setNouvelAdmin(ev.target.checked)} className="h-4 w-4 accent-[var(--fiver-green)]" /> admin</label>
        <button disabled={envoi || !email.trim()} onClick={() => changer(email.trim().toLowerCase(), nouvelAdmin)} className="flex items-center justify-center gap-1.5 rounded-sm bg-fiver-green px-3 py-2 text-sm font-bold text-fiver-black disabled:opacity-40" data-testid="acces-ajouter">
          <UserPlus className="h-4 w-4" /> Ajouter
        </button>
      </div>
      {msg && <p className={msg.ok ? "mt-2 text-sm text-fiver-green" : "mt-2 text-sm text-red-300"} data-testid="acces-msg">{msg.t}</p>}
    </div>
  );
}
