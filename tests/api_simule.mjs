import { Readable } from "node:stream";
process.env.SUPABASE_URL = "https://x.supabase.co"; process.env.SUPABASE_SECRET_KEY = "sb_secret_test";
process.env.ANTHROPIC_API_KEY = "k"; process.env.CRON_SECRET = "secretsecretsecret";
process.env.STRIPE_SECRET_KEY = "sk_test_x"; process.env.STRIPE_WEBHOOK_SECRET = "whsec_test"; process.env.STRIPE_PRICE_ANNUEL = "price_a"; process.env.STRIPE_PRICE_MENSUEL = "price_m";
const S = await import("./lib/serveur.js");
const { admin, acces, cleQuota } = S;
let echecs = 0; const ok = (c, m) => { console.log((c ? "OK    : " : "ÉCHEC : ") + m); if (!c) echecs++; };
const futur = new Date(Date.now() + 5 * 864e5).toISOString(), passe = new Date(Date.now() - 864e5).toISOString();

// ---- acces() ----
ok(acces({ role: "admin" }).illimite, "admin : illimité");
ok(acces({ plan: "annuel", statut: "active" }).illimite && acces({ plan: "annuel", statut: "active" }).limite === null, "annuel actif : VRAIMENT illimité (plus de 150)");
ok(acces({ plan: "annuel", statut: "canceled" }).limite === 3, "annuel résilié : retour au gratuit (3/jour)");
ok(acces({ plan: "mensuel", statut: "active" }).limite === 150 && acces({ plan: "mensuel", statut: "active" }).periode === "mois", "mensuel : 150 par cycle");
const am = acces({ plan: "mensuel", statut: "active", recompense_fin: futur });
ok(am.illimite && am.recompense && am.niveau === "mensuel", "mensuel + lot actif : illimité (non décompté des 150)");
ok(acces({ plan: "gratuit", statut: "aucun", recompense_fin: futur }).illimite, "gratuit + lot actif : illimité");
ok(acces({ plan: "gratuit", statut: "aucun", recompense_fin: passe }).limite === 3, "lot expiré : retour à 3/jour");
ok(acces(null).limite === 3, "visiteur : 3/jour");
const k1 = cleQuota({ headers: {} }, { id: "u" }, { periode: "mois" }, { fin_periode: "2027-01-10T00:00:00Z" });
const k2 = cleQuota({ headers: {} }, { id: "u" }, { periode: "mois" }, { fin_periode: "2027-02-10T00:00:00Z" });
ok(k1.jour === "2027-01-10" && k2.jour === "2027-02-10" && k1.jour !== k2.jour, "mensuel : nouveau compteur à chaque renouvellement (date de fin de période)");

// ---- helpers de simulation ----
function simuler(etat, { debit = true, budget = true, quota = 1 } = {}) {
  const appels = [];
  admin.auth.getUser = async () => ({ data: { user: { id: "u1", email: "a@x.fr" } }, error: null });
  admin.rpc = async (n, a) => {
    appels.push(n);
    if (n === "etat_utilisateur") return { data: etat, error: null };
    if (n === "debit_ok") return { data: debit, error: null };
    if (n === "budget_ok") return { data: budget, error: null };
    if (n === "utiliser_quota") return { data: quota, error: null };
    return { data: null, error: null };
  };
  return appels;
}
function res() { const r = { code: 200, body: null, headers: {}, setHeader(k, v) { r.headers[k] = v; }, status(c) { r.code = c; return r; }, json(b) { r.body = b; return r; }, send(b) { r.body = b; return r; }, end() { return r; } }; return r; }
globalThis.fetch = async () => ({ ok: true, json: async () => ({ content: [{ text: '{"formule":"=SOMME(A1:A3)","explication":"ok"}' }] }) });
const formule = (await import("./api/formule.js")).default;
const req = (corps = { question: "additionner la colonne A" }) => ({ method: "POST", headers: { authorization: "Bearer j" }, body: corps, socket: {} });

let ap = simuler({ role: "user", plan: "annuel", statut: "active" });
let r = res(); await formule(req(), r);
ok(r.code === 200 && r.body.illimite && !ap.includes("utiliser_quota"), "formule : annuel → AUCUN décompte de quota");
ok(ap.includes("debit_ok") && ap.includes("budget_ok") && ap.includes("compter_utilisation"), "formule : annuel → anti-script + budget + classement comptés");
ap = simuler({ role: "admin" }); r = res(); await formule(req(), r);
ok(r.code === 200 && !ap.includes("utiliser_quota") && !ap.includes("budget_ok"), "formule : admin → ni quota ni budget");
ap = simuler({ role: "user", plan: "mensuel", statut: "active", fin_periode: futur }, { quota: -1 }); r = res(); await formule(req(), r);
ok(r.code === 429 && r.body.limite && r.body.max === 150, "formule : mensuel à 150 → 429 côté SERVEUR");
ap = simuler({ role: "user", plan: "gratuit", statut: "aucun" }, { debit: false }); r = res(); await formule(req(), r);
ok(r.code === 429 && r.body.debit && !ap.includes("utiliser_quota"), "formule : trop de requêtes/minute → 429 sans consommer de quota");
ap = simuler({ role: "user", plan: "annuel", statut: "active" }, { budget: false }); r = res(); await formule(req(), r);
ok(r.code === 503, "formule : budget global du jour atteint → 503");
ap = simuler({ role: "user", plan: "mensuel", statut: "active", recompense_fin: futur }); r = res(); await formule(req(), r);
ok(r.code === 200 && r.body.illimite && !ap.includes("utiliser_quota"), "formule : mensuel avec lot → non décompté");
globalThis.fetch = async () => ({ ok: false, status: 500, json: async () => ({}) });
ap = simuler({ role: "user", plan: "gratuit", statut: "aucun" }, { quota: 1 }); r = res(); await formule(req(), r);
ok(r.code === 502 && ap.includes("rendre_quota") && !ap.includes("compter_utilisation"), "formule : IA en panne → essai rendu, rien compté au classement");
globalThis.fetch = async () => ({ ok: true, json: async () => ({ content: [{ text: '{"formule":"","explication":"hors sujet"}' }] }) });
ap = simuler({ role: "user", plan: "gratuit", statut: "aucun" }); r = res(); await formule(req(), r);
ok(ap.includes("rendre_quota") && !ap.includes("compter_utilisation"), "formule : hors sujet → essai rendu, pas compté au classement");

