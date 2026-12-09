// Vercel Serverless Function : POST /api/formule
// Variable d'environnement requise : ANTHROPIC_API_KEY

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
  if (req.method !== "POST") {
    return res.status(405).json({ erreur: "Méthode non autorisée." });
  }

  const { question, logiciel } = req.body || {};
  if (typeof question !== "string" || question.trim().length < 5) {
    return res.status(400).json({ erreur: "Décris ce que tu veux calculer (5 caractères minimum)." });
  }
  if (question.length > 500) {
    return res.status(400).json({ erreur: "Message trop long (500 caractères maximum)." });
  }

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
      return res.status(502).json({ erreur: "Le service est indisponible. Réessaie dans un instant." });
    }

    const data = await r.json();
    const texte = (data.content || []).map((b) => b.text || "").join("").trim();
    const propre = texte.replace(/```json|```/g, "").trim();
    const resultat = JSON.parse(propre);

    return res.status(200).json({
      formule: String(resultat.formule || ""),
      explication: String(resultat.explication || ""),
    });
  } catch (e) {
    return res.status(500).json({ erreur: "Impossible de générer la formule. Reformule ta demande." });
  }
}
