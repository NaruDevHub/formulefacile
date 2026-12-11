# FormuleFacile — mise à jour majeure

Tout est dans ce dossier. **Lis dans cet ordre** : ce fichier → `docs/INSTALLATION.md` (pas à pas, de A à Z) → `docs/TESTS.md` (liste de contrôle).
Les règles et décisions (quotas, récompense, sécurité, sauvegarde) sont dans `docs/REGLES_SECURITE_LIMITES.md`.

## Où mettre chaque fichier (GitHub)

| Fichier | Action |
|---|---|
| `index.html` | **REMPLACER** |
| `api/formule.js`, `api/statut.js`, `api/profil.js`, `api/webhook.js` | **REMPLACER** |
| `lib/serveur.js` | **REMPLACER** |
| `api/admin.js`, `api/cron.js`, `lib/emails.js` | **CRÉER** (nouveaux) |
| `vercel.json`, `.vercelignore`, `.gitignore`, `.env.example` | **CRÉER** (à la racine) |
| `api/checkout.js`, `api/portail.js`, `api/config.js`, `package.json`, `avatars/` | **GARDER** tels quels (aucun changement) |
| `sql/` | **Pas pour Vercel** : tu colles ces fichiers dans Supabase (voir l'installation). Tu peux aussi les mettre sur GitHub, ils ne contiennent aucun secret. |
| `docs/`, `tests/`, `LISEZ-MOI.md` | Facultatif (guides et tests). `.vercelignore` les empêche d'être publiés sur le site. |

Aucune clé secrète n'est dans ces fichiers (scan fait). Les vraies clés vont **uniquement** dans Vercel > Settings > Environment Variables.

## Ce qui change pour les gens

- Barre verte : à gauche **Compte** + **enveloppe** (messagerie), au centre le logo, à droite **Classement**, **Nouveautés**, **Abonnements** (couronne dorée gardée).
- Abonnement **annuel = illimité** (avant : 150 par erreur). Mensuel = 150 par période de facturation. Gratuit = 3 par jour. Admin = illimité. Tout est contrôlé **côté serveur**.
- **9 badges** (admin, premium annuel/mensuel, TOP #1/2/3, actif, certifié, fidèle) avec info-bulles.
- **Classement mensuel** figé chaque fin de mois (heure de Paris) + historique. Le 1er gagne **14 jours de générations illimitées** (file d'attente, annuel = mis en réserve).
- **Profils publics** cliquables (aucune donnée privée), **Nouveautés** (ex-Annonces) avec auteur, **messagerie** interne (une seule réponse après chaque message d'admin), pastilles rouge / **dorée**.
- Emails automatiques via Resend (optionnel, voir installation).

## Ce que j'ai réellement testé (et ce que je n'ai pas pu tester)

Tests lancés pendant ce travail, tous réussis : **62 vérifications SQL** sur un vrai PostgreSQL 16 (migration relancée 2 fois, installation neuve, 6 réponses simultanées → une seule acceptée, droits anon/membre, fuites de données, classement, lots, files, badges, emails), **57 vérifications de l’interface** (jsdom : barre, pastilles, badges, messagerie, XSS, profils, classement, erreurs d'authentification) + captures Chromium mobile/PC (aucun débordement), **28 vérifications des API** (quotas, annuel illimité, 429/503, droits admin, cron, webhook Stripe signé et rejoué).
Les scripts sont dans `tests/` (le test de base est faux-Supabase local : il ne touche jamais ta vraie base).

**Non testé** car impossible depuis ici : ta vraie base Supabase, la connexion Google, l'envoi réel d'emails, les paiements Stripe, le cron Vercel réel, Safari/Firefox/téléphone réels, le temps réel Supabase. Ils sont dans la checklist `docs/TESTS.md`.

## Tableau final

| Sujet | État |
|---|---|
| Quotas serveur (gratuit 3/j, mensuel 150/cycle, annuel illimité, admin illimité) | **Terminée** (testée) |
| Anti-abus (10 requêtes/min, budget global/jour, plafond de comptage classement) | **Terminée** (testée) |
| Badges + info-bulles + SVG | **Terminée** (testée) |
| Classement figé, historique, lots 14 jours, file, annuel en réserve | **Terminée** (testée sur Postgres) |
| Profils publics sans fuite | **Terminée** (testée) |
| Nouveautés, publication 3 types, droits admin serveur | **Terminée** (testée) |
| Messagerie, réponse unique anti-course, signalement | **Terminée** (testée) |
| Pastilles rouge / dorée | **Terminée** (testée) |
| Inscription neutre + renvoi, messages d'erreur du mot de passe | **Terminée** (testée avec un faux Supabase) ; **à vérifier en vrai** |
| Stripe idempotent | **Terminée** (testée avec signature) ; paiement réel **Non vérifié** |
| Connexion Google | **Config manuelle** (Google Cloud + Supabase) |
| Réglages Supabase Auth (URL, mot de passe 8) | **Config manuelle** |
| Emails (Resend) | **Config manuelle** ; envoi à tout le monde **Bloquée** sans nom de domaine acheté |
| Domaine `formulefacile.fr` | **Bloquée** : achat par un adulte (≈ 6 €) |
| Stripe en vrai (mode live) | **Bloquée** : compte Stripe au nom d'un adulte |
| Cron Vercel | **Config manuelle** (variable `CRON_SECRET`) ; rattrapage aussi à chaque visite |
| Rotation des anciennes clés exposées | **À faire par toi** (voir installation, étape 0) |
