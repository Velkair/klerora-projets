# Loop 01 — Mes projets

Application iPhone personnelle (web app installable) pour centraliser projets, tâches et organisation du quotidien.

**Installer sur l'iPhone :** ouvrir https://velkair.github.io/loop-01/ dans Safari, puis Partager → « Sur l'écran d'accueil ».

## Technique
- React + TypeScript + Vite, publié en un seul fichier HTML (+ icônes, manifest, service worker)
- Données locales (IndexedDB), fonctionnement hors connexion
- Publication automatique sur GitHub Pages à chaque modification (`.github/workflows/deploy.yml`)
- Code rangé en `src/data` (modèles, base locale), `src/services` (règles métier), `src/ui` (composants et écrans)

GitHub héberge uniquement le code : aucune donnée personnelle n'est stockée dans ce dépôt.

## Version 0.1.0
Accueil personnalisable, Projets, Tâches (sous-tâches, récurrences, filtres, recherche), thème clair/sombre, export/restauration.
