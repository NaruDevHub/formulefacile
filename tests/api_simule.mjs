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
globalThis.fetch = async () => ({ ok: false, status: 500, text: async () => "erreur", json: async () => ({}) });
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

// =====================================================================
// ---- Fondateur : hiérarchie, offerts, suspension, API Fondateur ----
// =====================================================================
const { estAdminRole, suspension } = S;
ok(acces({ role: "founder" }).illimite && estAdminRole("founder") && estAdminRole("admin") && !estAdminRole("user"), "acces : Fondateur illimité, hiérarchie admin/founder");
ok(acces({ role: "user", offert_type: "annuel" }).illimite && acces({ role: "user", offert_type: "personnalise" }).illimite, "acces : Premium offert annuel / personnalisé = illimité");
const ao = acces({ role: "user", plan: "gratuit", statut: "aucun", offert_type: "mensuel" });
ok(ao.limite === 150 && ao.periode === "mois" && ao.cycle === "civil", "acces : Premium offert mensuel = 150 par mois civil");
ok(cleQuota({ headers: {} }, { id: "u" }, ao, {}).cle === "o:u", "acces : le quota d'un Premium offert est séparé de Stripe (clé o:)");
ok(acces({ role: "user", plan: "mensuel", statut: "active", offert_type: "mensuel" }).cycle === "stripe", "acces : vrai abonnement mensuel prioritaire sur l'offert");
ok(suspension({ suspendu_jusqu_au: futur }) && !suspension({ suspendu_jusqu_au: passe }) && !suspension({}), "suspension() : détecte uniquement une suspension en cours");

// formule : suspension + stats Fondateur
globalThis.fetch = async () => ({ ok: true, json: async () => ({ content: [{ text: '{"formule":"=SOMME(A1:A3)","explication":"ok"}' }], usage: { input_tokens: 120, output_tokens: 40 } }) });
let notes = [];
function simulerN(etat, o = {}) {
  const appels = simuler(etat, o); const base = admin.rpc;
  admin.rpc = async (n, a) => { if (n === "noter_generation") notes.push(a); return base(n, a); };
  return appels;
}
ap = simulerN({ role: "user", plan: "gratuit", statut: "aucun", suspendu_jusqu_au: futur, suspension_motif: "spam" }); r = res(); await formule(req(), r);
ok(r.code === 403 && r.body.suspendu && !ap.includes("debit_ok") && !ap.includes("utiliser_quota"), "formule : compte suspendu → 403 avant tout calcul");
notes = []; ap = simulerN({ role: "founder" }); r = res(); await formule(req(), r);
ok(r.code === 200 && r.body.illimite && !ap.includes("utiliser_quota") && !ap.includes("budget_ok") && ap.includes("compter_utilisation"), "formule : Fondateur → illimité ET compté au classement comme tout le monde");
ok(notes.length === 1 && notes[0].p_resultat === "reussie" && notes[0].p_in === 120 && notes[0].p_out === 40, "formule : génération réussie + jetons enregistrés pour le tableau de bord");
ap = simulerN({ role: "user", plan: "gratuit", statut: "aucun", offert_type: "annuel" }); r = res(); await formule(req(), r);
ok(r.code === 200 && !ap.includes("utiliser_quota"), "formule : Premium annuel offert → pas de quota");
globalThis.fetch = async () => ({ ok: false, status: 500, text: async () => "boom", json: async () => ({}) });
notes = []; ap = simulerN({ role: "user", plan: "gratuit", statut: "aucun" }); r = res(); await formule(req(), r);
ok(notes[0]?.p_resultat === "echec", "formule : panne IA → échec enregistré");
globalThis.fetch = async () => ({ ok: true, json: async () => ({ content: [{ text: '{"formule":"","explication":"hs"}' }], usage: { input_tokens: 5, output_tokens: 5 } }) });
notes = []; ap = simulerN({ role: "user", plan: "gratuit", statut: "aucun" }); r = res(); await formule(req(), r);
ok(notes[0]?.p_resultat === "refus", "formule : hors sujet → « refus » enregistré");
globalThis.fetch = async () => ({ ok: true, json: async () => ({ content: [{ text: "pas du json" }] }) });
notes = []; ap = simulerN({ role: "user", plan: "gratuit", statut: "aucun" }); r = res(); await formule(req(), r);
ok(r.code === 500 && notes[0]?.p_resultat === "echec" && ap.includes("rendre_quota"), "formule : réponse illisible → échec noté, essai rendu");

