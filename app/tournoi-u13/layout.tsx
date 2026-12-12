import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Grand Tournoi U13 — Inscription des équipes | Fiveur Academy",
  description: "Samedi 26 décembre 2026 à la Fiveur Arena : inscrivez votre équipe U13 (nés en 2013 et 2014), 5 contre 5, 24 équipes maximum.",
  openGraph: {
    title: "Grand Tournoi U13 — Fiveur Academy",
    description: "Samedi 26 décembre 2026, Fiveur Arena. Inscriptions des équipes en ligne.",
    images: ["/images/fiveur-academy-logo.png"],
  },
};

export default function TournoiLayout({ children }: { children: React.ReactNode }) {
  return children;
}
