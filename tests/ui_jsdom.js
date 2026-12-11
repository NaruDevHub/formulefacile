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
  const nav = [...d.querySelectorAll(".bande a")].map((a) => a.getAttribute("href"));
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
  ok(dd.getElementById("msg-liste").textContent.includes("FormuleFacile — Système officiel"), "identité système officielle affichée");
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
  const profil = { pseudo: "Alice", avatar: "a2.svg", badges: ["top1", "fidele"], membre_depuis: "2025-06-11T08:00:00Z", meilleur_rang: { rang: 2, mois: "2026-10-01" }, podiums: 3, total: 412, rang_actuel: 4, hors_concours: false };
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
    { rang: 1, pseudo: "Eric", avatar: "a5.svg", n: 80, hors_concours: false, badges: ["top2"] },
    { rang: null, pseudo: "Naru", avatar: "a1.svg", n: 99, hors_concours: true, badges: ["admin"] }] } });
  await attendre(250);
  const lis = r.d.querySelectorAll("#liste-classement li");
  ok(lis.length === 2 && lis[1].classList.contains("hors") && lis[1].textContent.includes("Hors concours"), "classement : admin « hors concours »");
  ok(r.d.getElementById("vue-classement").textContent.includes("Le premier du classement remporte 14 jours de générations illimitées !"), "classement : texte de la récompense");
  ok(r.d.querySelectorAll("#top-presentation .bdg").length === 3, "classement : présentation des 3 badges TOP");
  ok(lis[0].querySelector('a[href="#profil/Eric"]'), "classement : pseudo cliquable vers le profil");

  // ---- 6. Nouveautés : auteur / neutre / formulaire admin ----
  r = await lancer({ statut: { ...co, role: "admin", badges: ["admin"] }, url: "#nouveautes", rpc: { compteurs: { nouveautes: 0, non_lus: 0, non_lus_dores: 0 }, marquer_nouveautes_vues: null, liste_nouveautes: [
    { id: 2, titre: "Nouveau", texte: "t", created_at: "2026-12-10T10:30:00Z", auteur_pseudo: "Naru", auteur_avatar: "a1.svg", auteur_badges: ["admin"] },
    { id: 1, titre: "Ancien", texte: "t", created_at: "2026-01-01T10:00:00Z", auteur_pseudo: null, auteur_avatar: null, auteur_badges: null }] } });
  await attendre(300);
  const arts = r.d.querySelectorAll("#fil article");
  ok(arts.length === 2 && arts[0].querySelector('a[href="#profil/Naru"]') && arts[0].querySelector(".bdg"), "nouveautés : auteur cliquable + badges");
  ok(arts[1].textContent.includes("Équipe FormuleFacile"), "nouveautés : « Équipe FormuleFacile » sans auteur");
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

  // ---- 8. Plans ----
  const t = r.d.getElementById("vue-tarifs").textContent;
  ok(t.includes("Formules illimitées") && !/annuel[\s\S]{0,400}150 formules/.test(t.split("Premium annuel")[1].split("Paiement")[0]), "abonnements : l'annuel est illimité (plus de 150)");
  console.log(echecs ? "\n" + echecs + " ÉCHEC(S)" : "\nTOUT EST OK");
  process.exit(echecs ? 1 : 0);
})();
