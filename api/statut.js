// GET /api/statut : dit au site qui est connecté, son niveau et combien d'essais il reste
import { admin, lireUtilisateur, lireProfil, acces, cleQuota, reglagesManquants } from "../lib/serveur.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const manque = reglagesManquants();
  if (manque.length) return res.status(500).json({ erreur: "Réglage manquant dans Vercel : " + manque.join(", ") + "." });
  try {
    const user = await lireUtilisateur(req);
    const profil = user ? await lireProfil(user.id) : null;
    const a = acces(profil);

    let restants = null;
    if (!a.illimite) {
      const q = cleQuota(req, user, a);
      const { data } = await admin.from("usage").select("n").eq("cle", q.cle).eq("jour", q.jour).maybeSingle();
      restants = Math.max(0, a.limite - (data?.n || 0));
    }

    res.status(200).json({
      connecte: !!user,
      email: user?.email || null,
      role: profil?.role || "user",
      pseudo: profil?.pseudo || null,
      avatar: profil?.avatar || null,
      plan: profil?.plan || "gratuit",
      statut: profil?.statut || "aucun",
      fin_periode: profil?.fin_periode || null,
      premium_jusqu_au: profil?.premium_jusqu_au || null,
      niveau: a.niveau,
      illimite: a.illimite,
      periode: a.periode,
      max: a.limite,
      restants,
    });
  } catch (e) {
    res.status(500).json({ erreur: "Service momentanément indisponible." });
  }
}
