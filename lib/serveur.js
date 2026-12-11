// Outils partagés par toutes les fonctions du dossier api/
import { createClient } from "@supabase/supabase-js";
import { createHash } from "node:crypto";

// ---- Réglages des quotas (modifie ces nombres si tu veux changer les limites) ----
export const LIMITE_GRATUITE_JOUR = 3;     // comptes gratuits et visiteurs : par jour
export const LIMITE_MENSUEL = 150;         // abonnés MENSUELS : par cycle de facturation
// Abonnés ANNUELS et administrateurs : illimité (aucun plafond caché par personne).
// Seules protections : débit maximum par minute (anti-script) et budget global du jour (protège ta facture IA).
export const DEBIT_MAX = Number(process.env.DEBIT_MAX) || 10;                  // requêtes max...
export const DEBIT_FENETRE = 60;                                                // ...par 60 secondes
export const BUDGET_JOUR_GLOBAL = Number(process.env.BUDGET_JOUR_GLOBAL) || 3000; // requêtes IA max par jour, tout le site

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

// État complet d'une personne (profil + lot actif + badges). Crée le profil s'il manquait.
export async function lireEtat(user) {
  let { data, error } = await admin.rpc("etat_utilisateur", { p_user: user.id });
  if (error) throw error;
  if (!data) {
    await admin.from("profiles").upsert({ id: user.id, email: user.email }, { onConflict: "id", ignoreDuplicates: true });
    ({ data, error } = await admin.rpc("etat_utilisateur", { p_user: user.id }));
    if (error) throw error;
  }
  return data;
}

export function abonnementActif(e) {
  return !!e && e.plan !== "gratuit" && ["active", "trialing"].includes(e.statut);
}

// Quel niveau d'accès ?
//  admin   : illimité
//  annuel  : illimité
//  lot     : 14 jours illimités (gagnant du classement), PAS décompté des 150 d'un abonné mensuel
//  mensuel : 150 par cycle de facturation
//  gratuit : 3 par jour
export function acces(e) {
  if (e?.role === "admin") return { niveau: "admin", illimite: true, limite: null, periode: null, recompense: false };
  const actif = abonnementActif(e);
  if (actif && e.plan === "annuel") return { niveau: "annuel", illimite: true, limite: null, periode: null, recompense: false };
  const niveauBase = actif && e.plan === "mensuel" ? "mensuel" : "gratuit";
  if (e?.recompense_fin && new Date(e.recompense_fin) > new Date()) {
    return { niveau: niveauBase, illimite: true, limite: null, periode: null, recompense: true };
  }
  if (niveauBase === "mensuel") return { niveau: "mensuel", illimite: false, limite: LIMITE_MENSUEL, periode: "mois", recompense: false };
  return { niveau: "gratuit", illimite: false, limite: LIMITE_GRATUITE_JOUR, periode: "jour", recompense: false };
}

// Date du jour à Paris (AAAA-MM-JJ)
export function jourParis(d = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

// Clé + jour qui servent à compter : par jour (gratuit), par cycle de facturation (mensuel),
// ou empreinte chiffrée de l'IP pour les visiteurs non connectés.
export function cleQuota(req, user, a, e) {
  if (user) {
    if (a.periode === "mois") {
      // Le cycle est identifié par la date de fin de période Stripe : il change à chaque renouvellement
      const jour = e?.fin_periode ? new Date(e.fin_periode).toISOString().slice(0, 10) : jourParis().slice(0, 8) + "01";
      return { cle: "m:" + user.id, jour };
    }
    return { cle: "u:" + user.id, jour: jourParis() };
  }
  return { cle: "ip:" + empreinteIp(req), jour: jourParis() };
}

export function empreinteIp(req) {
  const ip =
    (req.headers["x-forwarded-for"] || "").split(",")[0].trim() ||
    req.socket?.remoteAddress ||
    "inconnue";
  return createHash("sha256").update(ip + (process.env.SEL_IP || "")).digest("hex").slice(0, 32);
}

export function urlDuSite(req) {
  return (process.env.SITE_URL || "https://" + req.headers.host).replace(/\/$/, "");
}

// Exige un administrateur : renvoie {user, etat} ou répond 401/403 et renvoie null
export async function exigerAdmin(req, res) {
  const user = await lireUtilisateur(req);
  if (!user) { res.status(401).json({ erreur: "Connecte-toi d’abord." }); return null; }
  const etat = await lireEtat(user);
  if (etat?.role !== "admin") { res.status(403).json({ erreur: "Réservé aux administrateurs." }); return null; }
  return { user, etat };
}

// Profil brut (inclut les données Stripe) : usage SERVEUR uniquement (paiement, portail)
export async function lireProfil(userId) {
  const { data } = await admin.from("profiles").select("*").eq("id", userId).maybeSingle();
  return data || null;
}
