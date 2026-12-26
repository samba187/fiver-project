// Import du fichier « tournoi-initial.json » (module « Scores en direct » fourni par l'organisation).
// Le format exact n'est pas garanti : on accepte plusieurs noms de champs et on montre un aperçu avant d'enregistrer.
import { lireSource, type Phase } from "@/lib/live";

export type EquipeConfig = { id: string; nom: string; poule: string | null; ordre: number; logoFichier?: string };
export type MatchConfig = { id: string; phase: Phase; poule: string | null; heure: string | null; terrain: string | null; dom: string; ext: string; ordre: number };
export type Import = { equipes: EquipeConfig[]; matchs: MatchConfig[]; alertes: string[] };

type Obj = Record<string, unknown>;
const estObj = (x: unknown): x is Obj => !!x && typeof x === "object" && !Array.isArray(x);
const txt = (x: unknown) => (typeof x === "string" || typeof x === "number" ? String(x).trim() : "");
const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export function slug(s: string) {
  return norm(s).replace(/\s+/g, "-").slice(0, 40) || "equipe";
}

/** Premier champ présent parmi des noms possibles (insensible à la casse / aux accents) */
function champ(o: Obj, noms: string[]): unknown {
  const cles = Object.keys(o);
  for (const n of noms) {
    const k = cles.find(c => norm(c).replace(/ /g, "") === n);
    if (k !== undefined && o[k] !== undefined && o[k] !== null && o[k] !== "") return o[k];
  }
  return undefined;
}

const N_EQUIPES = ["equipes", "teams", "clubs", "participants"];
const N_POULES = ["poules", "groupes", "groups", "pools"];
const N_MATCHS = ["matchs", "matches", "rencontres", "matchspoule", "matchsdepoule", "poulesmatchs", "calendrier", "planning", "programme"];
const N_FINALE = ["phasefinale", "finale", "finales", "phasesfinales", "eliminatoires", "knockout", "tableau", "matchsfinale", "matchsphasefinale"];
const N_ID = ["id", "code", "slug", "cle", "key", "ref"];
const N_NOM = ["nom", "name", "equipe", "club", "libelle", "titre"];
const N_POULE = ["poule", "groupe", "group", "pool"];
const N_LOGO = ["logo", "image", "img", "fichier", "logourl", "embleme", "blason"];
const N_DOM = ["dom", "domicile", "equipe1", "eq1", "home", "equipea", "team1", "local", "a", "e1", "gauche"];
const N_EXT = ["ext", "exterieur", "equipe2", "eq2", "away", "equipeb", "team2", "visiteur", "b", "e2", "droite"];
const N_HEURE = ["heure", "horaire", "time", "debut", "h", "hour", "start", "creneau"];
const N_TERRAIN = ["terrain", "field", "pitch", "court", "lieu", "t"];
const N_PHASE = ["phase", "tour", "round", "type", "etape", "stade"];

function tableau(racine: Obj, noms: string[]): unknown[] | undefined {
  const v = champ(racine, noms);
  if (Array.isArray(v)) return v;
  if (estObj(v)) {
    // { quarts: [...], demis: [...] } ou { A: [...], B: [...] }
    const res: unknown[] = [];
    for (const [k, x] of Object.entries(v)) {
      if (Array.isArray(x)) x.forEach(y => res.push(estObj(y) ? { __groupe: k, ...y } : y));
      else if (estObj(x)) res.push({ __groupe: k, ...x });
    }
    return res;
  }
  return undefined;
}

function phaseDe(t: string): Phase | null {
  const s = norm(t);
  if (!s) return null;
  if (/quart|qf|1 4/.test(s)) return "quart";
  if (/demi|sf|df|semi|1 2/.test(s)) return "demi";
  if (/3e|3eme|troisi|petite|3rd|third|bronze/.test(s)) return "troisieme";
  if (/final/.test(s)) return "finale";
  if (/poule|groupe|group|pool/.test(s)) return "poule";
  return null;
}

