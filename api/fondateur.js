// POST /api/fondateur { action, ... } : tout le tableau de bord réservé aux FONDATEURS.
// Chaque appel revérifie CÔTÉ SERVEUR (dans la base) que la personne est Fondateur. Un administrateur ordinaire reçoit 403.
// Les emails et infos privées ne sortent que d'ici, jamais des API publiques.
import {
  admin, exigerFondateur, verifierCodeSecurite, reglagesManquants, acces, cleQuota, BUDGET_JOUR_GLOBAL,
} from "../lib/serveur.js";
import { envoyerFile } from "../lib/emails.js";
import { donneesFinance, coutEstime, deviseCout, tauxCout } from "../lib/finance.js";

const AVATARS = ["a1.svg", "a2.svg", "a3.svg", "a4.svg", "a5.svg", "a6.svg", "a7.svg", "a8.svg", "a9.svg", "a10.svg", "a11.svg", "a12.svg"];
const FILTRES = ["tous", "en_ligne", "hors_ligne", "gratuit", "mensuel", "annuel", "admins", "fondateurs", "recents", "suspendus"];
const PERIODES = ["jour", "7j", "30j", "90j", "tout"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const nettoyer = (t, max) => String(t ?? "").trim().slice(0, max);

const MESSAGES_ERREUR = {
  INTROUVABLE: "Ce contenu n’existe plus.",
  PORTEE_INVALIDE: "Portée de suppression invalide.",
  TYPE_CONTENU_INVALIDE: "Type de contenu invalide.",
  INTERDIT: "Action réservée aux Fondateurs.",
  INTERDIT_FONDATEUR: "Cette action n’est pas permise sur un autre Fondateur.",
  AUTO_MODIFICATION: "Tu ne peux pas faire cette action sur ton propre compte.",
  DERNIER_FONDATEUR: "Impossible : c’est le dernier Fondateur. Nomme d’abord un autre Fondateur.",
  ROLE_INVALIDE: "Rôle invalide.",
  CIBLE_INCONNUE: "Ce compte n’existe pas.",
  BADGE_INCONNU: "Badge inconnu.",
  DATE_INVALIDE: "Date invalide (elle doit être dans le futur, dans 10 ans maximum).",
  TYPE_INVALIDE: "Type de Premium invalide.",
  ABONNEMENT_REEL: "Cette personne a un vrai abonnement payant : on ne le modifie jamais et on n’y ajoute pas de Premium offert.",
  PSEUDO_PRIS: "Ce pseudo est déjà pris.",
  PSEUDO_INVALIDE: "Pseudo invalide : 3 à 20 caractères (lettres, chiffres, _ ou -).",
  AVATAR_INVALIDE: "Photo de profil invalide.",
  DUREE_INVALIDE: "Durée invalide (1 à 365 jours).",
  RAISON_REQUISE: "Écris la raison (3 caractères minimum).",
  TEXTE_INVALIDE: "Le message est vide ou trop long.",
  PERIODE_INVALIDE: "Période invalide.",
};

// Quota restant d'une ligne de la liste (même logique que le reste du site)
function restantsPour(ligne, usageParCle) {
  const etat = {
    role: ligne.role, plan: ligne.plan, statut: ligne.statut, fin_periode: ligne.fin_periode,
    recompense_fin: ligne.recompense_active_fin, offert_type: ligne.offert?.type || null,
  };
  const a = acces(etat);
  if (a.illimite) return { illimite: true, restants: null, niveau: a.niveau };
  const q = cleQuota(null, { id: ligne.id }, a, etat);
  const n = usageParCle[q.cle + "|" + q.jour] || 0;
  return { illimite: false, restants: Math.max(0, a.limite - n), max: a.limite, periode: a.periode, niveau: a.niveau };
}

async function enrichir(lignes) {
  const cles = new Set();
  const calc = lignes.map((l) => {
    const etat = { role: l.role, plan: l.plan, statut: l.statut, fin_periode: l.fin_periode, recompense_fin: l.recompense_active_fin, offert_type: l.offert?.type || null };
    const a = acces(etat);
    if (!a.illimite) cles.add(cleQuota(null, { id: l.id }, a, etat).cle);
    return l;
  });
  const usage = {};
  if (cles.size) {
    const { data } = await admin.from("usage").select("cle,jour,n").in("cle", [...cles]);
    (data || []).forEach((u) => { usage[u.cle + "|" + String(u.jour).slice(0, 10)] = u.n; });
  }
  return calc.map((l) => ({ ...l, quota: restantsPour(l, usage) }));
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ erreur: "Méthode non autorisée." });
  const manque = reglagesManquants();
  if (manque.length) return res.status(500).json({ erreur: "Réglage manquant dans Vercel : " + manque.join(", ") + "." });

  try {
    const ctx = await exigerFondateur(req, res);
    if (!ctx) return;
    const moi = ctx.user.id;
    const b = req.body || {};

    // anti-emballement (compte Fondateur piraté, script) : 240 appels par minute
    const { data: permis } = await admin.rpc("debit_ok", { p_cle: "f:" + moi, p_max: 240, p_fenetre: 60 });
    if (permis === false) return res.status(429).json({ erreur: "Trop de requêtes, patiente une minute." });

    const id = () => (UUID.test(String(b.id || "")) ? String(b.id).toLowerCase() : null);
    const raison = nettoyer(b.raison, 500) || null;
    const exigerConfirmation = () => {
      if (b.confirmer !== true) { res.status(400).json({ erreur: "Confirmation manquante." }); return false; }
      return true;
    };

    switch (b.action) {
      // ================= Statistiques =================
      case "stats_live": {
        const { data, error } = await admin.rpc("fondateur_stats");
        if (error) throw error;
        const t = data.tokens || {};
        const pAvant = coutEstime(t.entree_total, t.sortie_total);
        const cout = pAvant === null ? null : {
          devise: deviseCout(), jour: coutEstime(t.entree_jour, t.sortie_jour),
          mois: coutEstime(t.entree_mois, t.sortie_mois), total: pAvant,
        };
        const budget = { utilise: data.budget_jour || 0, max: BUDGET_JOUR_GLOBAL };
        budget.pourcent = Math.min(100, Math.round((budget.utilise / budget.max) * 100));
        return res.status(200).json({ stats: data, budget, cout });
      }
      case "series": {
        if (!PERIODES.includes(b.periode)) return res.status(400).json({ erreur: "Période invalide." });
        const { data, error } = await admin.rpc("fondateur_series", { p_periode: b.periode });
        if (error) throw error;
        return res.status(200).json({ periode: b.periode, points: data });
      }
      case "finance": {
        const periode = PERIODES.includes(b.periode) ? b.periode : "30j";
        const f = await donneesFinance(periode);
        // marge estimée du MOIS : uniquement si Stripe ET le prix de l'IA sont connus (sinon null, jamais inventée)
        let marge = null;
        if (f.disponible) {
          const { data: st } = await admin.rpc("fondateur_stats");
          const t = st?.tokens || {};
          const c = coutEstime(t.entree_mois, t.sortie_mois);
          if (c !== null) {
            let coutCentimes = null;
            if (deviseCout() === f.devise) coutCentimes = Math.round(c * 100);
            else if (tauxCout()) coutCentimes = Math.round(c * tauxCout() * 100);
            if (coutCentimes !== null) marge = { net_mois: f.net.mois, cout_ia_mois: coutCentimes, estimee: f.net.mois - coutCentimes };
          }
        }
        return res.status(200).json({ ...f, marge });
      }

      // ================= Utilisateurs =================
      case "utilisateurs": {
        const filtre = FILTRES.includes(b.filtre) ? b.filtre : "tous";
        const limite = 25, page = Math.max(0, Math.min(Number(b.page) || 0, 4000));
        const { data, error } = await admin.rpc("fondateur_utilisateurs", {
          p_recherche: nettoyer(b.recherche, 100) || null, p_filtre: filtre, p_limite: limite, p_decalage: page * limite,
        });
        if (error) throw error;
        return res.status(200).json({ total: data.total, page, par_page: limite, lignes: await enrichir(data.lignes || []) });
      }
      case "utilisateur": {
        const cible = id(); if (!cible) return res.status(400).json({ erreur: "Identifiant invalide." });
        const { data, error } = await admin.rpc("fondateur_utilisateurs", { p_id: cible, p_limite: 1 });
        if (error) throw error;
        if (!data.lignes?.length) return res.status(404).json({ erreur: "Ce compte n’existe pas." });
        const [ligne] = await enrichir(data.lignes);
        const { data: journal } = await admin.rpc("fondateur_journal", { p_cible: cible, p_limite: 50 });
        return res.status(200).json({ utilisateur: ligne, journal: journal || [] });
      }
      case "badges_etat": {   // sert à PRÉ-COCHER les cases : en cas d'erreur, l'écran refuse d'enregistrer
        const cible = id(); if (!cible) return res.status(400).json({ erreur: "Identifiant invalide." });
        const { data, error } = await admin.rpc("fondateur_badges_etat", { p_cible: cible });
        if (error) throw error;
        return res.status(200).json(data);
      }
      case "journal": {
        const { data, error } = await admin.rpc("fondateur_journal", {
          p_cible: id(), p_action: nettoyer(b.filtre_action, 60) || null, p_limite: Math.min(Number(b.limite) || 50, 200),
          p_avant: Number.isInteger(Number(b.avant)) && Number(b.avant) > 0 ? Number(b.avant) : null,
        });
        if (error) throw error;
        return res.status(200).json({ lignes: data || [] });
      }

      // ================= Rôles, Premium offert, badges (une seule transaction) =================
      case "appliquer": {
        const cible = id(); if (!cible) return res.status(400).json({ erreur: "Identifiant invalide." });
        if (!exigerConfirmation()) return;
        const { data: avant, error: e0 } = await admin.rpc("fondateur_badges_etat", { p_cible: cible });
        if (e0) throw e0;
        const roleDemande = ["user", "admin", "founder"].includes(b.role) ? b.role : null;
        const changeRole = roleDemande !== null && roleDemande !== avant.role;
        if (changeRole) {
          // Action la plus sensible : code de sécurité du Fondateur + pseudo retapé (vérifié ici aussi)
          if (nettoyer(b.confirmation_pseudo, 40).toLowerCase() !== String(avant.pseudo || "").toLowerCase() || !avant.pseudo) {
            return res.status(400).json({ erreur: "Retape exactement le pseudo de la personne pour confirmer." });
          }
          const c = await verifierCodeSecurite(ctx.user, b.code);
          if (!c.ok) {
            const m = { NON_CONFIGURE: "Les changements de rôle sont désactivés : ajoute FONDATEUR_CODE_SECURITE (8 caractères minimum) dans Vercel, puis redéploie.", TROP_ESSAIS: "Trop d’essais : attends 10 minutes.", MAUVAIS_CODE: "Code de sécurité incorrect." }[c.raison];
            return res.status(403).json({ erreur: m, code_requis: true });
          }
        }
        let premium = null;
        if (b.premium && typeof b.premium === "object") {
          const type = b.premium.type;
          if (type !== null && !["mensuel", "annuel", "personnalise"].includes(type)) return res.status(400).json({ erreur: "Type de Premium invalide." });
          let fin = null;
          if (type && b.premium.fin) { const d = new Date(b.premium.fin); if (isNaN(d)) return res.status(400).json({ erreur: "Date invalide." }); fin = d.toISOString(); }
          premium = { type, fin };
        }
        let honneurs = null;
        if (Array.isArray(b.honneurs)) {
          honneurs = b.honneurs.map((x) => {
            let exp = null;
            if (x?.expire_le) { const d = new Date(x.expire_le); if (isNaN(d)) return null; exp = d.toISOString(); }
            return { badge: String(x?.badge || ""), expire_le: exp };
          });
          if (honneurs.includes(null)) return res.status(400).json({ erreur: "Date invalide." });
        }
        const { data, error } = await admin.rpc("appliquer_badges_fondateur", {
          p_acteur: moi, p_cible: cible, p_role: changeRole ? roleDemande : null, p_premium: premium, p_honneurs: honneurs, p_raison: raison,
        });
        if (error) throw error;
        try { await envoyerFile(10); } catch (e) { /* un email en panne ne bloque rien */ }
        return res.status(200).json({ ok: true, ...data });
      }

      // ================= Modération =================
      case "pseudo": {
        const cible = id(); if (!cible) return res.status(400).json({ erreur: "Identifiant invalide." });
        const retirer = b.retirer === true;
        if (retirer && !exigerConfirmation()) return;
        const pseudo = retirer ? null : nettoyer(b.pseudo, 20);
        if (!retirer && !/^[A-Za-z0-9_-]{3,20}$/.test(pseudo)) return res.status(400).json({ erreur: MESSAGES_ERREUR.PSEUDO_INVALIDE });
        const { data, error } = await admin.rpc("mod_pseudo", { p_acteur: moi, p_cible: cible, p_pseudo: pseudo, p_raison: raison });
        if (error) throw error;
        return res.status(200).json({ ok: true, ...data });
      }
      case "avatar": {
        const cible = id(); if (!cible) return res.status(400).json({ erreur: "Identifiant invalide." });
        const avatar = b.reinitialiser === true ? null : String(b.avatar || "");
        if (avatar !== null && !AVATARS.includes(avatar)) return res.status(400).json({ erreur: MESSAGES_ERREUR.AVATAR_INVALIDE });
        const { data, error } = await admin.rpc("mod_avatar", { p_acteur: moi, p_cible: cible, p_avatar: avatar, p_raison: raison });
        if (error) throw error;
        return res.status(200).json({ ok: true, ...data });
      }
      case "message": {   // message privé (une seule réponse possible ensuite, comme pour les administrateurs)
        const cible = id(); if (!cible) return res.status(400).json({ erreur: "Identifiant invalide." });
        const texte = nettoyer(b.texte, 2000);
        if (!texte) return res.status(400).json({ erreur: "Écris un message." });
        const { error } = await admin.rpc("envoyer_admin", { p_admin: moi, p_dest: cible, p_titre: nettoyer(b.titre, 150) || null, p_texte: texte });
        if (error) throw error;
        await admin.rpc("journaliser", { p_acteur: moi, p_cible: cible, p_action: "message_prive", p_ancienne: null, p_nouvelle: texte.slice(0, 120), p_raison: raison });
        try { await envoyerFile(10); } catch (e) { /* idem */ }
        return res.status(200).json({ ok: true });
      }
      case "avertir": {
        const cible = id(); if (!cible) return res.status(400).json({ erreur: "Identifiant invalide." });
        if (!exigerConfirmation()) return;
        const { error } = await admin.rpc("mod_avertir", { p_acteur: moi, p_cible: cible, p_texte: nettoyer(b.texte, 1500), p_raison: raison });
        if (error) throw error;
        try { await envoyerFile(10); } catch (e) { /* idem */ }
        return res.status(200).json({ ok: true });
      }
      case "suspendre": {
        const cible = id(); if (!cible) return res.status(400).json({ erreur: "Identifiant invalide." });
        if (!exigerConfirmation()) return;
        const { data, error } = await admin.rpc("mod_suspendre", { p_acteur: moi, p_cible: cible, p_jours: Number(b.jours), p_raison: raison });
        if (error) throw error;
        try { await envoyerFile(10); } catch (e) { /* idem */ }
        return res.status(200).json({ ok: true, ...data });
      }
      case "lever_suspension": {
        const cible = id(); if (!cible) return res.status(400).json({ erreur: "Identifiant invalide." });
        const { data, error } = await admin.rpc("mod_lever_suspension", { p_acteur: moi, p_cible: cible, p_raison: raison });
        if (error) throw error;
        return res.status(200).json({ ok: true, leve: data === true });
      }
      case "revoquer_sessions": {
        const cible = id(); if (!cible) return res.status(400).json({ erreur: "Identifiant invalide." });
        if (!exigerConfirmation()) return;
        const { data, error } = await admin.rpc("mod_revoquer_sessions", { p_acteur: moi, p_cible: cible, p_raison: raison });
        if (error) throw error;
        return res.status(200).json({ ok: true, sessions_revoquees: data === true });
      }
      // ================= Contenus officiels (annonces + messages système) =================
      case "contenus": {
        const type = b.type === "messages" ? "messages" : b.type === "annonces" ? "annonces" : null;
        if (!type) return res.status(400).json({ erreur: MESSAGES_ERREUR.TYPE_CONTENU_INVALIDE });
        const { data, error } = await admin.rpc("fondateur_contenus", { p_acteur: moi, p_type: type, p_limite: 60 });
        if (error) throw error;
        return res.status(200).json({ type, contenus: data || [] });
      }
      case "contenu_supprimer": {
        if (!exigerConfirmation()) return;
        const ref = Number(b.ref);
        if (!Number.isSafeInteger(ref) || ref <= 0) return res.status(400).json({ erreur: "Identifiant invalide." });
        const type = b.type === "annonce" ? "annonce" : b.type === "message" ? "message" : null;
        if (!type) return res.status(400).json({ erreur: MESSAGES_ERREUR.TYPE_CONTENU_INVALIDE });
        const portee = type === "annonce" ? "annonce" : b.portee === "groupe" ? "groupe" : b.portee === "un" ? "un" : null;
        if (!portee) return res.status(400).json({ erreur: MESSAGES_ERREUR.PORTEE_INVALIDE });
        const { data, error } = await admin.rpc("fondateur_supprimer_contenu", { p_acteur: moi, p_type: type, p_ref: ref, p_portee: portee });
        if (error) throw error;
        return res.status(200).json({ ok: true, ...data });
      }
      default:
        return res.status(400).json({ erreur: "Action inconnue." });
    }
  } catch (e) {
    const code = String(e?.message || "").trim();
    if (MESSAGES_ERREUR[code]) return res.status(400).json({ erreur: MESSAGES_ERREUR[code] });
    console.error("fondateur:", e?.message, e?.code || "");
    return res.status(500).json({ erreur: "Action impossible pour le moment." });
  }
}
