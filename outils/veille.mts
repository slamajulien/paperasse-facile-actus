/**
 * Le robot de veille. Chaque matin (GitHub Actions, fichier .github/workflows/veille.yml) :
 * 1. il lit les flux RSS des sites officiels listés dans outils/sources.json ;
 * 2. il garde les actus récentes qui parlent de nos sujets (mots_cles) ;
 * 3. il ignore celles déjà publiées ou déjà proposées (même refusées) ;
 * 4. pour chacune, il ouvre une proposition (Pull Request) avec un brouillon marqué "a_verifier": true.
 * Rien n'est publié tant que Julien n'a pas cliqué sur « Merge ».
 *
 * Essai sur un ordinateur, sans rien créer sur GitHub :  node outils/veille.mts --essai
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { verifierActualites } from './annexes-types.ts';

const ESSAI = process.argv.includes('--essai');
const racine = join(import.meta.dirname, '..');
const lireJson = (chemin: string) => JSON.parse(readFileSync(join(racine, chemin), 'utf8'));
const config = lireJson('outils/sources.json');
const cibles = lireJson('outils/cibles.json');
const aujourdhui = new Date().toISOString().slice(0, 10);

type Trouvee = { sourceNom: string; titre: string; resume: string; lien: string; date: Date; presse?: boolean; vuDans?: string };

// ---------- Petits outils ----------

/** « Étudiant·es, l'APL ! » → « etudiant es l apl » : pour comparer des mots sans accents ni majuscules. */
function normaliser(texte: string): string {
  return ` ${texte
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()} `;
}
const contientUn = (texte: string, mots: string[]) => mots.some((m) => texte.includes(` ${normaliser(m).trim()} `));

function decoder(texte: string): string {
  return texte
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;|&rsquo;|&#8217;/g, '’')
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, '&')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const champ = (bloc: string, nom: string) => bloc.match(new RegExp(`<${nom}[^>]*>([\\s\\S]*?)</${nom}>`))?.[1];

/** Retire les « traceurs » d'adresse (?xtor=RSS-111…) pour reconnaître une actu déjà vue. */
function nettoyerLien(lien: string): string {
  const u = new URL(decoder(lien));
  for (const p of [...u.searchParams.keys()]) if (p.startsWith('xtor') || p.startsWith('utm_')) u.searchParams.delete(p);
  return u.toString();
}

const branchePour = (lien: string) => `proposition/${createHash('sha1').update(lien).digest('hex').slice(0, 10)}`;

function idPour(titre: string, pris: Set<string>): string {
  const base = normaliser(titre).trim().split(' ').slice(0, 7).join('-').slice(0, 50).replace(/-+$/, '') || 'actu';
  let id = base;
  for (let n = 2; pris.has(id); n++) id = `${base}-${n}`;
  return id;
}

/** Les 2 premières phrases du résumé officiel, 300 caractères au plus. */
function deuxPhrases(texte: string): string {
  const phrases = texte.match(/[^.!?]+[.!?]+/g) ?? [texte];
  let r = phrases.slice(0, 2).join(' ').trim();
  if (r.length > 300) r = `${r.slice(0, 297).replace(/\s+\S*$/, '')}…`;
  return r || 'À résumer en 2 phrases à partir de la source.';
}

function deviner(texte: string): { theme: string; pour_qui?: string[] } {
  const theme = contientUn(texte, config.themes.logement) ? 'logement' : contientUn(texte, config.themes.emploi) ? 'emploi' : 'aides';
  const pourQui = [
    ...(contientUn(texte, ['etudiant', 'etudiants', 'etudiante', 'etudiantes', 'boursier', 'boursiers', 'crous']) ? ['etudiant'] : []),
    ...(contientUn(texte, ['apprenti', 'apprentis', 'alternance', 'alternant', 'alternants']) ? ['alternant'] : []),
  ];
  return pourQui.length > 0 ? { theme, pour_qui: pourQui } : { theme };
}

const lancer = (cmd: string, args: string[]) => execFileSync(cmd, args, { cwd: racine, encoding: 'utf8' }).trim();

// ---------- 1. Lire les flux ----------

type Source = { nom: string; url: string; tout: boolean; presse?: boolean; type?: 'page' | 'bing'; liens?: string; base?: string; max?: number };

