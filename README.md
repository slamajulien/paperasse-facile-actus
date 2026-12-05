# Actus de Paperasse Facile

Les actualités affichées dans l'appli (« À la une »). Ce dépôt est **public** : n'importe qui peut le lire, seul le propriétaire peut le modifier.

- **Le fichier** : `actualites.json`. Chaque actu a une **source officielle** (`source`) et une **date de vérification** (`verifie_le`).
- **En ligne** : https://slamajulien.github.io/paperasse-facile-actus/actualites.json. L'appli le lit à chaque ouverture. Si elle n'y arrive pas, elle garde les dernières actus reçues.
- **Vérification automatique** : à chaque modification, `outils/verifier.mts` contrôle le fichier avec la même règle que l'appli. Si c'est rouge ❌, rien n'est publié.
- **Le robot de veille** (`outils/veille.mts`, chaque matin vers 7 h) lit les sites officiels de `outils/sources.json` et ouvre une **proposition** (onglet *Pull requests*) par nouvelle actu, avec un brouillon marqué `"a_verifier": true`. Rien n'est publié sans « Merge ». À la publication, `outils/dater.mts` retire la marque et met la date du jour.
- **Valider une actu proposée** : voir la note `docs/valider-les-actus.md` dans le dépôt de l'appli.

Le dossier `outils/` est généré depuis le dépôt de l'appli (`npm run exporter-actus -- <ce dossier>`) : ne pas le modifier ici à la main.