export function lireImport(json: unknown): Import {
  const alertes: string[] = [];
  const racine: Obj = Array.isArray(json) ? { matchs: json } : estObj(json) ? json : {};
  const equipes: EquipeConfig[] = [];
  const parCle = new Map<string, string>(); // id / nom normalisé → id

  const ajouterEquipe = (o: unknown, poule: string | null) => {
    let id = "", nom = "", logo = "", p = poule;
    if (typeof o === "string" || typeof o === "number") nom = txt(o);
    else if (estObj(o)) {
      id = txt(champ(o, N_ID)); nom = txt(champ(o, N_NOM)) || id;
      logo = txt(champ(o, N_LOGO));
      p = txt(champ(o, N_POULE)) || txt(o.__groupe) || poule;
    }
    if (!nom) return;
    const existant = parCle.get(norm(nom)) || (id && parCle.get(norm(id)));
    if (existant) {
      const e = equipes.find(x => x.id === existant)!;
      if (!e.poule && p) e.poule = lettrePoule(p);
      if (!e.logoFichier && logo) e.logoFichier = logo;
      return;
    }
    let nid = slug(id || nom);
    while (equipes.some(e => e.id === nid)) nid = (nid + "-2").slice(-40);
    equipes.push({ id: nid, nom: nom.slice(0, 60), poule: p ? lettrePoule(p) : null, ordre: equipes.length + 1, logoFichier: logo || undefined });
    parCle.set(norm(nom), nid);
    if (id) parCle.set(norm(id), nid);
  };

  // Équipes : liste, ou objet { "id-equipe": { nom, poule, logo } } (format du module « Scores en direct »)
  const brutesEquipes = champ(racine, N_EQUIPES);
  if (estObj(brutesEquipes) && Object.values(brutesEquipes).every(v => estObj(v) && champ(v, N_NOM) !== undefined)) {
    for (const [k, v] of Object.entries(brutesEquipes)) ajouterEquipe({ id: k, ...(v as Obj) }, null);
  } else {
    for (const e of tableau(racine, N_EQUIPES) || []) ajouterEquipe(e, null);
  }

  // Poules : { A: [équipes] } ou [{ nom: "A", equipes: [...] }]
  const poulesBrutes = champ(racine, N_POULES);
  if (estObj(poulesBrutes)) {
    for (const [k, v] of Object.entries(poulesBrutes)) {
      const liste = Array.isArray(v) ? v : estObj(v) ? (champ(v, N_EQUIPES) as unknown[]) : [];
      (liste || []).forEach(x => ajouterEquipe(x, k));
    }
  } else if (Array.isArray(poulesBrutes)) {
    poulesBrutes.forEach((p, i) => {
      if (!estObj(p)) return;
      const nomPoule = txt(champ(p, ["nom", "name", "id", "lettre", "poule", "groupe"])) || String.fromCharCode(65 + i);
      const liste = champ(p, N_EQUIPES);
      if (Array.isArray(liste)) liste.forEach(x => ajouterEquipe(x, nomPoule));
    });
  }

  const trouverEquipe = (v: unknown): string | null => {
    if (estObj(v)) v = champ(v, N_ID) ?? champ(v, N_NOM);
    const s = txt(v);
    if (!s) return null;
    return parCle.get(norm(s)) || null;
  };

  // Matchs
  const bruts: { o: Obj; finale: boolean }[] = [];
  (tableau(racine, N_MATCHS) || []).forEach(o => estObj(o) && bruts.push({ o, finale: false }));
  (tableau(racine, N_FINALE) || []).forEach(o => estObj(o) && bruts.push({ o, finale: true }));
  // Matchs rangés dans les poules : [{ nom: "A", matchs: [...] }]
  if (Array.isArray(poulesBrutes)) poulesBrutes.forEach((p, i) => {
    if (!estObj(p)) return;
    const ms = champ(p, N_MATCHS);
    const nomPoule = txt(champ(p, ["nom", "name", "id", "lettre", "poule", "groupe"])) || String.fromCharCode(65 + i);
    if (Array.isArray(ms)) ms.forEach(o => estObj(o) && bruts.push({ o: { poule: nomPoule, ...o }, finale: false }));
  });

  const matchs: MatchConfig[] = [];
  const idsMatchs = new Map<string, string>(); // id d'origine normalisé → id
  bruts.forEach(({ o }, i) => {
    const id = txt(champ(o, N_ID)) || `M${i + 1}`;
    idsMatchs.set(norm(id), id.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40) || `M${i + 1}`);
  });
  let nbFinale = 0;
  bruts.forEach(({ o, finale }, i) => {
    const idBrut = txt(champ(o, N_ID)) || `M${i + 1}`;
    const id = idsMatchs.get(norm(idBrut))!;
    const pouleBrute = txt(champ(o, N_POULE)) || txt(o.__groupe);
    let phase = phaseDe(txt(champ(o, N_PHASE))) || phaseDe(txt(o.__groupe)) || phaseDe(idBrut);
    if (!phase) phase = finale ? null : "poule";
    if (!phase) phase = (["quart", "quart", "quart", "quart", "demi", "demi", "troisieme", "finale"] as Phase[])[nbFinale] || "finale";
    if (phase !== "poule") nbFinale++;
    const cote = (noms: string[]) => {
      const v = champ(o, noms);
      const eq = trouverEquipe(v);
      if (eq) return eq;
      const s = txt(estObj(v) ? champ(v, N_NOM) ?? champ(v, N_ID) : v);
      return source(s, idsMatchs) || s;
    };
    const dom = cote(N_DOM), ext = cote(N_EXT);
    if (!dom || !ext) { alertes.push(`Match ${idBrut} : équipes introuvables, ignoré.`); return; }
    let poule = pouleBrute ? lettrePoule(pouleBrute) : null;
    if (phase === "poule" && !poule) poule = equipes.find(e => e.id === dom)?.poule || null;
    for (const [k, v] of [["dom", dom], ["ext", ext]] as const) {
      if (!equipes.some(e => e.id === v) && !lireSource(v)) alertes.push(`Match ${idBrut} : « ${v} » (${k === "dom" ? "équipe 1" : "équipe 2"}) n'est pas une équipe connue.`);
    }
    matchs.push({
      id, phase, poule: phase === "poule" ? poule : null,
      heure: txt(champ(o, N_HEURE)).slice(0, 10) || null,
      terrain: txt(champ(o, N_TERRAIN)).replace(/^terrain\s*/i, "").slice(0, 30) || null,
      dom, ext, ordre: matchs.length + 1,
    });
  });

  // Équipes citées seulement dans les matchs
  if (!equipes.length) alertes.push("Aucune équipe trouvée dans le fichier.");
  if (!matchs.length) alertes.push("Aucun match trouvé dans le fichier.");
  const sansPoule = equipes.filter(e => !e.poule);
  if (sansPoule.length) alertes.push(`${sansPoule.length} équipe(s) sans poule : ${sansPoule.map(e => e.nom).join(", ")}.`);
  return { equipes, matchs, alertes };
}