// ---- admin ----
const adminApi = (await import("./api/admin.js")).default;
ap = simuler({ role: "user" }); r = res(); await adminApi({ method: "POST", headers: { authorization: "Bearer j" }, body: { action: "publier", type: "general", texte: "x", confirme: true } }, r);
ok(r.code === 403 && !ap.includes("envoyer_general"), "admin API : un simple membre est refusé (403) côté serveur");
r = res(); await adminApi({ method: "POST", headers: {}, body: { action: "inbox" } }, r);
ok(r.code === 401, "admin API : non connecté → 401");
ap = simuler({ role: "admin" }); r = res(); await adminApi({ method: "POST", headers: { authorization: "Bearer j" }, body: { action: "publier", type: "general", texte: "x" } }, r);
ok(r.code === 400 && !ap.includes("envoyer_general"), "admin API : message général sans confirmation → refusé");
ap = simuler({ role: "admin" }); r = res(); await adminApi({ method: "POST", headers: { authorization: "Bearer j" }, body: { action: "publier", type: "general", texte: "x", confirme: true } }, r);
ok(r.code === 200 && ap.includes("envoyer_general"), "admin API : message général confirmé → envoyé");

// ---- cron ----
const cron = (await import("./api/cron.js")).default;
r = res(); await cron({ headers: {} }, r); ok(r.code === 401, "cron : sans secret → 401");
r = res(); await cron({ headers: { authorization: "Bearer mauvais" } }, r); ok(r.code === 401, "cron : mauvais secret → 401");
ap = simuler({}); r = res(); await cron({ headers: { authorization: "Bearer secretsecretsecret" } }, r); ok(r.code === 200 && ap.includes("tick"), "cron : bon secret → tick exécuté");

// ---- webhook : idempotence ----
const Stripe = (await import("stripe")).default; const st = new Stripe("sk_test_x");
const webhook = (await import("./api/webhook.js")).default;
const evt = { id: "evt_1", type: "customer.subscription.deleted", data: { object: { id: "sub_1", status: "canceled", customer: "cus_1", metadata: { user_id: "u1" }, items: { data: [{ price: { id: "price_a" } }] } } } };
const corps = JSON.stringify(evt);
const entete = st.webhooks.generateTestHeaderString({ payload: corps, secret: "whsec_test" });

const mk = (b, h) => { const q = Readable.from([Buffer.from(b)]); q.method = "POST"; q.headers = { "stripe-signature": h }; return q; };
const vus = new Map(); const majProfils = [];
admin.from = (t) => {
  const c = {};
  c.insert = async (row) => { if (t === "stripe_evenements") { if (vus.has(row.id)) return { error: { code: "23505" } }; vus.set(row.id, { traite: false }); } return { error: null }; };
  c.select = () => c; c.eq = (col, val) => { c._eq = [col, val]; return c; };
  c.maybeSingle = async () => ({ data: vus.get(c._eq?.[1]) || null });
  c.update = (maj) => { c._maj = maj; return c; };
  c.then = (res, rej) => { if (t === "profiles") majProfils.push(c._maj); if (t === "stripe_evenements" && c._maj?.traite) vus.get(c._eq[1]).traite = true; return Promise.resolve({ error: null }).then(res, rej); };
  return c;
};
admin.rpc = async () => ({ data: null, error: null });
r = res(); await webhook(mk(corps, "t=1,v1=mauvais"), r); ok(r.code === 400, "webhook : mauvaise signature → 400");
r = res(); await webhook(mk(corps, entete), r); ok(r.code === 200 && majProfils.length === 1 && majProfils[0].plan === "gratuit", "webhook : résiliation appliquée (plan → gratuit)");
r = res(); await webhook(mk(corps, st.webhooks.generateTestHeaderString({ payload: corps, secret: "whsec_test" })), r);
ok(r.code === 200 && r.body.doublon === true && majProfils.length === 1, "webhook : même événement rejoué → ignoré (idempotent)");
console.log(echecs ? "\n" + echecs + " ÉCHEC(S)" : "\nTOUT EST OK"); process.exit(echecs ? 1 : 0);
