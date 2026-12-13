import nodemailer from "nodemailer";

// Boîte d'envoi du site. Le mot de passe d'application Gmail est dans Vercel
// (Settings > Environment Variables > GMAIL_APP_PASSWORD), jamais dans le code : le dépôt est public.
export const EXPEDITEUR = "contact.fiveur@gmail.com";

export function transporteurMail() {
  const pass = process.env.GMAIL_APP_PASSWORD;
  if (!pass) {
    console.error("GMAIL_APP_PASSWORD manquant dans les variables d'environnement : e-mail non envoyé");
    return null;
  }
  return nodemailer.createTransport({ service: "gmail", auth: { user: EXPEDITEUR, pass } });
}
