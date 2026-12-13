"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { Menu, X, UserRound, Trophy } from "lucide-react";
import { cn } from "@/lib/utils";
import { useInfosTournoi } from "@/components/tournoi/banniere";

const navLinks = [
  { href: "/", label: "Accueil" },
  { href: "/concept", label: "Concept" },
  { href: "/academy", label: "Fiveur Academy" },
  { href: "/sport-feminin", label: "Sport Féminin" },
  { href: "/centre-de-loisirs", label: "Centre de Loisirs" },
  { href: "/solidarite", label: "Solidarity" },
  { href: "/transport", label: "Navette" },
  { href: "/contact", label: "Contact" },
];

export function Navigation() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const pathname = usePathname();
  // Accès temporaire au tournoi : visible seulement tant que les inscriptions sont ouvertes.
  const tournoi = useInfosTournoi();
  const tournoiOuvert = !!tournoi?.ouvert;

  return (
    <header className="fixed top-0 left-0 right-0 z-50 bg-fiver-black/95 backdrop-blur-sm">
      <nav className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4 lg:px-8">
        <Link href="/" className="flex items-center gap-2">
          <Image src="/logo.png" alt="FIVEUR ARENA" width={180} height={60} className="h-12 w-auto" priority />
        </Link>

        {/* Desktop Nav */}
        <ul className="hidden items-center gap-1 xl:flex">
          {navLinks.map((link) => (
            <li key={link.href}>
              <Link
                href={link.href}
                className={cn(
                  "px-3 py-2 text-sm font-medium uppercase tracking-wide transition-colors",
                  pathname === link.href
                    ? "text-fiver-green"
                    : "text-primary-foreground/70 hover:text-primary-foreground"
                )}
              >
                {link.label}
              </Link>
            </li>
          ))}
        </ul>

        <div className="hidden items-center gap-3 xl:flex">
          {tournoiOuvert && (
            <Link href="/tournoi-u13" data-testid="nav-tournoi"
              className="flex items-center gap-1.5 whitespace-nowrap rounded-sm bg-amber-400 px-3 py-2.5 text-sm font-bold uppercase tracking-wide text-fiver-black transition-opacity hover:opacity-90">
              <Trophy className="h-4 w-4" /> Tournoi U13
            </Link>
          )}
          <Link href="/espace-parents"
            className="flex items-center gap-1.5 rounded-sm border border-fiver-green/50 px-4 py-2.5 text-sm font-semibold uppercase tracking-wide text-fiver-green transition-colors hover:bg-fiver-green/10">
            <UserRound className="h-4 w-4" /> Espace Parents
          </Link>
          <Link href="/#booking"
            className="rounded-sm bg-fiver-green px-5 py-2.5 text-sm font-semibold uppercase tracking-wide text-fiver-black transition-opacity hover:opacity-90">
            Reserver
          </Link>
        </div>

        {/* Mobile : accès tournoi toujours visible + menu */}
        <div className="flex items-center gap-3 xl:hidden">
          {tournoiOuvert && (
            <Link href="/tournoi-u13" data-testid="nav-tournoi-mobile"
              className="flex items-center gap-1.5 whitespace-nowrap rounded-full bg-amber-400 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-fiver-black">
              <Trophy className="h-3.5 w-3.5" /> Tournoi U13
            </Link>
          )}
          <button
            onClick={() => setMobileOpen(!mobileOpen)}
            className="text-primary-foreground"
            aria-label={mobileOpen ? "Fermer le menu" : "Ouvrir le menu"}
          >
            {mobileOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
          </button>
        </div>
      </nav>

      {/* Mobile Nav */}
      {mobileOpen && (
        <div className="border-t border-primary-foreground/10 bg-fiver-black xl:hidden">
          <ul className="flex flex-col px-4 py-4">
            {navLinks.map((link) => (
              <li key={link.href}>
                <Link
                  href={link.href}
                  onClick={() => setMobileOpen(false)}
                  className={cn(
                    "block py-3 text-base font-medium uppercase tracking-wide transition-colors",
                    pathname === link.href
                      ? "text-fiver-green"
                      : "text-primary-foreground/70 hover:text-primary-foreground"
                  )}
                >
                  {link.label}
                </Link>
              </li>
            ))}
            <li className="mt-4 flex flex-col gap-2">
              {tournoiOuvert && (
                <Link href="/tournoi-u13" onClick={() => setMobileOpen(false)}
                  className="flex items-center justify-center gap-2 rounded-sm bg-amber-400 py-3 text-center text-sm font-bold uppercase tracking-wide text-fiver-black">
                  <Trophy className="h-4 w-4" /> Inscrire mon équipe — Tournoi U13
                </Link>
              )}
              <Link href="/espace-parents" onClick={() => setMobileOpen(false)}
                className="flex items-center justify-center gap-2 rounded-sm border border-fiver-green/50 py-3 text-center text-sm font-semibold uppercase tracking-wide text-fiver-green">
                <UserRound className="h-4 w-4" /> Espace Parents
              </Link>
              <Link href="/#booking" onClick={() => setMobileOpen(false)}
                className="block rounded-sm bg-fiver-green py-3 text-center text-sm font-semibold uppercase tracking-wide text-fiver-black">
                Reserver un terrain
              </Link>
            </li>
          </ul>
        </div>
      )}
    </header>
  );
}
