// Banc d'essai Playwright (voir docs/TESTS.md). Pas de dépendance ajoutée au projet : npm i --no-save playwright && npx playwright install chromium
// Banc d'essai Playwright : charge index.html avec des API/Supabase simulés (aucun service externe réel).
const { chromium, firefox, webkit } = require("playwright");
const fs = require("fs");
const RACINE = require("path").resolve(__dirname, "..", "..");   // racine du projet (index.html, i18n.js, avatars/)
const ROLES = {
  visiteur: { connecte: false },
  gratuit: { connecte: true, id: "u1", email: "a@x.fr", role: "user", pseudo: "Alice", avatar: "a2.svg", plan: "gratuit", statut: "aucun", niveau: "gratuit", illimite: false, periode: "jour", max: 3, restants: 2, badges: [] },
  mensuel: { connecte: true, id: "u2", email: "b@x.fr", role: "user", pseudo: "Bob", avatar: "a3.svg", plan: "mensuel", statut: "active", niveau: "mensuel", illimite: false, periode: "mois", max: 150, restants: 120, fin_periode: "2027-01-05T00:00:00Z", badges: ["premium_mensuel", "actif"] },
  annuel: { connecte: true, id: "u3", email: "c@x.fr", role: "user", pseudo: "Carla", avatar: "a4.svg", plan: "annuel", statut: "active", niveau: "annuel", illimite: true, periode: "an", max: 0, restants: null, fin_periode: "2027-09-05T00:00:00Z", badges: ["premium_annuel", "top1", "certifie", "fidele"] },
  admin: { connecte: true, id: "u4", email: "d@x.fr", role: "admin", est_admin: true, pseudo: "Dina", avatar: "a5.svg", plan: "gratuit", statut: "aucun", niveau: "admin", illimite: true, periode: "jour", max: 0, restants: null, badges: ["admin", "actif"] },
  fondateur: { connecte: true, id: "u5", email: "naru@x.fr", role: "founder", est_admin: true, est_fondateur: true, pseudo: "Naru", avatar: "a1.svg", plan: "annuel", statut: "active", niveau: "admin", illimite: true, periode: "jour", max: 0, restants: null, badges: ["founder", "admin", "premium_annuel", "top1", "top2", "top3", "actif", "certifie", "fidele"] },
};
const NOUV = [
  { id: 3, titre: "Bienvenue sur FormuleFacile", texte: "Bonjour à tous ! Une nouvelle mise à jour est disponible.", created_at: "2026-12-10T10:00:00Z", auteur_pseudo: null, auteur_avatar: null, auteur_badges: null, officiel: true, langue_origine: "fr" },
  { id: 2, titre: "Nouveau mode sombre", texte: "Essayez-le !", created_at: "2026-12-09T10:00:00Z", auteur_pseudo: "Naru", auteur_avatar: "a1.svg", auteur_badges: ["founder"], officiel: false, langue_origine: "fr" },
];
const MSGS = [
  { id: 11, auteur: "systeme", titre: "Félicitations pour votre première place !", texte: "Vous gagnez 14 jours illimités sur FormulaSnap.", doree: true, lu: false, created_at: "2026-12-01T10:00:00Z", officiel: true, langue_origine: "fr" },
  { id: 10, auteur: "admin", admin_pseudo: "Naru", admin_avatar: "a1.svg", admin_badges: ["founder", "admin"], titre: "Bienvenue", texte: "Salut, merci d'être là.", doree: false, lu: true, created_at: "2026-11-30T10:00:00Z", officiel: false, langue_origine: "fr" },
];
async function ouvrir(opts) {
  const { navigateur = "chromium", viewport = { width: 1280, height: 800 }, role = "visiteur", hash = "", theme, lang, html = RACINE + "/index.html", userAgent, isMobile, hasTouch, deviceScaleFactor = 1, traduire } = opts;
  const b = await ({ chromium, firefox, webkit }[navigateur]).launch();
  const ctx = await b.newContext({ viewport, userAgent, isMobile, hasTouch, deviceScaleFactor, locale: opts.locale || "fr-FR" });
  const page = await ctx.newPage();
  const erreurs = []; const appels = [];
  page.on("pageerror", (e) => erreurs.push(String(e.message)));
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|net::ERR/.test(m.text())) erreurs.push("console: " + m.text()); });
  const statut = { ...ROLES[role] };
  if (opts.prefs) statut.prefs = opts.prefs;
  await page.route("**/*", async (route) => {
    const u = new URL(route.request().url());
    if (u.hostname === "site.test") {
      if (u.pathname === "/" || u.pathname === "/index.html") return route.fulfill({ contentType: "text/html", body: fs.readFileSync(html, "utf8") });
      if (u.pathname === "/i18n.js") return route.fulfill({ contentType: "application/javascript", body: fs.readFileSync(RACINE + "/i18n.js", "utf8") });
      if (u.pathname.startsWith("/avatars/")) { const f = RACINE + u.pathname; return fs.existsSync(f) ? route.fulfill({ contentType: "image/svg+xml", body: fs.readFileSync(f) }) : route.fulfill({ status: 404, body: "" }); }
      if (u.pathname === "/api/config") return route.fulfill({ json: { url: "https://x.supabase.co", cle: "sb_publishable_test", site: "https://formulasnap.com" } });
      if (u.pathname === "/api/statut") return route.fulfill({ json: statut });
      if (u.pathname === "/api/ping") return route.fulfill({ json: { ok: true } });
      if (u.pathname === "/api/formule") { const b = JSON.parse(route.request().postData() || "{}"); appels.push(["formule", b]); return route.fulfill({ json: { formule: opts.formule || "=SUM(A1:A10)", explication: "Explication.", restants: 1, illimite: false, niveau: "gratuit", periode: "jour", max: 3 } }); }
      if (u.pathname === "/api/traduire") { const b = JSON.parse(route.request().postData() || "{}"); appels.push(["traduire", b]); return route.fulfill({ json: traduire ? traduire(b) : { langue: b.langue, resultats: {} } }); }
      if (u.pathname === "/api/fondateur") { const b = JSON.parse(route.request().postData() || "{}"); appels.push(["fondateur", b]); return route.fulfill({ json: (opts.fond || {})[b.action] || { ok: true } }); }
      if (u.pathname === "/api/admin") { const b = JSON.parse(route.request().postData() || "{}"); appels.push(["admin", b]); return route.fulfill({ json: (opts.adm || {})[b.action] || { ok: true } }); }
      return route.fulfill({ json: {} });
    }
    if (u.hostname.includes("jsdelivr")) {
      return route.fulfill({ contentType: "application/javascript", body: `window.supabase={createClient:function(){var st=${JSON.stringify(statut)};
        var rp={liste_nouveautes:${JSON.stringify(NOUV)},mes_messages:${JSON.stringify(MSGS)},compteurs:{nouveautes:1,non_lus:2,non_lus_dores:1,peut_repondre:true,notifs_email:true},nouveautes_depuis:1,classement_mois:[]};
        return {rpc:function(n,a){window.__rpc=(window.__rpc||[]);window.__rpc.push([n,a]);var d=rp[n];if(n==="classement_mois"){d=[];for(var i=1;i<=7;i++)d.push({rang:i,pseudo:"Membre"+i,avatar:"a"+i+".svg",n:60-i*5,badges:i<4?["top"+i]:[]});}return Promise.resolve({data:d===undefined?null:d,error:null});},
        auth:{getSession:function(){return Promise.resolve({data:{session:st.connecte?{access_token:"jeton",user:{id:st.id}}:null}});},onAuthStateChange:function(){return {data:{subscription:{}}};},signInWithPassword:function(){return Promise.resolve({data:{},error:{message:"Invalid login credentials"}});},signUp:function(){return Promise.resolve({data:{user:{identities:[]}},error:null});},signOut:function(){return Promise.resolve({});},resend:function(){return Promise.resolve({});},resetPasswordForEmail:function(){return Promise.resolve({});},updateUser:function(){return Promise.resolve({});},signInWithOAuth:function(){return Promise.resolve({});}},
        channel:function(){return {on:function(){return this;},subscribe:function(){return this;}};},removeChannel:function(){}};}};` });
    }
    if (u.hostname.includes("googleapis") || u.hostname.includes("gstatic")) return route.fulfill({ status: 200, contentType: u.pathname.includes("css") || u.hostname.includes("googleapis") ? "text/css" : "font/woff2", body: "" });
    return route.abort();
  });
  await page.addInitScript(([t, l]) => { try { if (t) localStorage.setItem("fs-theme", t); if (l) localStorage.setItem("fs-lang", l); } catch (e) {} }, [theme, lang]);
  await page.goto("https://site.test/" + (hash ? "#" + hash : ""));
  await page.waitForTimeout(opts.attente || 700);
  return { b, page, erreurs, appels, fermer: () => b.close() };
}
module.exports = { ouvrir, ROLES };
