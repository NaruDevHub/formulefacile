// POST /api/profil { pseudo, avatar } : enregistre le pseudo et la photo de profil
import { admin, lireUtilisateur, lireEtat, estAdminRole, suspension } from "../lib/serveur.js";

// Mots que les non-administrateurs n'ont pas le droit d'utiliser dans leur pseudo
const INTERDITS = ["admin", "administrateur", "ceo", "staff", "moderateur", "formulefacile", "formulasnap", "narucorp", "narucorporation", "systeme", "officiel", "support"];

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ erreur: "Méthode non autorisée." });
  const user = await lireUtilisateur(req);
  if (!user) return res.status(401).json({ erreur: "Connecte-toi d’abord." });

  const { pseudo, avatar } = req.body || {};
  const p = String(pseudo || "").trim();
  if (!/^[A-Za-z0-9_-]{3,20}$/.test(p)) {
    return res.status(400).json({ erreur: "Pseudo : 3 à 20 caractères, avec des lettres, des chiffres, _ ou -." });
  }
  const etat = await lireEtat(user);
  if (suspension(etat)) return res.status(403).json({ erreur: "Ton compte est suspendu : tu ne peux pas modifier ton profil." });
  if (!estAdminRole(etat?.role) && INTERDITS.some((m) => p.toLowerCase().includes(m))) {
    return res.status(400).json({ erreur: "Ce pseudo n’est pas autorisé." });
  }
  if (!/^[a-z0-9_-]{1,30}\.(svg|png|webp|jpg)$/.test(String(avatar || ""))) {
    return res.status(400).json({ erreur: "Choisis une photo de profil." });
  }

  const { error } = await admin
    .from("profiles")
    .upsert({ id: user.id, email: user.email, pseudo: p, avatar }, { onConflict: "id" });
  if (error) {
    if (error.code === "23505") return res.status(409).json({ erreur: "Ce pseudo est déjà pris." });
    return res.status(500).json({ erreur: "Impossible d’enregistrer ton profil." });
  }
  return res.status(200).json({ ok: true, pseudo: p, avatar });
}
