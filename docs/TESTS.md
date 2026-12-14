# Checklist de tests (à cocher toi-même)

Fais-les dans l'ordre, après l'installation. Utilise **2 comptes de test** (ex. un avec ton Gmail, un avec une adresse `ton.gmail+test1@gmail.com`) et ton compte admin. Coche ☐ → ☑. Si un test échoue, note le message exact affiché.

## A. Connexion et comptes
- ☐ Inscription avec un nouvel email → message neutre « Si cette adresse peut être utilisée… » + lien « Renvoyer l'email ».
- ☐ Inscription avec un email **déjà** utilisé → exactement le même message (pas d'indication que le compte existe).
- ☐ Clic sur le lien de confirmation (dans le même navigateur) → tu es connecté.
- ☐ Connexion avec mauvais mot de passe → « Email ou mot de passe incorrect. »
- ☐ Connexion avec un compte non confirmé → message + bouton « Renvoyer l'email de confirmation ».
- ☐ « Mot de passe oublié » → email reçu → lien ouvert dans le **même navigateur** → formulaire du nouveau mot de passe.
  - ☐ mot de passe de 5 caractères → « trop court »
  - ☐ deux mots de passe différents → « pas identiques »
  - ☐ même mot de passe que l'ancien → « doit être différent de l'ancien »
  - ☐ lien utilisé une 2e fois ou trop vieux → « Ce lien a expiré… »
- ☐ Bouton Google → te connecte. Si Google n'est pas encore activé → message « pas encore activée » (pas de page d'erreur blanche).
- ☐ Tous les comptes ont un profil : lance `sql/02_verifier.sql` (0 compte sans profil).

## B. Quotas (très important)
- ☐ Visiteur non connecté : 3 formules puis blocage (« formules gratuites du jour »). Rechargement de la page : toujours bloqué.
- ☐ Compte gratuit : 3 par jour, compteur correct.
- ☐ Mensuel (voir Stripe plus bas) : « N restantes sur 150 pour cette période ».
- ☐ **Annuel : aucun compteur, aucun blocage** (génère 5 formules, vérifie que le texte dit « illimitées »).
- ☐ Admin : illimité.
- ☐ Anti-script : clique très vite 12 fois sur « Générer » (avec un compte annuel) → message « trop de demandes en peu de temps », puis ça repasse après une minute.

