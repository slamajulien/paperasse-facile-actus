/**
 * La forme des fichiers content/partenaires.json, assistant.json, lexique.json et actualites.json, et leur vérification.
 * Comme contenu-types.ts, ce fichier n'importe rien : le script scripts/verifier-contenu.mts l'utilise aussi.
 */
// Seulement des types (effacés au lancement) : le script Node peut lire ce fichier sans rien d'autre.
import type { Demarche, Profil, Theme } from './contenu-types';

// ---------- Partenaires ----------

export type CategoriePartenaire = 'logement' | 'banque' | 'assurance' | 'mutuelle' | 'energie' | 'emploi';
export const CATEGORIES: readonly CategoriePartenaire[] = ['logement', 'banque', 'assurance', 'mutuelle', 'energie', 'emploi'];

export type Categorie = { id: CategoriePartenaire; nom: string; description: string };

export type Partenaire = {
  id: string;
  categorie: CategoriePartenaire;
  nom: string;
  /** Une phrase : ce que le partenaire apporte. */
  accroche: string;
  avantages: string[];
  /** true tant qu'aucun partenariat n'est signé : la fiche est marquée « Exemple ». */
  exemple: boolean;
  /** Obligatoire pour un vrai partenaire (exemple: false) : son site, en https://. */
  lien?: string;
};

export type FichierPartenaires = { categories: Categorie[]; partenaires: Partenaire[] };

// ---------- Assistant ----------

export type LienAssistant =
  | { type: 'demarche'; demarche: string }
  | { type: 'etape'; demarche: string; etape: string }
  | { type: 'theme'; theme: Theme }
  | { type: 'partenaires'; categorie: CategoriePartenaire }
  | { type: 'dossier' }
  | { type: 'pretest'; pretest: string }
  /** Un site officiel, hors de l'appli (en https://). */
  | { type: 'externe'; libelle: string; url: string };

export type QuestionAssistant = {
  id: string;
  /** Le texte du bouton (« Je cherche un logement »). */
  bouton: string;
  /** true = bouton proposé dès l'ouverture de l'assistant. */
  principale?: boolean;
  /** Pour qui est le bouton. Absent = pour tout le monde. */
  pour_qui?: Profil[];
  /** true = bouton seulement pour les jeunes de la Région Sud. */
  region_sud?: boolean;
  /** Mots qui déclenchent cette réponse quand on tape une question (sans accents, en minuscules). */
  mots_cles: string[];
  /** Mots trop courants (« aide », « argent ») : ils comptent pour moitié et ne suffisent pas seuls. */
  mots_faibles?: string[];
  /** Ce que répond l'assistant. Il oriente, il n'affirme pas de montant ni de règle. */
  reponse: string;
  liens: LienAssistant[];
};

export type FichierAssistant = {
  bonjour: string;
  pas_trouve: string;
  /** Les sites proposés quand l'assistant ne trouve rien (sujet pas encore couvert). */
  pas_trouve_liens?: LienAssistant[];
  questions: QuestionAssistant[];
};

// ---------- Lexique : « c'est quoi… ? » ----------

export type Terme = {
  id: string;
  /** Le mot tel qu'on l'affiche (« Visale »). */
  mot: string;
  /** Les autres façons de l'écrire (sans accents, en minuscules) : « apl », « aide au logement »… */
  variantes: string[];
  /** L'explication, en une ou deux phrases simples. Sans montant. */
  definition: string;
  /** Où aller ensuite dans l'appli (facultatif). */
  lien?: LienAssistant;
  source: string;
  verifie_le: string;
};

export type FichierLexique = { termes: Terme[] };

// ---------- Mon dossier : les pièces justificatives ----------

export type GroupePiece = 'identite' | 'etudes' | 'revenus' | 'logement';
export const GROUPES_PIECES: readonly GroupePiece[] = ['identite', 'etudes', 'revenus', 'logement'];

