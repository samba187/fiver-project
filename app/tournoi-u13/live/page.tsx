import type { Metadata } from "next";
import { ScoresEnDirect } from "@/components/tournoi/live";

export const metadata: Metadata = {
  title: "Tournoi U13 en direct — scores, classements, buteurs | Fiveur Academy",
  description: "Suivez le Grand Tournoi U13 de la Fiveur Arena en direct : scores, classements des poules, meilleurs buteurs et phase finale.",
  openGraph: {
    title: "Tournoi U13 en direct — Fiveur Arena",
    description: "Scores, classements, buteurs et phase finale en direct.",
    images: ["/images/fiveur-academy-logo.png"],
  },
};

export default function LivePage() {
  return <ScoresEnDirect />;
}
