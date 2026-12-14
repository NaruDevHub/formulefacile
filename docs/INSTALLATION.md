# Installation de A à Z

Compte ~1 h 30. Fais les étapes **dans l'ordre**. Ne saute pas la sauvegarde.
Légende : 🧑 = tu cliques toi-même · ⚠️ = point d'attention.

## Étape 0 — Changer les clés qui ont fuité (10 min)

Tu as collé dans des conversations/captures ta clé secrète Supabase (`sb_secret_…`) et ta clé Anthropic (`sk-ant-…`). Elles sont à considérer comme **publiques** : à remplacer.

1. 🧑 **Supabase** → ton projet → *Settings* → *API Keys* → onglet des clés secrètes → **Create new secret key** → copie-la → **Delete** l'ancienne.
2. 🧑 **Anthropic** (console.anthropic.com) → *API keys* → **Create Key** → copie-la → supprime l'ancienne (menu ⋯ → Delete).
3. 🧑 **Vercel** → ton projet → *Settings* → *Environment Variables* → modifie `SUPABASE_SECRET_KEY` et `ANTHROPIC_API_KEY` (champ **Value**, jamais le champ Key) → **Save**.
4. Ne colle plus jamais une clé secrète dans une conversation, un fichier ou GitHub. Le dépôt est public.

## Étape 1 — Sauvegarde (5 min)

1. 🧑 Supabase → *SQL Editor* → *New query* → colle `sql/00_sauvegarde.sql` → **Run**. Ça copie tes tables dans un schéma `sauvegarde_AAAAMMJJ` (rien n'est modifié).
2. 🧑 En plus : *Table Editor* → table `profiles` → bouton d'export **CSV** (garde le fichier chez toi). Idem `stats_mensuelles` et `annonces`.
3. Pour restaurer un jour : `sql/99_restauration.sql`.

## Étape 2 — Mise à jour de la base (5 min)

1. 🧑 *SQL Editor* → *New query* → colle **tout** `sql/01_migration.sql` → **Run**. Résultat attendu : un tableau final (profils, mois_finalises…) et aucune erreur rouge. Tu peux le relancer sans danger.
   - ⚠️ Par défaut, **le mois dernier** compte pour la première récompense : le premier (hors admin) du classement du mois dernier reçoit ses 14 jours dès l'installation, et les 3 premiers reçoivent leur badge TOP. Les mois encore plus anciens sont seulement rangés dans l'historique, sans message ni lot.
   - Si tu préfères commencer seulement à partir du mois en cours, **avant de coller le fichier**, dans `01_migration.sql` remplace la ligne `values ('recompenses_depuis', date_trunc('month', (now() at time zone 'Europe/Paris') - interval '1 month')::date::text)` par `values ('recompenses_depuis', date_trunc('month', now() at time zone 'Europe/Paris')::date::text)`.
2. 🧑 Colle `sql/02_verifier.sql` → **Run** → compare avec les « ATTENDU » écrits dans le fichier (0 compte sans profil, aucune table sans RLS, `anon` ne lit pas `profiles`).
3. 🧑 Mets ton compte admin si ce n'est pas déjà fait : `update public.profiles set role = 'admin' where email = 'Naru.Corporation000@gmail.com';`
4. 🧑 Supabase → *Authentication* → *Users* : tous tes comptes doivent avoir un profil (le script les a rattrapés).

## Étape 3 — Réglages « Authentication » de Supabase (10 min)

🧑 *Authentication* → *URL Configuration* :
- **Site URL** : `https://formulefacile.vercel.app` (puis ton domaine plus tard).
- **Redirect URLs** : ajoute `https://formulefacile.vercel.app/**` (et `https://formulasnap.com/**` plus tard).

🧑 *Authentication* → *Sign In / Providers* → **Email** :
- *Confirm email* : activé (les gens doivent confirmer leur adresse).
- *Minimum password length* : **8**.

⚠️ Les emails d'authentification (confirmation, mot de passe oublié) partent par défaut du service de test de Supabase, très limité en nombre d'emails et pas fait pour du vrai public (à vérifier dans *Authentication → Emails → SMTP Settings*). Quand tu auras un domaine, branche **Resend** en SMTP (étape 5) pour que ça marche pour tout le monde.

## Étape 4 — Connexion Google (20 min)

« Unsupported provider: provider is not enabled » veut dire que Google n'est pas activé dans Supabase. Le site affiche maintenant un message clair, mais il faut l'activer :

1. 🧑 https://console.cloud.google.com → **New project** (nom : FormulaSnap).
2. 🧑 *APIs & Services* → *OAuth consent screen* → **External** → nom de l'app, ton email (support + développeur) → *Scopes* : `email`, `profile`, `openid` → enregistre. Clique **Publish app** (statut « In production »), sinon seuls les « testeurs » peuvent se connecter.
3. 🧑 *Credentials* → **Create credentials** → **OAuth client ID** → type **Web application** :
   - *Authorized JavaScript origins* : `https://formulefacile.vercel.app` (+ ton domaine plus tard)
   - *Authorized redirect URIs* : `https://tlhrkitwxjfuugsflsma.supabase.co/auth/v1/callback`
   - Copie le **Client ID** et le **Client secret**.
4. 🧑 Supabase → *Authentication* → *Sign In / Providers* → **Google** → active → colle Client ID et Client secret → **Save**.
5. Test : bouton « Continuer avec Google » sur le site. ⚠️ Le secret Google est une clé secrète : ne le colle nulle part ailleurs.

## Étape 5 — Emails automatiques (optionnel, 30 min + domaine)

Le site fonctionne **sans** emails : tout arrive dans la messagerie. Les emails sont un plus.

**Contrainte importante** : Resend n'envoie à des adresses quelconques que depuis **un nom de domaine que tu as vérifié**. Sans domaine, il ne peut envoyer qu'à l'adresse de ton propre compte Resend (c'est ce que dit sa documentation, à confirmer au moment du test). Tant que `formulasnap.com` n'est pas acheté :
- laisse `RESEND_API_KEY` **vide** dans Vercel → aucun email ne part, rien n'est bloqué ;
- ⚠️ avant d'activer plus tard, vide la file ancienne pour ne pas renvoyer de vieux messages : `update public.emails_a_envoyer set statut = 'ignore' where statut in ('attente','echec');`

