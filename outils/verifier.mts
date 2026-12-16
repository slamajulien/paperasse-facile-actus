/**
 * Vérifie actualites.json avec exactement la même règle que l'appli (outils/annexes-types.ts).
 * Lancement : node outils/verifier.mts   (Node 24 ou plus)
 * En cas d'erreur, le script échoue : la pastille devient rouge sur GitHub et rien n'est publié.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { verifierActualites } from './annexes-types.ts';

const racine = join(import.meta.dirname, '..');
const cibles = JSON.parse(readFileSync(join(racine, 'outils', 'cibles.json'), 'utf8'));

let brut: unknown;
try {
  brut = JSON.parse(readFileSync(join(racine, 'actualites.json'), 'utf8'));
} catch (e) {
  console.error(`✗ actualites.json illisible : ${(e as Error).message}`);
  console.error('  Astuce : une virgule en trop ou un guillemet oublié suffit à casser le fichier.');
  process.exit(1);
}

const sources = JSON.parse(readFileSync(join(racine, 'outils', 'sources.json'), 'utf8'));
const refuses: string[] = sources.sites_presse_refuses_comme_source ?? [];
const erreursPresse = ((brut as { actualites?: { id?: string; source?: string }[] }).actualites ?? []).flatMap((a) => {
  const hote = (a.source ?? '').replace(/^https:\/\/(www\.)?/, '').split('/')[0];
  return refuses.some((r) => hote === r || hote.endsWith(`.${r}`))
    ? [`actu ${a.id} : la source est un journal (${hote}). Remplace-la par la page officielle.`]
    : [];
});
const erreurs = erreursPresse.concat(verifierActualites(brut, cibles.demarches, cibles.themes, cibles.categories, cibles.pretests));
const nb = (brut as { actualites?: unknown[] }).actualites?.length ?? 0;
if (erreurs.length > 0) {
  console.error(`✗ ${erreurs.length} problème(s) :\n- ${erreurs.join('\n- ')}`);
  process.exit(1);
}
console.log(`✓ actualites.json est valide (${nb} actus).`);