const fromOriginal = admin.from;
// API Fondateur
const fond = (await import("./api/fondateur.js")).default;
const appelF = async (etat, corps, { code = "" } = {}) => {
  const trace = []; const base = simuler(etat);
  const rpcBase = admin.rpc;
  admin.rpc = async (n, a) => {
    trace.push([n, a]);
    if (n === "fondateur_stats") return { data: { tokens: { entree_mois: 0 }, budget_jour: 10 }, error: null };
    if (n === "fondateur_badges_etat") return { data: { pseudo: "Eric", role: "user", honneurs: [] }, error: null };
    if (n === "fondateur_utilisateurs") return { data: { total: 1, lignes: [{ id: "11111111-1111-1111-1111-111111111111", role: "user", plan: "gratuit", statut: "aucun", email: "e@x.fr", offert: null }] }, error: null };
    if (n === "fondateur_journal") return { data: [], error: null };
    return rpcBase(n, a);
  };
  admin.from = () => { const c = { select: () => c, in: () => c, then: (ok2) => Promise.resolve({ data: [] }).then(ok2) }; return c; };
  const rr = res(); await fond({ method: "POST", headers: { authorization: "Bearer j" }, body: corps }, rr);
  return { rr, trace };
};
const ID = "11111111-1111-1111-1111-111111111111";
let x = await appelF({ role: "user" }, { action: "stats_live" });
ok(x.rr.code === 403 && !x.trace.some(([n]) => n === "fondateur_stats"), "API Fondateur : un simple membre → 403, aucune donnée lue");
x = await appelF({ role: "admin" }, { action: "stats_live" });
ok(x.rr.code === 403 && !x.trace.some(([n]) => n === "fondateur_stats"), "API Fondateur : un ADMINISTRATEUR → 403, aucune donnée lue");
for (const action of ["utilisateurs", "utilisateur", "appliquer", "pseudo", "suspendre", "revoquer_sessions", "journal", "finance", "badges_etat", "avertir", "message"]) {
  x = await appelF({ role: "admin" }, { action, id: ID, confirmer: true });
  if (x.rr.code !== 403 || x.trace.some(([n]) => /fondateur_|mod_|appliquer|changer|offrir|envoyer_admin|journaliser/.test(n))) ok(false, "API Fondateur : l'admin ne doit pas pouvoir " + action);
}
ok(true, "API Fondateur : 11 actions testées avec un admin → toutes refusées sans aucune écriture");
r = res(); await fond({ method: "POST", headers: {}, body: { action: "stats_live" } }, r); ok(r.code === 401, "API Fondateur : non connecté → 401");
r = res(); await fond({ method: "GET", headers: {} }, r); ok(r.code === 405, "API Fondateur : GET refusé");
x = await appelF({ role: "founder" }, { action: "stats_live" });
ok(x.rr.code === 200 && x.rr.body.budget.max === 3000 && x.rr.body.cout === null, "API Fondateur : stats OK, coût IA = null tant que les prix ne sont pas configurés");
x = await appelF({ role: "founder" }, { action: "utilisateurs", filtre: "bidon", recherche: "a".repeat(300) });
ok(x.rr.code === 200 && x.trace.find(([n]) => n === "fondateur_utilisateurs")[1].p_filtre === "tous" && x.trace.find(([n]) => n === "fondateur_utilisateurs")[1].p_recherche.length === 100, "API Fondateur : filtre inconnu → « tous », recherche tronquée à 100");
ok(x.rr.body.lignes[0].quota.restants === 3 || x.rr.body.lignes[0].quota.restants === 3, "API Fondateur : le nombre de demandes restantes est calculé (gratuit = 3)");
x = await appelF({ role: "founder" }, { action: "utilisateur", id: "pas-un-uuid" }); ok(x.rr.code === 400, "API Fondateur : identifiant invalide → 400");
x = await appelF({ role: "founder" }, { action: "series", periode: "hier" }); ok(x.rr.code === 400, "API Fondateur : période invalide → 400");
x = await appelF({ role: "founder" }, { action: "avatar", id: ID, avatar: "../../etc/passwd" }); ok(x.rr.code === 400, "API Fondateur : avatar hors liste → 400");
x = await appelF({ role: "founder" }, { action: "avatar", id: ID, avatar: "a3.svg" }); ok(x.rr.code === 200 && x.trace.some(([n]) => n === "mod_avatar"), "API Fondateur : avatar autorisé accepté");
x = await appelF({ role: "founder" }, { action: "pseudo", id: ID, pseudo: "a b" }); ok(x.rr.code === 400, "API Fondateur : pseudo invalide → 400");
x = await appelF({ role: "founder" }, { action: "pseudo", id: ID, retirer: true }); ok(x.rr.code === 400 && !x.trace.some(([n]) => n === "mod_pseudo"), "API Fondateur : retirer un pseudo sans confirmation → 400");
x = await appelF({ role: "founder" }, { action: "suspendre", id: ID, jours: 3, raison: "spam" }); ok(x.rr.code === 400 && !x.trace.some(([n]) => n === "mod_suspendre"), "API Fondateur : suspendre sans confirmation → 400");
x = await appelF({ role: "founder" }, { action: "suspendre", id: ID, jours: 3, raison: "spam", confirmer: true }); ok(x.rr.code === 200 && x.trace.find(([n]) => n === "mod_suspendre")[1].p_jours === 3, "API Fondateur : suspension confirmée → appliquée");
x = await appelF({ role: "founder" }, { action: "appliquer", id: ID, honneurs: [{ badge: "top1", expire_le: null }] }); ok(x.rr.code === 400 && !x.trace.some(([n]) => n === "appliquer_badges_fondateur"), "API Fondateur : badges sans confirmation → 400");
x = await appelF({ role: "founder" }, { action: "appliquer", id: ID, confirmer: true, premium: { type: "diamant" } }); ok(x.rr.code === 400, "API Fondateur : type de Premium inconnu → 400");
x = await appelF({ role: "founder" }, { action: "appliquer", id: ID, confirmer: true, honneurs: [{ badge: "top1", expire_le: "pas une date" }] }); ok(x.rr.code === 400, "API Fondateur : date de badge invalide → 400");
x = await appelF({ role: "founder" }, { action: "appliquer", id: ID, confirmer: true, honneurs: [{ badge: "top1", expire_le: null }], premium: { type: "annuel", fin: null } });
const ra = x.trace.find(([n]) => n === "appliquer_badges_fondateur");
ok(x.rr.code === 200 && ra[1].p_role === null && ra[1].p_honneurs[0].badge === "top1" && ra[1].p_premium.type === "annuel", "API Fondateur : badges + Premium offert appliqués en une transaction, rôle inchangé");
// changement de rôle : code de sécurité obligatoire
delete process.env.FONDATEUR_CODE_SECURITE;
x = await appelF({ role: "founder" }, { action: "appliquer", id: ID, confirmer: true, role: "admin", confirmation_pseudo: "Eric", code: "n'importe" });
ok(x.rr.code === 403 && /FONDATEUR_CODE_SECURITE/.test(x.rr.body.erreur) && !x.trace.some(([n]) => n === "appliquer_badges_fondateur"), "rôle : sans code configuré dans Vercel → REFUSÉ (sécurité par défaut)");
process.env.FONDATEUR_CODE_SECURITE = "un-code-solide-123";
x = await appelF({ role: "founder" }, { action: "appliquer", id: ID, confirmer: true, role: "admin", confirmation_pseudo: "Eric", code: "mauvais" });
ok(x.rr.code === 403 && !x.trace.some(([n]) => n === "appliquer_badges_fondateur"), "rôle : mauvais code → 403, rien appliqué");
x = await appelF({ role: "founder" }, { action: "appliquer", id: ID, confirmer: true, role: "admin", confirmation_pseudo: "Autre", code: "un-code-solide-123" });
ok(x.rr.code === 400 && !x.trace.some(([n]) => n === "appliquer_badges_fondateur"), "rôle : pseudo mal retapé → 400");
x = await appelF({ role: "founder" }, { action: "appliquer", id: ID, confirmer: true, role: "admin", confirmation_pseudo: "eric", code: "un-code-solide-123" });
ok(x.rr.code === 200 && x.trace.find(([n]) => n === "appliquer_badges_fondateur")[1].p_role === "admin", "rôle : bon code + pseudo → rôle appliqué");
x = await appelF({ role: "founder" }, { action: "appliquer", id: ID, confirmer: true, role: "user", honneurs: [] });
ok(x.rr.code === 200 && x.trace.find(([n]) => n === "appliquer_badges_fondateur")[1].p_role === null, "rôle inchangé (même rôle demandé) : pas de code exigé");
x = await appelF({ role: "founder" }, { action: "inconnue" }); ok(x.rr.code === 400, "API Fondateur : action inconnue → 400");

