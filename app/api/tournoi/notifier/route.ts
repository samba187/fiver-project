import { NextResponse } from "next/server";
import webpush from "web-push";
import { supabase } from "@/lib/supabase";

// Appelée par la page coach juste après un dépôt / une correction : prévient l'admin sur son téléphone.
// La base n'autorise qu'une notification par envoi et seulement dans les 15 minutes (tournoi_notif_abonnements).
export async function POST(req: Request) {
  const { ref } = await req.json().catch(() => ({ ref: "" }));
  if (typeof ref !== "string" || !/^U13-\d{1,6}$/.test(ref)) return NextResponse.json({ ok: false }, { status: 400 });
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY, priv = process.env.VAPID_PRIVATE_KEY;
  const { data } = await supabase.rpc("tournoi_notif_abonnements", { p_ref: ref });
  if (!data || !pub || !priv) return NextResponse.json({ ok: true, envoyes: 0 });
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:contact.fiveur@gmail.com", pub, priv);
  const info = data as { ref: string; nom: string; nouveau: boolean; joueurs: number; abonnements: { id: number; abonnement: webpush.PushSubscription }[] };
  const message = JSON.stringify({
    title: info.nouveau ? "🏆 Nouveau dossier Tournoi U13" : "🏆 Dossier corrigé — Tournoi U13",
    body: `${info.nom} (${info.ref}) · ${info.joueurs} joueurs — à vérifier`,
    url: "/staff/tournoi-u13",
  });
  let envoyes = 0;
  await Promise.all(info.abonnements.map(async a => {
    try {
      await webpush.sendNotification(a.abonnement, message, { TTL: 60 * 60 * 24 });
      envoyes++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await supabase.rpc("tournoi_push_oublier", { p_endpoint: a.abonnement.endpoint });
      else console.error("Notification tournoi :", e);
    }
  }));
  return NextResponse.json({ ok: true, envoyes });
}
