// Scores en direct du tournoi U13 : données + calculs (score, classements, qualifiés, buteurs).
// Tout se calcule à partir des buts saisis : le score affiché ne peut pas contredire la feuille de buts.

export type Phase = "poule" | "quart" | "demi" | "troisieme" | "finale";
export type Statut = "avenir" | "encours" | "mitemps" | "termine";

export type LiveEquipe = { id: string; nom: string; poule: string | null; ordre: number; logo: boolean };
export type LiveMatch = {
  id: string; phase: Phase; poule: string | null; heure: string | null; terrain: string | null;
  dom: string; ext: string; statut: Statut; tab_dom: number | null; tab_ext: number | null; ordre: number;
};
export type LiveBut = { id: string; match_id: string; cote: "dom" | "ext"; joueur: string; minute: number | null; csc: boolean };
/** But enregistré d'un simple « + » (sans nom de buteur) : compte au score, pas au classement des buteurs */
export const SANS_NOM = "?";
export const sansNom = (joueur: string) => !joueur || joueur.trim() === SANS_NOM;

export type LiveEtat = { version: number; logos_version: number; maj?: string; equipes: LiveEquipe[]; matchs: LiveMatch[]; buts: LiveBut[] };

export const PHASES: Record<Phase, string> = {
  poule: "Poule", quart: "Quart de finale", demi: "Demi-finale", troisieme: "Match pour la 3e place", finale: "Finale",
};
export const STATUTS: Record<Statut, string> = { avenir: "À venir", encours: "En cours", mitemps: "Mi-temps", termine: "Terminé" };

export const enJeu = (m: LiveMatch) => m.statut === "encours" || m.statut === "mitemps";

export type Ligne = {
  equipe: LiveEquipe; j: number; g: number; n: number; p: number; bp: number; bc: number; diff: number; pts: number; rang: number;
};

export type Calcul = {
  equipes: Map<string, LiveEquipe>;
  score: (m: LiveMatch) => { dom: number; ext: number };
  butsDe: (m: LiveMatch) => LiveBut[];
  /** Équipe réelle d'un côté du match (null si la place n'est pas encore connue, ex. « 1er poule A » avant la fin de la poule) */
  equipe: (m: LiveMatch, cote: "dom" | "ext") => LiveEquipe | null;
  /** Texte à afficher pour un côté (nom de l'équipe, ou « 1er poule A », « Vainqueur QF1 ») */
  libelle: (m: LiveMatch, cote: "dom" | "ext") => string;
  vainqueur: (m: LiveMatch) => "dom" | "ext" | null;
  poules: string[];
  classement: (poule: string) => Ligne[];
  pouleFinie: (poule: string) => boolean;
  buteurs: { joueur: string; equipe: LiveEquipe | null; buts: number }[];
};

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/** « 1A » = 1er de la poule A ; « V:QF1 » = vainqueur du match QF1 ; « P:DF1 » = perdant. */
export function lireSource(s: string): { type: "rang"; rang: number; poule: string } | { type: "vainqueur" | "perdant"; match: string } | null {
  const r = /^([1-8])([A-H])$/.exec(s);
  if (r) return { type: "rang", rang: +r[1], poule: r[2] };
  const v = /^([VP]):(.+)$/.exec(s);
  if (v) return { type: v[1] === "V" ? "vainqueur" : "perdant", match: v[2] };
  return null;
}

