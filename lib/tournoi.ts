import { supabase } from "./supabase";
import { compressImage } from "./compress-image";

// Grand Tournoi U13 : tout ce qui est partagé entre la page coach, l'espace staff et les licences.
// Les règles sont appliquées côté serveur (supabase-migration-tournoi-u13.sql) ; ici on ne fait que
// guider le coach et traduire les codes d'erreur.

export const BUCKET_TOURNOI = "tournoi_pieces";

export type Langue = "fr" | "ar";
export type StatutDossier = "recu" | "a_corriger" | "confirme" | "attente" | "refuse";
export type StatutPaiement = "a_verifier" | "ok" | "refuse";
export type ChampCorrection =
  | "photo" | "cni_recto" | "cni_verso" | "nom" | "prenom" | "date_naissance"
  | "logo" | "nom_equipe" | "paiement" | "ajouter_joueur" | "autre";

export interface InfosTournoi {
  nom: string; date_tournoi: string; lieu: string; cloture: string; ouvert: boolean;
  annee_min: number; annee_max: number; joueurs_min: number; joueurs_max: number;
  places: number; confirmees: number; places_restantes: number; frais: number;
  modes: string[]; numero_paiement: string; titulaire: string; contacts: string[];
  taille_max_mo: number; maintenant: string;
}

export interface Correction { id: string; membre_id: string | null; champ: ChampCorrection; message: string }

export interface MembreVue {
  id: string; role: "responsable" | "adjoint" | "joueur"; ordre: number; nom: string; prenom: string;
  date_naissance: string | null; a_photo: boolean; a_recto: boolean; a_verso: boolean;
}

export interface DossierVue {
  ref: string; nom: string; telephone: string; langue: Langue; statut: StatutDossier;
  paiement_statut: StatutPaiement; paiement_moyen: string | null; paiement_motif: string | null;
  motif: string | null; corrections: Correction[]; a_logo: boolean; created_at: string; updated_at: string;
  membres: MembreVue[]; infos: InfosTournoi;
}

/** Fichier déjà envoyé dans le stockage privé : chemin + petite vignette pour l'affichage. */
export interface Piece { path: string; apercu: string; pdf?: boolean }

// ---------- Envoi des photos (dès qu'elles sont prises) ----------

function uuid(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}
export const nouvelId = uuid;

function blobEnDataUrl(b: Blob): Promise<string> {
  return new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = ko; r.readAsDataURL(b); });
}

export class ErreurPiece extends Error {}

/**
 * Compresse (photo de téléphone 3-5 Mo -> ~200 Ko) puis envoie tout de suite dans le stockage privé.
 * doc = carte d'identité / capture de paiement : PDF (et HEIC si le navigateur ne sait pas le lire) acceptés.
 */
export async function envoyerPiece(file: File, brouillonId: string, opts: { doc: boolean; maxMo: number; maxPx?: number }): Promise<Piece> {
  const maxOctets = Math.min(opts.maxMo, 5) * 1024 * 1024;
  const estPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
  let blob: Blob, ext: string, type: string, apercu = "";

  if (estPdf) {
    if (!opts.doc) throw new ErreurPiece("FORMAT_PHOTO");
    if (file.size > maxOctets) throw new ErreurPiece("TROP_LOURD");
    blob = file; ext = "pdf"; type = "application/pdf";
  } else {
    try {
      blob = await compressImage(file, opts.maxPx ?? (opts.doc ? 1600 : 1000), 0.82);
      ext = "jpg"; type = "image/jpeg";
      try { apercu = await blobEnDataUrl(await compressImage(new File([blob], "a.jpg", { type: "image/jpeg" }), 160, 0.6)); } catch { /* vignette facultative */ }
    } catch {
      // Le navigateur ne sait pas lire l'image (HEIC sur Android par ex.)
      const heic = /heic|heif/i.test(file.type) || /\.(heic|heif)$/i.test(file.name);
      if (!opts.doc || !heic) throw new ErreurPiece("FORMAT_PHOTO");
      if (file.size > maxOctets) throw new ErreurPiece("TROP_LOURD");
      blob = file; ext = "heic"; type = "image/heic";
    }
    if (blob.size > maxOctets) throw new ErreurPiece("TROP_LOURD");
  }

  const path = `u/${brouillonId}/${uuid()}.${ext}`;
  let derniere: unknown = null;
  for (let essai = 0; essai < 3; essai++) {
    const { error } = await supabase.storage.from(BUCKET_TOURNOI).upload(path, blob, { contentType: type, upsert: false });
    if (!error) return { path, apercu, pdf: ext === "pdf" };
    derniere = error;
    if (/already exists|Duplicate/i.test(error.message)) return { path, apercu, pdf: ext === "pdf" };
    await new Promise(r => setTimeout(r, 800 * (essai + 1)));
  }
  console.error("Envoi pièce tournoi :", derniere);
  throw new ErreurPiece("ENVOI");
}