// erreurs SQL traduites en français (pas de message technique)
{
  const rpcBase = admin.rpc; simuler({ role: "founder" });
  admin.rpc = async (n) => n === "etat_utilisateur" ? { data: { role: "founder" }, error: null } : n === "debit_ok" ? { data: true, error: null } : { data: null, error: { message: "DERNIER_FONDATEUR" } };
  const rr = res(); await fond({ method: "POST", headers: { authorization: "Bearer j" }, body: { action: "lever_suspension", id: ID } }, rr);
  ok(rr.code === 400 && /dernier Fondateur/.test(rr.body.erreur), "API Fondateur : erreur de base traduite en français");
  admin.rpc = async (n) => n === "etat_utilisateur" ? { data: { role: "founder" }, error: null } : n === "debit_ok" ? { data: true, error: null } : { data: null, error: { message: "relation foo does not exist" } };
  const r2 = res(); await fond({ method: "POST", headers: { authorization: "Bearer j" }, body: { action: "lever_suspension", id: ID } }, r2);
  ok(r2.code === 500 && !/relation/.test(JSON.stringify(r2.body)), "API Fondateur : erreur technique jamais exposée au navigateur");
}

// ---- Finance : calcul à partir de données Stripe (aucune valeur inventée) ----
const F = await import("./lib/finance.js");
const donnees = { mrr: 1500, actifs: 3, programmees: 1, tronque: false, multiples: false, devise: "eur",
  factures: [{ j: "2026-12-11", m: "2026-12", h: "09", c: 1000, dev: "eur" }, { j: "2026-12-05", m: "2026-12", h: "10", c: 500, dev: "eur" }, { j: "2026-11-20", m: "2026-11", h: "11", c: 2000, dev: "eur" }, { j: "2026-12-11", m: "2026-12", h: "12", c: 999, dev: "usd" }],
  remb: [{ j: "2026-12-11", m: "2026-12", h: "15", c: 300, dev: "eur" }], resilies: [{ j: "2026-12-10", m: "2026-12", h: "08" }, { j: "2026-09-01", m: "2026-09", h: "08" }] };
