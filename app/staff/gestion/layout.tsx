"use client";

import { useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import {
  CalendarCheck,
  CalendarDays,
  LogOut,
  Menu,
  X,
  Wallet,
  ScanLine,
  Shirt,
  ClipboardCheck,
  Trophy,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { deconnecterStaff, monAccesStaff } from "@/lib/acces-staff";

const SIDEBAR_LINKS = [
  { href: "/staff/gestion/accueil", label: "Accueil / Scan", icon: ScanLine },
  { href: "/staff/gestion/seances", label: "Séances", icon: ClipboardCheck },
  { href: "/staff/gestion/joueurs", label: "Joueurs", icon: Shirt },
  { href: "/staff/gestion/caisse", label: "Caisse", icon: Wallet },
  { href: "/staff/gestion/reservations", label: "Réservations", icon: CalendarCheck },
  { href: "/staff/gestion/calendrier", label: "Calendrier", icon: CalendarDays },
  { href: "/staff/gestion/tournoi-u13", label: "Tournoi U13", icon: Trophy },
];

export default function GestionLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [authed, setAuthed] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [userEmail, setUserEmail] = useState("Gestion");
  const [reseau, setReseau] = useState(false);

  // Réservé aux comptes de la liste du staff (Paramètres → Accès staff)
  useEffect(() => {
    monAccesStaff().then(async (a) => {
      if (!a) { router.replace("/staff"); return; }
      if (a.erreur) { setReseau(true); return; }
      if (!a.staff) { await deconnecterStaff(); router.replace("/staff?refus=1"); return; }
      setAuthed(true);
      setUserEmail(a.email || "Gestion");
    });
  }, [router]);

  async function handleLogout() {
    await deconnecterStaff();
    router.replace("/staff");
  }

  if (reseau) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-fiver-black px-6 text-center">
        <p className="text-sm text-white/70">Vérification de votre accès impossible. Vérifiez votre connexion internet.</p>
        <button onClick={() => window.location.reload()} className="rounded-md bg-fiver-green px-5 py-2.5 text-sm font-bold text-fiver-black">Réessayer</button>
      </div>
    );
  }

  if (!authed) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-fiver-black">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-fiver-green border-t-transparent" />
      </div>
    );
  }

  const displayName = userEmail.split("@")[0] || "Gestion";

  return (
    <div className="flex min-h-[100dvh] bg-[#0d0d0d]">
      {/* Sidebar — Desktop */}
      <aside className="hidden w-64 flex-col border-r border-white/5 bg-fiver-black lg:flex">
        <div className="flex h-16 items-center gap-3 border-b border-white/5 px-6">
          <Image src="/logo.png" alt="FIVEUR ARENA" width={100} height={32} className="h-7 w-auto" />
        </div>
        <nav className="flex-1 px-3 py-4">
          <p className="mb-3 px-3 text-[10px] font-semibold uppercase tracking-widest text-white/20">Espace Gestion</p>
          <ul className="flex flex-col gap-1">
            {SIDEBAR_LINKS.map((link) => {
              const active = pathname === link.href;
              return (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className={cn(
                      "flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium transition-colors",
                      active
                        ? "bg-fiver-green/10 text-fiver-green"
                        : "text-white/50 hover:bg-white/5 hover:text-white/80"
                    )}
                  >
                    <link.icon className="h-4 w-4" />
                    {link.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="border-t border-white/5 p-4">
          <div className="mb-3 flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-500/20 text-xs font-bold text-blue-400">
              {displayName.charAt(0).toUpperCase()}
            </div>
            <div>
              <p className="text-sm font-medium text-white/80">{displayName}</p>
              <p className="text-xs text-blue-400/70">Gestionnaire</p>
            </div>
          </div>
          <button
            onClick={handleLogout}
            className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm text-white/40 transition-colors hover:bg-white/5 hover:text-red-400"
          >
            <LogOut className="h-4 w-4" />
            Déconnexion
          </button>
        </div>
      </aside>

      {/* Mobile Header */}
      <div className="flex flex-1 flex-col min-w-0">
        <header className="flex h-14 items-center justify-between border-b border-white/5 bg-fiver-black px-4 lg:hidden">
          <Image src="/logo.png" alt="FIVEUR ARENA" width={80} height={28} className="h-6 w-auto" />
          <button onClick={() => setSidebarOpen(!sidebarOpen)} className="text-white/70" aria-label="Menu">
            {sidebarOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </header>

        {sidebarOpen && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <div className="absolute inset-0 bg-black/60" onClick={() => setSidebarOpen(false)} />
            <aside className="absolute left-0 top-0 flex h-full w-64 flex-col bg-fiver-black">
              <div className="flex h-14 items-center justify-between border-b border-white/5 px-4">
                <Image src="/logo.png" alt="FIVEUR ARENA" width={80} height={28} className="h-6 w-auto" />
                <button onClick={() => setSidebarOpen(false)} className="text-white/70">
                  <X className="h-5 w-5" />
                </button>
              </div>
              <nav className="flex-1 px-3 py-4">
                <p className="mb-3 px-3 text-[10px] font-semibold uppercase tracking-widest text-white/20">Espace Gestion</p>
                <ul className="flex flex-col gap-1">
                  {SIDEBAR_LINKS.map((link) => {
                    const active = pathname === link.href;
                    return (
                      <li key={link.href}>
                        <Link
                          href={link.href}
                          onClick={() => setSidebarOpen(false)}
                          className={cn(
                            "flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium transition-colors",
                            active
                              ? "bg-fiver-green/10 text-fiver-green"
                              : "text-white/50 hover:bg-white/5 hover:text-white/80"
                          )}
                        >
                          <link.icon className="h-4 w-4" />
                          {link.label}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </nav>
              <div className="border-t border-white/5 p-4">
                <button
                  onClick={handleLogout}
                  className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm text-white/40 transition-colors hover:bg-white/5 hover:text-red-400"
                >
                  <LogOut className="h-4 w-4" />
                  Déconnexion
                </button>
              </div>
            </aside>
          </div>
        )}

        <main className="flex-1 overflow-y-auto p-4 md:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
