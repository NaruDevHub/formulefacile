// GET /api/cron : tâche planifiée (Vercel Cron, une fois par jour sur le plan gratuit).
// Finalise les classements, active les lots, envoie les emails en attente.
import { timingSafeEqual } from "node:crypto";
import { admin } from "../lib/serveur.js";
import { envoyerFile } from "../lib/emails.js";

function egal(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const secret = process.env.CRON_SECRET;
  if (!secret) return res.status(500).json({ erreur: "CRON_SECRET manquant dans Vercel." });
  // Vercel envoie automatiquement "Authorization: Bearer <CRON_SECRET>"
  const entete = req.headers["authorization"] || "";
  if (!egal(entete, "Bearer " + secret)) return res.status(401).json({ erreur: "Non autorisé." });

  try {
    const { data: tick, error } = await admin.rpc("tick");
    if (error) throw error;
    let traductions = null;
    try { const r = await admin.rpc("nettoyer_traductions"); traductions = r?.data ?? null; } catch (e) { /* ménage non bloquant */ }
    const emails = await envoyerFile(50);
    return res.status(200).json({ ok: true, tick, emails, traductions_nettoyees: traductions });
  } catch (e) {
    console.error("cron", e?.message);
    return res.status(500).json({ erreur: "Échec de la tâche planifiée." });
  }
}
