"use client";

import { TournoiStaff } from "@/components/tournoi/staff";

// Staff : lecture seule (dossiers, licences, contrôle à l'entrée).
export default function TournoiGestionPage() {
  return <TournoiStaff admin={false} />;
}