export function calculer(etat: LiveEtat): Calcul {
  const equipes = new Map(etat.equipes.map(e => [e.id, e]));
  const matchs = new Map(etat.matchs.map(m => [m.id, m]));
  const parMatch = new Map<string, LiveBut[]>();
  for (const b of etat.buts) {
    if (!parMatch.has(b.match_id)) parMatch.set(b.match_id, []);
    parMatch.get(b.match_id)!.push(b);
  }
  const butsDe = (m: LiveMatch) => parMatch.get(m.id) || [];
  const score = (m: LiveMatch) => {
    let dom = 0, ext = 0;
    for (const b of butsDe(m)) b.cote === "dom" ? dom++ : ext++;
    return { dom, ext };
  };
  const vainqueur = (m: LiveMatch): "dom" | "ext" | null => {
    if (m.statut !== "termine") return null;
    const s = score(m);
    if (s.dom !== s.ext) return s.dom > s.ext ? "dom" : "ext";
    if (m.tab_dom != null && m.tab_ext != null && m.tab_dom !== m.tab_ext) return m.tab_dom > m.tab_ext ? "dom" : "ext";
    return null;
  };

  const poules = [...new Set(etat.equipes.map(e => e.poule).filter((p): p is string => !!p))].sort();
  const matchsPoule = (p: string) => etat.matchs.filter(m => m.phase === "poule" && m.poule === p);
  const pouleFinie = (p: string) => { const ms = matchsPoule(p); return ms.length > 0 && ms.every(m => m.statut === "termine"); };

  const cacheClassement = new Map<string, Ligne[]>();
  const classement = (p: string): Ligne[] => {
    if (cacheClassement.has(p)) return cacheClassement.get(p)!;
    const lignes = new Map<string, Ligne>();
    for (const e of etat.equipes.filter(e => e.poule === p)) lignes.set(e.id, { equipe: e, j: 0, g: 0, n: 0, p: 0, bp: 0, bc: 0, diff: 0, pts: 0, rang: 0 });
    const joues = matchsPoule(p).filter(m => m.statut === "termine" && lignes.has(m.dom) && lignes.has(m.ext));
    for (const m of joues) {
      const s = score(m);
      const d = lignes.get(m.dom)!, x = lignes.get(m.ext)!;
      d.j++; x.j++; d.bp += s.dom; d.bc += s.ext; x.bp += s.ext; x.bc += s.dom;
      if (s.dom > s.ext) { d.g++; x.p++; d.pts += 3; }
      else if (s.dom < s.ext) { x.g++; d.p++; x.pts += 3; }
      else { d.n++; x.n++; d.pts++; x.pts++; }
    }
    for (const l of lignes.values()) l.diff = l.bp - l.bc;
    // Confrontation directe entre équipes à égalité (points et différence de buts) : points pris entre elles
    const direct = (groupe: Ligne[]) => {
      const ids = new Set(groupe.map(l => l.equipe.id));
      const pts = new Map(groupe.map(l => [l.equipe.id, 0]));
      for (const m of joues) {
        if (!ids.has(m.dom) || !ids.has(m.ext)) continue;
        const s = score(m);
        if (s.dom > s.ext) pts.set(m.dom, pts.get(m.dom)! + 3);
        else if (s.dom < s.ext) pts.set(m.ext, pts.get(m.ext)! + 3);
        else { pts.set(m.dom, pts.get(m.dom)! + 1); pts.set(m.ext, pts.get(m.ext)! + 1); }
      }
      return pts;
    };
    // Règlement : 1) points 2) différence de buts 3) confrontation directe 4) buts marqués
    const tri = [...lignes.values()].sort((a, b) => b.pts - a.pts || b.diff - a.diff);
    const res: Ligne[] = [];
    for (let i = 0; i < tri.length;) {
      let k = i;
      while (k < tri.length && tri[k].pts === tri[i].pts && tri[k].diff === tri[i].diff) k++;
      const groupe = tri.slice(i, k);
      if (groupe.length > 1) {
        const pd = direct(groupe);
        groupe.sort((a, b) => pd.get(b.equipe.id)! - pd.get(a.equipe.id)! || b.bp - a.bp || a.equipe.ordre - b.equipe.ordre || a.equipe.nom.localeCompare(b.equipe.nom));
      }
      res.push(...groupe);
      i = k;
    }
    res.forEach((l, i) => { l.rang = i + 1; });
    cacheClassement.set(p, res);
    return res;
  };

  const resoudre = (src: string, profondeur = 0): LiveEquipe | null => {
    if (equipes.has(src)) return equipes.get(src)!;
    const s = lireSource(src);
    if (!s || profondeur > 10) return null;
    if (s.type === "rang") {
      if (!pouleFinie(s.poule)) return null;
      return classement(s.poule)[s.rang - 1]?.equipe || null;
    }
    const m = matchs.get(s.match);
    if (!m) return null;
    const v = vainqueur(m);
    if (!v) return null;
    const cote = s.type === "vainqueur" ? v : (v === "dom" ? "ext" : "dom");
    return resoudre(cote === "dom" ? m.dom : m.ext, profondeur + 1);
  };
  const equipe = (m: LiveMatch, cote: "dom" | "ext") => resoudre(cote === "dom" ? m.dom : m.ext);
  const libelle = (m: LiveMatch, cote: "dom" | "ext") => {
    const e = equipe(m, cote);
    if (e) return e.nom;
    return libelleSource(cote === "dom" ? m.dom : m.ext);
  };

  // Buteurs (hors contre son camp et buts sans nom), regroupés par nom + équipe
  const compte = new Map<string, { joueur: string; equipe: LiveEquipe | null; buts: number }>();
  for (const b of etat.buts) {
    if (b.csc || sansNom(b.joueur)) continue;
    const m = matchs.get(b.match_id);
    if (!m) continue;
    const e = resoudre(b.cote === "dom" ? m.dom : m.ext);
    const cle = norm(b.joueur) + "|" + (e?.id || "");
    const c = compte.get(cle);
    if (c) c.buts++;
    else compte.set(cle, { joueur: b.joueur, equipe: e, buts: 1 });
  }
  const buteurs = [...compte.values()].sort((a, b) => b.buts - a.buts || a.joueur.localeCompare(b.joueur));

  return { equipes, score, butsDe, equipe, libelle, vainqueur, poules, classement, pouleFinie, buteurs };
}