function lettrePoule(p: string): string | null {
  const s = p.trim().toUpperCase();
  const r = /([A-H])$/.exec(s.replace(/^(POULE|GROUPE|GROUP|POOL)\s*/, ""));
  if (r) return r[1];
  const n = /(\d)$/.exec(s);
  return n && +n[1] >= 1 && +n[1] <= 8 ? String.fromCharCode(64 + +n[1]) : null;
}

/** « 1A », « 1er A », « 1er poule A », « Vainqueur QF1 », « V QF1 », « Perdant DF2 » → source interne */
function source(s: string, idsMatchs: Map<string, string>): string | null {
  const t = s.trim();
  const r = /^([1-8])\s*(?:er|ere|e|eme|ème|nd|nde|°)?\s*(?:de\s+)?(?:la\s+)?(?:poule|groupe|group)?\s*([A-H])$/i.exec(t);
  if (r) return `${r[1]}${r[2].toUpperCase()}`;
  const r2 = /^(?:poule|groupe|group)?\s*([A-H])\s*([1-8])$/i.exec(t);
  if (r2) return `${r2[2]}${r2[1].toUpperCase()}`;
  const bas = t.toLowerCase();
  for (const [prefixes, code] of [[["vainqueur", "gagnant", "winner", "vq", "v", "g", "w"], "V"], [["perdant", "loser", "p", "l"], "P"]] as const) {
    for (const pre of prefixes) {
      if (!bas.startsWith(pre)) continue;
      const reste = t.slice(pre.length).replace(/^\s*(?:du|de|of)?\s*(?:match)?\s*[:\-.]?\s*/i, "");
      const id = idsMatchs.get(norm(reste));
      if (id) return `${code}:${id}`;
    }
  }
  return null;
}