export type Piece = {
  id: string;
  groupe: GroupePiece;
  nom: string;
  /** Ce que c'est, en une ou deux phrases. */
  explication: string;
  /** À quoi elle sert, quels avantages elle donne : une phrase par usage, chacune avec sa source. */
  a_quoi_ca_sert: { texte: string; source: string }[];
  /** Où l'obtenir, en une ou deux phrases. */
  ou_obtenir: string;
  /** Facultatif : le site officiel où l'obtenir. */
  lien?: { libelle: string; url: string };
  source: string;
  verifie_le: string;
  a_verifier: boolean;
  note_verification?: string;
};

export type FichierPieces = { groupes: { id: GroupePiece; nom: string }[]; pieces: Piece[] };

// ---------- Vérification ----------

const ID_VALIDE = /^[a-z0-9-]+$/;
const estTexte = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;

export function verifierPieces(brut: unknown, fichier = 'pieces.json'): string[] {
  const erreurs: string[] = [];
  const err = (m: string) => erreurs.push(`${fichier} : ${m}`);
  const f = (brut ?? {}) as Partial<FichierPieces>;
  if (!Array.isArray(f.groupes) || !Array.isArray(f.pieces)) return [`${fichier} : il faut deux listes, « groupes » et « pieces ».`];
  f.groupes.forEach((g, i) => {
    if (!GROUPES_PIECES.includes(g?.id) || !estTexte(g?.nom)) err(`groupe ${i + 1} : « id » (${GROUPES_PIECES.join(', ')}) et « nom » obligatoires.`);
  });
  const ids = new Set<string>();
  f.pieces.forEach((p, i) => {
    const nom = `pièce ${i + 1}${estTexte(p?.id) ? ` (${p.id})` : ''}`;
    if (!estTexte(p?.id) || !ID_VALIDE.test(p.id)) err(`${nom} : « id » manquant ou invalide.`);
    else if (ids.has(p.id)) err(`${nom} : « id » en double.`);
    else ids.add(p.id);
    if (!f.groupes!.some((g) => g.id === p?.groupe)) err(`${nom} : « groupe » inconnu.`);
    if (!estTexte(p?.nom) || !estTexte(p?.explication) || !estTexte(p?.ou_obtenir)) {
      err(`${nom} : « nom », « explication » et « ou_obtenir » obligatoires.`);
    }
    if (!Array.isArray(p?.a_quoi_ca_sert) || p.a_quoi_ca_sert.length === 0) {
      err(`${nom} : « a_quoi_ca_sert » obligatoire (au moins un usage).`);
    } else {
      p.a_quoi_ca_sert.forEach((u, j) => {
        if (!estTexte(u?.texte) || !u?.source?.startsWith('https://')) err(`${nom} : usage ${j + 1} : « texte » et « source » (https://) obligatoires.`);
      });
    }
    if (p?.lien !== undefined && !(estTexte(p.lien?.libelle) && p.lien?.url?.startsWith('https://'))) {
      err(`${nom} : « lien » doit être { libelle, url } avec une adresse en https://.`);
    }
    if (!(typeof p?.source === 'string' && p.source.startsWith('https://'))) err(`${nom} : « source » obligatoire, en https://.`);
    if (!estTexte(p?.verifie_le) || !/^\d{4}-\d{2}-\d{2}$/.test(p.verifie_le)) err(`${nom} : « verifie_le » obligatoire, au format AAAA-MM-JJ.`);
    if (typeof p?.a_verifier !== 'boolean') err(`${nom} : « a_verifier » doit valoir true ou false.`);
    if (p?.a_verifier === true && !estTexte(p.note_verification)) err(`${nom} : « note_verification » obligatoire quand « a_verifier » vaut true.`);
  });
  return erreurs;
}

