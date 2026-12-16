# Klerora - Projets

Application iPhone personnelle (web app installable) pour organiser projets, tâches et vie du foyer, à partager en famille.

**Installer sur l'iPhone :** ouvrir https://velkair.github.io/klerora-projets/ dans Safari, puis Partager → « Sur l'écran d'accueil ».

## Technique
- React + TypeScript + Vite, publié en un seul fichier HTML (+ icônes, manifest, service worker)
- Données locales (IndexedDB), fonctionnement hors connexion
- Synchronisation du foyer via Supabase (`supabase/schema.sql`), code d'invitation, temps réel
- Publication automatique sur GitHub Pages à chaque modification (`.github/workflows/deploy.yml`)
- Code rangé en `src/data` (modèles, base locale), `src/services` (règles métier, synchro), `src/ui` (composants et écrans)

GitHub héberge uniquement le code : aucune donnée personnelle n'est stockée dans ce dépôt.
