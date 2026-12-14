# Mise à jour « Fondateur » — installation pas à pas

Cette mise à jour est **additive** : rien n'est supprimé, aucune donnée Supabase n'est réinitialisée.
Ne relance **pas** `01_migration.sql` (inutile). Tes scripts `05_correction_permissions` et `06_correction_badges` restent valables.

## Ordre à suivre
1. 🧑 **Sauvegarde** : Supabase → SQL Editor → `sql/00_sauvegarde.sql` → Run.
2. 🧑 **Base** : SQL Editor → colle **tout** `sql/07_fondateur.sql` → Run. Tu peux le relancer sans danger. Il accorde lui-même les droits (`service_role`) sur les nouvelles tables/fonctions/séquences.
3. 🧑 **Vérifier** : colle la fin de `sql/02_verifier.sql` (blocs 9 à 12) → compare avec les « ATTENDU ».
4. 🧑 **Premier Fondateur** (une seule fois) :
   `select public.premier_fondateur('Naru.Corporation000@gmail.com');`
   (autre méthode équivalente : `update public.profiles set role = 'founder' where email = 'Naru.Corporation000@gmail.com';`)
5. 🧑 **Vercel** → Settings → Environment Variables (champ **Value**) :
   - `FONDATEUR_CODE_SECURITE` = un code que tu inventes (8 caractères minimum). Obligatoire pour changer des rôles.
   - Facultatif (coût Anthropic) : `ANTHROPIC_PRIX_ENTREE_PAR_MILLION`, `ANTHROPIC_PRIX_SORTIE_PAR_MILLION`, `ANTHROPIC_DEVISE`, `ANTHROPIC_TAUX_VERS_DEVISE_STRIPE`.
   - `STRIPE_SECRET_KEY` doit déjà exister (c'est elle qui alimente les chiffres financiers).
6. 🧑 **GitHub** : remplace/crée les fichiers (tableau dans LISEZ-MOI). ⚠️ **`api/formule.js`** : tu as ta propre version corrigée ; la mienne ajoute la suspension, les statistiques et les journaux d'erreurs. Si tu gardes la tienne, ajoute-y au minimum la vérification de suspension (`suspension(etat)` → 403). Au moindre doute, garde une copie de ton ancien fichier avant de remplacer.
7. Vercel redéploie tout seul. Connecte-toi : le lien **Fondateur** (couronne) apparaît dans le menu.
8. 🧑 **Rotation des clés** : si tu ne l'as pas encore fait, remplace les clés `sb_secret_` et Anthropic qui ont été collées dans des conversations.

## Ce qui n'a PAS pu être testé réellement
Le vrai Supabase, le vrai Stripe (lecture des abonnements/factures), Resend, Google, le cron Vercel, et la suppression réelle des sessions (`auth.sessions`). Le reste a été testé en local (PostgreSQL 16 simulé, navigateur simulé, API simulée). Après installation, suis `docs/TESTS.md` (section Fondateur).

## Contrôle après installation (5 min)
- Connecté en Fondateur : onglets Vue d'ensemble / Graphiques / Finances / Utilisateurs / Journal s'affichent.
- Finances : si Stripe ne répond pas, tu vois « indisponible » (aucun chiffre inventé).
- Utilisateurs : ouvre un compte test → change son pseudo → vérifie qu'une ligne apparaît dans Journal.
- « Rôles et badges » : les badges possédés sont **déjà cochés** ; décoche-en un, enregistre, rouvre : il a disparu.
- Avec un compte admin simple : aucun lien Fondateur, et l'API répond 403.
