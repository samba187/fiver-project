import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { transporteurMail, EXPEDITEUR } from '@/lib/mail';

// Helper function to build premium emails
function buildEmail(title: string, paragraph: string, kpis: {label: string, value: string}[]) {
  const kpiHtml = kpis.map((k) => `
    <div style="margin-bottom: 15px; border-bottom: 1px solid #333333; padding-bottom: 15px;">
      <span style="display: block; font-size: 11px; color: #999999; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 6px;">${k.label}</span>
      <span style="display: block; font-size: 20px; color: #10B981; font-weight: 700;">${k.value}</span>
    </div>
  `).join('');

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="margin: 0; padding: 0; background-color: #000000; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #000000; padding: 40px 20px;">
    <tr>
      <td align="center">
        <!-- Main Card -->
        <table width="600" cellpadding="0" cellspacing="0" style="background-color: #111111; border: 1px solid #333333; border-radius: 12px; overflow: hidden; margin: 0 auto;">
          <!-- Header -->
          <tr>
            <td style="background-color: #3B82F6; padding: 35px 30px; text-align: center;">
              <h1 style="margin: 0; color: #ffffff; font-size: 24px; font-weight: 800; letter-spacing: 2px; text-transform: uppercase;">FIVEUR ARENA</h1>
              <p style="margin: 8px 0 0 0; color: rgba(255,255,255,0.7); font-size: 12px; font-weight: 700; letter-spacing: 1px; text-transform: uppercase;">Rapport Hebdomadaire</p>
            </td>
          </tr>
          <!-- Body -->
          <tr>
            <td style="padding: 40px;">
              <h2 style="margin: 0 0 20px 0; color: #ffffff; font-size: 22px; font-weight: 700;">${title}</h2>
              <p style="color: #cccccc; font-size: 14px; line-height: 1.6; margin-bottom: 30px;">${paragraph}</p>
              
              <!-- Data Box -->
              <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #1a1a1a; border: 1px solid #333333; border-radius: 8px;">
                <tr>
                  <td style="padding: 25px;">
                    ${kpiHtml}
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <!-- Footer -->
          <tr>
            <td style="background-color: #0a0a0a; padding: 25px 20px; text-align: center; border-top: 1px solid #222222;">
              <p style="margin: 0; color: #666666; font-size: 12px;">© ${new Date().getFullYear()} Fiveur Arena.<br/>Généré automatiquement (CRON Jobs).</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export async function GET(request: Request) {
  // Appelé chaque lundi par Vercel (vercel.json, en-tête « Bearer CRON_SECRET »)
  // ou à la main : /api/cron/weekly-report?secret=CRON_SECRET
  const cle = process.env.CRON_SECRET;
  const authHeader = request.headers.get('authorization');
  const secret = new URL(request.url).searchParams.get('secret');
  if (!cle || (authHeader !== `Bearer ${cle}` && secret !== cle)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    // Totaux de la semaine calculés par la base (fonction rapport_hebdo, supabase-rapport-hebdo.sql) :
    // le site n'a plus le droit de lire les réservations directement.
    const { data: r, error } = await supabase.rpc('rapport_hebdo', { p_cle: cle });
    if (error || !r) {
      console.error('Rapport hebdo : lecture impossible', error);
      return NextResponse.json({ success: false, error: 'Lecture des chiffres impossible (SQL du rapport collé ? même CRON_SECRET ?)' }, { status: 500 });
    }

    const mru = (n: number) => `${Number(n || 0).toLocaleString('fr-FR')} MRU`;
    const kpis = [
      { label: 'Nouvelles réservations (non annulées)', value: String(r.reservations ?? 0) },
      { label: "Chiffre d'affaires généré", value: mru(r.chiffre_affaires) },
      { label: 'Total encaissé', value: mru(r.encaisse) },
      { label: 'Nouveaux élèves Academy', value: String(r.inscrits_academy ?? 0) },
      { label: 'Demandes en ligne (Academy + Loisirs)', value: String(r.demandes_en_ligne ?? 0) },
      ...(r.equipes_tournoi != null ? [{ label: 'Équipes inscrites au tournoi U13', value: String(r.equipes_tournoi) }] : []),
    ];

    const transporter = transporteurMail();
    if (!transporter) return NextResponse.json({ success: false, error: 'Envoi des e-mails non configuré' }, { status: 503 });

    const depuis = new Date(r.depuis);
    const html = buildEmail(
      "Rapport d'Activité de la Semaine",
      `Voici un résumé de l'activité sur la plateforme Fiveur Arena pour les 7 derniers jours (depuis le ${depuis.toLocaleDateString('fr-FR')}).`,
      kpis
    );

    await transporter.sendMail({
      from: `"Fiveur Arena" <${EXPEDITEUR}>`,
      to: EXPEDITEUR,
      subject: '📊 Rapport Hebdomadaire Fiveur Arena',
      html,
    });

    return NextResponse.json({ success: true, count: r.reservations ?? 0 });
  } catch (error) {
    console.error('Cron error:', error);
    return NextResponse.json({ success: false, error: 'Failed to complete cron job' }, { status: 500 });
  }
}
