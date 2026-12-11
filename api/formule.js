// POST /api/formule : génère une formule (quotas appliqués côté serveur)
import { createHash } from "node:crypto";
import {
  admin, lireUtilisateur, lireEtat, acces, cleQuota, empreinteIp, reglagesManquants, suspension,
  DEBIT_MAX, DEBIT_FENETRE, BUDGET_JOUR_GLOBAL, jourParis,
} from "../lib/serveur.js";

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

// Statistiques du tableau de bord Fondateur (réussie / echec / refus + jetons). Ne bloque JAMAIS une génération.
async function noter(resultat, tokensIn = 0, tokensOut = 0) {
  try { await admin.rpc("noter_generation", { p_resultat: resultat, p_in: tokensIn, p_out: tokensOut }); }
  catch (e) { console.error("formule: stats non enregistrées", e?.message); }
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ erreur: "Méthode non autorisée." });

  const manque = reglagesManquants();
  if (manque.length) return res.status(500).json({ erreur: "Réglage manquant dans Vercel : " + manque.join(", ") + "." });

  const { question, logiciel } = req.body || {};
  if (typeof question !== "string" || question.trim().length < 5) {
    return res.status(400).json({ erreur: "Décris ce que tu veux calculer (5 caractères minimum)." });
  }
  if (question.length > 500) return res.status(400).json({ erreur: "Message trop long (500 caractères maximum)." });

  try {
    const user = await lireUtilisateur(req);
    const etat = user ? await lireEtat(user) : null;
    const susp = suspension(etat);
    if (susp) {
      return res.status(403).json({
        erreur: "Ton compte est suspendu jusqu’au " + new Date(susp.jusqua).toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" }) + "." + (susp.motif ? " Motif : " + susp.motif : ""),
        suspendu: true,
      });
    }
    const a = acces(etat);
    const quota = cleQuota(req, user, a, etat);

    // 1) Anti-script : pas plus de DEBIT_MAX requêtes par minute (même pour les illimités)
    const { data: debitOk, error: e1 } = await admin.rpc("debit_ok", {
      p_cle: user ? "u:" + user.id : "ip:" + empreinteIp(req), p_max: DEBIT_MAX, p_fenetre: DEBIT_FENETRE,
    });
    if (e1) throw e1;
    if (debitOk === false) return res.status(429).json({ erreur: "Doucement : trop de demandes en peu de temps. Réessaie dans une minute.", debit: true });

    // 2) Quota de la personne (jamais pour les illimités)
    let restants = null;
    if (!a.illimite) {
      const { data, error } = await admin.rpc("utiliser_quota", { p_cle: quota.cle, p_jour: quota.jour, p_limite: a.limite });
      if (error) throw error;
      if (data === -1) {
        return res.status(429).json({ erreur: "Limite atteinte.", limite: true, restants: 0, niveau: a.niveau, periode: a.periode, max: a.limite });
      }
      restants = Math.max(0, a.limite - data);
    }
    const rendreEssai = async () => { if (!a.illimite) await admin.rpc("rendre_quota", { p_cle: quota.cle, p_jour: quota.jour }); };

    // 3) Budget global du jour (protège ta facture Anthropic) — les administrateurs passent toujours
    if (a.niveau !== "admin") {
      const { data: budgetOk } = await admin.rpc("budget_ok", { p_jour: jourParis(), p_max: BUDGET_JOUR_GLOBAL });
      if (budgetOk === false) {
        await rendreEssai();
        return res.status(503).json({ erreur: "Le service est très sollicité aujourd’hui. Réessaie demain." });
      }
    }

    const cible = logiciel === "sheets" ? "Google Sheets (en français)" : "Excel (en français)";
    try {
      const r = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "content-type": "application/json", "x-api-key": process.env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
        body: JSON.stringify({
          model: "claude-haiku-5-5", max_tokens: 600, system: SYSTEM,
          messages: [{ role: "user", content: `Logiciel : ${cible}\nDemande : ${question.trim()}` }],
        }),
      });
      if (!r.ok) {
        console.error("formule: Anthropic a répondu", r.status, (await r.text().catch(() => "")).slice(0, 300));
        await noter("echec");
        await rendreEssai();
        return res.status(502).json({ erreur: "Le service est indisponible. Réessaie dans un instant." });
      }
      const data = await r.json();
      const tIn = Number(data.usage?.input_tokens) || 0, tOut = Number(data.usage?.output_tokens) || 0;
      const texte = (data.content || []).map((b) => b.text || "").join("").trim();
      let resultat;
      try { resultat = JSON.parse(texte.replace(/```json|```/g, "").trim()); }
      catch (pe) {
        console.error("formule: réponse IA illisible", texte.slice(0, 200));
        await noter("echec", tIn, tOut);
        await rendreEssai();
        return res.status(500).json({ erreur: "Impossible de générer la formule. Reformule ta demande." });
      }
      await noter(resultat.formule ? "reussie" : "refus", tIn, tOut);

      // Classement : seulement les demandes RÉUSSIES, connectées, sans doublon (même question le même jour) et plafonnées
      if (user && resultat.formule) {
        const empreinte = createHash("sha256").update(question.trim().toLowerCase().replace(/\s+/g, " ")).digest("hex").slice(0, 24);
        try { await admin.rpc("compter_utilisation", { p_user: user.id, p_empreinte: empreinte }); } catch (e) { /* sans gravité */ }
      }
      if (!resultat.formule) await rendreEssai();   // hors sujet : l'essai n'est pas consommé

      return res.status(200).json({
        formule: String(resultat.formule || ""), explication: String(resultat.explication || ""),
        restants: resultat.formule ? restants : (restants === null ? null : restants + 1),
        illimite: a.illimite, niveau: a.niveau, periode: a.periode, max: a.limite, recompense: a.recompense,
      });
    } catch (e) {
      console.error("formule: échec de génération", e?.message);
      await noter("echec");
      await rendreEssai();
      return res.status(500).json({ erreur: "Impossible de générer la formule. Reformule ta demande." });
    }
  } catch (e) {
    console.error("formule: erreur serveur", e?.message, e?.code || "");
    const basePasPrete = /function|relation|schema cache|does not exist/i.test(e?.message || "");
    return res.status(500).json({
      erreur: basePasPrete
        ? "La base de données n’est pas prête : exécute sql/01_migration.sql puis sql/07_fondateur.sql dans le SQL Editor de Supabase."
        : "Service momentanément indisponible.",
    });
  }
}
