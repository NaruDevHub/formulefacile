// POST /api/portail : page Stripe où l'abonné gère ou résilie son abonnement
import Stripe from "stripe";
import { lireUtilisateur, lireProfil, urlDuSite } from "../lib/serveur.js";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ erreur: "Méthode non autorisée." });
  const user = await lireUtilisateur(req);
  if (!user) return res.status(401).json({ erreur: "Connecte-toi d’abord." });

  const profil = await lireProfil(user.id);
  if (!profil?.stripe_customer_id) return res.status(400).json({ erreur: "Aucun abonnement trouvé sur ce compte." });

  try {
    const session = await stripe.billingPortal.sessions.create({
      customer: profil.stripe_customer_id,
      return_url: urlDuSite(req) + "/#compte",
    });
    return res.status(200).json({ url: session.url });
  } catch (e) {
    console.error("portail", e?.message);
    return res.status(500).json({ erreur: "Impossible d’ouvrir la gestion de l’abonnement." });
  }
}
