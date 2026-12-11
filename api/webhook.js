// POST /api/webhook : Stripe nous prévient quand un abonnement change
import Stripe from "stripe";
import { admin } from "../lib/serveur.js";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

// Stripe exige le corps brut de la requête pour vérifier la signature
export const config = { api: { bodyParser: false } };

function lireCorpsBrut(req) {
  return new Promise((ok, ko) => {
    const morceaux = [];
    req.on("data", (c) => morceaux.push(c));
    req.on("end", () => ok(Buffer.concat(morceaux)));
    req.on("error", ko);
  });
}

function planDepuisPrix(idPrix) {
  if (idPrix === process.env.STRIPE_PRICE_ANNUEL) return "annuel";
  if (idPrix === process.env.STRIPE_PRICE_MENSUEL) return "mensuel";
  return null;
}

async function appliquerAbonnement(sub, userIdConnu) {
  const item = sub.items?.data?.[0];
  const plan = planDepuisPrix(item?.price?.id);
  const actif = ["active", "trialing"].includes(sub.status);
  // Selon la version de l'API Stripe, la date de fin est sur l'abonnement ou sur son article
  const fin = sub.current_period_end ?? item?.current_period_end ?? null;
  const clientId = typeof sub.customer === "string" ? sub.customer : sub.customer?.id;

  const maj = {
    plan: actif && plan ? plan : "gratuit",
    statut: sub.status,
    fin_periode: fin ? new Date(fin * 1000).toISOString() : null,
    stripe_customer_id: clientId,
  };

  const userId = sub.metadata?.user_id || userIdConnu;
  let requete = admin.from("profiles").update(maj);
  requete = userId ? requete.eq("id", userId) : requete.eq("stripe_customer_id", clientId);
  const { error } = await requete;
  if (error) throw error;
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).end();

  let event;
  try {
    const brut = await lireCorpsBrut(req);
    event = stripe.webhooks.constructEvent(brut, req.headers["stripe-signature"], process.env.STRIPE_WEBHOOK_SECRET);
  } catch (e) {
    return res.status(400).send("Signature invalide");
  }

  try {
    if (event.type === "checkout.session.completed") {
      const s = event.data.object;
      if (s.mode === "subscription" && s.subscription) {
        const id = typeof s.subscription === "string" ? s.subscription : s.subscription.id;
        const sub = await stripe.subscriptions.retrieve(id);
        await appliquerAbonnement(sub, s.client_reference_id);
      }
    } else if (event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted") {
      await appliquerAbonnement(event.data.object, null);
    }
    return res.status(200).json({ recu: true });
  } catch (e) {
    console.error("webhook", e?.message);
    return res.status(500).send("Erreur");
  }
}