const UA_NAVIGATEUR = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36';
const meta = (html: string, nom: string) =>
  decoder(html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${nom}["'][^>]+content=["']([^"']*)["']`, 'i'))?.[1] ?? html.match(new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]+(?:property|name)=["']${nom}["']`, 'i'))?.[1] ?? '');

/** Sites sans flux RSS : on lit la page « actualités », puis chaque article (titre, résumé, date). */
async function lirePage(source: Source): Promise<Trouvee[]> {
  const liste = await fetch(source.url, { headers: { 'User-Agent': UA_NAVIGATEUR }, signal: AbortSignal.timeout(20000) });
  if (!liste.ok) throw new Error(`réponse ${liste.status}`);
  const html = await liste.text();
  const motif = new RegExp(source.liens ?? '$^');
  const liens = [...new Set([...html.matchAll(/href="([^"#?]+)"/g)].map((m) => m[1]).filter((h) => motif.test(h)))]
    .map((h) => (h.startsWith('http') ? h : new URL(h, source.base ?? source.url).toString()))
    .slice(0, source.max ?? 6);
  const trouvees: Trouvee[] = [];
  for (const lien of liens) {
    try {
      const r = await fetch(lien, { headers: { 'User-Agent': UA_NAVIGATEUR }, signal: AbortSignal.timeout(20000) });
      if (!r.ok) continue;
      const page = await r.text();
      const titre = meta(page, 'og:title') || decoder(page.match(/<title>([\s\S]*?)<\/title>/i)?.[1] ?? '');
      const dateTexte = meta(page, 'article:published_time') || page.match(/<time[^>]+datetime="([^"]+)"/i)?.[1] || page.match(/"datePublished"\s*:\s*"([^"]+)"/)?.[1];
      if (!titre) continue;
      trouvees.push({ sourceNom: source.nom, titre, resume: meta(page, 'og:description') || meta(page, 'description'), lien: nettoyerLien(lien), date: dateTexte ? new Date(dateTexte) : new Date() });
    } catch {
      // une page illisible : on passe à la suivante
    }
  }
  return trouvees;
}

async function lireFlux(source: Source): Promise<Trouvee[]> {
  if (source.type === 'page') return lirePage(source);
  const reponse = await fetch(source.url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (veille Paperasse Facile)' },
    signal: AbortSignal.timeout(20000),
  });
  if (!reponse.ok) throw new Error(`réponse ${reponse.status}`);
  const xml = await reponse.text();
  const blocs = xml.match(/<item[\s>][\s\S]*?<\/item>/g) ?? [];
  return blocs.flatMap((bloc) => {
    const titre = decoder(champ(bloc, 'title') ?? '');
    const lien = champ(bloc, 'link');
    const dateTexte = champ(bloc, 'pubDate') ?? champ(bloc, 'dc:date');
    if (!titre || !lien || !dateTexte) return [];
    // Flux « Bing Actualités » (pour les sites de l'État qui bloquent les robots) : la vraie adresse est dans « url= ».
    const vraiLien = lien.includes('bing.com/news/apiclick') ? decodeURIComponent(lien.match(/[?&;]url=([^&]+)/)?.[1] ?? '') : lien;
    if (!vraiLien) return [];
    // Les communiqués de presse (nominations, budgets…) parlent rarement à un étudiant : on les saute.
    const categories = (bloc.match(/<category[^>]*>[\s\S]*?<\/category>/g) ?? []).map((c) => decoder(c));
    if (categories.some((c) => (config.categories_exclues as string[]).includes(c))) return [];
    return [{ sourceNom: source.nom, titre, resume: decoder(champ(bloc, 'description') ?? '') || decoder(champ(bloc, 'content:encoded') ?? ''), lien: nettoyerLien(vraiLien), date: new Date(decoder(dateTexte)), presse: source.presse }];
  });
}

/** Presse : on lit l'article et on cherche la page officielle qu'il cite. Si on la trouve, c'est elle qui devient la source. */
const HOTES_OFFICIELS = /^(?:[a-z0-9-]+\.)*(gouv\.fr|service-public\.fr|caf\.fr|francetravail\.fr|ameli\.fr|visale\.fr|actionlogement\.fr|maregionsud\.fr|lescrous\.fr|urssaf\.fr|msa\.fr|legifrance\.gouv\.fr)$/;
async function suivreLeLienOfficiel(t: Trouvee): Promise<void> {
  try {
    const r = await fetch(t.lien, { headers: { 'User-Agent': UA_NAVIGATEUR }, signal: AbortSignal.timeout(20000) });
    if (!r.ok) return;
    const page = await r.text();
    const officiel = [...page.matchAll(/href="(https:\/\/[^"#]+)"/g)]
      .map((m) => m[1])
      .find((u) => {
        const x = new URL(u);
        return HOTES_OFFICIELS.test(x.hostname) && x.pathname.length > 8 && !/legifrance|\.pdf$/.test(u);
      });
    if (!officiel) return;
    const op = await fetch(officiel, { headers: { 'User-Agent': UA_NAVIGATEUR }, signal: AbortSignal.timeout(20000) });
    if (!op.ok) return;
    const html = await op.text();
    t.vuDans = t.lien;
    t.lien = nettoyerLien(officiel);
    t.resume = meta(html, 'og:description') || meta(html, 'description');
    t.presse = false;
  } catch {
    // pas grave : la proposition garde le lien de l'article
  }
}

// ---------- 2. Ce qui est déjà connu ----------

function dejaConnus(): { liens: Set<string>; branches: Set<string> } {
  const actus = lireJson('actualites.json').actualites as { source: string }[];
  const liens = new Set(actus.map((a) => nettoyerLien(a.source)));
  let branches = new Set<string>();
  if (!ESSAI) {
    const prs = JSON.parse(lancer('gh', ['pr', 'list', '--state', 'all', '--limit', '1000', '--json', 'headRefName']));
    branches = new Set(prs.map((p: { headRefName: string }) => p.headRefName));
  }
  return { liens, branches };
}

// ---------- 3. Proposer ----------

function proposer(t: Trouvee, actu: Record<string, unknown>) {
  const branche = branchePour(t.lien);
  lancer('git', ['switch', '-c', branche, 'origin/main']);
  const fichier = lireJson('actualites.json');
  fichier.actualites.unshift(actu);
  writeFileSync(join(racine, 'actualites.json'), JSON.stringify(fichier, null, 2) + '\n');
  lancer('git', ['add', 'actualites.json']);
  lancer('git', ['commit', '-m', `Actu proposée : ${t.titre}`]);
  lancer('git', ['push', '-u', 'origin', branche]);
  const corps = (t.presse ? [
    '## 📰 Actu repérée dans la presse',
    '',
    `**Article** : ${t.lien} (${t.sourceNom}, ${t.date.toISOString().slice(0, 10)})`,
    '',
    '⚠️ **Ne publie jamais un lien de presse.** Lis l’article, puis cherche la **page officielle** qui confirme (service-public.gouv.fr, etudiant.gouv.fr, caf.fr, francetravail.fr, maregionsud.fr…).',
    'Si tu la trouves : édite `actualites.json`, remplace `"source"` par la page officielle, écris `"titre"` et `"texte"` toi-même (ou demande à Claude : « Réécris les actus à valider »), puis Merge.',
    'Si tu ne la trouves pas, ou si l’info est douteuse : **Close pull request**. La pastille reste ❌ rouge tant que la source est un journal.',
    '',
    `**Titre de l’article** : ${actu.titre}`,
    '',
    `**Thème** : ${actu.theme}`,
  ] : [
    '## 🤖 Actu proposée par le robot de veille',
    ...(t.vuDans ? ['', `📰 Repérée dans la presse : ${t.vuDans} — le robot a suivi le lien officiel cité dans l’article (c’est lui, la source).`] : []),
    '',
    `**Titre** : ${actu.titre}`,
    '',
    `**Texte** : ${actu.texte}`,
    '',
    `**Thème** : ${actu.theme}${actu.pour_qui ? ` · **Pour** : ${(actu.pour_qui as string[]).join(', ')}` : ' · **Pour** : tout le monde'}`,
    '',
    `**Source** : ${t.lien} (${t.sourceNom}, ${t.date.toISOString().slice(0, 10)})`,
    '',
    '---',
    '### À faire (2 minutes)',
    '1. **Ouvre la source** et vérifie que c’est vrai et utile pour un étudiant ou un alternant.',
    '2. Le texte est **copié du site officiel** : réécris `"titre"` et `"texte"` (onglet *Files changed* → **…** → *Edit file*). Ne touche jamais à `"id"`. Le thème et « pour qui » sont devinés : corrige-les si besoin.',
    '',
    '   **Les règles d’une bonne actu** :',
    '   - **Titre** : moins de 70 caractères, ce qui change pour l’étudiant (pas le nom de la loi).',
    '   - **Texte** : 2 phrases, au **tutoiement**. Phrase 1 = ce qui change. Phrase 2 = pour qui, ou quoi faire.',
    '   - **Aucun** montant, date ou condition qui n’est pas écrit dans la source.',
    '   - Pas de jargon sans explication (« la Caf, c’est… »).',
    '   - Exemple : « La loi du 21 novembre 2026 prolonge de 2 ans l’encadrement des loyers. Il ne s’applique que dans certaines villes : regarde la source pour savoir si la tienne est concernée. »',
    '',
    '   💡 Plus simple : dans une session Claude, demande « **Réécris les actus à valider** ». Claude lit la source et corrige le brouillon ; il te reste à relire et à cliquer sur Merge.',
    '3. **Merge pull request** pour publier (la date de vérification se met toute seule), ou **Close pull request** pour refuser.',
    '',
    'Mode d’emploi complet : `docs/valider-les-actus.md` dans le dépôt de l’appli.',
  ]).join('\n');
  lancer('gh', ['pr', 'create', '--base', 'main', '--head', branche, '--title', `Actu proposée : ${t.titre}`, '--body', corps]);
  // Une proposition créée par le robot ne lance pas seule la vérification : on la lance à la main (pastille ✅/❌).
  lancer('gh', ['workflow', 'run', 'publier.yml', '--ref', branche]);
  lancer('git', ['switch', 'main']);
}

// ---------- Le programme ----------

const { liens, branches } = dejaConnus();
const limite = Date.now() - config.jours_max * 24 * 3600 * 1000;
const candidates: Trouvee[] = [];

for (const source of config.sources) {
  try {
    const trouvees = await lireFlux(source);
    const gardees = trouvees.filter((t) => {
      const texte = normaliser(`${t.titre} ${t.resume}`);
      return (
        t.date.getTime() >= limite &&
        (source.tout || contientUn(texte, config.mots_cles)) &&
        !contientUn(texte, config.mots_exclus) &&
        !liens.has(t.lien) &&
        !branches.has(branchePour(t.lien))
      );
    });
    console.log(`${source.nom} : ${trouvees.length} actus lues, ${gardees.length} nouvelles qui nous concernent.`);
    candidates.push(...gardees);
  } catch (e) {
    console.warn(`⚠️ ${source.nom} illisible aujourd'hui (${(e as Error).message}). On réessaiera demain.`);
  }
}