Avec un domaine (acheté par un adulte, ≈ 6 à 15 €/an selon le registrar) :
1. 🧑 https://resend.com → compte → **Domains** → *Add Domain* `formulasnap.com`.
2. 🧑 Resend te donne des lignes DNS (SPF en TXT, DKIM, et une pour le « return path »). Chez ton registrar (là où le domaine est acheté) → gestion DNS (zone DNS) de `formulasnap.com` → *Ajouter une entrée* : recopie chaque ligne exactement (type, nom, valeur). Clique **Verify** dans Resend (quelques minutes à quelques heures).
3. 🧑 Ajoute un **DMARC** (TXT, nom `_dmarc`) : `v=DMARC1; p=none; rua=mailto:Naru.Corporation000@gmail.com` (« p=none » = surveillance sans rien bloquer ; tu durciras plus tard).
4. 🧑 Resend → **API Keys** → *Create* (accès « Sending ») → copie.
5. 🧑 Vercel : `RESEND_API_KEY` = la clé, `EMAIL_FROM` = `FormulaSnap <contact@formulasnap.com>`, `EMAIL_PLAFOND_JOUR` = `90` → redéploie.
6. (Optionnel) Supabase → *Authentication → SMTP Settings* → *Enable custom SMTP* : host `smtp.resend.com`, port `465`, user `resend`, mot de passe = la clé Resend, expéditeur = ton `EMAIL_FROM`.

Limites du plan gratuit Resend (vérifiées lors de ce travail) : **100 emails par jour, 3 000 par mois**. Au-delà l'envoi est mis en pause (pas de facture). Le site s'arrête à 90/jour et réessaie le lendemain : rien n'est perdu, les messages restent sur le site. Un email en panne ne bloque jamais un message du site (jusqu’à 5 essais espacés, puis marqué « echec »).

