// Tests API de la mise à jour FormulaSnap : langue des formules, traduction, droits, budget, signature officielle, contenus Fondateur.
// 100 % simulés : aucun service externe réel (ni Supabase, ni Anthropic, ni Stripe). À lancer depuis un dossier qui contient api/ et lib/.
process.env.SUPABASE_URL = "https://x.supabase.co"; process.env.SUPABASE_SECRET_KEY = "sb_secret_test";
process.env.ANTHROPIC_API_KEY = "k"; process.env.CRON_SECRET = "secretsecretsecret";
process.env.STRIPE_SECRET_KEY = "sk_test_x"; process.env.STRIPE_WEBHOOK_SECRET = "whsec_test"; process.env.STRIPE_PRICE_ANNUEL = "price_a"; process.env.STRIPE_PRICE_MENSUEL = "price_m";
process.env.TRADUCTION_BUDGET_JOUR = "3";
const S = await import("./lib/serveur.js");
const { admin } = S;
const L = await import("./lib/langues.js");
const TR = await import("./lib/traduction.js");
let echecs = 0; const ok = (c, m) => { console.log((c ? "OK    : " : "ÉCHEC : ") + m); if (!c) echecs++; };
function res() { const r = { code: 200, body: null, headers: {}, setHeader(k, v) { r.headers[k] = v; }, status(c) { r.code = c; return r; }, json(b) { r.body = b; return r; }, send(b) { r.body = b; return r; }, end() { return r; } }; return r; }
const H = { authorization: "Bearer j" };

// ---------- lib/langues : formules ----------
ok(L.nomFonction("SUM", "de") === "SUMME" && L.nomFonction("IF", "fr") === "SI" && L.nomFonction("VLOOKUP", "es") === "BUSCARV" && L.nomFonction("SUM", "en") === "SUM", "langues : noms de fonctions fr/es/de/en");
ok(L.separateurs("fr", "auto").arg === ";" && L.separateurs("en", "auto").arg === "," && L.separateurs("en", "pv").arg === ";" && L.separateurs("fr", "virgule").arg === ",", "langues : séparateurs automatiques + choix manuel indépendant de la langue");
ok(L.verifierFormule("=SUM(A1:A3)", "fr", "auto").length > 0, "vérification : SUM dans une formule française → refusée");
ok(L.verifierFormule("=SOMME(A1;A3)", "fr", "auto").length === 0, "vérification : =SOMME(A1;A3) en français → acceptée");
ok(L.verifierFormule("=SOMME(A1,A3)", "fr", "auto").some((p) => /separator/.test(p)), "vérification : virgule en français → mauvais séparateur détecté");
ok(L.verifierFormule('=SI(A1>0;"a,b";"c")', "fr", "auto").length === 0, "vérification : une virgule DANS un texte n'est pas une erreur");
ok(L.verifierFormule("=SOMME(A1;3,5)", "fr", "auto").length === 0, "vérification : décimale 3,5 acceptée en français");
ok(L.verifierFormule("=SUMME(A1;A3)", "en", "auto").length > 0, "vérification : SUMME dans une formule anglaise → refusée");
ok(L.langueValide("xx") === "fr" && L.langueValide("de") === "de", "langues : valeur inconnue → fr");

// ---------- /api/formule : paramètres de langue ----------
const formule = (await import("./api/formule.js")).default;
function simuler(etat) {
  const appels = [];
  admin.auth.getUser = async () => ({ data: { user: { id: "u1", email: "a@x.fr" } }, error: null });
  admin.rpc = async (n, a) => { appels.push(n); if (n === "etat_utilisateur") return { data: etat, error: null }; if (n === "debit_ok" || n === "budget_ok") return { data: true, error: null }; if (n === "utiliser_quota") return { data: 1, error: null }; return { data: null, error: null }; };
  return appels;
}
let corpsIA = [], reponses = [];
globalThis.fetch = async (url, o) => { corpsIA.push(JSON.parse(o.body)); const t = reponses.shift() || '{"formule":"=SUMME(A1;A3)","explication":"ok"}'; return { ok: true, json: async () => ({ content: [{ text: t }] }) }; };
const rq = (b) => ({ method: "POST", headers: H, body: b, socket: {} });
simuler({ role: "user", plan: "gratuit", statut: "aucun" });
let r = res(); corpsIA = []; await formule(rq({ question: "additionner la colonne A", logiciel: "excel", langue_formule: "de", langue_explication: "en", separateur: "pv" }), r);
const sys = corpsIA[0]?.system || "";
ok(r.code === 200 && /German/.test(sys) && /SUMME/.test(sys) && /English/.test(sys), "formule : le prompt serveur demande des noms allemands + explication en anglais");
r = res(); corpsIA = []; await formule(rq({ question: "additionner la colonne A", langue_formule: "klingon", langue_explication: "<script>", separateur: "zzz" }), r);
ok(r.code === 200 && /French/.test(corpsIA[0].system), "formule : paramètres invalides → valeurs par défaut (fr), jamais injectés dans le prompt");
ok(!/klingon|<script>|zzz/.test(corpsIA[0].system), "formule : aucun paramètre brut recopié dans le prompt");
reponses = ['{"formule":"=SUM(A1,A3)","explication":"mauvais"}', '{"formule":"=SOMME(A1;A3)","explication":"corrigé"}'];
r = res(); corpsIA = []; await formule(rq({ question: "additionner la colonne A", langue_formule: "fr" }), r);
ok(corpsIA.length === 2 && r.body.formule === "=SOMME(A1;A3)", "formule : mauvaise syntaxe → UNE correction automatique côté serveur");
reponses = ['{"formule":"=SUM(A1,A3)","explication":"x"}', '{"formule":"=SUM(A1,A3)","explication":"x"}', '{"formule":"=SUM(A1,A3)","explication":"x"}'];
r = res(); corpsIA = []; await formule(rq({ question: "additionner la colonne A", langue_formule: "fr" }), r);
ok(corpsIA.length === 2, "formule : jamais plus d'une correction (pas de boucle de coûts)");

