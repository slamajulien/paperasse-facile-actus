/**
 * Lancé à chaque publication (après « Merge ») : une actu encore marquée "a_verifier": true
 * vient d'être validée par Julien. On retire la marque et on met la date du jour
 * dans « verifie_le » et « publie_le ». Affiche « modifie » si le fichier a changé.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const chemin = join(import.meta.dirname, '..', 'actualites.json');
const fichier = JSON.parse(readFileSync(chemin, 'utf8')) as { actualites: Record<string, unknown>[] };
const aujourdhui = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' }); // AAAA-MM-JJ, heure de Paris

let nb = 0;
for (const actu of fichier.actualites) {
  if (actu.a_verifier === true) {
    delete actu.a_verifier;
    actu.verifie_le = aujourdhui;
    actu.publie_le = aujourdhui;
    nb++;
  }
}
if (nb > 0) {
  writeFileSync(chemin, JSON.stringify(fichier, null, 2) + '\n');
  console.log(`modifie : ${nb} actu(s) validée(s) le ${aujourdhui}.`);
} else {
  console.log('Aucune actu à dater.');
}
