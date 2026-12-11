// Chiffres financiers du tableau de bord Fondateur : lus DIRECTEMENT chez Stripe (jamais inventés).
// Si Stripe ne répond pas ou si la clé manque : on renvoie { disponible:false } et l'écran affiche "indisponible".
import Stripe from "stripe";

const MAX = 3000;          // sécurité : on ne lit pas plus de 3000 factures / remboursements / abonnements
const DUREE_CACHE = 120e3; // 2 minutes (évite de rappeler Stripe à chaque rafraîchissement)
let cache = null, cacheLe = 0;

const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" });
function parisCles(secondes) {
  const p = Object.fromEntries(fmt.formatToParts(new Date(secondes * 1000)).map((x) => [x.type, x.value]));
  return { j: `${p.year}-${p.month}-${p.day}`, m: `${p.year}-${p.month}`, h: p.hour };
}
const jourParis = () => parisCles(Date.now() / 1000).j;
function debutSemaine(jour) {                      // lundi de la semaine de "jour" (AAAA-MM-JJ)
  const d = new Date(jour + "T12:00:00Z");
  const decal = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - decal);
  return d.toISOString().slice(0, 10);
}

function mensualise(prix) {                        // montant d'un prix récurrent ramené à 1 mois (en centimes)
  if (!prix?.unit_amount || !prix.recurring) return 0;
  const n = prix.recurring.interval_count || 1;
  switch (prix.recurring.interval) {
    case "month": return prix.unit_amount / n;
    case "year": return prix.unit_amount / (12 * n);
    case "week": return (prix.unit_amount * 52) / 12 / n;
    case "day": return (prix.unit_amount * 365) / 12 / n;
    default: return 0;
  }
}

async function lireStripe() {
  const cle = process.env.STRIPE_SECRET_KEY;
  const stripe = new Stripe(cle);
  let mrr = 0, actifs = 0, programmees = 0, tronque = false;
  const devises = {};
  for await (const s of stripe.subscriptions.list({ status: "active", limit: 100 })) {
    if (actifs >= MAX) { tronque = true; break; }
    actifs++;
    if (s.cancel_at_period_end) programmees++;
    for (const it of s.items?.data || []) {
      const m = mensualise(it.price);
      mrr += m * (it.quantity || 1);
      if (m) devises[it.price.currency] = (devises[it.price.currency] || 0) + 1;
    }
  }
  const factures = [];
  for await (const f of stripe.invoices.list({ status: "paid", limit: 100 })) {
    if (factures.length >= MAX) { tronque = true; break; }
    if (f.amount_paid > 0) factures.push({ ...parisCles(f.created), c: f.amount_paid, dev: f.currency });
  }
  const remb = [];
  for await (const r of stripe.refunds.list({ limit: 100 })) {
    if (remb.length >= MAX) { tronque = true; break; }
    if (r.status === "succeeded") remb.push({ ...parisCles(r.created), c: r.amount, dev: r.currency });
  }
  const resilies = [];
  for await (const s of stripe.subscriptions.list({ status: "canceled", limit: 100 })) {
    if (resilies.length >= MAX) { tronque = true; break; }
    resilies.push(parisCles(s.canceled_at || s.ended_at || s.created));
  }
  const devise = Object.entries({ ...devises, ...Object.fromEntries(factures.map((f) => [f.dev, 1])) }).sort((a, b) => b[1] - a[1])[0]?.[0] || "eur";
  const multiples = new Set([...factures.map((f) => f.dev), ...remb.map((r) => r.dev), ...Object.keys(devises)]).size > 1;
  return { mrr: Math.round(mrr), actifs, programmees, factures, remb, resilies, tronque, devise, multiples };
}

async function charger() {
  if (cache && Date.now() - cacheLe < DUREE_CACHE) return cache;
  cache = await lireStripe();
  cacheLe = Date.now();
  return cache;
}

