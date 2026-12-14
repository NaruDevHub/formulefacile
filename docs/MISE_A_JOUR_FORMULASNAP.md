# FormulaSnap : mise à jour internationale et changement d'identité

Cette mise à jour est **additive** : le site actuel est conservé, aucune donnée Supabase n'est supprimée ni réinitialisée,
aucun produit/prix Stripe n'est recréé, aucune clé n'est changée. Ne relance **ni** `01_migration.sql` **ni** `07_fondateur.sql` **ni** tes scripts 05/06.

## Ce qui est nouveau
- Le site s'appelle **FormulaSnap** partout où le public le voit (titres, aperçus de partage, messages système, emails, pages légales, noms de badges et d'offres).
- **6 langues** pour le site : Français, English, Español, Deutsch, Italiano, Português (choix mémorisé dans le navigateur ET sur le compte).
- **Langue de la formule** indépendante de la langue du site (ex. site en français, formule avec les noms de fonctions allemands), logiciel Excel / Google Sheets, séparateur ( ; ou , ) en option avancée. La génération est faite côté serveur dans la bonne syntaxe, puis **vérifiée** côté serveur (une seule correction automatique si besoin).
- **Traduction automatique** des annonces et messages enregistrés dans Supabase (original toujours conservé, bouton « Voir le texte original »).
- **Badge vert OFFICIEL** uniforme (Nouveautés, messagerie, récompenses, notifications) et choix « Moi / Équipe FormulaSnap (OFFICIEL) » à la publication.
- Onglet Fondateur **« Contenus officiels »** : voir et supprimer annonces et messages système, avec confirmation qui précise la portée.
- **Thème clair / sombre** (le clair reste le thème par défaut et garde le design actuel).
- Barre du haut qui ne se chevauche plus (corrigé aussi pour l'ancienne version : le bug existait sur ordinateur en Fondateur et sur petits écrans).

## 1. Fichiers à mettre sur GitHub (dans cet ordre de dossiers)

Légende : **NOUVEAU** = n'existe pas encore chez toi. **REMPLACER** = écrase la version actuelle. Tous les fichiers sont complets (aucun extrait).

| Fichier | Emplacement | Action | Rôle |
|---|---|---|---|
| `index.html` | racine | REMPLACER | Tout le site (nouveau nom, langues, thème, traduction, contenus officiels, correction du bandeau) |
| `i18n.js` | racine | **NOUVEAU** | Moteur de langues + dictionnaire (661 textes × 5 langues) |
| `robots.txt` | racine | **NOUVEAU** | Consignes pour les moteurs de recherche |
| `sitemap.xml` | racine | **NOUVEAU** | Plan du site (adresse `https://formulasnap.com/`) |
| `og-image.png` | racine | **NOUVEAU** | Image d'aperçu quand on partage le lien (1200×630) |
| `api/traduire.js` | `api/` | **NOUVEAU** | Traduction côté serveur (12ᵉ et dernière fonction autorisée par l'offre gratuite Vercel : n'en ajoute plus) |
| `api/formule.js` | `api/` | REMPLACER | ⚠️ voir l'avertissement ci-dessous |
| `api/admin.js` | `api/` | REMPLACER | Signature « Équipe » (officiel), ménage des traductions |
| `api/fondateur.js` | `api/` | REMPLACER | Actions « contenus » et « contenu_supprimer » |
| `api/statut.js` | `api/` | REMPLACER | Renvoie les préférences du compte |
| `api/cron.js` | `api/` | REMPLACER | Ménage quotidien des traductions orphelines |
| `api/config.js` | `api/` | REMPLACER | Renvoie `SITE_URL` (lien canonique) |
| `api/profil.js` | `api/` | REMPLACER | Pseudos réservés « formulasnap », « narucorp » |
| `lib/langues.js` | `lib/` | **NOUVEAU** | Noms de fonctions par langue, séparateurs, vérification serveur |
| `lib/traduction.js` | `lib/` | **NOUVEAU** | Moteur de traduction (cache, budget, validation) |
| `lib/emails.js` | `lib/` | REMPLACER | Emails dans la langue de la personne, expéditeur « FormulaSnap » |
| `sql/08_formulasnap.sql` | `sql/` | **NOUVEAU** | Migration Supabase (voir §2) |
| `sql/02_verifier.sql` | `sql/` | REMPLACER | Contrôles non destructifs (blocs 13 à 18 ajoutés) |
| `.env.example` | racine | REMPLACER | Modèle des variables (sans secret) |
| `docs/`, `tests/`, `LISEZ-MOI.md` | | facultatif | Guides et tests |

**À ne pas toucher** : `api/checkout.js`, `api/portail.js`, `api/webhook.js`, `api/ping.js`, `lib/serveur.js`, `lib/finance.js`, `package.json`, `vercel.json`, `.vercelignore`, `avatars/`.
(`package.json` s'appelle encore « formulefacile » : c'est un identifiant technique interne, invisible du public. On ne le change pas.)

⚠️ **`api/formule.js`** : tu avais corrigé ta propre version après ma livraison précédente et je ne vois pas ces corrections. **Garde une copie de ton fichier avant de le remplacer.** Ma version contient les nouveautés (langue de formule, séparateur, vérification serveur, une correction automatique). Si ton fichier contenait des corrections à toi, reporte-les dans le mien (cherche ce que tu avais modifié) ; en cas de doute, envoie-moi ton fichier.
Même précaution pour tes scripts SQL 05/06 : ils restent valables, je n'y touche pas.

## 2. Supabase : un seul script à lancer

1. 🧑 **Sauvegarde** : SQL Editor → colle `sql/00_sauvegarde.sql` → Run.
2. 🧑 SQL Editor → colle **tout** `sql/08_formulasnap.sql` → Run. Il est **rejouable** sans danger (idempotent) : testé en l'appliquant deux fois de suite. Il s'arrête tout seul avec un message clair si les scripts 01 et 07 n'ont pas été lancés avant.
3. 🧑 Colle la **fin** de `sql/02_verifier.sql` (blocs 13 à 18, à partir de « APRÈS 08_formulasnap.sql ») et compare avec les « ATTENDU ». Ces requêtes ne modifient rien.

Ce que 08 fait (rien n'est supprimé) : ajoute 5 colonnes de préférences à `profiles` ; ajoute `langue_origine` à `messages` et `annonces` et `officiel` à `annonces` (les annonces d'équipe existantes passent « officielles » d'après `auteur_id` vide, pas d'après un texte) ; crée les tables `traductions` et `messages_supprimes` ; crée la fonction `maj_preferences` (membres) et les fonctions de traduction / contenus officiels (serveur uniquement) ; remplace `mes_messages` et `liste_nouveautes` (elles renvoient 2 colonnes en plus : `officiel` et `langue_origine`). Les droits sont accordés explicitement au `service_role` sans ouvrir plus que nécessaire (RLS conservé ; les visiteurs gardent exactement 7 fonctions).

Rien n'est réécrit dans tes anciens messages/annonces : l'ancien nom « FormuleFacile » est remplacé **à l'affichage** pour les contenus de l'équipe (annonces, messages système/admin). Les messages personnels des membres ne sont jamais modifiés.

## 3. Variables d'environnement (Vercel → Settings → Environment Variables)

| Nom | Rôle | Où | Obligatoire ? |
|---|---|---|---|
| `TRADUCTION_BUDGET_JOUR` | Nombre max de **nouvelles** traductions IA par jour pour tout le site (une traduction déjà faite est réutilisée gratuitement). Défaut 400 | Production et Test | Optionnel |
| `SITE_URL` | Adresse publique (sans `/` final). Reste `https://formulefacile.vercel.app` **jusqu'à ce que formulasnap.com fonctionne** | Production et Test | Déjà existante : à changer **plus tard** (§5) |
| `EMAIL_FROM` | Ex. `FormulaSnap <contact@formulasnap.com>` (domaine vérifié chez Resend) | Production | Optionnel (sans domaine vérifié, laisse comme avant) |

Aucune autre variable nouvelle. La traduction utilise ta clé `ANTHROPIC_API_KEY` existante. Rien de secret dans les fichiers.

## 4. Ce que TU dois changer toi-même (je n'y ai pas accès)

| Où | Quoi | Obligatoire ? |
|---|---|---|
| **Stripe** | Renommer (nom d'affichage, description) les produits en « FormulaSnap Premium mensuel / annuel ». **Ne crée aucun nouveau produit/prix** et ne change aucun identifiant `price_...`. Nom de l'entreprise dans Réglages → Informations publiques si tu le souhaites | Recommandé |
| **Vercel** | Renommer le projet si tu veux (l'adresse technique `...vercel.app` peut changer : voir §6) ; variables du §3 | Optionnel |
| **Supabase** | Renommer le projet si tu veux (l'URL du projet ne change pas). Authentication → URL Configuration : voir §5 | Optionnel / voir §5 |
| **GitHub** | Renommer le dépôt si tu veux (GitHub redirige l'ancien nom). Vercel suit automatiquement | Optionnel |
| **Registrar** (là où est acheté le domaine) | Voir §5 | Pour le nouveau domaine |
| **Google Cloud** (connexion Google) | Seulement si tu utilises la connexion Google : voir §5 | Seulement si Google actif |
| **Resend** (emails) | Seulement si tu changes l'expéditeur : domaine vérifié | Optionnel |

## 5. Connecter formulasnap.com **sans casser le site** (à faire par un adulte pour l'achat)

Pendant tout ce temps, `https://formulefacile.vercel.app` continue de fonctionner. **N'invalide jamais l'ancienne adresse.**

1. 🧑 (adulte) Acheter `formulasnap.com` chez un registrar.
2. 🧑 Vercel → ton projet → Settings → Domains → *Add* `formulasnap.com` (et `www.formulasnap.com`). Vercel affiche les enregistrements DNS à créer (A / CNAME). Ajoute-les dans la zone DNS du registrar. Attends que Vercel affiche « Valid Configuration ». Choisis dans Vercel quelle adresse est la principale (l'autre redirige).
3. 🧑 **Seulement quand `https://formulasnap.com` s'ouvre** et affiche le site :
   - Vercel → Environment Variables : `SITE_URL` = `https://formulasnap.com` → **Redeploy**. (Cette variable sert aux retours de paiement Stripe, au portail d'abonnement, aux liens dans les emails.)
   - Supabase → Authentication → URL Configuration : **Site URL** = `https://formulasnap.com` ; dans **Redirect URLs** **garde** `https://formulefacile.vercel.app/**` et **ajoute** `https://formulasnap.com/**` (et `https://www.formulasnap.com/**` si tu l'utilises). Sans ça, les liens de confirmation / mot de passe oublié échouent.
   - Google Cloud (seulement si la connexion Google est active) → Identifiants → ton client OAuth → *Origines JavaScript autorisées* : ajoute `https://formulasnap.com`. L'*URI de redirection* reste celle de Supabase (`https://<ton-projet>.supabase.co/auth/v1/callback`) : elle ne change pas.
   - Stripe → Développeurs → Webhooks : le point de terminaison `.../api/webhook` **peut rester sur l'ancienne adresse** tant qu'elle fonctionne. Si tu le déplaces, **crée** le nouveau point de terminaison (`https://formulasnap.com/api/webhook`) avant de supprimer l'ancien, et mets à jour `STRIPE_WEBHOOK_SECRET` (il change par point de terminaison). Stripe → Portail client : aucune adresse en dur dans mon code (elle vient de `SITE_URL`).
   - Resend (si utilisé) : ajoute et vérifie le domaine, puis `EMAIL_FROM`.
4. Les anciennes adresses continuent de marcher (aucun code ne les bloque). Le site ne contient aucune adresse en dur à part le sitemap, le robots.txt et l'image d'aperçu qui pointent vers `formulasnap.com` : tant que le domaine n'est pas connecté, l'aperçu de partage (image) ne s'affichera pas sur l'ancienne adresse. Ce n'est qu'esthétique.

## 6. Tester SANS risquer la production (très important)

Ne mélange jamais les clés ni les projets de test et de production.
1. 🧑 GitHub : mets les fichiers sur la branche **`stripe-test`** (pas `main`). Vercel crée une adresse d'aperçu pour cette branche.
2. 🧑 Utilise le projet Supabase **de test** (ou une copie) pour lancer `08_formulasnap.sql` d'abord là. Les clés Stripe de cette branche doivent être `sk_test_...` : aucun vrai paiement.
3. 🧑 Vérifie la liste du §7 sur l'adresse d'aperçu.
4. 🧑 Quand tout est bon : lance `08_formulasnap.sql` sur la **production** (après sauvegarde), puis fusionne `stripe-test` dans `main` (ou remplace les fichiers sur `main`).
Les fichiers du dossier `tests/` n'envoient jamais rien vers la vraie production.

## 7. Vérifier que rien n'a cassé (10 minutes)
- Visiteur : la page d'accueil s'affiche comme avant (clair par défaut). Génère une formule (3 par jour).
- Change la langue (globe en haut à droite) : tout se traduit sans recharger, le texte que tu tapais reste. Recharge : la langue et le thème sont gardés.
- « Langue de la formule » = Deutsch → la formule utilise SUMME / WENN et `;`. « Options avancées » → séparateur.
- Connecté gratuit puis Premium : quotas inchangés (3/jour, 150/mois, illimité annuel). Les traductions ne consomment **aucun** essai.
- Connecte-toi sur un autre navigateur : ta langue et ton thème sont retrouvés.
- Nouveautés : une annonce d'équipe affiche le bouclier + « Équipe FormulaSnap » + badge vert OFFICIEL ; une annonce personnelle garde ton pseudo et tes badges, sans OFFICIEL.
- Messagerie : récompense/message système = OFFICIEL ; message d'un admin = personnel. En anglais : texte traduit + « Show original text ».
- Fondateur → onglet **Contenus officiels** : liste, suppression avec confirmation (portée affichée). Un admin ordinaire n'a pas cet onglet et l'API répond 403.
- Classement, profils, badges, abonnements, pages légales : comme avant.
- Stripe test : un paiement de test fonctionne et le retour arrive sur le bon site.

## 8. Retour en arrière (si quelque chose ne va pas)
- **Site** : Vercel → Deployments → ouvre le déploiement précédent → « Promote to Production » (ou « Redeploy »). 30 secondes.
- **Base** : `08_formulasnap.sql` est additif ; l'ancien code continue de marcher avec la nouvelle base (seule différence : `mes_messages` et `liste_nouveautes` renvoient deux colonnes de plus, ignorées par l'ancien site). Tu n'as donc **normalement rien à défaire** dans Supabase. Si tu dois vraiment revenir à l'état d'avant, utilise la sauvegarde faite avant le §2 (`sql/99_restauration.sql`). Ne supprime pas les colonnes à la main.
- Pour couper seulement la traduction automatique : mets `TRADUCTION_BUDGET_JOUR` à `1` (les originaux restent affichés).

## 9. Ce qui a vraiment été testé, et ce qui ne l'a pas été

| Élément | Résultat | Nature du test |
|---|---|---|
| Base PostgreSQL (migration 08, appliquée 2 fois, tests 04 : 75 contrôles ; tests 03 : 162 ; scénarios 02) | ✅ réussi | **Réel** (PostgreSQL 16 local, faux schéma Supabase) |
| API (formule/langues/vérification, traduction, droits, budget, panne, signature officielle, contenus Fondateur, statut) | ✅ 43 nouveaux contrôles + 90 anciens | Automatisé, services externes **simulés** |
| Interface (jsdom, ancien jeu de tests mis à jour) | ✅ réussi | Automatisé |
| Interface dans un vrai navigateur **Chromium** : langues, thème, mémorisation, compte, traduction, OFFICIEL, Contenus, publication (29 contrôles) | ✅ réussi | Automatisé, API simulées |
| Responsive : 6 rôles × 11 largeurs (320 à 3840 px) × clair/sombre × langues (198 cas) : aucun défilement horizontal, aucun chevauchement du bandeau, aucune erreur JS ; 320 mesures sur toutes les pages (Fondateur) | ✅ réussi | Automatisé, **Chromium seulement** |
| Captures (PC Fondateur clair/sombre, iPhone 14 Pro, Android, tablette) | ✅ fournies | **Émulation** Chromium (profils d'appareils), pas de vrais appareils |
| Firefox, Safari (WebKit), Edge, Android/iOS réels | ❌ **non testés** | Non disponibles dans mon environnement. Le code utilise du HTML/CSS/JS standard, mais je ne peux pas l'affirmer |
| Supabase réel, Stripe réel, Resend, Google, cron Vercel, API Anthropic réelle (qualité des traductions et des formules) | ❌ **non testés** | À vérifier chez toi avec §6 et §7 |

## 10. Limites et choix à connaître
- **Pages légales** (mentions, conditions, confidentialité) : le texte juridique reste en **français**, seule version contraignante, avec un bandeau traduit dans les 5 autres langues. Je n'ai pas inventé de traduction juridique ni d'identité légale (« FormulaSnap est un produit de Naru Corporation (Naru Corp) » est affirmé tel quel : corrige-le si la structure juridique réelle est différente). Je peux les traduire sur demande, à faire relire.
- **Interface Fondateur/administration** : traduite (textes, libellés, erreurs, KPI). Certains messages d'erreur renvoyés tels quels par le serveur (ex. la raison d'une panne Stripe) restent en français.
- **Messages de l'équipe** : considérés comme écrits en **français** (`langue_origine = 'fr'`) ; ils sont traduits pour les autres langues. Un message d'une autre langue est détecté par le modèle.
- **Traduction** : repose sur l'API Anthropic (clé serveur existante). Le titre et le texte du message (rien d'autre : ni email, ni pseudo) peuvent donc être envoyés à ce prestataire ; la politique de confidentialité l'indique. En cas de panne, de budget atteint ou de réponse suspecte, l'original reste affiché.
- **SEO** : une seule adresse pour toutes les langues (pas de pages dupliquées), balise `lang`, titres/descriptions/aperçus traduits **par JavaScript**, lien canonique, sitemap, robots.txt. Je ne garantis ni l'indexation ni que Google utilise les versions traduites ; pas de balises `hreflang` car il n'existe pas d'adresses par langue.
- Le titre principal « Ta formule Excel, en français. » est conservé en français par fidélité au design existant ; il est traduit dans les autres langues.
- Les prix « 4,99 € » et « 39 € » sont affichés avec la mise en forme de la langue ; les montants réels (Stripe) ne changent pas.
- Clés à faire tourner si ce n'est pas encore fait : les clés `sb_secret_` et Anthropic qui ont été collées dans des conversations. Achat du domaine, Stripe en réel et mentions légales : à faire avec un adulte.