// Une même actu peut être sur 2 sites : on garde la première vue.
const vues = new Set<string>();
const triees = candidates
  .sort((a, b) => b.date.getTime() - a.date.getTime())
  .filter((t) => {
    const cle = normaliser(t.titre);
    if (vues.has(cle)) return false;
    vues.add(cle);
    return true;
  })
  ;
// Les sites officiels d'abord ; la presse n'a droit qu'à 2 pistes par jour pour ne pas noyer le reste.
const choisies = [
  ...triees.filter((t) => !t.presse).slice(0, config.propositions_max_par_jour),
  ...triees.filter((t) => t.presse).slice(0, config.pistes_presse_max_par_jour ?? 2),
];

for (const t of choisies) if (t.presse) await suivreLeLienOfficiel(t);

const ids = new Set<string>((lireJson('actualites.json').actualites as { id: string }[]).map((a) => a.id));
let nb = 0;
for (const t of choisies) {
  const actu = {
    id: idPour(t.titre, ids),
    publie_le: aujourdhui,
    etiquette: 'nouveau',
    ...deviner(normaliser(`${t.titre} ${t.resume}`)),
    titre: t.titre,
    // Presse : on ne recopie rien de l'article, juste une piste à vérifier sur un site officiel.
    texte: t.presse ? 'À écrire : retrouve la page officielle (service-public.gouv.fr, etudiant.gouv.fr, caf.fr…) et mets son adresse dans « source ».' : deuxPhrases(t.resume),
    source: t.lien,
    verifie_le: aujourdhui,
    a_verifier: true,
  };
  // Le brouillon doit passer la même vérification que l'appli, sinon on ne le propose pas.
  const erreurs = verifierActualites({ actualites: [actu] }, cibles.demarches, cibles.themes, cibles.categories, cibles.pretests);
  if (erreurs.length > 0) {
    console.warn(`⚠️ Brouillon invalide, ignoré : ${t.titre}\n- ${erreurs.join('\n- ')}`);
    continue;
  }
  ids.add(actu.id);
  if (ESSAI) {
    console.log(`\n[essai] Proposerait : ${JSON.stringify(actu, null, 2)}`);
  } else {
    proposer(t, actu);
    console.log(`✓ Proposée : ${t.titre}`);
  }
  nb++;
}
console.log(`\n${nb} proposition(s) ${ESSAI ? 'en essai (rien créé)' : 'ouverte(s) sur GitHub'}.`);
