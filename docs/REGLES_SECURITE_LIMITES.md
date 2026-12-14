# Règles, décisions, sécurité et limites

## 1. Quotas (appliqués par le serveur, pas par le navigateur)

| Compte | Limite | Remise à zéro |
|---|---|---|
| Visiteur / gratuit | 3 par jour | à minuit, heure de Paris |
| Premium mensuel | 150 | à chaque renouvellement Stripe (le compteur est lié à la date de fin de période) |
| Premium annuel | **illimité** | — |
| Administrateur | illimité | — |
| Gagnant du classement (14 jours) | illimité, **non décompté** des 150 d'un abonné mensuel | — |

**Anti-abus sans plafond caché par personne** : (1) 10 requêtes maximum par minute et par personne (ou par IP pour les visiteurs), pour les illimités aussi ; (2) un **budget global** de 3 000 requêtes IA par jour pour tout le site (les admins passent toujours) afin de protéger ta facture Anthropic : s'il est atteint, tout le monde reçoit « très sollicité, réessaie demain » ; (3) une demande hors sujet ou en erreur n'est ni décomptée ni comptée au classement. Les deux nombres se règlent avec `DEBIT_MAX` et `BUDGET_JOUR_GLOBAL`. Les CGU et la page Abonnements précisent que « illimité » = usage normal.

## 2. Classement, badges TOP, récompense

