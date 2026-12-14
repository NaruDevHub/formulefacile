// GET /api/statut : qui est connecté, son niveau, ses essais restants. Déclenche aussi le rattrapage (tick).
import { admin, lireUtilisateur, lireEtat, acces, cleQuota, reglagesManquants, estAdminRole, suspension } from "../lib/serveur.js";
import { envoyerFile } from "../lib/emails.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const manque = reglagesManquants();
  if (manque.length) return res.status(500).json({ erreur: "Réglage manquant dans Vercel : " + manque.join(", ") + "." });
  try {
    // Rattrapage : au plus toutes les 10 minutes (fin de mois, lots, etc.), même si le cron du jour est en retard
    try {
      const { data: t } = await admin.rpc("tick_si_besoin");
      if (t && t.emails_en_attente > 0) await envoyerFile(5);
    } catch (e) { /* le site continue à fonctionner */ }

    const user = await lireUtilisateur(req);
    const etat = user ? await lireEtat(user) : null;
    const a = acces(etat);

    let restants = null;
    if (!a.illimite) {
      const q = cleQuota(req, user, a, etat);
      const { data } = await admin.from("usage").select("n").eq("cle", q.cle).eq("jour", q.jour).maybeSingle();
      restants = Math.max(0, a.limite - (data?.n || 0));
    }

    // Préférences du compte (langue du site, thème, langue des formules...) : retrouvées sur tous les appareils
    let prefs = null;
    if (user) {
      try {
        const { data: pr } = await admin.from("profiles").select("langue,theme,langue_formule,logiciel_pref,sep_formule").eq("id", user.id).maybeSingle();
        if (pr) prefs = pr;
      } catch (e) { /* les préférences ne bloquent jamais le statut */ }
    }

    res.status(200).json({
      prefs,
      connecte: !!user,
      id: user?.id || null,
      email: user?.email || null,
      role: etat?.role || "user",
      est_admin: estAdminRole(etat?.role),          // administrateur OU Fondateur (sert à afficher les outils admin)
      est_fondateur: etat?.role === "founder",       // l'écran Fondateur est de toute façon revérifié par le serveur
      suspendu_jusqu_au: suspension(etat)?.jusqua || null,
      offert_type: etat?.offert_type || null, offert_fin: etat?.offert_fin || null,
      pseudo: etat?.pseudo || null,
      avatar: etat?.avatar || null,
      plan: etat?.plan || "gratuit",
      statut: etat?.statut || "aucun",
      fin_periode: etat?.fin_periode || null,
      niveau: a.niveau, illimite: a.illimite, periode: a.periode, max: a.limite, restants,
      recompense: a.recompense, recompense_fin: etat?.recompense_fin || null,
      recompenses_reserve: etat?.recompenses_reserve || 0,
      badges: etat?.badges || [],
      notifs_email: etat?.notifs_email ?? true,
      membre_depuis: etat?.created_at || null,
    });
  } catch (e) {
    console.error("statut:", e?.message);
    res.status(500).json({ erreur: "Service momentanément indisponible." });
  }
}
