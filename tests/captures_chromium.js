const { chromium } = require("playwright");
const fs = require("fs"), path = require("path"), http = require("http");
const racine = "/mnt/user-data/outputs/formule-fr";
const srv = http.createServer((q, r) => { const f = path.join(racine, q.url.split("?")[0] === "/" ? "index.html" : q.url.split("?")[0]); if (fs.existsSync(f) && fs.statSync(f).isFile()) { r.writeHead(200, {"content-type": f.endsWith(".svg") ? "image/svg+xml" : "text/html"}); r.end(fs.readFileSync(f)); } else { r.writeHead(404); r.end(); } }).listen(8765);
const stub = `window.supabase={createClient:()=>{const D=window.__D||{};return{
 rpc:(n,a)=>Promise.resolve({data:(typeof D[n]==='function'?D[n](a):D[n])??null,error:null}),
 auth:{getSession:async()=>({data:{session:{access_token:'t',user:{id:'u'}}}}),onAuthStateChange:()=>({}),},
 channel:()=>({on(){return this},subscribe(){return this}}),removeChannel(){}}}}`;
const co = { connecte: true, email: "a@x.fr", role: "user", pseudo: "Alice", avatar: "a2.svg", plan: "annuel", statut: "active", niveau: "annuel", illimite: true, max: null, restants: null, badges: ["premium_annuel","top1","fidele"], fin_periode: "2027-05-01T00:00:00Z", recompenses_reserve: 1 };
const data = {
  compteurs: { nouveautes: 2, non_lus: 4, non_lus_dores: 1, peut_repondre: false },
  classement_mois: [
    { rang: 1, pseudo: "Eric", avatar: "a5.svg", n: 280, hors_concours: false, badges: ["top2","actif"] },
    { rang: 2, pseudo: "Dina", avatar: "a4.svg", n: 140, hors_concours: false, badges: ["premium_mensuel","certifie"] },
    { rang: 3, pseudo: "Bob", avatar: "a3.svg", n: 99, hors_concours: false, badges: [] },
    { rang: null, pseudo: "Naru", avatar: "a1.svg", n: 500, hors_concours: true, badges: ["admin"] }],
  profil_public: { pseudo: "Alice", avatar: "a2.svg", badges: ["premium_annuel","top1","fidele","actif"], membre_depuis: "2025-06-11T08:00:00Z", meilleur_rang: { rang: 1, mois: "2026-11-01" }, podiums: 2, total: 1234, rang_actuel: 3, hors_concours: false },
  mes_messages: [
    { id: 3, auteur: "systeme", titre: "Félicitations pour votre première place !", texte: "Vous êtes premier du classement de novembre 2026 ! Votre récompense : 14 jours de générations illimitées.", doree: true, lu: false, created_at: "2026-12-01T09:00:00Z" },
    { id: 2, auteur: "admin", admin_pseudo: "Naru", admin_avatar: "a1.svg", admin_badges: ["admin"], titre: "Bienvenue", texte: "Merci d'utiliser le site.", doree: false, lu: false, created_at: "2026-11-20T09:00:00Z" },
    { id: 1, auteur: "utilisateur", titre: null, texte: "Merci !", doree: false, lu: true, created_at: "2026-11-21T09:00:00Z" }],
  liste_nouveautes: [{ id: 2, titre: "Les badges arrivent", texte: "Découvre les nouveaux badges et la messagerie.", created_at: "2026-12-10T10:30:00Z", auteur_pseudo: "Naru", auteur_avatar: "a1.svg", auteur_badges: ["admin"] }, { id: 1, titre: "Lancement", texte: "Bienvenue.", created_at: "2026-11-01T10:30:00Z", auteur_pseudo: null }],
};
(async () => {
  const b = await chromium.launch();
  for (const [nom, vp] of [["mobile", { width: 375, height: 800 }], ["pc", { width: 1280, height: 800 }]]) {
    const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: 1 });
    const p = await ctx.newPage();
    p.on("pageerror", (e) => console.log("ERREUR PAGE", nom, e.message));
    await p.route("**/supabase.js", (r) => r.fulfill({ contentType: "text/javascript", body: stub }));
    await p.route("**/fonts.g*/**", (r) => r.abort());
    await p.route("**/api/config", (r) => r.fulfill({ json: { url: "https://x.supabase.co", cle: "k" } }));
    await p.route("**/api/statut", (r) => r.fulfill({ json: co }));
    await p.route("https://x.supabase.co/**", (r) => r.fulfill({ json: { external: { google: true } } }));
    await p.addInitScript((d) => { window.__D = d; }, data);
    for (const v of ["accueil", "classement", "profil/Alice", "messagerie", "nouveautes"]) {
      await p.goto("http://localhost:8765/#" + v); await p.waitForTimeout(500);
      if (v === "messagerie") await p.locator(".msg-tete").first().click();
      await p.screenshot({ path: `/tmp/shots/${nom}_${v.replace("/", "_")}.png`, fullPage: false });
    }
    const larg = await p.evaluate(() => document.documentElement.scrollWidth);
    console.log(nom, "largeur du contenu", larg, "viewport", vp.width, larg > vp.width ? "DÉBORDEMENT" : "ok");
    await ctx.close();
  }
  await b.close(); srv.close();
})();