## Étape 6 — GitHub (10 min)

1. 🧑 Ouvre https://github.com/NaruDevHub/formulefacile → *Add file* → *Upload files*.
2. Glisse les fichiers selon le tableau de `LISEZ-MOI.md` (remplacer / créer). Pour le dossier `api/` et `lib/`, ouvre le dossier sur GitHub avant d'uploader pour que les fichiers y atterrissent.
3. Message de commit : « Mise à jour majeure » → **Commit changes**.
4. Vérifie qu'aucun fichier `.env` n'est envoyé (seul `.env.example` est autorisé).

## Étape 7 — Vercel : variables d'environnement (10 min)

🧑 Vercel → ton projet → *Settings* → *Environment Variables*. **Key** = le nom, **Value** = la valeur. Coche Production + Preview.

| Key | Value |
|---|---|
| `SUPABASE_URL` | `https://tlhrkitwxjfuugsflsma.supabase.co` |
| `SUPABASE_SECRET_KEY` | ta **nouvelle** clé `sb_secret_…` |
| `ANTHROPIC_API_KEY` | ta **nouvelle** clé `sk-ant-…` |
| `SITE_URL` | `https://formulefacile.vercel.app` |
| `SEL_IP` | une phrase longue au hasard |
| `CRON_SECRET` | 32 caractères au hasard ou plus (un générateur de mots de passe fait l'affaire) |
| `STRIPE_*` | voir étape 8 |
| `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_PLAFOND_JOUR` | voir étape 5 (sinon ne pas créer) |
| `DEBIT_MAX`, `BUDGET_JOUR_GLOBAL` | facultatifs (10 par minute / 3 000 par jour) |

Puis *Deployments* → le dernier → ⋯ → **Redeploy** (obligatoire pour que les variables soient prises en compte).

**Tâche planifiée** : `vercel.json` déclare un passage par jour (04:00 UTC) sur `/api/cron`. Vercel l'authentifie avec `CRON_SECRET`. Sur le plan gratuit (Hobby) : **une fois par jour maximum, avec une précision d'environ une heure**. Le site rattrape aussi à chaque visite. Pour des fins de mois à l'heure près : `sql/04_pg_cron_optionnel.sql`. Test : Vercel → *Settings → Cron Jobs* → **Run**.

## Étape 8 — Stripe en mode TEST (30 min)

Stripe en vrai (argent réel) demande un compte au nom d'un **adulte**. Teste tout en mode test d'abord, c'est sans argent et sans identité.

1. 🧑 dashboard.stripe.com → active **Test mode** (interrupteur en haut).
2. *Product catalog* → crée « Premium mensuel » (4,99 €/mois, récurrent) et « Premium annuel » (39 €/an, récurrent). Copie chaque **Price ID** (`price_…`).
3. *Developers* → *API keys* → **Secret key** de test (`sk_test_…`).
4. *Developers* → *Webhooks* → *Add endpoint* → URL `https://formulefacile.vercel.app/api/webhook` → événements : `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted` → copie le **Signing secret** (`whsec_…`).
5. *Settings* → *Billing* → *Customer portal* → active-le (mode test).
6. Vercel : `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_MENSUEL`, `STRIPE_PRICE_ANNUEL` → redéploie.
7. Carte de test : `4242 4242 4242 4242`, date future, CVC quelconque. Scénarios dans `docs/TESTS.md`.
8. Passage en vrai (plus tard, avec un parent) : même chose en désactivant Test mode, avec les clés `sk_live_…`/`whsec_…`/nouveaux `price_…`.

## Étape 9 — Quand tu achètes le domaine

Mets à jour : `SITE_URL` (Vercel), *Site URL* + *Redirect URLs* (Supabase), *Authorized JavaScript origins* (Google), l'URL du webhook (Stripe), `EMAIL_FROM`, les mentions légales si besoin. Redéploie.

## Étape 10 — Tests

Fais la checklist `docs/TESTS.md`.