export function libelleSource(src: string): string {
  const s = lireSource(src);
  if (!s) return src;
  if (s.type === "rang") return `${s.rang === 1 ? "1er" : `${s.rang}e`} poule ${s.poule}`;
  return `${s.type === "vainqueur" ? "Vainqueur" : "Perdant"} ${s.match}`;
}

/** Heure lisible pour trier : « 9h », « 09:00 », « 9h05 » → minutes depuis minuit */
export function minutes(h: string | null): number {
  const r = /(\d{1,2})\s*[h:H.]\s*(\d{0,2})/.exec(h || "");
  return r ? +r[1] * 60 + (+r[2] || 0) : 9999;
}
export function heureLisible(h: string | null): string {
  const r = /(\d{1,2})\s*[h:H.]\s*(\d{0,2})/.exec(h || "");
  return r ? `${+r[1]}h${(r[2] || "00").padStart(2, "0")}` : (h || "");
}

/** Matchs dans l'ordre de jeu (heure, puis ordre du planning) */
export const parHoraire = (a: LiveMatch, b: LiveMatch) => minutes(a.heure) - minutes(b.heure) || a.ordre - b.ordre;

/** Phase finale par défaut (règlement) : quarts croisés 1A-2B / 1C-2D à 15h30, 1B-2A / 1D-2C à 15h50. */
export function phaseFinaleParDefaut(ordreDepart: number): Omit<LiveMatch, "statut" | "tab_dom" | "tab_ext">[] {
  const m = (id: string, phase: Phase, heure: string | null, dom: string, ext: string, i: number) =>
    ({ id, phase, poule: null, heure, terrain: null, dom, ext, ordre: ordreDepart + i });
  return [
    m("QF1", "quart", "15:30", "1A", "2B", 1), m("QF2", "quart", "15:30", "1C", "2D", 2),
    m("QF3", "quart", "15:50", "1B", "2A", 3), m("QF4", "quart", "15:50", "1D", "2C", 4),
    m("DF1", "demi", null, "V:QF1", "V:QF2", 5), m("DF2", "demi", null, "V:QF3", "V:QF4", 6),
    m("P3", "troisieme", null, "P:DF1", "P:DF2", 7), m("F", "finale", null, "V:DF1", "V:DF2", 8),
  ];
}

/** Tous les matchs d'une poule (chacun contre chacun), dans un ordre qui fait souffler les équipes. */
export function matchsDePoule(ids: string[]): [string, string][] {
  const t = [...ids];
  if (t.length % 2) t.push("");
  const n = t.length, res: [string, string][] = [];
  for (let r = 0; r < n - 1; r++) {
    for (let i = 0; i < n / 2; i++) {
      const a = t[i], b = t[n - 1 - i];
      if (a && b) res.push(r % 2 ? [b, a] : [a, b]);
    }
    t.splice(1, 0, t.pop()!);
  }
  return res;
}

export const ERREURS_LIVE: Record<string, string> = {
  INTERDIT: "Votre compte n'a pas le droit de faire ça.",
  INTROUVABLE: "Match introuvable (rechargez la page).",
  CHAMP: "Champ manquant ou invalide.",
  STATUT: "Pas de tirs au but en poule.",
  DOUBLON: "Deux équipes ou deux matchs ont le même identifiant.",
};
export function erreurLive(msg?: string) {
  const code = (msg || "").split(":")[0];
  return ERREURS_LIVE[code] || msg || "Erreur";
}
