const { JSDOM } = require("jsdom");
const fs = require("fs");
const html = fs.readFileSync("/mnt/user-data/outputs/formule-fr/index.html", "utf8");
let echecs = 0;
const ok = (c, m) => { console.log((c ? "OK    : " : "ÉCHEC : ") + m); if (!c) echecs++; };

function lancer(scenario) {
  return new Promise((res) => {
    const erreurs = [];
    const fx = scenario.rpc || {};
    const dom = new JSDOM(html, {
      url: "https://formulefacile.vercel.app/" + (scenario.url || ""), runScripts: "dangerously", pretendToBeVisual: true,
      beforeParse(w) {
        w.addEventListener("error", (e) => erreurs.push(String(e.message)));
        w.scrollTo = () => {}; w.alert = () => {};
        w.fetch = async (u, o) => {
          u = String(u);
          const rep = (d, st = 200) => ({ ok: st < 400, status: st, json: async () => d });
          if (u.includes("/api/config")) return rep({ url: "https://x.supabase.co", cle: "sb_publishable_test" });
          if (u.includes("/api/statut")) return rep(scenario.statut || { connecte: false, role: "user", niveau: "gratuit", illimite: false, periode: "jour", max: 3, restants: 3, badges: [] });
          if (u.includes("/auth/v1/settings")) return rep({ external: { google: scenario.google !== false } });
          if (u.includes("/api/ping")) { (scenario.pings ||= []).push(o && o.headers); return rep({ ok: true }); }
          if (u.includes("/api/fondateur")) {
            const b = JSON.parse(o.body); (scenario.appelsFond ||= []).push(b);
            const f = (scenario.fond || {})[b.action]; const v = typeof f === "function" ? f(b) : f;
            if (v && v.__status) return rep(v.body, v.__status);
            return rep(v || { ok: true });
          }
          if (u.includes("/api/admin")) { const b = JSON.parse(o.body); (scenario.appelsAdmin ||= []).push(b); return rep((scenario.admin || {})[b.action] || { ok: true }); }
          return rep({});
        };
        const appels = (scenario.appels = []);
        const client = {
          rpc: (n, a) => { appels.push([n, a]); const f = fx[n]; return Promise.resolve({ data: typeof f === "function" ? f(a) : f ?? null, error: null }); },
          auth: {
            getSession: async () => ({ data: { session: scenario.statut && scenario.statut.connecte ? { access_token: "jeton", user: { id: "u1" } } : null } }),
            onAuthStateChange: () => ({ data: { subscription: {} } }),
            signUp: async () => ({ data: { user: { identities: [] }, session: null }, error: null }),
            signInWithPassword: async () => ({ data: {}, error: { code: "invalid_credentials", message: "Invalid login credentials" } }),
            resend: async () => ({ error: null }), resetPasswordForEmail: async () => ({ error: null }),
            updateUser: async () => ({ error: { code: "same_password", message: "New password should be different from the old password." } }),
            signInWithOAuth: async () => { scenario.oauth = true; return {}; }, signOut: async () => ({}),
          },
          channel: () => ({ on() { return this; }, subscribe() { return this; } }), removeChannel() {},
        };
        w.supabase = { createClient: () => client };
      },
    });
    setTimeout(() => res({ w: dom.window, d: dom.window.document, erreurs, scenario }), 400);
  });
}
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  // ---- 1. Visiteur ----
  let { w, d, erreurs } = await lancer({ rpc: { nouveautes_depuis: 2 } });
  ok(erreurs.length === 0, "aucune erreur JavaScript au chargement (" + erreurs.join("|") + ")");
  const nav = [...d.querySelectorAll(".bande a")].filter((a) => !a.hidden).map((a) => a.getAttribute("href"));
  ok(JSON.stringify(nav) === JSON.stringify(["#compte", "#messagerie", "#accueil", "#classement", "#nouveautes", "#tarifs"]), "barre : Compte, Messagerie | logo | Classement, Nouveautés, Abonnements → " + nav.join(" "));
  ok(d.getElementById("txt-compte").textContent === "Connexion", "bouton Connexion pour un visiteur");
  ok(!d.getElementById("pastille-nl").hidden && d.getElementById("pastille-nl").textContent === "2" && !d.getElementById("pastille-nl").classList.contains("doree"), "pastille rouge Nouveautés = 2 (visiteur)");
  ok(d.getElementById("pastille-msg").hidden, "pas de pastille messagerie sans compte");
  // ancienneté
  const A = (a, b) => w.anciennete(a, b);
  const maint = new Date("2026-12-11T12:00:00Z");
  ok(A("2026-12-11T08:00:00Z", maint) === "Aujourd'hui", "ancienneté : Aujourd'hui");
  ok(A("2026-12-10T08:00:00Z", maint) === "1 jour", "ancienneté : 1 jour");
  ok(A("2026-11-11T08:00:00Z", maint) === "1 mois", "ancienneté : 1 mois");
  ok(A("2025-12-11T08:00:00Z", maint) === "1 an", "ancienneté : 1 an");
  ok(A("2025-06-11T08:00:00Z", maint) === "1 an et 6 mois", "ancienneté : 1 an et 6 mois");
  ok(A("2024-06-11T08:00:00Z", maint) === "2 ans et 6 mois", "ancienneté : 2 ans et 6 mois");
  ok(A("2026-12-01T08:00:00Z", maint) === "10 jours", "ancienneté : 10 jours");
  // badges : fonction unique
  const tous = ["admin", "premium_annuel", "premium_mensuel", "top1", "top2", "top3", "actif", "certifie", "fidele"];
  const conteneur = w.rendreBadges(tous);
  ok(conteneur.querySelectorAll(".bdg").length === 9 && [...conteneur.querySelectorAll(".bdg")].every((b) => b.querySelector("svg")), "9 badges rendus avec icône SVG");
  ok(w.BADGES.certifie.desc.includes("ne signifie pas que l’identité a été vérifiée"), "badge certifié : ne prétend pas vérifier l'identité");
  d.body.appendChild(conteneur);
  conteneur.querySelector(".b-admin").dispatchEvent(new w.Event("focusin", { bubbles: true }));
  ok(!d.getElementById("infobulle").hidden && d.getElementById("infobulle").textContent.includes("Administrateur"), "info-bulle au focus clavier");
  conteneur.querySelector(".b-actif").dispatchEvent(new w.MouseEvent("click", { bubbles: true }));
  ok(d.getElementById("infobulle").textContent.includes("Utilisateur actif"), "info-bulle au clic/toucher");
  d.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Escape" }));
  ok(d.getElementById("infobulle").hidden, "info-bulle fermée par Échap");
  // Google désactivé
  w.location.hash = "#compte"; await attendre(50);
  // ancien lien
  w.location.hash = "#annonces"; await attendre(100);
  ok(!d.getElementById("vue-nouveautes").hidden, "ancien lien #annonces → Nouveautés");

  // ---- 2. Pastilles : 3 normaux / 1 doré / 3+1 ----
  const co = { connecte: true, email: "a@x.fr", role: "user", pseudo: "Alice", avatar: "a2.svg", plan: "gratuit", statut: "aucun", niveau: "gratuit", illimite: false, periode: "jour", max: 3, restants: 3, badges: ["top1"], notifs_email: true };
  const cas = [[3, 0, "3", false], [1, 1, "1", true], [4, 1, "4", true]];
  for (const [nl, dore, txt, gold] of cas) {
    const r = await lancer({ statut: co, rpc: { compteurs: { nouveautes: 0, non_lus: nl, non_lus_dores: dore, peut_repondre: false } } });
    const p = r.d.getElementById("pastille-msg");
    ok(!p.hidden && p.textContent.replace("✦", "") === txt && p.classList.contains("doree") === gold, `pastille envelope : ${nl} non lus dont ${dore} doré → ${gold ? "DORÉE" : "rouge"} ${txt}`);
  }

  // ---- 3. Messagerie : verrouillage, XSS, lecture à l'ouverture seulement ----
  const msgs = [
    { id: 3, auteur: "admin", admin_pseudo: "Naru", admin_avatar: "a1.svg", admin_badges: ["admin"], titre: "<b>Titre</b>", texte: "<img src=x onerror=window.__pwn=1>", doree: false, lu: false, created_at: "2026-12-10T10:00:00Z" },
    { id: 2, auteur: "utilisateur", titre: null, texte: "Ma réponse", doree: false, lu: true, created_at: "2026-12-09T10:00:00Z" },
    { id: 1, auteur: "systeme", titre: "Félicitations pour votre première place !", texte: "ok", doree: true, lu: false, created_at: "2026-12-01T10:00:00Z" },
  ];
  let r = await lancer({ statut: co, url: "#messagerie", rpc: { compteurs: { nouveautes: 0, non_lus: 2, non_lus_dores: 1, peut_repondre: false }, mes_messages: msgs } });
  await attendre(300);
  let dd = r.d;
  ok(dd.getElementById("msg-liste").querySelectorAll(".msg").length === 3, "messagerie : 3 messages affichés");
  ok(dd.getElementById("msg-reponse").textContent.includes("Vous pourrez répondre de nouveau lorsque l’administration vous aura envoyé un nouveau message."), "messagerie : texte exact quand la réponse est bloquée");
  ok(!r.scenario.appels.some((a) => a[0] === "marquer_lu"), "messagerie : ouvrir la page ne marque RIEN comme lu");
  ok(dd.getElementById("msg-liste").textContent.includes("FormulaSnap — Système officiel"), "identité système officielle affichée");
  const tetes = dd.getElementById("msg-liste").querySelectorAll(".msg-tete");
  tetes[0].click(); await attendre(50);
  ok(r.scenario.appels.filter((a) => a[0] === "marquer_lu").length === 1 && r.scenario.appels.find((a) => a[0] === "marquer_lu")[1].p_id === 3, "messagerie : lu seulement pour le message ouvert");
  ok(!dd.querySelector(".msg-corps img") && dd.querySelector(".msg-corps").textContent.includes("<img"), "XSS : le HTML du message reste du texte");
  ok(r.w.__pwn === undefined, "XSS : aucun script exécuté");
  ok(!!dd.querySelector(".msg.doree"), "message de récompense : style doré");
  // réponse possible
  r = await lancer({ statut: co, url: "#messagerie", rpc: { compteurs: { nouveautes: 0, non_lus: 0, non_lus_dores: 0, peut_repondre: true }, mes_messages: msgs } });
  await attendre(300);
  ok(!!r.d.querySelector("#msg-reponse textarea") && r.d.getElementById("msg-reponse").textContent.includes("une fois"), "messagerie : zone de réponse unique quand le droit existe");

  // ---- 4. Profil public ----
  const profil = { pseudo: "Alice", avatar: "a2.svg", badges: ["top1", "fidele"], membre_depuis: "2025-06-11T08:00:00Z", meilleur_rang: { rang: 2, mois: "2026-10-01" }, podiums: 3, total: 412, rang_actuel: 4 };
  r = await lancer({ statut: co, url: "#profil/Alice", rpc: { profil_public: profil, compteurs: { nouveautes: 0, non_lus: 0, non_lus_dores: 0, peut_repondre: false } } });
  await attendre(200);
  dd = r.d; const txt = dd.getElementById("profil-contenu").textContent;
  ok(!dd.getElementById("vue-profil").hidden, "route #profil/Alice");
  ok(/Membre depuis 11\/06\/2025 \(\d+ an(s)?( et \d+ mois)?\)/.test(txt) || /Membre depuis 11\/06\/2025 \(.*mois\)/.test(txt), "profil : « Membre depuis JJ/MM/AAAA (ancienneté) » → " + (txt.match(/Membre depuis[^)]*\)/) || [""])[0]);
  ok(dd.querySelector(".depuis") && dd.querySelector(".depuis").parentNode.lastElementChild === dd.querySelector(".depuis"), "profil : ancienneté en bas");
  ok(txt.includes("#2") && txt.includes("octobre 2026") && txt.includes("412") && txt.includes("Podiums"), "profil : meilleur rang + mois, total, podiums");
  ok(!/@|stripe|email/i.test(txt), "profil : aucune donnée privée affichée");
  ok(!dd.getElementById("profil-contenu").textContent.includes("Gérer les badges"), "profil : pas de bouton admin pour un membre");
  // admin
  r = await lancer({ statut: { ...co, role: "admin", badges: ["admin"] }, url: "#profil/Alice", rpc: { profil_public: profil, compteurs: { nouveautes: 0, non_lus: 0, non_lus_dores: 0, peut_repondre: false } }, admin: { badges_lire: { actifs: ["actif"] } } });
  await attendre(200);
  const bout = [...r.d.querySelectorAll("#profil-contenu button")].map((b) => b.textContent);
  ok(bout.includes("Gérer les badges") && bout.includes("Envoyer un message"), "profil admin : boutons Gérer les badges + Envoyer un message");
  [...r.d.querySelectorAll("#profil-contenu button")].find((b) => b.textContent === "Gérer les badges").click(); await attendre(100);
  const cases = r.d.querySelectorAll(".fenetre input[type=checkbox]");
  ok(cases.length === 3 && cases[0].checked && !cases[1].checked, "gestion des badges : 3 cases (actif/certifié/fidèle), pré-cochées");

  // ---- 5. Classement ----
  r = await lancer({ statut: co, url: "#classement", rpc: { compteurs: { nouveautes: 0, non_lus: 0, non_lus_dores: 0 }, classement_mois: [
    { rang: 1, pseudo: "Naru", avatar: "a1.svg", n: 99, badges: ["founder"] },
    { rang: 2, pseudo: "Eric", avatar: "a5.svg", n: 80, badges: ["top2"] }] } });
  await attendre(150);
  const lis = r.d.querySelectorAll("#liste-classement li");
  ok(lis.length === 100, "classement : toujours 100 places affichées (" + lis.length + ")");
  ok(r.d.querySelectorAll("#liste-classement li.libre").length === 98, "classement : 98 places libres (purement visuelles)");
  ok(!/hors concours/i.test(r.d.getElementById("vue-classement").textContent), "classement : plus aucune mention « Hors concours »");
  ok(lis[0].querySelector(".rang").childNodes.length > 0 && lis[0].textContent.includes("Naru") && !lis[0].classList.contains("libre"), "classement : l'équipe a un vrai rang (1er), comme tout le monde");
  ok(lis[0].querySelector('.bdg[data-badge="founder"]'), "classement : badge Fondateur affiché");
  ok(!r.d.querySelector("#liste-classement li.libre a"), "classement : les places libres ne mènent à aucun profil");
  ok(r.d.getElementById("vue-classement").textContent.includes("Le premier du classement remporte 14 jours de générations illimitées !"), "classement : texte de la récompense");
  ok(r.d.querySelectorAll("#top-presentation .bdg").length === 3, "classement : présentation des 3 badges TOP");
  ok(lis[1].querySelector('a[href="#profil/Eric"]'), "classement : pseudo cliquable vers le profil");

  // ---- 6. Nouveautés : auteur / neutre / formulaire admin ----
  r = await lancer({ statut: { ...co, role: "admin", badges: ["admin"] }, url: "#nouveautes", rpc: { compteurs: { nouveautes: 0, non_lus: 0, non_lus_dores: 0 }, marquer_nouveautes_vues: null, liste_nouveautes: [
    { id: 2, titre: "Nouveau", texte: "t", created_at: "2026-12-10T10:30:00Z", auteur_pseudo: "Naru", auteur_avatar: "a1.svg", auteur_badges: ["admin"] },
    { id: 1, titre: "Ancien", texte: "t", created_at: "2026-01-01T10:00:00Z", auteur_pseudo: null, auteur_avatar: null, auteur_badges: null }] } });
  await attendre(300);
  const arts = r.d.querySelectorAll("#fil article");
  ok(arts.length === 2 && arts[0].querySelector('a[href="#profil/Naru"]') && arts[0].querySelector(".bdg"), "nouveautés : auteur cliquable + badges");
  ok(arts[1].textContent.includes("Équipe FormulaSnap"), "nouveautés : « Équipe FormulaSnap » sans auteur");
  ok(!r.d.getElementById("form-pub").hidden && r.d.querySelectorAll("#pub-type option").length === 3, "formulaire admin : 3 types");
  ok(r.scenario.appels.some((a) => a[0] === "marquer_nouveautes_vues"), "nouveautés : marquées vues à l'ouverture");
  // général => confirmation
  r.d.getElementById("pub-type").value = "general"; r.d.getElementById("pub-type").dispatchEvent(new r.w.Event("change"));
  r.d.getElementById("pub-texte").value = "Bonjour"; r.d.getElementById("pub-envoyer").click(); await attendre(50);
  ok(!!r.d.querySelector(".voile") && !(r.scenario.appelsAdmin || []).length, "message général : fenêtre de confirmation, rien d'envoyé avant");

  // ---- 7. Auth : messages ----
  r = await lancer({ rpc: {} });
  r.w.location.hash = "#compte"; await attendre(50);
  const rd = r.d; rd.getElementById("a-email").value = "x@y.fr"; rd.getElementById("a-mdp").value = "motdepasse1";
  rd.getElementById("form-auth").dispatchEvent(new r.w.Event("submit", { cancelable: true })); await attendre(100);
  ok(rd.getElementById("msg-compte").textContent === "Email ou mot de passe incorrect.", "connexion : message précis (identifiants)");
  rd.querySelector('.onglet[data-mode="inscription"]').click(); rd.getElementById("a-accord").checked = true;
  rd.getElementById("form-auth").dispatchEvent(new r.w.Event("submit", { cancelable: true })); await attendre(100);
  ok(/Si cette adresse peut être utilisée/.test(rd.getElementById("msg-compte").textContent) && !rd.getElementById("zone-renvoi").hidden, "inscription : message neutre + bouton renvoyer");
  ok(!/déjà (un compte|utilis)/i.test(rd.getElementById("msg-compte").textContent.split("Si tu as déjà")[0]), "inscription : ne révèle pas si le compte existe");
  const r2 = await lancer({ google: false }); r2.d.getElementById("btn-google").click(); await attendre(150);
  ok(r2.d.getElementById("msg-compte").textContent.includes("pas encore activée") && !r2.scenario.oauth, "Google désactivé : message clair, pas de page d'erreur brute");
  const r3 = await lancer({ google: true }); r3.d.getElementById("btn-google").click(); await attendre(150);
  ok(r3.scenario.oauth === true, "Google activé : l'authentification démarre");
  // mdp
  r3.d.getElementById("bloc-newmdp").hidden = false;
  r3.d.getElementById("n-mdp").value = "court"; r3.d.getElementById("n-mdp2").value = "court";
  r3.d.getElementById("form-newmdp").dispatchEvent(new r3.w.Event("submit", { cancelable: true })); await attendre(30);
  ok(r3.d.getElementById("msg-compte").textContent.includes("trop court"), "réinit. : mot de passe trop court");
  r3.d.getElementById("n-mdp").value = "motdepasse1"; r3.d.getElementById("n-mdp2").value = "autrechose12";
  r3.d.getElementById("form-newmdp").dispatchEvent(new r3.w.Event("submit", { cancelable: true })); await attendre(30);
  ok(r3.d.getElementById("msg-compte").textContent.includes("pas identiques"), "réinit. : confirmation différente");
  r3.d.getElementById("n-mdp2").value = "motdepasse1";
  r3.d.getElementById("form-newmdp").dispatchEvent(new r3.w.Event("submit", { cancelable: true })); await attendre(60);
  ok(r3.d.getElementById("msg-compte").textContent.includes("différent de l’ancien"), "réinit. : identique à l'ancien");
  const r4 = await lancer({ url: "?reinit=1&error=access_denied&error_code=otp_expired" }); await attendre(100);
  ok(r4.d.getElementById("msg-compte").textContent.includes("expiré"), "lien de réinitialisation expiré : message précis");


  // ---- 9. Fondateur ----
  const fond = { connecte: true, id: "u1", role: "founder", est_admin: true, est_fondateur: true, pseudo: "Naru", avatar: "a1.svg", niveau: "admin", illimite: true, periode: null, max: null, restants: null, badges: ["founder"], plan: "gratuit", statut: "aucun" };
  const adm = { ...fond, role: "admin", est_fondateur: false, badges: ["admin"] };
  const stats = { stats: { maintenant: new Date().toISOString(), comptes: { total: 120, aujourdhui: 3, semaine: 9, mois: 30, suspendus: 1 }, presence: { visiteurs: 7, connectes: 4, anonymes: 3 },
    abonnements: { gratuits: 100, mensuels: 12, annuels: 8, recompenses_actives: 1, offerts_actifs: 2, resilies: 4 }, roles: { admins: 2, fondateurs: 1 },
    generations: { total_classement: 5000, journal_depuis: "2026-12-01T00:00:00Z", journal: { reussies: 800, echecs: 12, refus: 30 }, aujourdhui: { reussies: 40, echecs: 1, refus: 2 }, semaine: { reussies: 200, echecs: 3, refus: 9 }, mois: { reussies: 700, echecs: 10, refus: 25 } },
    tokens: { entree_total: 1000, sortie_total: 500, entree_mois: 900, sortie_mois: 450, entree_jour: 10, sortie_jour: 5 }, budget_jour: 1500 }, budget: { utilise: 1500, max: 3000, pourcent: 50 }, cout: null };
  const ligne = (o) => ({ id: "11111111-1111-1111-1111-111111111111", pseudo: "Eric", avatar: "a5.svg", email: "eric@x.fr", role: "user", badges: ["actif"], plan: "gratuit", statut: "aucun", offert: null, en_ligne: true,
    derniere_activite: new Date().toISOString(), created_at: "2026-01-01T10:00:00Z", total_formules: 42, compte_aujourdhui: 2, rang_actuel: 5, meilleur_rang: 2, podiums: 1, recompense_active_fin: null, recompenses_reserve: 0,
    suspendu_jusqu_au: null, quota: { illimite: false, restants: 1, max: 3, periode: "jour" }, ...o });
  const fondateurScenario = {
    stats_live: stats, series: { periode: "30j", points: [{ t: "2026-12-01", comptes: 2, reussies: 10, echecs: 1, refus: 0 }, { t: "2026-12-02", comptes: 1, reussies: 5, echecs: 0, refus: 1 }] },
    finance: { disponible: false, raison: "Stripe ne répond pas pour le moment." },
    utilisateurs: { total: 2, page: 0, par_page: 25, lignes: [ligne(), ligne({ id: "22222222-2222-2222-2222-222222222222", pseudo: "Naru", role: "founder", badges: ["founder"], email: "naru@x.fr", quota: { illimite: true } })] },
    utilisateur: (b) => ({ utilisateur: ligne({ id: b.id }), journal: [{ id: 3, cree_le: "2026-12-10T10:00:00Z", acteur_pseudo: "Naru", action: "badge_ajout", ancienne_valeur: null, nouvelle_valeur: { badge: "actif", expire_le: null }, raison: "merci" }] }),
    badges_etat: { pseudo: "Eric", role: "user", premium_reel: null, premium_offert: null, honneurs: [{ badge: "actif", expire_le: null }, { badge: "top2", expire_le: null }], badges: ["top2", "actif"] },
    journal: { lignes: [] },
    appliquer: { ok: true },
  };
  let rf = await lancer({ statut: fond, url: "#fondateur", rpc: { compteurs: {} }, fond: fondateurScenario }); await attendre(250);
  ok(rf.erreurs.length === 0, "fondateur : aucune erreur JavaScript (" + rf.erreurs.join("|") + ")");
  ok(!rf.d.getElementById("btn-fondateur").hidden, "fondateur : le bouton Fondateur est visible dans la barre");
  ok(!rf.d.getElementById("fd-contenu").hidden, "fondateur : le tableau de bord s'affiche");
  const txtFd = rf.d.getElementById("fd-apercu").textContent;
  ok(txtFd.includes("Visiteurs présents") && txtFd.includes("120") && txtFd.includes("Échecs techniques") && txtFd.includes("Abonnés annuels"), "fondateur : statistiques réelles affichées");
  ok(txtFd.includes("Non configuré"), "fondateur : coût IA « Non configuré » plutôt qu'une valeur inventée");
  ok(rf.d.querySelector("#fd-apercu .jauge"), "fondateur : jauge du plafond global du jour");
  ok((rf.scenario.pings || []).length >= 1 && /x-visiteur/i.test(JSON.stringify(rf.scenario.pings[0])), "présence : battement envoyé avec un identifiant de navigateur");
  const tabs = [...rf.d.querySelectorAll("#fd-onglets .onglet")].map((b) => b.textContent);
  ok(tabs.join("|") === "Vue d’ensemble|Graphiques|Finances|Utilisateurs|Journal|Contenus officiels", "fondateur : 6 onglets (dont Contenus officiels)");
  rf.d.querySelector('[data-fd="graph"]').click(); await attendre(150);
  ok(rf.d.querySelectorAll("#fd-graph svg").length === 2 && rf.d.querySelectorAll("#fd-graph .periodes button").length === 5, "graphiques : 2 courbes et 5 périodes");
  rf.d.querySelector('[data-fd="finance"]').click(); await attendre(150);
  ok(rf.d.getElementById("fd-finance").textContent.includes("indisponibles") && !/\d\s?€/.test(rf.d.getElementById("fd-finance").textContent), "finances : Stripe indisponible = aucun chiffre inventé");
  rf.d.querySelector('[data-fd="users"]').click(); await attendre(150);
  const cartes = rf.d.querySelectorAll("#fd-liste .user");
  ok(cartes.length === 2 && cartes[0].textContent.includes("eric@x.fr") && cartes[0].textContent.includes("En ligne") && cartes[0].textContent.includes("1 sur 3"), "utilisateurs : email, statut en ligne, demandes restantes");
  ok(cartes[1].textContent.includes("Illimité") && cartes[1].querySelector('.bdg[data-badge="founder"]'), "utilisateurs : Fondateur illimité + badge");
  ok(rf.d.querySelectorAll("#fd-filtre option").length === 10, "utilisateurs : 10 filtres");
  rf.d.getElementById("fd-recherche").value = "eri"; rf.d.getElementById("fd-recherche").dispatchEvent(new rf.w.Event("input")); await attendre(500);
  ok((rf.scenario.appelsFond || []).some((b) => b.action === "utilisateurs" && b.recherche === "eri"), "utilisateurs : recherche envoyée au serveur");
  // fiche + gestion
  [...cartes[0].querySelectorAll("button")].find((b) => b.textContent === "Gérer").click(); await attendre(200);
  const det = rf.d.getElementById("fd-detail");
  ok(!det.hidden && det.textContent.includes("Historique des actions") && det.textContent.includes("Badge ajouté"), "fiche : historique des actions du compte");
  const boutons = [...det.querySelectorAll(".actions-groupe button")].map((b) => b.textContent);
  ok(["Changer le pseudo", "Retirer le pseudo", "Changer la photo", "Réinitialiser la photo", "Envoyer un message privé", "Envoyer un avertissement", "Suspendre temporairement", "Révoquer les sessions"].every((t) => boutons.includes(t)), "fiche : toutes les actions de modération");
  [...det.querySelectorAll(".actions-groupe button")].find((b) => b.textContent.startsWith("Rôles")).click(); await attendre(250);
  const fen = rf.d.querySelector(".fenetre");
  const cb = (nom) => { const l = [...fen.querySelectorAll("label.coche")].find((x) => x.querySelector('[data-badge="' + nom + '"]')); return l && l.querySelector("input"); };
  ok(cb("actif") && cb("actif").checked && cb("top2").checked, "badges : les badges déjà possédés sont PRÉ-COCHÉS");
  ok(!cb("certifie").checked && !cb("fidele").checked && !cb("top1").checked && !cb("founder").checked && !cb("admin").checked, "badges : les autres cases sont décochées");
  cb("top2").checked = false; cb("top2").dispatchEvent(new rf.w.Event("change"));
  [...fen.querySelectorAll(".actions button")].find((b) => b.textContent === "Enregistrer").click(); await attendre(200);
  const ap = (rf.scenario.appelsFond || []).filter((b) => b.action === "appliquer").pop();
  ok(ap && ap.honneurs.length === 1 && ap.honneurs[0].badge === "actif" && !("role" in ap) && ap.confirmer === true, "badges : décocher + enregistrer retire vraiment (liste envoyée = seulement « actif », rôle inchangé)");
  // changement de rôle = confirmation renforcée
  [...det.querySelectorAll(".actions-groupe button")].find((b) => b.textContent.startsWith("Rôles")).click(); await attendre(250);
  const fen2 = rf.d.querySelector(".fenetre:last-of-type") || rf.d.querySelector(".fenetre");
  const l2 = [...rf.d.querySelectorAll(".fenetre label.coche")].find((x) => x.querySelector('[data-badge="admin"]')).querySelector("input");
  l2.checked = true; l2.dispatchEvent(new rf.w.Event("change"));
  const nAvant = (rf.scenario.appelsFond || []).filter((b) => b.action === "appliquer").length;
  [...rf.d.querySelectorAll(".fenetre .actions button")].find((b) => b.textContent === "Enregistrer").click(); await attendre(120);
  ok((rf.scenario.appelsFond || []).filter((b) => b.action === "appliquer").length === nAvant && /Retape exactement le pseudo/.test(rf.d.querySelector(".fenetre").textContent), "rôle : sans retaper le pseudo + code, rien n'est envoyé");
  // échec de lecture des badges : on bloque
  rf.scenario.fond.badges_etat = { __status: 500, body: { erreur: "Service momentanément indisponible." } };
  rf.d.querySelectorAll(".voile").forEach((v) => v.remove());
  [...det.querySelectorAll(".actions-groupe button")].find((b) => b.textContent.startsWith("Rôles")).click(); await attendre(250);
  const f3 = rf.d.querySelector(".fenetre");
  ok(f3.textContent.includes("Impossible de lire les badges") && !([...f3.querySelectorAll("button")].some((b) => b.textContent === "Enregistrer")) && f3.querySelectorAll('input[type="checkbox"]').length === 0, "badges : lecture en échec = erreur + AUCUNE case décochée + enregistrement bloqué");
  // aperçu d'un faux badge Fondateur
  const be = rf.w.rendreBadges(["premium_annuel", "admin", "founder"]);
  ok(be.firstChild.getAttribute("data-badge") === "founder" && be.children[1].getAttribute("data-badge") === "admin" && be.firstChild.querySelector("svg") && be.firstChild.textContent === "Fondateur", "badge Fondateur : toujours le premier, couronne, texte « Fondateur »");
  ok(rf.w.BADGES.founder.cl === "b-fondateur" && /b-fondateur\{[^}]*linear-gradient/.test(html.replace(/\s+/g, " ")), "badge Fondateur : dégradé or/orange défini");

  // administrateur ordinaire : aucun accès
  rf = await lancer({ statut: adm, url: "#fondateur", rpc: { compteurs: {} }, fond: fondateurScenario }); await attendre(250);
  ok(rf.d.getElementById("btn-fondateur").hidden, "admin ordinaire : pas de bouton Fondateur");
  ok(rf.d.getElementById("fd-contenu").hidden && !rf.d.getElementById("fd-acces").hidden && !(rf.scenario.appelsFond || []).length, "admin ordinaire : écran refusé, aucun appel Fondateur envoyé");
  // visiteur
  rf = await lancer({ url: "#fondateur", fond: fondateurScenario }); await attendre(200);
  ok(rf.d.getElementById("fd-contenu").hidden && !(rf.scenario.appelsFond || []).length, "visiteur : écran Fondateur inaccessible");
  // badges d'un admin ordinaire : lecture en échec = blocage
  rf = await lancer({ statut: adm, url: "#profil/Alice", rpc: { compteurs: {}, profil_public: profil }, admin: { badges_lire: { __no: 1 } } });
  await attendre(200);

  // ---- 8. Plans ----
  const t = r.d.getElementById("vue-tarifs").textContent;
  ok(t.includes("Formules illimitées") && !/annuel[\s\S]{0,400}150 formules/.test(t.split("Premium annuel")[1].split("Paiement")[0]), "abonnements : l'annuel est illimité (plus de 150)");
  console.log(echecs ? "\n" + echecs + " ÉCHEC(S)" : "\nTOUT EST OK");
  process.exit(echecs ? 1 : 0);
})();
