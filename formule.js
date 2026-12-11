// POST /api/formule : génère une formule (avec quotas selon le type de compte)
import { admin, lireUtilisateur, lireProfil, acces, cleQuota, reglagesManquants } from "../lib/serveur.js";

const SYSTEM = `Tu es un expert Excel et Google Sheets pour des utilisateurs francophones.
Tu réponds UNIQUEMENT par un objet JSON, sans texte autour ni balises markdown :
{"formule": "...", "explication": "..."}

Règles :
- La formule utilise les noms de fonctions FRANÇAIS (SI, SOMME.SI.ENS, RECHERCHEV, RECHERCHEX, NB.SI, CONCAT, TEXTE...).
- Séparateur d'arguments : le point-virgule (;). Séparateur décimal : la virgule.
- La formule commence par "=".
- Si une information manque (colonnes, plage), suppose des plages réalistes (A2:A100...) et dis-le dans l'explication.
- Explication : 2 à 4 phrases simples, en français, qui décrivent ce que fait chaque partie.
- Si la demande n'a aucun rapport avec les tableurs, renvoie {"formule": "", "explication": "Je ne réponds qu'aux questions sur Excel et Google Sheets."}`;

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ erreur: "Méthode non autorisée." });

  const manque = reglagesManquants();
  if (manque.length) return res.status(500).json({ erreur: "Réglage manquant dans Vercel : " + manque.join(", ") + "." });

  const { question, logiciel } = req.body || {};
  if (typeof question !== "string" || question.trim().length < 5) {
    return res.status(400).json({ erreur: "Décris ce que tu veux calculer (5 caractères minimum)." });
  }
  if (question.length > 500) {
    return res.status(400).json({ erreur: "Message trop long (500 caractères maximum)." });
  }

  const user = await lireUtilisateur(req);
  const profil = user ? await lireProfil(user.id) : null;
  const a = acces(profil);
  const quota = cleQuota(req, user, a);

  // On réserve un essai AVANT d'appeler l'IA (impossible à contourner côté navigateur)
  let restants = null;
  if (!a.illimite) {
    const { data, error } = await admin.rpc("utiliser_quota", { p_cle: quota.cle, p_jour: quota.jour, p_limite: a.limite });
    if (error) {
      const basePasPrete = /function|relation|schema cache|does not exist/i.test(error.message || "");
      return res.status(500).json({
        erreur: basePasPrete
          ? "La base de données n’est pas prête : colle supabase.sql dans le SQL Editor de Supabase et clique sur Run."
          : "Service momentanément indisponible.",
      });
    }
    if (data === -1) {
      return res.status(429).json({ erreur: "Limite atteinte.", limite: true, restants: 0, niveau: a.niveau, periode: a.periode, max: a.limite });
    }
    restants = Math.max(0, a.limite - data);
  }
  const rendreEssai = async () => {
    if (!a.illimite) await admin.rpc("rendre_quota", { p_cle: quota.cle, p_jour: quota.jour });
  };

  const cible = logiciel === "sheets" ? "Google Sheets (en français)" : "Excel (en français)";

  try {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": process.env.ANTHROPIC_API_KEY,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: "claude-haiku-5-5",
        max_tokens: 600,
        system: SYSTEM,
        messages: [{ role: "user", content: `Logiciel : ${cible}\nDemande : ${question.trim()}` }],
      }),
    });
    if (!r.ok) {
      await rendreEssai();
      return res.status(502).json({ erreur: "Le service est indisponible. Réessaie dans un instant." });
    }
    const data = await r.json();
    const texte = (data.content || []).map((b) => b.text || "").join("").trim();
    const resultat = JSON.parse(texte.replace(/```json|```/g, "").trim());

    // Compte l'utilisation pour le classement du mois (comptes connectés seulement)
    if (user && resultat.formule) {
      try { await admin.rpc("compter_utilisation", { p_user: user.id }); } catch (e) { /* sans gravité */ }
    }

    return res.status(200).json({
      formule: String(resultat.formule || ""),
      explication: String(resultat.explication || ""),
      restants,
      illimite: a.illimite,
      niveau: a.niveau,
      periode: a.periode,
      max: a.limite,
    });
  } catch (e) {
    await rendreEssai();
    return res.status(500).json({ erreur: "Impossible de générer la formule. Reformule ta demande." });
  }
}