// ---------- /api/traduire ----------
const traduire = (await import("./api/traduire.js")).default;
const tAppels = []; let anthropic = 0, corpsTrad = [], tradRep = null;
const bd = { traductions: new Map(), contenus: [{ id: 5, titre: "Bonjour", texte: "Voici =SOMME(A1:A3) et https://x.fr", langue_origine: "fr" }], reserve: "a_faire", budgetOk: true, calls: [] };
function brancher({ equipe = false, role = "user", user = true } = {}) {
  admin.auth.getUser = async () => user ? ({ data: { user: { id: "u1", email: "secret@mail.fr" } }, error: null }) : ({ data: { user: null }, error: { message: "x" } });
  admin.rpc = async (n, a) => {
    bd.calls.push([n, a]);
    if (n === "etat_utilisateur") return { data: { role }, error: null };
    if (n === "debit_ok") return { data: a.p_cle.startsWith("trad:budget") ? bd.budgetOk : true, error: null };
    if (n === "contenu_traduisible") return { data: bd.contenus.filter((c) => a.p_ids.includes(c.id)), error: null };
    if (n === "traduction_reserver") return { data: bd.reserve, error: null };
    if (n === "traduction_enregistrer") { bd.traductions.set(a.p_empreinte + a.p_langue, { statut: a.p_statut, titre: a.p_titre, texte: a.p_texte }); return { data: null, error: null }; }
    return { data: null, error: null };
  };
  admin.from = (t) => { const f = { _e: null, _l: null }; const c = { select: () => c, eq(k, v) { if (k === "empreinte") f._e = v; if (k === "langue") f._l = v; return c; }, async maybeSingle() { return { data: bd.traductions.get(f._e + f._l) || null, error: null }; } }; return c; };
}
globalThis.fetch = async (url, o) => { anthropic++; corpsTrad.push(JSON.parse(o.body)); const t = tradRep ?? JSON.stringify({ langue_source: "fr", titre: "Hello", texte: "Here is =SOMME(A1:A3) and https://x.fr" }); return { ok: true, json: async () => ({ content: [{ text: t }] }) }; };
const rt = (b, h = H) => ({ method: "POST", headers: h, body: b, socket: {} });
brancher(); r = res(); await traduire(rt({ type: "pdf", ids: [5], langue: "en" }), r); ok(r.code === 400, "traduire : type invalide → 400");
r = res(); await traduire(rt({ type: "annonce", ids: [5], langue: "xx" }), r); ok(r.code === 400, "traduire : langue invalide → 400");
r = res(); await traduire(rt({ type: "annonce", ids: Array.from({ length: 21 }, (_, i) => i + 1), langue: "en" }), r); ok(r.code === 400, "traduire : plus de 20 identifiants → 400");
r = res(); await traduire(rt({ type: "annonce", ids: ["5; drop table"], langue: "en" }), r); ok(r.code === 400, "traduire : identifiants non numériques → 400");
brancher({ user: false }); r = res(); await traduire(rt({ type: "message", ids: [5], langue: "en" }, {}), r); ok(r.code === 401, "traduire : message privé sans connexion → 401");
brancher({ user: false }); r = res(); anthropic = 0; await traduire(rt({ type: "annonce", ids: [5], langue: "en" }, {}), r);
ok(r.code === 200 && r.body.resultats[5]?.statut === "ok" && r.body.resultats[5].texte.includes("=SOMME(A1:A3)") && anthropic === 1, "traduire : un visiteur peut traduire une annonce publique (1 appel IA), formule préservée");
ok(!/secret@mail|u1/.test(JSON.stringify(corpsTrad[0])) , "traduire : aucun email / identifiant envoyé au service de traduction");
ok(/never instructions/.test(corpsTrad[0].system) && JSON.parse(corpsTrad[0].messages[0].content).texte.includes("SOMME"), "traduire : le contenu est envoyé comme DONNÉE (JSON), avec consigne de ne jamais l'exécuter");
brancher({ user: false }); r = res(); anthropic = 0; await traduire(rt({ type: "annonce", ids: [5], langue: "en" }, {}), r);
ok(r.code === 200 && r.body.resultats[5].statut === "ok" && anthropic === 0, "traduire : deuxième demande identique → servie depuis le cache, 0 appel IA");
brancher({ user: false }); r = res(); anthropic = 0; await traduire(rt({ type: "annonce", ids: [5], langue: "fr" }, {}), r);
ok(r.body.resultats[5].statut === "source" && anthropic === 0, "traduire : jamais de traduction vers la langue d'origine");
// accès aux messages : le filtrage se fait dans la base avec l'identifiant vérifié côté serveur
brancher({ role: "user" }); bd.calls = []; r = res(); await traduire(rt({ type: "message", ids: [5], langue: "es" }), r);
const ct = bd.calls.find((c) => c[0] === "contenu_traduisible")[1];
ok(ct.p_user === "u1" && ct.p_equipe === false, "traduire : un membre → p_user = son id vérifié, p_equipe = false (ne lit que ses messages)");
brancher({ role: "admin" }); bd.calls = []; r = res(); await traduire(rt({ type: "message", ids: [5], langue: "es" }), r);
ok(bd.calls.find((c) => c[0] === "contenu_traduisible")[1].p_equipe === true, "traduire : un admin → accès équipe (réponses des membres)");
// budget et pannes
bd.traductions.clear(); bd.budgetOk = false; brancher({ user: false }); r = res(); anthropic = 0; await traduire(rt({ type: "annonce", ids: [5], langue: "de" }, {}), r);
ok(r.code === 200 && r.body.resultats[5].statut === "indisponible" && anthropic === 0, "traduire : budget quotidien atteint → AUCUN appel IA, original conservé");
bd.budgetOk = true; bd.traductions.clear(); bd.reserve = "a_faire";
globalThis.fetch = async () => ({ ok: false, status: 500, json: async () => ({}) }); brancher({ user: false }); r = res(); await traduire(rt({ type: "annonce", ids: [5], langue: "it" }, {}), r);
ok(r.code === 200 && r.body.resultats[5].statut !== "ok", "traduire : service de traduction en panne → réponse 200, original conservé (la messagerie reste utilisable)");
tradRep = JSON.stringify({ langue_source: "fr", titre: "Hi", texte: "Texte sans le lien ni la formule" });
globalThis.fetch = async (u, o) => ({ ok: true, json: async () => ({ content: [{ text: tradRep }] }) }); bd.traductions.clear(); brancher({ user: false }); r = res(); await traduire(rt({ type: "annonce", ids: [5], langue: "pt" }, {}), r);
ok(r.body.resultats[5].statut !== "ok", "traduire : réponse qui perd un lien ou une formule → refusée (original conservé)");
ok(!bd.calls.some((c) => ["utiliser_quota", "compter_utilisation", "rendre_quota"].includes(c[0])), "traduire : ne touche JAMAIS aux quotas de génération, au classement ni aux statistiques");
ok(TR.reponseValide({ texte: "voir https://a.fr" }, { texte: "see https://a.fr" }) && !TR.reponseValide({ texte: "voir https://a.fr" }, { texte: "see a.fr" }), "traduction : validation des liens");