- Mois = mois civil **à Paris**. Seules comptent les demandes **réussies** de comptes connectés **avec pseudo**, une même question une seule fois par jour, plafond de **300 comptées par jour et par personne**.
- Égalité : celui qui a atteint son score **en premier** passe devant.
- Figé à la fin du mois (`classements_finaux`) : rang final de chacun conservé pour toujours (meilleur rang, podiums).
- **TOP #1/#2/#3** = les 3 premiers du mois précédent, affichés pendant tout le mois suivant (calculés depuis l'historique, pas de manipulation à faire).
- **Récompense** (1er seulement) : 14 jours illimités.
  - Gratuit : démarre tout de suite. Mensuel : démarre tout de suite (non décompté des 150).
  - **Annuel : mise en réserve**, démarre automatiquement quand l'abonnement annuel s'arrête sans renouvellement (le webhook Stripe et le rattrapage s'en occupent).
  - Plusieurs victoires : **file d'attente**, une seule récompense active à la fois, jamais perdue, jamais dupliquée (contrainte unique par personne et par mois).
- **Administrateurs et Fondateurs** : ils concourent au classement comme tout le monde (mêmes règles, mêmes lots, aucun avantage). L'ancien « hors concours » est supprimé. Seuls les 100 premiers comptes réels sont classés ; les places vides sont juste affichées « Place libre ».
- **Automatisation** : `tick()` (SQL) finalise tous les mois terminés qui ne l'étaient pas (rattrapage), active les lots, nettoie les données techniques. Il est appelé par le cron Vercel (1×/jour), par chaque visite du site (au plus toutes les 10 min) et par Stripe. Sans risque de doublon (verrous + clés uniques).
- Messages automatiques : 1re / 2e / 3e place, démarrage de la réserve ; badges manuels envoyés au nom de l'admin qui les donne (une réponse possible), groupés s'il y en a plusieurs ; retirer un badge n'envoie rien.

## 3. Historique : ce qui peut ou non être retrouvé

Rien n'est inventé. `stats_mensuelles` existe depuis la mise en place du classement : les mois qui y figurent sont rangés dans l'historique (`mois_finalises.historique = true` pour les plus anciens, sans message ni lot). Avant la création de ce tableau, **aucune donnée n'existait** : meilleur rang, podiums et total n'incluent que les mois enregistrés. Les compteurs `usage` (par jour ou par cycle) ne concernent que les gratuits/mensuels, sont des compteurs de limite et pas de l'historique : ils ne sont pas utilisés pour reconstruire le classement. Les formules d'un administrateur ou d'un annuel avant ce jour n'ont pas été comptées ailleurs.

## 4. Sécurité

- **`profiles` (emails, Stripe) n'est jamais exposée** : aucun droit pour les visiteurs, un membre ne lit que sa propre ligne, personne ne peut modifier un profil depuis le navigateur (impossible de se donner le rôle admin). Les profils publics passent par `profil_public()` qui ne renvoie ni identifiant, ni email, ni Stripe (testé).
- Toutes les tables sensibles ont la RLS activée **et** les droits retirés (`revoke`). Chaque fonction est interdite par défaut puis ouverte au cas par cas (`sql/02_verifier.sql` te montre la liste).
- Actions admin : vérifiées côté serveur (`/api/admin`) **et** côté base (`envoyer_admin`, `gerer_badges` refusent un non-admin).
- Identité « FormulaSnap — Système officiel » : le type d'expéditeur vient de la base, pas du texte ; les pseudos « admin », « système », « officiel », « support »… sont interdits aux non-admins.
- Rendu des messages : uniquement du texte (aucun HTML interprété) → pas de XSS (testé).
- Webhook Stripe : signature obligatoire + idempotence (table `stripe_evenements`). Un abonnement actif au prix inconnu ne donne aucun avantage.
- `/api/cron` exige `CRON_SECRET` (comparaison à temps constant).
- **Clés** : `.env.example` ne contient que des modèles. Scan fait sur tout le dossier : aucune clé secrète. À faire : étape 0 de l'installation (révoquer les anciennes). Pour vérifier sur GitHub : barre de recherche du dépôt, cherche `sb_secret`, `sk-ant`, `sk_live`. Si une clé est déjà dans l'historique Git, **la révoquer suffit** (la supprimer du fichier ne l'efface pas de l'historique).
- Réinitialisation de mot de passe : le lien doit être ouvert **dans le même navigateur** que la demande (flux PKCE, plus sûr) ; sinon le site l'explique.

## 5. Sauvegarde et restauration

`sql/00_sauvegarde.sql` avant toute migration (copie datée dans un schéma privé) + export CSV. Restauration ciblée : `sql/99_restauration.sql`. La migration est non destructive et relançable. Pour les sauvegardes automatiques complètes de Supabase, il faut un plan payant (*Database → Backups*) : vérifie dans ton tableau de bord.

## 6. Optimisation et pagination

Classement limité à 100 lignes ; nouveautés par 10 ; messages par 20 (boutons « voir plus ») ; index sur les messages par personne, les non lus, les nouveautés ; le temps réel écoute uniquement ta ligne (`user_id = toi`) ; sondage de secours toutes les 60 s uniquement si l'onglet est visible ; nettoyage automatique des tables techniques (limites de débit, budget, empreintes). Les messages généraux créent une ligne par compte : très bien jusqu'à quelques dizaines de milliers de comptes.

## 7. Stripe : ce qui exige le titulaire légal

Compte Stripe live, vérification d'identité, IBAN, éventuelle micro-entreprise/SIRET, TVA : doivent être au nom d'un **adulte** (un parent tant que tu es mineur). Les CGU actuelles disent « sans TVA selon le régime de l'éditeur » : à faire valider par la personne titulaire. Tout le mode test est faisable seul. Je ne suis pas juriste : fais relire les CGU avant de vendre pour de vrai.

## Rôles (Fondateur / Administrateur)
- Hiérarchie vérifiée par le serveur **et** par la base (déclencheur qui bloque toute écriture de rôle hors fonctions autorisées). Un admin ne peut ni se promouvoir, ni toucher un Fondateur. Le dernier Fondateur ne peut être ni rétrogradé ni supprimé.
- Changer un rôle : Fondateur uniquement + pseudo retapé + code `FONDATEUR_CODE_SECURITE` (5 essais / 10 min). Sans ce code configuré, c'est refusé.
- Journal des actions d'administration : non modifiable, non supprimable, conservé 24 mois, lisible par les Fondateurs seulement.
- Premium offert / badges d'honneur : séparés de Stripe et du classement réel ; ils ne créent aucun faux paiement.
- Jamais accessibles, même au Fondateur : mots de passe, jetons, clés, informations bancaires.
