// POST /api/traduire { type: "annonce" | "message", ids: [..], langue: "en" }
// Renvoie la traduction (depuis le cache, ou générée une seule fois) de contenus que la personne a le DROIT de lire.
// Ne touche jamais aux quotas de génération, aux statistiques, au classement ni aux avantages Premium.
import { admin, lireUtilisateur, lireEtat, estAdminRole, empreinteIp, reglagesManquants } from "../lib/serveur.js";
import { LANGUES } from "../lib/langues.js";
import { traduireUn } from "../lib/traduction.js";

const MAX_IDS = 20, MAX_NOUVELLES_PAR_APPEL = 4;

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ erreur: "Méthode non autorisée." });
  const manque = reglagesManquants();
  if (manque.length) return res.status(500).json({ erreur: "Réglage manquant dans Vercel : " + manque.join(", ") + "." });

  const { type, ids, langue } = req.body || {};
  if (!["annonce", "message"].includes(type)) return res.status(400).json({ erreur: "Type invalide." });
  if (!LANGUES.includes(langue)) return res.status(400).json({ erreur: "Langue invalide." });
  if (!Array.isArray(ids) || !ids.length || ids.length > MAX_IDS || !ids.every((x) => Number.isSafeInteger(x) && x > 0)) {
    return res.status(400).json({ erreur: "Liste d'identifiants invalide." });
  }

  try {
    const user = await lireUtilisateur(req);
    if (type === "message" && !user) return res.status(401).json({ erreur: "Connecte-toi pour lire tes messages." });
    const etat = user ? await lireEtat(user) : null;
    const equipe = estAdminRole(etat?.role);

    // Limite de débit propre aux traductions (par personne, ou par IP pour les visiteurs)
    const { data: debitOk } = await admin.rpc("debit_ok", { p_cle: "trad:" + (user ? "u:" + user.id : "ip:" + empreinteIp(req)), p_max: 40, p_fenetre: 60 });
    if (debitOk === false) return res.status(429).json({ erreur: "Doucement : trop de demandes en peu de temps. Réessaie dans une minute.", debit: true });

    // Le contrôle d'accès est fait DANS la base : un message qui n'appartient pas à la personne n'est jamais retourné
    const { data: contenus, error } = await admin.rpc("contenu_traduisible", {
      p_type: type, p_ids: ids, p_user: user ? user.id : null, p_equipe: type === "message" && equipe,
    });
    if (error) throw error;

    const resultats = {};
    let nouvelles = 0;
    for (const c of contenus || []) {
      // au plus MAX_NOUVELLES_PAR_APPEL appels IA par requête : le reste sera repris au prochain passage (traduction progressive)
      if (nouvelles >= MAX_NOUVELLES_PAR_APPEL) { resultats[c.id] = { statut: "en_cours" }; continue; }
      const r = await traduireUn(c, langue);
      if (r.neuf) nouvelles++;
      resultats[c.id] = r.statut === "ok" ? { statut: "ok", titre: r.titre, texte: r.texte } : { statut: r.statut };
    }
    return res.status(200).json({ langue, resultats });
  } catch (e) {
    console.error("traduire:", e?.message);
    // Une panne de traduction ne bloque jamais la messagerie : l'écran garde le texte original
    return res.status(200).json({ langue, resultats: {}, indisponible: true });
  }
}