/** Chaque pièce citée dans une étape doit exister dans le catalogue. */
export function verifierReferencesPieces(demarches: Demarche[], idsPieces: readonly string[]): string[] {
  return demarches.flatMap((d) =>
    d.etapes.flatMap((e) =>
      e.pieces
        .filter((id) => !idsPieces.includes(id))
        .map((id) => `${d.id} : étape « ${e.id} » : pièce « ${id} » inconnue (elle doit exister dans content/pieces.json).`),
    ),
  );
}

export function verifierPartenaires(brut: unknown, fichier = 'partenaires.json'): string[] {
  const erreurs: string[] = [];
  const err = (m: string) => erreurs.push(`${fichier} : ${m}`);
  const f = (brut ?? {}) as Partial<FichierPartenaires>;
  if (!Array.isArray(f.categories) || !Array.isArray(f.partenaires)) {
    return [`${fichier} : il faut deux listes, « categories » et « partenaires ».`];
  }
  f.categories.forEach((c, i) => {
    if (!CATEGORIES.includes(c?.id)) err(`catégorie ${i + 1} : « id » doit être l'un de : ${CATEGORIES.join(', ')}.`);
    if (!estTexte(c?.nom) || !estTexte(c?.description)) err(`catégorie ${i + 1} : « nom » et « description » obligatoires.`);
  });
  const ids = new Set<string>();
  f.partenaires.forEach((p, i) => {
    const nom = `partenaire ${i + 1}${estTexte(p?.id) ? ` (${p.id})` : ''}`;
    if (!estTexte(p?.id) || !ID_VALIDE.test(p.id)) err(`${nom} : « id » manquant ou invalide.`);
    else if (ids.has(p.id)) err(`${nom} : « id » en double.`);
    else ids.add(p.id);
    if (!f.categories!.some((c) => c.id === p?.categorie)) err(`${nom} : « categorie » inconnue.`);
    if (!estTexte(p?.nom) || !estTexte(p?.accroche)) err(`${nom} : « nom » et « accroche » obligatoires.`);
    if (!Array.isArray(p?.avantages) || !p.avantages.every(estTexte)) err(`${nom} : « avantages » doit être une liste de textes.`);
    if (typeof p?.exemple !== 'boolean') err(`${nom} : « exemple » doit valoir true ou false.`);
    if (p?.exemple === false && !(typeof p.lien === 'string' && p.lien.startsWith('https://'))) {
      err(`${nom} : un vrai partenaire (exemple: false) doit avoir un « lien » en https://.`);
    }
  });
  return erreurs;
}

type Cibles = { demarches: Demarche[]; themes: readonly string[]; categories: readonly string[]; pretests: readonly string[] };

/** Vérifie qu'un lien de l'assistant ou du lexique mène à une page qui existe. */
function verifierLien(l: LienAssistant | undefined, c: Cibles, ou: string, err: (m: string) => void) {
  if (l?.type === 'demarche' || l?.type === 'etape') {
    const d = c.demarches.find((x) => x.id === l.demarche);
    if (!d) err(`${ou} : démarche « ${l.demarche} » introuvable.`);
    else if (l.type === 'etape' && !d.etapes.some((e) => e.id === l.etape)) {
      err(`${ou} : étape « ${l.etape} » introuvable dans « ${l.demarche} ».`);
    }
  } else if (l?.type === 'theme') {
    if (!c.themes.includes(l.theme)) err(`${ou} : thème « ${l.theme} » inconnu.`);
  } else if (l?.type === 'dossier') {
    // Toujours valide : mène à l'écran Mon dossier.
  } else if (l?.type === 'pretest') {
    if (!c.pretests.includes(l.pretest)) err(`${ou} : pré-test « ${l.pretest} » inconnu.`);
  } else if (l?.type === 'partenaires') {
    if (!c.categories.includes(l.categorie)) err(`${ou} : catégorie de partenaires « ${l.categorie} » inconnue.`);
  } else if (l?.type === 'externe') {
    if (!estTexte(l.libelle) || !l.url?.startsWith('https://')) err(`${ou} : lien externe : « libelle » et « url » en https:// obligatoires.`);
  } else {
    err(`${ou} : « type » doit être demarche, etape, theme, partenaires, dossier, pretest ou externe.`);
  }
}