## C. Stripe (mode test, carte 4242 4242 4242 4242)
- ☐ Abonnement **mensuel** → retour sur le site, badge « Premium mensuel » en quelques secondes.
- ☐ Abonnement **annuel** (autre compte) → badge « Premium annuel » doré, formules illimitées.
- ☐ « Gérer mon abonnement » → portail → résilier → à la fin de période le compte repasse « gratuit » (en test, tu peux annuler « immédiatement » dans le Dashboard Stripe : *Customers* → l'abonnement → *Cancel*).
- ☐ Dans Stripe > Webhooks > ton endpoint : tous les envois sont « Succeeded » (200). Clique « Resend » sur un envoi : le profil ne change pas deux fois (idempotent).
- ☐ Carte refusée (`4000 0000 0000 0002`) → pas d'abonnement activé.

## D. Badges et profils
- ☐ Pseudo + avatar cliquables depuis le classement, les nouveautés et les messages → ouvre le profil, bouton « Retour » fonctionne.
- ☐ Profil : badges, descriptions, rang actuel, meilleur rang (avec mois), podiums, total, « Membre depuis JJ/MM/AAAA (…) » en bas à gauche.
- ☐ **Aucun email ni donnée Stripe** visible sur un profil ni dans le classement (clic droit → Inspecter → Réseau → regarde les réponses).
- ☐ Info-bulle de badge : survol (PC), clic/toucher (mobile), Tab + focus (clavier), Échap la ferme.
- ☐ Admin : sur un profil, boutons « Gérer les badges » et « Envoyer un message » ; invisibles pour un membre.
- ☐ Admin coche « Membre fidèle » + « Utilisateur actif » → la personne reçoit **un seul** message groupé, doré, avec une réponse possible ; décocher n'envoie rien.
- ☐ Le badge « Utilisateur certifié » ne dit pas « identité vérifiée ».

## E. Messagerie et pastilles
- ☐ Un membre ne peut pas écrire en premier (aucune zone d'écriture sans message d'admin).
- ☐ Admin envoie un message privé → pastille **rouge 1** sur l'enveloppe du membre (sans recharger la page, ou en ≤ 60 s).
- ☐ Ouvrir la page Messagerie ne marque **rien** comme lu ; cliquer sur un message le marque lu (la pastille baisse de 1).
- ☐ Le membre répond **une fois** ; la zone devient : « Vous pourrez répondre de nouveau lorsque l'administration vous aura envoyé un nouveau message. » Test de course : ouvre 2 onglets, réponds dans les deux en même temps → une seule réponse est enregistrée.
- ☐ Nouveau message d'admin → le droit de répondre revient.
- ☐ Admin voit la réponse dans *Messagerie > Boîte admin* ; peut y répondre.
- ☐ « Signaler ce message » → visible dans *Boîte admin* (« Voir ») → « Marquer comme traité ».
- ☐ Texte contenant `<script>` ou `<b>gras</b>` → affiché tel quel, rien ne s'exécute.
- ☐ Pastilles : 3 messages normaux → rouge 3 ; 1 message doré (badge/récompense) → **dorée 1** ; 3 normaux + 1 doré → **dorée 4**. Pastille rouge de *Nouveautés* = nombre de nouveautés non vues, disparaît en ouvrant la page.

## F. Publication (admin)
- ☐ Formulaire à 3 types : Nouveauté / Message système général / Message privé.
- ☐ **Nouveauté** : visible par tous, avec ton avatar, pseudo, badges, date et heure. Les anciennes annonces s'affichent avec « Équipe FormulaSnap ».
- ☐ **Message général** : fenêtre de confirmation → arrive à tous les comptes, **sans** zone de réponse. Renvoyer le même texte le même jour : « déjà envoyé », pas de doublon.
- ☐ **Privé** : à un pseudo, une seule réponse.
- ☐ Un membre (non admin) qui tente `fetch('/api/admin', …)` reçoit 403.
- ☐ Ancien lien `/#annonces` ouvre « Nouveautés ».

## G. Classement et récompense
- ☐ Classement : texte « Le premier du classement remporte 14 jours de générations illimitées ! », 3 badges TOP présentés, 100 places affichées (vides = « Place libre »), plus aucun « Hors concours ».
- ☐ Génère une même question 3 fois avec un compte connecté → le classement n'augmente que de 1 (pas de doublon).
- ☐ Simulation d'une fin de mois sans rien envoyer : `select public.finaliser_classement('AAAA-MM-01', false, true);` (mois terminé).
- ☐ Fin de mois réelle (ou `select public.tick();` le 1er) : 1er → message « Félicitations pour votre première place ! » + 14 jours illimités démarrés ; 2e et 3e → message + badge TOP. Relancer `tick()` : **aucun** nouveau message ni nouveau lot.
- ☐ Gagnant en abonnement mensuel : illimité pendant 14 jours **sans** baisser ses 150.
- ☐ Gagnant en abonnement annuel : message « mise en réserve » ; annule son abonnement dans Stripe (test) → le lot démarre tout seul + message.
- ☐ Deux victoires de suite : la 2e attend la fin de la 1re (jamais perdue).

## H. Emails (seulement si Resend est configuré)
- ☐ Un message admin → email reçu (sujet = titre) avec bouton vers la messagerie.
- ☐ Membre qui décoche les emails (Messagerie > Réglages) → plus d'email pour les messages non essentiels.
- ☐ `sql/02_verifier.sql` (bloc 10) : aucun `echec`.

## I. Sécurité rapide
- ☐ Navigateur déconnecté, console : `fetch('<url supabase>/rest/v1/profiles?select=*', {headers:{apikey:'<clé publique>'}})` → liste vide ou erreur (pas d'emails).
- ☐ Aucune clé `sb_secret_`, `sk-ant-`, `sk_live_` dans le dépôt GitHub (barre de recherche du dépôt).
- ☐ Les anciennes clés d'avant sont bien supprimées (étape 0).

## Fondateur (à faire à la main après installation)
- ☐ Lien couronne visible uniquement pour le Fondateur ; badge doré en premier sur son profil.
- ☐ Compte admin simple : pas de lien, `/api/fondateur` → 403.
- ☐ Changer un rôle sans code / avec mauvais code → refusé ; avec bon code + pseudo retapé → appliqué et noté au Journal.
- ☐ Suspendre un compte test : il ne peut plus générer ; « Lever la suspension » le débloque ; « Déconnecter » ferme ses sessions.
- ☐ Offrir un Premium à un compte gratuit : quota adapté, aucun paiement créé ; retirer le Premium.
- ☐ Badges : cases pré-cochées, décocher + enregistrer retire vraiment ; si la lecture échoue, « Enregistrer » est bloqué.
- ☐ Finances : chiffres Stripe réels (ou « indisponible »).

---

## Mise à jour FormulaSnap : tests ajoutés

| Fichier | Ce qu'il vérifie | Comment le lancer |
|---|---|---|
| `tests/04_formulasnap.sql` | Préférences par compte, remplacement du nom, drapeau officiel, usurpation impossible, cache de traduction, droits, nettoyage, suppression Fondateur (portées, anti-recréation, journal), droits SQL | `bash tests/lancer_sql_local.sh` (PostgreSQL local) |
| `tests/api_formulasnap.mjs` | Langue/séparateur des formules + vérification serveur, traduction (droits, budget, cache, panne, injection), signature officielle, contenus Fondateur, statut | copie `api/` et `lib/` à côté (comme `api_simule.mjs`), `node api_formulasnap.mjs` |
| `tests/playwright/*.cjs` | Navigateur réel (Chromium) : fonctionnel, matrice responsive 320→3840 px, débordements de toutes les pages, couverture des textes par langue, captures | `npm i --no-save playwright && npx playwright install chromium`, puis `node tests/playwright/fonctionnel.cjs` (idem pour les autres) |
| `tests/ui_jsdom.js` | Mis à jour (nouveau nom, 6 onglets Fondateur) | comme avant |

Aucun de ces tests ne touche à la vraie production ni n'envoie de vrai paiement.