const fa = F.agreger(donnees, "30j", "2026-12-11", "sk_test_x");
ok(fa.mrr === 1500 && fa.arr === 18000 && fa.mode === "test", "finance : MRR/ARR = chiffres Stripe, mode test détecté");
ok(fa.encaisse.aujourdhui === 1000 && fa.rembourse.aujourdhui === 300 && fa.net.aujourdhui === 700, "finance : encaissé − remboursé du jour (devise principale seulement)");
ok(fa.net.mois === 1200 && fa.net.total === 3200 && fa.net.semaine === 700, "finance : mois / depuis le lancement / semaine (depuis lundi 7 déc.)");
ok(fa.resilies.aujourdhui === 0 && fa.resilies.semaine === 1 && fa.resilies.mois === 1 && fa.resilies.total === 2, "finance : résiliations par période");
ok(fa.serie.find((p) => p.t === "2026-12-11").montant === 700 && fa.serie.length === 3, "finance : courbe 30 jours");
ok(F.agreger(donnees, "tout", "2026-12-11", "sk_live_x").mode === "live" && F.agreger(donnees, "tout", "2026-12-11", "sk_live_x").serie.length === 2, "finance : courbe par mois + mode réel détecté");
ok(F.agreger(donnees, "jour", "2026-12-11", "").serie.map((p) => p.t).sort().join() === "09h,15h", "finance : courbe horaire du jour");
delete process.env.STRIPE_SECRET_KEY;
const fno = await F.donneesFinance("30j");
ok(fno.disponible === false && !("mrr" in fno), "finance : sans clé Stripe → « indisponible », aucun chiffre");
process.env.STRIPE_SECRET_KEY = "sk_test_x";
ok(F.coutEstime(1e6, 1e6) === null, "coût IA : prix non configurés → null (jamais inventé)");
process.env.ANTHROPIC_PRIX_ENTREE_PAR_MILLION = "1"; process.env.ANTHROPIC_PRIX_SORTIE_PAR_MILLION = "5";
ok(F.coutEstime(2e6, 1e6) === 7, "coût IA : calcul avec les prix saisis (2×1 + 1×5 = 7)");
delete process.env.ANTHROPIC_PRIX_ENTREE_PAR_MILLION; delete process.env.ANTHROPIC_PRIX_SORTIE_PAR_MILLION;

