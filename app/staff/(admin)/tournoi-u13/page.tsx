"use client";

import { TournoiStaff } from "@/components/tournoi/staff";

// Espace tournoi côté admin. Les droits (lecture / actions) viennent de la liste « Accès staff » en base.
export default function TournoiAdminPage() {
  return <TournoiStaff />;
}
