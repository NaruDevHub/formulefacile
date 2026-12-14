// GET /api/config : donne au site l'adresse et la clé PUBLIQUE de Supabase
// (la clé publique peut être vue par tout le monde : c'est normal)
export default function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.status(200).json({
    url: process.env.SUPABASE_URL || "",
    site: (process.env.SITE_URL || "").replace(/\/$/, ""),   // adresse publique du site (sert aux liens canoniques) : une seule variable à changer
    cle: process.env.SUPABASE_PUBLISHABLE_KEY || "sb_publishable_E1bX0yvw-4vgXpZnxEQIog_fOXguHxF",
  });
}