export function verifierAssistant(
  brut: unknown,
  demarches: Demarche[],
  themes: readonly string[],
  categories: readonly string[],
  pretests: readonly string[],
  fichier = 'assistant.json',
): string[] {
  const erreurs: string[] = [];
  const err = (m: string) => erreurs.push(`${fichier} : ${m}`);
  const cibles: Cibles = { demarches, themes, categories, pretests };
  const f = (brut ?? {}) as Partial<FichierAssistant>;
  if (!estTexte(f.bonjour) || !estTexte(f.pas_trouve)) err('« bonjour » et « pas_trouve » obligatoires.');
  (f.pas_trouve_liens ?? []).forEach((l, j) => verifierLien(l, cibles, `pas_trouve_liens, lien ${j + 1}`, err));
  if (!Array.isArray(f.questions) || f.questions.length === 0) return [...erreurs, `${fichier} : « questions » vide.`];
  const ids = new Set<string>();
  f.questions.forEach((q, i) => {
    const nom = `question ${i + 1}${estTexte(q?.id) ? ` (${q.id})` : ''}`;
    if (!estTexte(q?.id) || !ID_VALIDE.test(q.id)) err(`${nom} : « id » manquant ou invalide.`);
    else if (ids.has(q.id)) err(`${nom} : « id » en double.`);
    else ids.add(q.id);
    if (!estTexte(q?.bouton) || !estTexte(q?.reponse)) err(`${nom} : « bouton » et « reponse » obligatoires.`);
    if (!Array.isArray(q?.mots_cles) || q.mots_cles.length === 0 || !q.mots_cles.every(estTexte)) {
      err(`${nom} : « mots_cles » doit contenir au moins un mot.`);
    }
    if (!Array.isArray(q?.liens) || q.liens.length === 0) {
      err(`${nom} : « liens » doit contenir au moins un lien (l'assistant doit toujours orienter).`);
      return;
    }
    q.liens.forEach((l, j) => verifierLien(l, cibles, `${nom}, lien ${j + 1}`, err));
    if (q.mots_faibles !== undefined && (!Array.isArray(q.mots_faibles) || !q.mots_faibles.every(estTexte))) {
      err(`${nom} : « mots_faibles » doit être une liste de mots.`);
    }
    if (q.pour_qui !== undefined && (!Array.isArray(q.pour_qui) || q.pour_qui.length === 0)) err(`${nom} : « pour_qui » invalide.`);
  });
  return erreurs;
}

/** Vérifie le lexique : chaque mot a une explication, une source et une date, et ses liens mènent quelque part. */
// ---------- Actualités (« À la une » à l'Accueil) ----------

export type EtiquetteActu = 'nouveau' | 'nouvelle-regle' | 'rappel' | 'astuce';
export const ETIQUETTES_ACTU: readonly EtiquetteActu[] = ['nouveau', 'nouvelle-regle', 'rappel', 'astuce'];

export type Actualite = {
  id: string;
  /** Date de publication dans l'appli (AAAA-MM-JJ) : les plus récentes en premier. */
  publie_le: string;
  etiquette: EtiquetteActu;
  theme: Theme;
  titre: string;
  /** Deux ou trois phrases. */
  texte: string;
  /** Facultatif : seulement pour ces statuts. */
  pour_qui?: Profil[];
  /** Facultatif : seulement pour les jeunes de la Région Sud (jusqu'à 25 ans). */
  region_sud?: boolean;
  /** Facultatif : où mène la carte (étape, pré-test, site officiel…). */
  lien?: LienAssistant;
  source: string;
  verifie_le: string;
};

