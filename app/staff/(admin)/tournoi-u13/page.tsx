"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { TournoiStaff } from "@/components/tournoi/staff";

// Espace admin du tournoi. Les actions sont de toute façon refusées par la base si l'email ne contient pas « admin ».
export default function TournoiAdminPage() {
  const [admin, setAdmin] = useState<boolean | null>(null);
  useEffect(() => { supabase.auth.getUser().then(({ data }) => setAdmin((data.user?.email || "").toLowerCase().includes("admin"))); }, []);
  if (admin === null) return null;
  return <TournoiStaff admin={admin} />;
}