// ---- ping (présence) ----
const ping = (await import("./api/ping.js")).default;
{
  const trace = []; admin.auth.getUser = async () => ({ data: { user: { id: "u1" } }, error: null });
  admin.rpc = async (n, a) => { trace.push([n, a]); return { data: n === "debit_ok" ? true : null, error: null }; };
  let rr = res(); await ping({ method: "POST", headers: { "x-visiteur": "abc" }, socket: {} }, rr); ok(rr.code === 400, "ping : identifiant trop court → 400");
  rr = res(); await ping({ method: "POST", headers: { "x-visiteur": "abcdef123456", authorization: "Bearer j" }, socket: {} }, rr);
  ok(rr.code === 200 && trace.find(([n]) => n === "presence_ping")[1].p_user === "u1", "ping : présence enregistrée avec le compte vérifié par le serveur");
  rr = res(); await ping({ method: "POST", headers: { "x-visiteur": "abcdef123456" }, socket: {} }, rr);
  ok(trace.filter(([n]) => n === "presence_ping").pop()[1].p_user === null, "ping : visiteur anonyme → aucun compte");
  admin.rpc = async (n) => ({ data: n === "debit_ok" ? false : null, error: null });
  rr = res(); await ping({ method: "POST", headers: { "x-visiteur": "abcdef123456" }, socket: {} }, rr); ok(rr.code === 429, "ping : bourrage → 429");
  rr = res(); await ping({ method: "GET", headers: {} }, rr); ok(rr.code === 405, "ping : GET refusé");
}

// ---- statut + admin ----
admin.from = fromOriginal;
const statut = (await import("./api/statut.js")).default;
for (const [role, estF, estA] of [["founder", true, true], ["admin", false, true], ["user", false, false]]) {
  simuler({ role, plan: "gratuit", statut: "aucun", badges: [] }); admin.rpc = ((b) => async (n, a) => n === "tick_si_besoin" ? { data: null, error: null } : b(n, a))(admin.rpc);
  const rr = res(); await statut({ method: "GET", headers: { authorization: "Bearer j" }, socket: {} }, rr);
  ok(rr.body.est_fondateur === estF && rr.body.est_admin === estA && rr.body.id === "u1", "statut : " + role + " → est_fondateur=" + estF + ", est_admin=" + estA);
}
ap = simuler({ role: "founder" }); r = res(); await adminApi({ method: "POST", headers: { authorization: "Bearer j" }, body: { action: "publier", type: "general", texte: "x", confirme: true } }, r);
ok(r.code === 200 && ap.includes("envoyer_general"), "admin API : un Fondateur peut aussi utiliser les outils admin");
{
  simuler({ role: "admin" });
  const b = admin.rpc; admin.rpc = async (n, a) => n === "gerer_badges" ? { data: null, error: { message: "INTERDIT" } } : b(n, a);
  admin.from = () => { const c = { select: () => c, ilike: () => c, limit: async () => ({ data: [{ id: "x", pseudo: "Naru" }] }) }; return c; };
  r = res(); await adminApi({ method: "POST", headers: { authorization: "Bearer j" }, body: { action: "badges", pseudo: "Naru", actifs: ["actif"] } }, r);
  ok(r.code === 400 && /pas le droit/.test(r.body.erreur), "admin API : un admin ne peut pas toucher aux badges d'un Fondateur (refus traduit)");
  admin.from = () => { const c = { select: () => c, ilike: () => c, eq: () => c, in: async () => ({ data: null, error: { message: "permission denied" } }), limit: async () => ({ data: [{ id: "x", pseudo: "Naru" }] }) }; return c; };
  r = res(); await adminApi({ method: "POST", headers: { authorization: "Bearer j" }, body: { action: "badges_lire", pseudo: "Naru" } }, r);
  ok(r.code === 500 && !("actifs" in r.body), "admin API : lecture des badges en échec → erreur 500 (jamais une liste vide qui ferait tout décocher)");
}

console.log(echecs ? "\n" + echecs + " ÉCHEC(S)" : "\nTOUT EST OK"); process.exit(echecs ? 1 : 0);