// ---------- Utilitaires ----------

/** Prévient l'admin sur son téléphone (dépôt ou correction). Ne bloque jamais le coach. */
export function prevenirAdmin(ref: string) {
  fetch("/api/tournoi/notifier", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ref }) }).catch(() => {});
}

export function telLisible(t: string | null | undefined): string {
  const d = (t || "").replace(/\D/g, "").slice(-8);
  return d.length === 8 ? d.replace(/(\d{2})(?=\d)/g, "$1 ").trim() : (t || "");
}

export function lienWhatsApp(tel: string, texte: string): string {
  const d = (tel || "").replace(/\D/g, "").slice(-8);
  return `https://wa.me/${d.length === 8 ? "222" + d : ""}?text=${encodeURIComponent(texte)}`;
}

export function dateValide(iso: string, anneeMin: number, anneeMax: number): "ok" | "date" | "annee" {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
  if (!m) return "date";
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (d.getUTCFullYear() !== +m[1] || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) return "date";
  if (+m[1] < anneeMin || +m[1] > anneeMax) return "annee";
  return "ok";
}

/** Même règle que le serveur pour repérer un même enfant (nom + prénom + date). */
export function cleEnfant(nom: string, prenom: string, date: string | null): string {
  // NFD : les accents et les hamzas (أ إ آ) deviennent des marques séparées, que l'on retire
  const n = (s: string) => (s || "").toLowerCase().normalize("NFD")
    .replace(/[\u0300-\u036f\u0610-\u061a\u064b-\u065f\u0670\u0640]/g, "")
    .replace(/[\u0623\u0625\u0622]/g, "\u0627").replace(/\u0629/g, "\u0647").replace(/\u0649/g, "\u064a")
    .replace(/[\s\-'\u2019`.,_/()]+/g, "");
  return `${n(nom)}|${n(prenom)}|${date || ""}`;
}

export function dateLisible(iso: string | null | undefined, langue: Langue = "fr"): string {
  if (!iso) return "";
  const [a, m, j] = iso.slice(0, 10).split("-");
  if (!a || !m || !j) return iso;
  return langue === "ar" ? `${j}/${m}/${a}` : `${j}/${m}/${a}`;
}

// ---------- Textes FR / AR ----------

const FR = {
  titre: "Grand Tournoi U13",
  sousTitre: "Inscription des équipes",
  samedi: "Samedi 26 décembre 2026",
  lieu: "Fiveur Arena, Cité Concorde, Nouakchott",
  regle5: "5 contre 5",
  joueursParEquipe: (a: number, b: number) => `${a} à ${b} joueurs par équipe`,
  nes: (a: number, b: number) => a === b ? `Enfants nés en ${a}` : b - a === 1 ? `Enfants nés en ${a} et ${b}` : `Enfants nés entre ${a} et ${b}`,
  frais: (n: number) => `${n} MRU par équipe (pas par joueur)`,
  cloture: (d: string) => `Dossier complet + paiement avant le ${d}`,
  places: (r: number, t: number) => `${r} place${r > 1 ? "s" : ""} sur ${t}`,
  plusQue: (r: number) => r <= 0 ? "Complet : les nouveaux dossiers vont en liste d'attente" : `Plus que ${r} place${r > 1 ? "s" : ""} !`,
  priorite: "Priorité aux premiers dossiers complets.",
  inscrire: "Inscrire mon équipe",
  reprendre: "Reprendre mon inscription",
  recommencer: "Recommencer à zéro",
  confirmerRecommencer: "Effacer l'inscription en cours sur ce téléphone ?",
  suivre: "Suivre mon dossier",
  fermees: "Les inscriptions sont fermées.",
  contacts: "Contacts",
  mesDossiers: "Mes dossiers sur ce téléphone",
  licence: "La fiche joueur validée sert de licence pour le tournoi (ce n'est pas une licence fédérale).",
  etapes: ["Équipe", "Responsable", "Joueurs", "Paiement"],
  equipe: "Équipe",
  nomEquipe: "Nom de l'équipe",
  logo: "Logo de l'équipe",
  facultatif: "facultatif",
  responsable: "Responsable",
  adjoint: "Adjoint",
  avecAdjoint: "Il y a un adjoint",
  nom: "Nom",
  prenom: "Prénom",
  telephone: "Téléphone",
  telAide: "Le numéro qui servira à suivre le dossier.",
  photo: "Photo",
  portrait: "Portrait (pour la licence)",
  recto: "Carte d'identité (recto)",
  verso: "Carte d'identité — verso",
  dateNaissance: "Date de naissance",
  jour: "Jour", mois: "Mois", annee: "Année",
  moisNoms: ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"],
  prendrePhoto: "Prendre une photo",
  galerie: "Galerie",
  cameraOuverture: "Ouverture de l'appareil photo…",
  cameraPrendre: "Prendre la photo",
  cameraRetourner: "Changer de caméra",
  cameraRecommencer: "Recommencer",
  cameraUtiliser: "Utiliser cette photo",
  cameraAnnuler: "Annuler",
  cameraImpossible: "L'appareil photo ne s'ouvre pas dans la page (autorisation refusée ?).",
  cameraTelephone: "Ouvrir l'appareil photo du téléphone",
  cameraAideCarte: "Cadrez la carte en entier, bien à plat, sans reflet.",
  recadrer: "Recadrer",
  recadrerTitre: "Recadrer la photo",
  recadrerAide: "Glissez la photo avec le doigt et zoomez (deux doigts ou curseur) : le visage bien au centre, les yeux sur la ligne.",
  recadrerTourner: "Tourner la photo",
  recadrerCentrer: "Recentrer",
  recadrerValider: "Valider",
  recadrerZoom: "Zoom",
  changer: "Changer",
  envoiEnCours: "Envoi…",
  pdf: "Document PDF",
  photoRecue: "Photo reçue",
  joueur: (n: number) => `Joueur ${n}`,
  joueursValides: (n: number, max: number) => `${n} / ${max} joueurs validés`,
  validerJoueur: "Valider ce joueur",
  enregistrer: "Enregistrer",
  annuler: "Annuler",
  modifier: "Modifier",
  supprimer: "Supprimer",
  confirmerSupprimer: "Retirer ce joueur ?",
  terminer: "Terminé : passer au paiement",
  manqueJoueurs: (n: number) => `Encore ${n} joueur${n > 1 ? "s" : ""} minimum`,
  maxAtteint: "Nombre maximum de joueurs atteint.",
  suivant: "Suivant",
  retour: "Retour",
  paiement: "Paiement",
  resume: (j: number) => `${j} joueur${j > 1 ? "s" : ""}`,
  aPayer: "À payer",
  moyen: "Moyen de paiement",
  envoyerAu: (m: string) => `Envoyez ${m} au numéro :`,
  titulaire: "Titulaire",
  motif: "Motif",
  copier: "Copier",
  copie: "Copié",
  capture: "Capture du paiement",
  captureAide: "Obligatoire. Elle ne confirme pas l'inscription : l'académie vérifie d'abord la réception de l'argent.",
  envoyerDossier: "Envoyer mon dossier",
  envoiDossier: "Envoi du dossier…",
  brouillonGarde: "Votre saisie est gardée sur ce téléphone : vous pouvez fermer la page et reprendre plus tard.",
  merci: "Dossier envoyé !",
  attenteMsg: "Toutes les places sont déjà confirmées : votre dossier est en liste d'attente. Nous vous contacterons si une place se libère.",
  recuMsg: "Votre dossier est en cours de vérification. Vous serez confirmé après vérification des pièces et du paiement.",
  reference: "Référence",
  codeSuivi: "Code de suivi",
  gardezCode: "Gardez bien ce code : avec le nom de l'équipe et votre téléphone, il permet de suivre et corriger le dossier.",
  lienPerso: "Votre lien personnel",
  envoyerWhatsApp: "M'envoyer le lien sur WhatsApp",
  copierLien: "Copier le lien",
  voirDossier: "Voir mon dossier",
  accueil: "Accueil",
  connexionTitre: "Suivre mon dossier",
  connexionAide: "Entrez le nom exact de l'équipe, le téléphone du responsable et le code reçu à l'inscription.",
  code: "Code (6 chiffres)",
  voir: "Voir mon dossier",
  codeOublie: "Code perdu ? Appelez l'académie.",
  statuts: {
    recu: "Reçu — en vérification",
    a_corriger: "À corriger",
    confirme: "Inscription confirmée",
    attente: "Liste d'attente",
    refuse: "Refusé",
  } as Record<StatutDossier, string>,
  statutsAide: {
    recu: "L'académie vérifie les pièces et le paiement.",
    a_corriger: "L'académie vous demande de corriger les points ci-dessous.",
    confirme: "Votre équipe est inscrite. Rendez-vous le samedi 26 décembre à la Fiveur Arena !",
    attente: "Toutes les places sont prises pour l'instant. Nous vous contacterons si une place se libère.",
    refuse: "Votre dossier a été refusé.",
  } as Record<StatutDossier, string>,
  paiements: {
    a_verifier: "Paiement à vérifier",
    ok: "Paiement reçu",
    refuse: "Paiement non reçu — renvoyez une capture",
  } as Record<StatutPaiement, string>,
  motifRefus: "Motif",
  aCorriger: "À corriger",
  envoyerCorrections: "Envoyer mes corrections",
  correctionsEnvoyees: "Corrections envoyées. L'académie va vérifier à nouveau.",
  nouvelleCapture: "Nouvelle capture du paiement",
  envoyerCapture: "Envoyer la capture",
  captureEnvoyee: "Capture envoyée. L'académie va vérifier.",
  ajouterJoueur: "Ajouter un joueur",
  nouveauJoueur: "Nouveau joueur",
  joueurAjoute: "Joueur ajouté.",
  composition: "Composition de l'équipe",
  piecesOk: "pièces reçues",
  actualiser: "Actualiser",
  deconnexion: "Changer de dossier",
  champs: {
    photo: "Photo", cni_recto: "Carte recto", cni_verso: "Carte verso", nom: "Nom", prenom: "Prénom",
    date_naissance: "Date de naissance", logo: "Logo", nom_equipe: "Nom de l'équipe", paiement: "Capture du paiement",
    ajouter_joueur: "Ajouter un joueur", autre: "Remarque",
  } as Record<ChampCorrection, string>,
  erreurs: {
    CLOTURE: "Les inscriptions sont fermées.",
    TELEPHONE: "Numéro de téléphone invalide (8 chiffres).",
    NB_JOUEURS: "Nombre de joueurs incorrect.",
    DATE: "Date de naissance invalide",
    ANNEE: "Année de naissance hors catégorie",
    CHAMP: "Champ obligatoire manquant",
    PIECE_MANQUANTE: "Photo manquante",
    PIECE_ABSENTE: "Une photo n'a pas été bien envoyée, reprenez-la",
    PIECE_INVALIDE: "Photo invalide, reprenez-la",
    PIECE_FORMAT: "Le portrait doit être une photo (pas un PDF)",
    PIECE_DEJA_UTILISEE: "La même photo est utilisée deux fois",
    JOUEUR_DOUBLE: "Ce joueur est déjà dans l'équipe",
    EQUIPE_EXISTE: "Une équipe avec ce nom et ce téléphone est déjà inscrite. Utilisez « Suivre mon dossier ».",
    PAIEMENT_MOYEN: "Choisissez Bankily ou Masrvi.",
    TROP_EQUIPES: "Trop de dossiers avec ce numéro. Contactez l'académie.",
    INTROUVABLE: "Dossier introuvable. Vérifiez le nom exact de l'équipe et le téléphone.",
    CODE: "Code incorrect.",
    BLOQUE: "Trop d'essais. Réessayez dans 30 minutes, ou appelez l'académie : elle peut vous renvoyer votre lien.",
    NON_MODIFIABLE: "Ce dossier ne peut plus être modifié.",
    RIEN: "Rien à envoyer : ajoutez d'abord une modification.",
    PAIEMENT_NON_MODIFIABLE: "Le paiement ne peut plus être modifié.",
    CORRECTION_MANQUANTE: "Il manque une correction demandée.",
    FORMAT_PHOTO: "Format non reconnu : prenez la photo avec l'appareil photo.",
    TROP_LOURD: "Fichier trop lourd.",
    ENVOI: "L'envoi a échoué (connexion ?). Réessayez.",
    RESEAU: "Pas de connexion. Réessayez.",
    INCONNU: "Une erreur est survenue. Réessayez.",
  } as Record<string, string>,
  ctx: { equipe: "Équipe", responsable: "Responsable", adjoint: "Adjoint", joueur: "Joueur", nouveau: "Nouveau joueur", paiement: "Paiement",
    nom: "nom", prenom: "prénom", photo: "photo", recto: "carte recto", verso: "carte verso", logo: "logo", capture: "capture" } as Record<string, string>,
  remplirChamp: (c: string) => `À compléter : ${c}`,
  dejaDansListe: "Ce joueur est déjà dans la liste.",
  horsCategorie: (a: number, b: number) => `Le joueur doit être né en ${a === b ? a : `${a} ou ${b}`}.`,
  dateInvalide: "Date de naissance invalide.",
  waTexte: (nom: string, ref: string, code: string, lien: string) =>
    `Tournoi U13 Fiveur — équipe ${nom}\nRéférence : ${ref}\nCode de suivi : ${code}\nSuivre mon dossier : ${lien}`,
};

type Textes = typeof FR;

const AR: Textes = {
  ...FR,
  titre: "البطولة الكبرى لأقل من 13 سنة",
  sousTitre: "تسجيل الفرق",
  samedi: "السبت 26 ديسمبر 2026",
  lieu: "فيفور أرينا، سيتي كونكورد، نواكشوط",
  regle5: "5 ضد 5",
  joueursParEquipe: (a, b) => `من ${a} إلى ${b} لاعبين في كل فريق`,
  nes: (a, b) => a === b ? `الأطفال المولودون سنة ${a}` : b - a === 1 ? `الأطفال المولودون سنتي ${a} و${b}` : `الأطفال المولودون بين ${a} و${b}`,
  frais: (n) => `${n} أوقية جديدة للفريق (وليس للاعب)`,
  cloture: (d) => `الملف الكامل + الدفع قبل ${d}`,
  places: (r, t) => `${r} مكان من ${t}`,
  plusQue: (r) => r <= 0 ? "اكتمل العدد: الملفات الجديدة تدخل قائمة الانتظار" : `بقي ${r} مكان فقط!`,
  priorite: "الأولوية للملفات الكاملة الأولى.",
  inscrire: "تسجيل فريقي",
  reprendre: "متابعة التسجيل",
  recommencer: "البدء من جديد",
  confirmerRecommencer: "حذف التسجيل الجاري من هذا الهاتف؟",
  suivre: "متابعة ملفي",
  fermees: "التسجيل مغلق.",
  contacts: "للتواصل",
  mesDossiers: "ملفاتي على هذا الهاتف",
  licence: "بطاقة اللاعب المعتمدة هي رخصة خاصة بالبطولة (وليست رخصة اتحادية).",
  etapes: ["الفريق", "المسؤول", "اللاعبون", "الدفع"],
  equipe: "الفريق",
  nomEquipe: "اسم الفريق",
  logo: "شعار الفريق",
  facultatif: "اختياري",
  responsable: "المسؤول",
  adjoint: "المساعد",
  avecAdjoint: "يوجد مساعد",
  nom: "اللقب",
  prenom: "الاسم",
  telephone: "الهاتف",
  telAide: "الرقم الذي سيُستعمل لمتابعة الملف.",
  photo: "صورة",
  portrait: "صورة شخصية (للرخصة)",
  recto: "بطاقة التعريف (الوجه)",
  verso: "بطاقة التعريف — الظهر",
  dateNaissance: "تاريخ الميلاد",
  jour: "اليوم", mois: "الشهر", annee: "السنة",
  moisNoms: ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"],
  prendrePhoto: "التقاط صورة",
  galerie: "المعرض",
  cameraOuverture: "جارٍ فتح الكاميرا…",
  cameraPrendre: "التقاط الصورة",
  cameraRetourner: "تبديل الكاميرا",
  cameraRecommencer: "إعادة",
  cameraUtiliser: "استعمال هذه الصورة",
  cameraAnnuler: "إلغاء",
  cameraImpossible: "تعذّر فتح الكاميرا داخل الصفحة (لم يُسمح بالوصول؟).",
  cameraTelephone: "فتح كاميرا الهاتف",
  cameraAideCarte: "صوّر البطاقة كاملة، مسطّحة وبدون انعكاس.",
  recadrer: "ضبط الإطار",
  recadrerTitre: "ضبط إطار الصورة",
  recadrerAide: "حرّك الصورة بإصبعك وكبّرها (بإصبعين أو بالمؤشر): الوجه في الوسط والعينان على الخط.",
  recadrerTourner: "تدوير الصورة",
  recadrerCentrer: "إعادة التوسيط",
  recadrerValider: "تأكيد",
  recadrerZoom: "تكبير",
  changer: "تغيير",
  envoiEnCours: "جارٍ الإرسال…",
  pdf: "ملف PDF",
  photoRecue: "تم استلام الصورة",
  joueur: (n) => `اللاعب ${n}`,
  joueursValides: (n, max) => `${n} / ${max} لاعبين مسجلين`,
  validerJoueur: "تأكيد هذا اللاعب",
  enregistrer: "حفظ",
  annuler: "إلغاء",
  modifier: "تعديل",
  supprimer: "حذف",
  confirmerSupprimer: "حذف هذا اللاعب؟",
  terminer: "انتهيت: الانتقال إلى الدفع",
  manqueJoueurs: (n) => `يلزم ${n} لاعب(ين) على الأقل`,
  maxAtteint: "تم بلوغ العدد الأقصى للاعبين.",
  suivant: "التالي",
  retour: "رجوع",
  paiement: "الدفع",
  resume: (j) => `${j} لاعبين`,
  aPayer: "المبلغ",
  moyen: "وسيلة الدفع",
  envoyerAu: (m) => `أرسل المبلغ عبر ${m} إلى الرقم:`,
  titulaire: "صاحب الحساب",
  motif: "البيان",
  copier: "نسخ",
  copie: "تم النسخ",
  capture: "لقطة شاشة للدفع",
  captureAide: "إلزامية. لا تؤكد التسجيل: الأكاديمية تتحقق أولاً من وصول المبلغ.",
  envoyerDossier: "إرسال ملفي",
  envoiDossier: "جارٍ إرسال الملف…",
  brouillonGarde: "ما أدخلته محفوظ على هذا الهاتف: يمكنك إغلاق الصفحة والعودة لاحقاً.",
  merci: "تم إرسال الملف!",
  attenteMsg: "جميع الأماكن مؤكدة بالفعل: ملفك في قائمة الانتظار. سنتصل بك إذا شغر مكان.",
  recuMsg: "ملفك قيد التحقق. سيتم تأكيدك بعد التحقق من الوثائق والدفع.",
  reference: "المرجع",
  codeSuivi: "رمز المتابعة",
  gardezCode: "احتفظ بهذا الرمز جيداً: مع اسم الفريق ورقم هاتفك، يسمح بمتابعة الملف وتصحيحه.",
  lienPerso: "رابطك الشخصي",
  envoyerWhatsApp: "إرسال الرابط إلى واتساب الخاص بي",
  copierLien: "نسخ الرابط",
  voirDossier: "عرض ملفي",
  accueil: "الرئيسية",
  connexionTitre: "متابعة ملفي",
  connexionAide: "أدخل الاسم الدقيق للفريق وهاتف المسؤول والرمز الذي استلمته عند التسجيل.",
  code: "الرمز (6 أرقام)",
  voir: "عرض ملفي",
  codeOublie: "فقدت الرمز؟ اتصل بالأكاديمية.",
  statuts: { recu: "تم الاستلام — قيد التحقق", a_corriger: "يحتاج تصحيحاً", confirme: "التسجيل مؤكد", attente: "قائمة الانتظار", refuse: "مرفوض" },
  statutsAide: {
    recu: "الأكاديمية تتحقق من الوثائق والدفع.",
    a_corriger: "تطلب منك الأكاديمية تصحيح النقاط التالية.",
    confirme: "فريقك مسجل. موعدنا يوم السبت 26 ديسمبر في فيفور أرينا!",
    attente: "كل الأماكن محجوزة حالياً. سنتصل بك إذا شغر مكان.",
    refuse: "تم رفض ملفك.",
  },
  paiements: { a_verifier: "الدفع قيد التحقق", ok: "تم استلام الدفع", refuse: "لم يصل الدفع — أرسل لقطة جديدة" },
  motifRefus: "السبب",
  aCorriger: "للتصحيح",
  envoyerCorrections: "إرسال التصحيحات",
  correctionsEnvoyees: "تم إرسال التصحيحات. ستتحقق الأكاديمية من جديد.",
  nouvelleCapture: "لقطة جديدة للدفع",
  envoyerCapture: "إرسال اللقطة",
  captureEnvoyee: "تم إرسال اللقطة. ستتحقق الأكاديمية.",
  ajouterJoueur: "إضافة لاعب",
  nouveauJoueur: "لاعب جديد",
  joueurAjoute: "تمت إضافة اللاعب.",
  composition: "تشكيلة الفريق",
  piecesOk: "وثائق مستلمة",
  actualiser: "تحديث",
  deconnexion: "تغيير الملف",
  champs: {
    photo: "الصورة", cni_recto: "البطاقة (الوجه)", cni_verso: "البطاقة (الظهر)", nom: "اللقب", prenom: "الاسم",
    date_naissance: "تاريخ الميلاد", logo: "الشعار", nom_equipe: "اسم الفريق", paiement: "لقطة الدفع",
    ajouter_joueur: "إضافة لاعب", autre: "ملاحظة",
  },
  erreurs: {
    CLOTURE: "التسجيل مغلق.",
    TELEPHONE: "رقم الهاتف غير صحيح (8 أرقام).",
    NB_JOUEURS: "عدد اللاعبين غير صحيح.",
    DATE: "تاريخ الميلاد غير صحيح",
    ANNEE: "سنة الميلاد خارج الفئة",
    CHAMP: "خانة إلزامية ناقصة",
    PIECE_MANQUANTE: "صورة ناقصة",
    PIECE_ABSENTE: "لم تُرسل إحدى الصور بشكل صحيح، أعد التقاطها",
    PIECE_INVALIDE: "صورة غير صالحة، أعد التقاطها",
    PIECE_FORMAT: "يجب أن تكون الصورة الشخصية صورة (وليس PDF)",
    PIECE_DEJA_UTILISEE: "نفس الصورة مستعملة مرتين",
    JOUEUR_DOUBLE: "هذا اللاعب موجود بالفعل في الفريق",
    EQUIPE_EXISTE: "فريق بنفس الاسم ونفس الهاتف مسجل بالفعل. استعمل «متابعة ملفي».",
    PAIEMENT_MOYEN: "اختر بنكيلي أو مصرفي.",
    TROP_EQUIPES: "ملفات كثيرة بهذا الرقم. اتصل بالأكاديمية.",
    INTROUVABLE: "الملف غير موجود. تحقق من الاسم الدقيق للفريق والهاتف.",
    CODE: "الرمز غير صحيح.",
    BLOQUE: "محاولات كثيرة. أعد المحاولة بعد 30 دقيقة، أو اتصل بالأكاديمية لترسل لك رابطك.",
    NON_MODIFIABLE: "لم يعد بالإمكان تعديل هذا الملف.",
    RIEN: "لا شيء للإرسال: أضف تعديلاً أولاً.",
    PAIEMENT_NON_MODIFIABLE: "لم يعد بالإمكان تعديل الدفع.",
    CORRECTION_MANQUANTE: "ينقص تصحيح مطلوب.",
    FORMAT_PHOTO: "صيغة غير معروفة: التقط الصورة بالكاميرا.",
    TROP_LOURD: "الملف كبير جداً.",
    ENVOI: "فشل الإرسال (الاتصال؟). أعد المحاولة.",
    RESEAU: "لا يوجد اتصال. أعد المحاولة.",
    INCONNU: "حدث خطأ. أعد المحاولة.",
  },
  ctx: { equipe: "الفريق", responsable: "المسؤول", adjoint: "المساعد", joueur: "اللاعب", nouveau: "لاعب جديد", paiement: "الدفع",
    nom: "اللقب", prenom: "الاسم", photo: "الصورة", recto: "البطاقة (الوجه)", verso: "البطاقة (الظهر)", logo: "الشعار", capture: "اللقطة" },
  remplirChamp: (c) => `يجب إكمال: ${c}`,
  dejaDansListe: "هذا اللاعب موجود بالفعل في القائمة.",
  horsCategorie: (a, b) => `يجب أن يكون اللاعب مولوداً سنة ${a === b ? a : `${a} أو ${b}`}.`,
  dateInvalide: "تاريخ الميلاد غير صحيح.",
  waTexte: (nom, ref, code, lien) => `بطولة U13 فيفور — فريق ${nom}\nالمرجع: ${ref}\nرمز المتابعة: ${code}\nمتابعة ملفي: ${lien}`,
};

export const TEXTES: Record<Langue, Textes> = { fr: FR, ar: AR };
export type { Textes };

/** Traduit un code d'erreur serveur (ex. "ANNEE:joueur:3", "PIECE_MANQUANTE:joueur:2:verso"). */
export function messageErreur(brut: string | undefined | null, t: Textes): string {
  const msg = (brut || "").trim();
  if (!msg) return t.erreurs.INCONNU;
  if (/fetch|network|Failed to/i.test(msg)) return t.erreurs.RESEAU;
  const [code, ...ctx] = msg.split(":");
  const base = t.erreurs[code];
  if (!base) return t.erreurs.INCONNU;
  if (ctx.length === 0 || code === "CORRECTION_MANQUANTE") return base;
  const morceaux = ctx.map(c => (/^\d+$/.test(c) ? c : (t.ctx[c] ?? ""))).filter(Boolean);
  return morceaux.length ? `${base} — ${morceaux.join(" ")}` : base;
}

/** Étape du formulaire à rouvrir pour une erreur serveur. */
export function etapeErreur(brut: string): number | null {
  if (/equipe/.test(brut)) return 0;
  if (/responsable|adjoint|TELEPHONE/.test(brut)) return 1;
  if (/joueur|NB_JOUEURS|JOUEUR_DOUBLE/.test(brut)) return 2;
  if (/paiement|PAIEMENT/.test(brut)) return 3;
  return null;
}

export function dateLongue(iso: string, langue: Langue): string {
  try {
    return new Date(iso).toLocaleDateString(langue === "ar" ? "ar-MR-u-nu-latn" : "fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  } catch { return iso.slice(0, 10); }
}

export function heureCloture(iso: string, langue: Langue): string {
  const d = new Date(iso);
  const date = dateLongue(iso, langue);
  const h = `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
  return langue === "ar" ? `${date} على الساعة ${h}` : `${date} à ${h}`;
}
