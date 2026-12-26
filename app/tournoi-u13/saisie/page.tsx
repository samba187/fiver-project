import type { Metadata } from "next";
import { SaisieBenevole } from "@/components/tournoi/live-saisie";

export const metadata: Metadata = {
  title: "Saisie des scores — Tournoi U13 | Fiveur Academy",
  robots: { index: false, follow: false },
};

export default function SaisiePage() {
  return <SaisieBenevole />;
}
