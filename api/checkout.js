// POST /api/checkout { plan: "mensuel" | "annuel" } : ouvre la page de paiement Stripe
import Stripe from "stripe";
import { lireUtilisateur, lireProfil, abonnementActif, urlDuSite } from "../lib/serveur.js";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ erreur: "Méthode non autorisée." });

  const user = await lireUtilisateur(req);
  if (!user) return res.status(401).json({ erreur: "Connecte-toi pour t’abonner." });

  const { plan } = req.body || {};
  const prix =
    plan === "annuel" ? process.env.STRIPE_PRICE_ANNUEL :
    plan === "mensuel" ? process.env.STRIPE_PRICE_MENSUEL : null;
  if (!prix) return res.status(400).json({ erreur: "Offre inconnue." });

  const profil = await lireProfil(user.id);
  if (profil?.role === "admin") return res.status(409).json({ erreur: "Compte administrateur : tu as déjà un accès illimité." });
  if (abonnementActif(profil)) return res.status(409).json({ erreur: "Tu as déjà un abonnement actif.", portail: true });

  const site = urlDuSite(req);
  const params = {
    mode: "subscription",
    line_items: [{ price: prix, quantity: 1 }],
    client_reference_id: user.id,
    locale: "fr",
    success_url: site + "/?paiement=ok#compte",
    cancel_url: site + "/#tarifs",
    subscription_data: { metadata: { user_id: user.id } },
    custom_text: {
      submit: {
        message:
          "En payant, tu demandes l’accès immédiat au service et tu acceptes que l’abonnement ne soit pas remboursable (voir les conditions de vente du site).",
      },
    },
  };
  if (profil?.stripe_customer_id) params.customer = profil.stripe_customer_id;
  else params.customer_email = user.email;

  try {
    const session = await stripe.checkout.sessions.create(params);
    return res.status(200).json({ url: session.url });
  } catch (e) {
    console.error("checkout", e?.message);
    return res.status(500).json({ erreur: "Impossible d’ouvrir le paiement. Réessaie dans un instant." });
  }
}
