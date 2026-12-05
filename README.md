# Actus de Paperasse Facile

Les actualités affichées dans l'appli (« À la une »). Ce dépôt est **public** : n'importe qui peut le lire, seul le propriétaire peut le modifier.

- **Le fichier** : `actualites.json`. Chaque actu a une **source officielle** (`source`) et une **date de vérification** (`verifie_le`).
- **En ligne** : https://slamajulien.github.io/paperasse-facile-actus/actualites.json. L'appli le lit à chaque ouverture. Si elle n'y arrive pas, elle garde les dernières actus reçues.
- **Vérification automatique** : à chaque modification, `outils/verifier.mts` contrôle le fichier avec la même règle que l'appli. Si c'est rouge ❌, rien n'est publié.
- **Valider une actu proposée** : voir la note `docs/valider-les-actus.md` dans le dépôt de l'appli.

Le dossier `outils/` est généré depuis le dépôt de l'appli (`npm run exporter-actus -- <ce dossier>`) : ne pas le modifier ici à la main.