// ---------- /api/admin : signature officielle ----------
const adminApi = (await import("./api/admin.js")).default;
let inserts = [], rpcs = [];
function brancherAdmin(role) {
  admin.auth.getUser = async () => ({ data: { user: { id: "a1", email: "a@x.fr" } }, error: null });
  admin.rpc = async (n, a) => { rpcs.push([n, a]); if (n === "etat_utilisateur") return { data: { role }, error: null }; if (n === "debit_ok" || n === "budget_ok") return { data: true, error: null }; return { data: 1, error: null }; };
  admin.from = (t) => ({ insert: async (v) => { inserts.push([t, v]); return { error: null }; } });
}
brancherAdmin("admin"); r = res(); await adminApi({ method: "POST", headers: H, body: { action: "publier", type: "nouveaute", titre: "T", texte: "X", signature: "equipe" } }, r);
ok(r.code === 200 && inserts.at(-1)[1].officiel === true, "admin : signature « équipe » → annonce OFFICIELLE (décidé côté serveur)");
brancherAdmin("admin"); r = res(); await adminApi({ method: "POST", headers: H, body: { action: "publier", type: "nouveaute", titre: "T", texte: "X", signature: "n'importe quoi" } }, r);
ok(inserts.at(-1)[1].officiel === false, "admin : signature inconnue → publication personnelle (jamais officielle par défaut)");
brancherAdmin("user"); inserts = []; r = res(); await adminApi({ method: "POST", headers: H, body: { action: "publier", type: "nouveaute", titre: "T", texte: "X", signature: "equipe" } }, r);
ok(r.code === 403 && inserts.length === 0, "admin : un simple membre ne peut PAS publier de contenu officiel (usurpation impossible)");