// Calcul pur (testable sans Stripe) : d = données lues, aujourdhui = 'AAAA-MM-JJ' (Paris)
export function agreger(d, periode, aujourdhui, cle) {
  const sem = debutSemaine(aujourdhui), mois = aujourdhui.slice(0, 8) + "01";
  const dev = d.devise;
  const somme = (liste, depuis) => liste.filter((x) => x.dev === dev && (!depuis || x.j >= depuis)).reduce((t, x) => t + x.c, 0);
  const compte = (depuis) => d.resilies.filter((x) => !depuis || x.j >= depuis).length;
  const bloc = (liste) => ({ aujourdhui: somme(liste, aujourdhui), semaine: somme(liste, sem), mois: somme(liste, mois), total: somme(liste) });
  const brut = bloc(d.factures), rembourse = bloc(d.remb);
  const net = Object.fromEntries(Object.keys(brut).map((k) => [k, brut[k] - rembourse[k]]));

  // courbe des encaissements pour la période demandée
  const cles = {};
  const ajouter = (k, c) => { cles[k] = (cles[k] || 0) + c; };
  const nbJours = { "7j": 7, "30j": 30, "90j": 90 }[periode];
  const depuisJ = nbJours ? new Date(new Date(aujourdhui + "T12:00:00Z").getTime() - (nbJours - 1) * 864e5).toISOString().slice(0, 10) : null;
  for (const f of d.factures) {
    if (f.dev !== dev) continue;
    if (periode === "jour") { if (f.j === aujourdhui) ajouter(f.h + "h", f.c); }
    else if (periode === "tout") ajouter(f.m, f.c);
    else if (!depuisJ || f.j >= depuisJ) ajouter(f.j, f.c);
  }
  for (const r of d.remb) {
    if (r.dev !== dev) continue;
    if (periode === "jour") { if (r.j === aujourdhui) ajouter(r.h + "h", -r.c); }
    else if (periode === "tout") ajouter(r.m, -r.c);
    else if (!depuisJ || r.j >= depuisJ) ajouter(r.j, -r.c);
  }
  return {
    disponible: true,
    mode: /^(sk|rk)_live_/.test(cle || "") ? "live" : "test",
    devise: dev, devises_multiples: d.multiples, tronque: d.tronque,
    mrr: d.mrr, arr: d.mrr * 12,
    abonnes_stripe: d.actifs, resiliation_programmee: d.programmees,
    encaisse: brut, rembourse, net,
    resilies: { aujourdhui: compte(aujourdhui), semaine: compte(sem), mois: compte(mois), total: compte() },
    serie: Object.entries(cles).map(([t, c]) => ({ t, montant: c })),
    maj: new Date().toISOString(),
  };
}

// periode : 'jour' | '7j' | '30j' | '90j' | 'tout' (mêmes étiquettes que la base, pour fusionner les courbes)
export async function donneesFinance(periode = "30j") {
  const cle = process.env.STRIPE_SECRET_KEY || "";
  if (!cle) return { disponible: false, raison: "STRIPE_SECRET_KEY n’est pas configurée dans Vercel." };
  let d;
  try { d = await charger(); }
  catch (e) {
    console.error("finance: Stripe", e?.message);
    return { disponible: false, raison: "Stripe ne répond pas pour le moment." };
  }
  return agreger(d, periode, jourParis(), cle);
}

// Coût estimé de l'IA : uniquement si TU as renseigné les prix dans Vercel (sinon : null, jamais inventé)
export function coutEstime(tokensIn, tokensOut) {
  const pin = Number(process.env.ANTHROPIC_PRIX_ENTREE_PAR_MILLION);
  const pout = Number(process.env.ANTHROPIC_PRIX_SORTIE_PAR_MILLION);
  if (!(pin >= 0) || !(pout >= 0) || !process.env.ANTHROPIC_PRIX_ENTREE_PAR_MILLION || !process.env.ANTHROPIC_PRIX_SORTIE_PAR_MILLION) return null;
  return (Number(tokensIn) / 1e6) * pin + (Number(tokensOut) / 1e6) * pout;   // dans la devise des prix saisis
}
export const deviseCout = () => (process.env.ANTHROPIC_DEVISE || "USD").toLowerCase();
export const tauxCout = () => Number(process.env.ANTHROPIC_TAUX_VERS_DEVISE_STRIPE) || null;
