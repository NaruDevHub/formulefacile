// POST /api/ping : "battement de cœur" envoyé par le site toutes les 60 secondes quand l'onglet est visible.
// Sert à savoir qui est vraiment EN LIGNE (expire tout seul au bout de 150 secondes).
// Aucune donnée personnelle : un identifiant aléatoire du navigateur (+ le compte si la personne est connectée).
import { admin, lireUtilisateur, empreinteIp, reglagesManquants } from "../lib/serveur.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ erreur: "Méthode non autorisée." });
  if (reglagesManquants().length) return res.status(204).end();
  try {
    const id = String(req.headers["x-visiteur"] || "");
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(id)) return res.status(400).json({ erreur: "Identifiant invalide." });
    const user = await lireUtilisateur(req);
    // anti-bourrage : 20 battements par minute et par personne / par adresse IP (chiffrée)
    const { data: permis } = await admin.rpc("debit_ok", { p_cle: user ? "p:" + user.id : "pip:" + empreinteIp(req), p_max: 20, p_fenetre: 60 });
    if (permis === false) return res.status(429).json({ erreur: "Trop de requêtes." });
    await admin.rpc("presence_ping", { p_id: id, p_user: user?.id || null });
    return res.status(200).json({ ok: true });
  } catch (e) {
    console.error("ping:", e?.message);
    return res.status(200).json({ ok: false });   // la présence ne doit jamais gêner le site
  }
}