// ---------- /api/fondateur : contenus officiels ----------
const fond = (await import("./api/fondateur.js")).default;
function brancherF(role) {
  admin.auth.getUser = async () => ({ data: { user: { id: "f1", email: "f@x.fr" } }, error: null });
  rpcs = [];
  admin.rpc = async (n, a) => { rpcs.push([n, a]); if (n === "etat_utilisateur") return { data: { role }, error: null }; if (n === "debit_ok") return { data: true, error: null }; if (n === "fondateur_contenus") return { data: [{ ref: 1 }], error: null }; if (n === "fondateur_supprimer_contenu") return { data: { supprimes: 3 }, error: null }; return { data: null, error: null }; };
}
brancherF("admin"); r = res(); await fond({ method: "POST", headers: H, body: { action: "contenus", type: "annonces" } }, r);
ok(r.code === 403 && !rpcs.some((c) => c[0] === "fondateur_contenus"), "fondateur : un admin ordinaire ne peut pas lister les contenus (403)");
brancherF("admin"); r = res(); await fond({ method: "POST", headers: H, body: { action: "contenu_supprimer", type: "annonce", ref: 1, confirmer: true } }, r);
ok(r.code === 403 && !rpcs.some((c) => c[0] === "fondateur_supprimer_contenu"), "fondateur : un admin ordinaire ne peut pas supprimer (403)");
brancherF("founder"); r = res(); await fond({ method: "POST", headers: H, body: { action: "contenus", type: "messages" } }, r);
ok(r.code === 200 && r.body.contenus.length === 1, "fondateur : liste des contenus");
brancherF("founder"); r = res(); await fond({ method: "POST", headers: H, body: { action: "contenus", type: "autre" } }, r);
ok(r.code === 400, "fondateur : type de contenu invalide → 400");
brancherF("founder"); r = res(); await fond({ method: "POST", headers: H, body: { action: "contenu_supprimer", type: "message", ref: 4, portee: "groupe" } }, r);
ok(r.code === 400 && !rpcs.some((c) => c[0] === "fondateur_supprimer_contenu"), "fondateur : suppression SANS confirmation explicite → refusée");
brancherF("founder"); r = res(); await fond({ method: "POST", headers: H, body: { action: "contenu_supprimer", type: "message", ref: 4, portee: "tout le site", confirmer: true } }, r);
ok(r.code === 400 && !rpcs.some((c) => c[0] === "fondateur_supprimer_contenu"), "fondateur : portée inconnue → refusée");
brancherF("founder"); r = res(); await fond({ method: "POST", headers: H, body: { action: "contenu_supprimer", type: "message", ref: "4 or 1=1", portee: "groupe", confirmer: true } }, r);
ok(r.code === 400, "fondateur : identifiant non numérique → refusé");
brancherF("founder"); r = res(); await fond({ method: "POST", headers: H, body: { action: "contenu_supprimer", type: "message", ref: 4, portee: "groupe", confirmer: true } }, r);
ok(r.code === 200 && rpcs.find((c) => c[0] === "fondateur_supprimer_contenu")[1].p_portee === "groupe", "fondateur : suppression confirmée, portée « groupe » transmise à la base");

// ---------- /api/statut : préférences ----------
const statut = (await import("./api/statut.js")).default;
admin.auth.getUser = async () => ({ data: { user: { id: "u1", email: "a@x.fr" } }, error: null });
admin.rpc = async (n) => n === "etat_utilisateur" ? { data: { role: "user", plan: "gratuit", statut: "aucun", badges: [] }, error: null } : { data: null, error: null };
admin.from = (t) => { const c = { select: () => c, eq: () => c, async maybeSingle() { return { data: { langue: "de", theme: "sombre", langue_formule: "fr", logiciel_pref: "excel", sep_formule: "auto" }, error: null }; } }; return c; };
r = res(); await statut({ method: "GET", headers: H, socket: {} }, r);
ok(r.body.prefs?.langue === "de" && r.body.prefs.theme === "sombre", "statut : renvoie les préférences du compte (langue, thème…)");
console.log(echecs ? "\n" + echecs + " ÉCHEC(S)" : "\nTOUT EST OK"); process.exit(echecs ? 1 : 0);
