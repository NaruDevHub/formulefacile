// Outils partagés par toutes les fonctions du dossier api/
import { createClient } from "@supabase/supabase-js";
import { createHash } from "node:crypto";

// ---- Réglages des quotas (modifie ces nombres si tu veux changer les limites) ----
export const LIMITE_GRATUITE_JOUR = 3;     // visiteurs et comptes gratuits : par jour
export const LIMITE_PREMIUM_MOIS = 150;    // abonnés Premium : par mois (remis à 150 chaque mois)

// Client "administrateur" : ne sert QUE côté serveur (la clé secrète ne quitte jamais Vercel)
export const admin = createClient(
  process.env.SUPABASE_URL || "https://invalide.supabase.co",
  process.env.SUPABASE_SECRET_KEY || "invalide",
  { auth: { persistSession: false, autoRefreshToken: false } }
);

// Liste les réglages Vercel qui manquent (pour afficher un message clair au lieu de planter)
export function reglagesManquants() {
  const m = [];
  if (!process.env.SUPABASE_URL) m.push("SUPABASE_URL");
  if (!process.env.SUPABASE_SECRET_KEY) m.push("SUPABASE_SECRET_KEY");
  return m;
}

// Retrouve l'utilisateur connecté à partir du jeton envoyé par le site
export async function lireUtilisateur(req) {
  const entete = req.headers["authorization"] || "";
  const jeton = entete.startsWith("Bearer ") ? entete.slice(7) : null;
  if (!jeton) return null;
  const { data, error } = await admin.auth.getUser(jeton);
  if (error || !data?.user) return null;
  return data.user;
}

export async function lireProfil(userId) {
  const { data } = await admin.from("profiles").select("*").eq("id", userId).maybeSingle();
  return data || null;
}

// Abonnement Stripe en cours ?
export function abonnementActif(profil) {
  return !!profil && profil.plan !== "gratuit" && ["active", "trialing"].includes(profil.statut);
}

// Quel niveau d'accès ? admin (illimité), premium (150 par mois) ou gratuit (3 par jour)
export function acces(profil) {
  if (profil?.role === "admin") return { niveau: "admin", illimite: true, limite: null, periode: null };
  const cadeau = profil?.premium_jusqu_au && new Date(profil.premium_jusqu_au) > new Date();
  if (abonnementActif(profil) || cadeau) {
    return { niveau: "premium", illimite: false, limite: LIMITE_PREMIUM_MOIS, periode: "mois" };
  }
  return { niveau: "gratuit", illimite: false, limite: LIMITE_GRATUITE_JOUR, periode: "jour" };
}

export function aujourdhui() {
  return new Date().toISOString().slice(0, 10);
}
export function debutDuMois() {
  return new Date().toISOString().slice(0, 8) + "01";
}

// Clé + jour qui servent à compter les essais : l'utilisateur (par jour ou par mois),
// ou une empreinte chiffrée de l'adresse IP pour les visiteurs non connectés
export function cleQuota(req, user, a) {
  if (user) {
    return a.periode === "mois"
      ? { cle: "m:" + user.id, jour: debutDuMois() }
      : { cle: "u:" + user.id, jour: aujourdhui() };
  }
  const ip =
    (req.headers["x-forwarded-for"] || "").split(",")[0].trim() ||
    req.socket?.remoteAddress ||
    "inconnue";
  const empreinte = createHash("sha256").update(ip + (process.env.SEL_IP || "")).digest("hex").slice(0, 32);
  return { cle: "ip:" + empreinte, jour: aujourdhui() };
}

export function urlDuSite(req) {
  return (process.env.SITE_URL || "https://" + req.headers.host).replace(/\/$/, "");
}