export type FichierActualites = { actualites: Actualite[] };

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function verifierActualites(
  brut: unknown,
  demarches: Demarche[],
  themes: readonly string[],
  categories: readonly string[],
  pretests: readonly string[],
  fichier = 'actualites.json',
): string[] {
  const erreurs: string[] = [];
  const err = (m: string) => erreurs.push(`${fichier} : ${m}`);
  const cibles: Cibles = { demarches, themes, categories, pretests };
  const f = (brut ?? {}) as Partial<FichierActualites>;
  if (!Array.isArray(f.actualites)) return [`${fichier} : il faut une liste « actualites ».`];
  const ids = new Set<string>();
  f.actualites.forEach((a, i) => {
    const nom = `actu ${i + 1}${estTexte(a?.id) ? ` (${a.id})` : ''}`;
    if (!estTexte(a?.id) || !ID_VALIDE.test(a.id)) err(`${nom} : « id » manquant ou invalide.`);
    else if (ids.has(a.id)) err(`${nom} : « id » en double.`);
    else ids.add(a.id);
    if (!estTexte(a?.publie_le) || !DATE.test(a.publie_le)) err(`${nom} : « publie_le » obligatoire, au format AAAA-MM-JJ.`);
    if (!ETIQUETTES_ACTU.includes(a?.etiquette)) err(`${nom} : « etiquette » doit être l'un de : ${ETIQUETTES_ACTU.join(', ')}.`);
    if (!themes.includes(a?.theme)) err(`${nom} : « theme » doit être l'un de : ${themes.join(', ')}.`);
    if (!estTexte(a?.titre) || !estTexte(a?.texte)) err(`${nom} : « titre » et « texte » obligatoires.`);
    if (a?.pour_qui !== undefined && (!Array.isArray(a.pour_qui) || a.pour_qui.length === 0)) err(`${nom} : « pour_qui » doit être une liste de statuts.`);
    if (!estTexte(a?.source) || !a.source.startsWith('https://')) err(`${nom} : « source » obligatoire, en https://.`);
    if (!estTexte(a?.verifie_le) || !DATE.test(a.verifie_le)) err(`${nom} : « verifie_le » obligatoire, au format AAAA-MM-JJ.`);
    if (a?.lien) verifierLien(a.lien, cibles, `${nom}, lien`, err);
  });
  return erreurs;
}

export function verifierLexique(
  brut: unknown,
  demarches: Demarche[],
  themes: readonly string[],
  categories: readonly string[],
  pretests: readonly string[],
  fichier = 'lexique.json',
): string[] {
  const erreurs: string[] = [];
  const err = (m: string) => erreurs.push(`${fichier} : ${m}`);
  const cibles: Cibles = { demarches, themes, categories, pretests };
  const f = (brut ?? {}) as Partial<FichierLexique>;
  if (!Array.isArray(f.termes) || f.termes.length === 0) return [`${fichier} : « termes » vide.`];
  const ids = new Set<string>();
  f.termes.forEach((t, i) => {
    const nom = `mot ${i + 1}${estTexte(t?.id) ? ` (${t.id})` : ''}`;
    if (!estTexte(t?.id) || !ID_VALIDE.test(t.id)) err(`${nom} : « id » manquant ou invalide.`);
    else if (ids.has(t.id)) err(`${nom} : « id » en double.`);
    else ids.add(t.id);
    if (!estTexte(t?.mot) || !estTexte(t?.definition)) err(`${nom} : « mot » et « definition » obligatoires.`);
    if (!Array.isArray(t?.variantes) || t.variantes.length === 0 || !t.variantes.every(estTexte)) {
      err(`${nom} : « variantes » doit contenir au moins une façon d'écrire le mot.`);
    }
    if (!estTexte(t?.source) || !t.source.startsWith('https://')) err(`${nom} : « source » obligatoire, en https://.`);
    if (!estTexte(t?.verifie_le) || !/^\d{4}-\d{2}-\d{2}$/.test(t.verifie_le)) err(`${nom} : « verifie_le » obligatoire, au format AAAA-MM-JJ.`);
    if (t?.lien) verifierLien(t.lien, cibles, `${nom}, lien`, err);
  });
  return erreurs;
}
