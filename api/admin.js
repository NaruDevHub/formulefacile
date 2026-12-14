// POST /api/admin { action, ... } : toutes les actions réservées aux administrateurs.
// Chaque appel vérifie CÔTÉ SERVEUR que la personne est administrateur.
import { admin, exigerAdmin, reglagesManquants } from "../lib/serveur.js";
import { envoyerFile } from "../lib/emails.js";

const PSEUDO = /^[A-Za-z0-9_-]{3,20}$/;
const nettoyer = (t, max) => String(t ?? "").trim().slice(0, max);

async function trouverPseudo(pseudo) {
  const p = nettoyer(pseudo, 20);
  if (!PSEUDO.test(p)) return null;
  const motif = p.replace(/[\\%_]/g, (c) => "\\" + c);   // "_" est un joker en SQL : on l'échappe
  const { data } = await admin.from("profiles").select("id,pseudo,avatar").ilike("pseudo", motif).limit(1);
  return data?.[0] || null;
}

const MESSAGES_ERREUR = {
  INTERDIT: "Tu n’as pas le droit de faire cette action sur ce compte.",
  DESTINATAIRE_INCONNU: "Ce pseudo n’existe pas.",
  TEXTE_INVALIDE: "Le message est vide ou trop long (2000 caractères maximum).",
  BADGE_INCONNU: "Badge inconnu.",
};

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ erreur: "Méthode non autorisée." });
  const manque = reglagesManquants();
  if (manque.length) return res.status(500).json({ erreur: "Réglage manquant dans Vercel : " + manque.join(", ") + "." });

  try {
    const ctx = await exigerAdmin(req, res);
    if (!ctx) return;
    const adminId = ctx.user.id;
    const b = req.body || {};
    const apres = async () => { try { await envoyerFile(20); } catch (e) { /* un email en panne ne bloque rien */ } };

    switch (b.action) {
      // ---- Publier : 3 types ----
      case "publier": {
        const titre = nettoyer(b.titre, 120), texte = nettoyer(b.texte, 2000);
        if (b.type === "nouveaute") {
          if (!titre || !texte) return res.status(400).json({ erreur: "Remplis le titre et le message." });
          // Signature : décidée ICI, côté serveur, uniquement pour un administrateur/Fondateur déjà vérifié (exigerAdmin).
          // « equipe » = publication OFFICIELLE (badge vert) ; sinon publication personnelle (avatar, pseudo, rôle, badges de l'auteur).
          const officiel = b.signature === "equipe";
          const { error } = await admin.from("annonces").insert({ titre, texte, auteur_id: adminId, officiel, langue_origine: "fr" });
          if (error) throw error;
          if (officiel) { try { await admin.rpc("journaliser", { p_acteur: adminId, p_cible: null, p_action: "nouveaute_officielle", p_ancienne: null, p_nouvelle: { titre }, p_raison: null }); } catch (e) { /* le journal ne bloque pas la publication */ } }
          return res.status(200).json({ ok: true });
        }
        if (b.type === "general") {
          if (!texte) return res.status(400).json({ erreur: "Écris un message." });
          if (b.confirme !== true) return res.status(400).json({ erreur: "Confirmation manquante : ce message part à tout le monde." });
          const { data, error } = await admin.rpc("envoyer_general", { p_admin: adminId, p_titre: titre || null, p_texte: texte, p_essentiel: b.essentiel === true });
          if (error) throw error;
          await apres();
          return res.status(200).json({ ok: true, destinataires: data, doublon: data === 0 });
        }
        if (b.type === "prive") {
          const cible = await trouverPseudo(b.pseudo);
          if (!cible) return res.status(404).json({ erreur: "Ce pseudo n’existe pas." });
          if (!texte) return res.status(400).json({ erreur: "Écris un message." });
          const { error } = b.signature === "equipe"
            ? await admin.rpc("envoyer_systeme_prive", { p_admin: adminId, p_dest: cible.id, p_titre: titre || null, p_texte: texte })   // officiel : sans droit de réponse
            : await admin.rpc("envoyer_admin", { p_admin: adminId, p_dest: cible.id, p_titre: titre || null, p_texte: texte });
          if (error) throw error;
          await apres();
          return res.status(200).json({ ok: true });
        }
        return res.status(400).json({ erreur: "Type de publication inconnu." });
      }

      case "supprimer_nouveaute": {
        const id = Number(b.id);
        if (!Number.isInteger(id)) return res.status(400).json({ erreur: "Identifiant invalide." });
        const { error } = await admin.from("annonces").delete().eq("id", id);
        if (error) throw error;
        try { await admin.rpc("nettoyer_traductions"); } catch (e) { /* ménage non bloquant */ }
        return res.status(200).json({ ok: true });
      }

      // ---- Badges manuels ----
      case "badges": {
        const cible = await trouverPseudo(b.pseudo);
        if (!cible) return res.status(404).json({ erreur: "Ce pseudo n’existe pas." });
        const actifs = Array.isArray(b.actifs) ? b.actifs.filter((x) => ["actif", "certifie", "fidele"].includes(x)) : [];
        const { data, error } = await admin.rpc("gerer_badges", { p_admin: adminId, p_user: cible.id, p_actifs: actifs });
        if (error) throw error;
        await apres();
        return res.status(200).json({ ok: true, ...data });
      }
      case "badges_lire": {   // badges manuels actuels d'une personne (pour pré-cocher les cases)
        const cible = await trouverPseudo(b.pseudo);
        if (!cible) return res.status(404).json({ erreur: "Ce pseudo n’existe pas." });
        const { data, error } = await admin.from("badges_utilisateurs").select("badge,expire_le").eq("user_id", cible.id).in("badge", ["actif", "certifie", "fidele"]);
        if (error) throw error;   // l'écran affiche une erreur et REFUSE d'enregistrer (jamais de cases toutes décochées par erreur)
        return res.status(200).json({ actifs: (data || []).filter((x) => !x.expire_le || new Date(x.expire_le) > new Date()).map((x) => x.badge) });
      }

      // ---- Boîte de réception de l'administration ----
      case "inbox": {
        const { data: convs } = await admin.from("conversations").select("user_id,droit_reponse,maj").order("maj", { ascending: false }).limit(50);
        const ids = (convs || []).map((c) => c.user_id);
        if (!ids.length) return res.status(200).json({ conversations: [], signalements: 0 });
        const [{ data: profils }, { data: nonLus }, { count: sig }] = await Promise.all([
          admin.from("profiles").select("id,pseudo,avatar").in("id", ids),
          admin.from("messages").select("user_id").in("user_id", ids).eq("auteur", "utilisateur").eq("lu_admin", false),
          admin.from("signalements").select("id", { count: "exact", head: true }).eq("traite", false),
        ]);
        const pmap = Object.fromEntries((profils || []).map((p) => [p.id, p]));
        const compte = {};
        (nonLus || []).forEach((m) => { compte[m.user_id] = (compte[m.user_id] || 0) + 1; });
        return res.status(200).json({
          conversations: convs.map((c) => ({ pseudo: pmap[c.user_id]?.pseudo || "(sans pseudo)", avatar: pmap[c.user_id]?.avatar || null, droit_reponse: c.droit_reponse, maj: c.maj, non_lus: compte[c.user_id] || 0 })),
          signalements: sig || 0,
        });
      }
      case "fil": {
        const cible = await trouverPseudo(b.pseudo);
        if (!cible) return res.status(404).json({ erreur: "Ce pseudo n’existe pas." });
        const { data } = await admin.from("messages").select("id,auteur,titre,texte,created_at").eq("user_id", cible.id).order("id", { ascending: true }).limit(200);
        await admin.from("messages").update({ lu_admin: true }).eq("user_id", cible.id).eq("auteur", "utilisateur").eq("lu_admin", false);
        return res.status(200).json({ pseudo: cible.pseudo, messages: data || [] });
      }
      case "signalements": {
        const { data: sig } = await admin.from("signalements").select("id,message_id,user_id,motif,created_at").eq("traite", false).order("id", { ascending: false }).limit(50);
        const mids = (sig || []).map((s) => s.message_id), uids = (sig || []).map((s) => s.user_id);
        const [{ data: ms }, { data: ps }] = await Promise.all([
          mids.length ? admin.from("messages").select("id,titre,texte,auteur").in("id", mids) : { data: [] },
          uids.length ? admin.from("profiles").select("id,pseudo").in("id", uids) : { data: [] },
        ]);
        const mm = Object.fromEntries((ms || []).map((m) => [m.id, m])), pm = Object.fromEntries((ps || []).map((p) => [p.id, p]));
        return res.status(200).json({ signalements: (sig || []).map((s) => ({ id: s.id, motif: s.motif, date: s.created_at, par: pm[s.user_id]?.pseudo || "?", message: mm[s.message_id] || null })) });
      }
      case "traiter_signalement": {
        const { error } = await admin.from("signalements").update({ traite: true }).eq("id", Number(b.id));
        if (error) throw error;
        return res.status(200).json({ ok: true });
      }

      // ---- Classement ----
      case "simulation": {   // aperçu sans rien écrire
        const mois = /^\d{4}-\d{2}-01$/.test(b.mois || "") ? b.mois : null;
        if (!mois) return res.status(400).json({ erreur: "Mois invalide (format AAAA-MM-01)." });
        const { data, error } = await admin.rpc("finaliser_classement", { p_mois: mois, p_historique: false, p_simulation: true });
        if (error) throw error;
        return res.status(200).json(data);
      }
      case "tick": {
        const { data, error } = await admin.rpc("tick");
        if (error) throw error;
        await apres();
        return res.status(200).json({ ok: true, ...data });
      }
      default:
        return res.status(400).json({ erreur: "Action inconnue." });
    }
  } catch (e) {
    const code = String(e?.message || "").trim();
    if (MESSAGES_ERREUR[code]) return res.status(400).json({ erreur: MESSAGES_ERREUR[code] });
    console.error("admin", e?.message);
    return res.status(500).json({ erreur: "Action impossible pour le moment." });
  }
}
