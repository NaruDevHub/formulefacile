const {ouvrir}=require("./harness.cjs");
let ok=0,ko=0;const t=(nom,c)=>{if(c){ok++;}else{ko++;console.log("ÉCHEC:",nom);}};
(async()=>{
 // 1. Changement de langue à chaud, mémorisation, thème, sans perdre le texte tapé
 let o=await ouvrir({role:"visiteur"});
 await o.page.fill("#question","somme de B2 à B9");
 await o.page.selectOption("#sel-langue","es"); await o.page.waitForTimeout(300);
 t("html lang es",await o.page.evaluate(()=>document.documentElement.lang)==="es");
 t("bouton traduit",(await o.page.textContent("#go")).includes("Generar"));
 t("texte tapé conservé",await o.page.inputValue("#question")==="somme de B2 à B9");
 t("localStorage lang",await o.page.evaluate(()=>localStorage.getItem("fs-lang"))==="es");
 t("langue formule suit le site",await o.page.inputValue("#langue-formule")==="es");
 await o.page.click('[data-t="sombre"]');
 t("thème sombre appliqué",await o.page.evaluate(()=>document.documentElement.getAttribute("data-theme"))==="sombre");
 t("thème mémorisé",await o.page.evaluate(()=>localStorage.getItem("fs-theme"))==="sombre");
 await o.page.reload(); await o.page.waitForTimeout(500);
 t("après rechargement : sombre + es",await o.page.evaluate(()=>document.documentElement.getAttribute("data-theme")+document.documentElement.lang)==="sombrees");
 // retour au français
 await o.page.selectOption("#sel-langue","fr"); await o.page.waitForTimeout(300);
 t("retour fr : bouton d'origine",(await o.page.textContent("#go")).includes("Générer la formule"));
 t("sans erreur JS",o.erreurs.length===0);
 await o.fermer();

 // 2. Génération : paramètres envoyés, bouton Copier ne copie que la formule
 o=await ouvrir({role:"gratuit",lang:"en"});
 await o.page.fill("#question","sum of B2 to B9");
 await o.page.selectOption("#langue-formule","de"); await o.page.click("#avance summary"); await o.page.selectOption("#sep-formule","pv");
 await o.page.click("#go"); await o.page.waitForTimeout(500);
 const f=o.appels.find(a=>a[0]==="formule")[1];
 t("payload formule",f.langue_formule==="de"&&f.langue_explication==="en"&&f.separateur==="pv"&&f.logiciel==="excel");
 t("formule affichée",(await o.page.textContent("#formule")).includes("SUM"));
 t("préférences mémorisées",await o.page.evaluate(()=>localStorage.getItem("fs-lf")+localStorage.getItem("fs-sep"))==="depv");
 const rpc=await o.page.evaluate(()=>window.__rpc||[]);
 t("maj_preferences envoyé au compte",rpc.some(x=>x[0]==="maj_preferences"&&x[1].p_langue_formule==="de"));
 await o.fermer();

 // 3. Préférences du compte retrouvées sur un autre appareil
 o=await ouvrir({role:"gratuit",prefs:{langue:"it",theme:"sombre",langue_formule:"pt",logiciel_pref:"sheets",sep_formule:"virgule"},attente:1200});
 const st=await o.page.evaluate(()=>({l:document.documentElement.lang,th:document.documentElement.getAttribute("data-theme"),lf:document.getElementById("langue-formule").value,lo:document.getElementById("logiciel").value,sp:document.getElementById("sep-formule").value}));
 t("prefs compte appliquées",st.l==="it"&&st.th==="sombre"&&st.lf==="pt"&&st.lo==="sheets"&&st.sp==="virgule");
 await o.fermer();

 // 4. Nouveautés : badge OFFICIEL fiable + traduction + voir l'original
 const trad=b=>({langue:b.langue,resultats:Object.fromEntries(b.ids.map(i=>[i,{statut:"ok",titre:"Title "+i,texte:"Translated text "+i}]))});
 o=await ouvrir({role:"gratuit",lang:"en",hash:"nouveautes",traduire:trad,attente:1200});
 const art=await o.page.$$eval("article.annonce",l=>l.map(a=>({off:!!a.querySelector(".auteur .officiel"),txt:a.querySelector("p").textContent,pseudo:!!a.querySelector(".nom-p")})));
 t("annonce officielle : badge OFFICIAL",art[0].off&&!art[0].pseudo);
 t("annonce perso : pas de badge, pseudo gardé",!art[1].off&&art[1].pseudo);
 t("texte traduit affiché",art[0].txt.startsWith("Translated text"));
 t("libellé OFFICIAL",(await o.page.textContent("article.annonce .officiel"))==="OFFICIAL");
 await o.page.click("article.annonce .trad-note button"); await o.page.waitForTimeout(200);
 t("voir l'original",(await o.page.textContent("article.annonce p")).startsWith("Bonjour"));
 const calls=o.appels.filter(a=>a[0]==="traduire");
 t("un seul appel traduire (pas de doublon)",calls.length===1&&calls[0][1].type==="annonce"&&calls[0][1].langue==="en");
 await o.fermer();

 // 5. Panne du service de traduction : l'original reste, la messagerie s'ouvre
 o=await ouvrir({role:"gratuit",lang:"de",hash:"messagerie",traduire:b=>({langue:b.langue,resultats:{},indisponible:true}),attente:1200});
 const m=await o.page.$$eval(".msg",l=>l.length);
 t("messagerie ouverte malgré la panne",m>=2);
 t("badge OFFICIEL traduit (OFFIZIELL)",(await o.page.textContent(".etiquette-systeme .officiel"))==="OFFIZIELL");
 t("pas de note de traduction",(await o.page.$$(".trad-note")).length===0);
 await o.fermer();

 // 6. Messages : un message personnel d'admin n'a jamais le badge officiel
 o=await ouvrir({role:"gratuit",lang:"fr",hash:"messagerie",attente:900});
 const lab=await o.page.$$eval(".msg",l=>l.map(x=>({off:!!x.querySelector(".etiquette-systeme .officiel"),p:!!x.querySelector(".nom-p")})));
 t("message système = officiel, message admin = personnel",lab[0].off&&!lab[1].off&&lab[1].p);
 await o.fermer();

 // 7. Fondateur : onglet Contenus, confirmation avec portée, suppression
 const cont={contenus:{type:"messages",contenus:[{ref:7,destinataires:12,titre:"Bonus",texte:"Merci à tous",titre_original:"Bonus",texte_original:"Merci à tous",created_at:"2026-12-01T10:00:00Z",derniere:"2026-12-01T10:00:00Z",sorte:"general"}]}};
 o=await ouvrir({role:"fondateur",lang:"en",hash:"fondateur",fond:cont,attente:900});
 await o.page.click('[data-fd="contenus"]'); await o.page.waitForTimeout(400);
 await o.page.selectOption("#fd-ct-type","messages"); await o.page.waitForTimeout(400);
 t("carte contenu affichée",(await o.page.$$(".contenu-carte")).length===1);
 await o.page.click(".contenu-carte .petit-btn.danger"); await o.page.waitForTimeout(200);
 const conf=await o.page.textContent(".fenetre");
 t("confirmation précise la portée (tous les destinataires, 12)",/ALL recipients/.test(conf)&&/12/.test(conf));
 await o.page.click(".fenetre .actions .btn:not(.clair)"); await o.page.waitForTimeout(400);
 const del=o.appels.find(a=>a[0]==="fondateur"&&a[1].action==="contenu_supprimer");
 t("appel suppression avec confirmer + portée groupe",del&&del[1].confirmer===true&&del[1].portee==="groupe"&&del[1].ref===7&&del[1].type==="message");
 await o.fermer();

 // 8. Publication : signature Équipe envoyée
 o=await ouvrir({role:"admin",lang:"fr",hash:"nouveautes",attente:900});
 await o.page.selectOption("#pub-signature","equipe"); await o.page.fill("#pub-titre","Titre"); await o.page.fill("#pub-texte","Texte");
 await o.page.click("#pub-envoyer"); await o.page.waitForTimeout(400);
 const pub=o.appels.find(a=>a[0]==="admin"&&a[1].action==="publier");
 t("publication signature equipe",pub&&pub[1].signature==="equipe");
 await o.fermer();
 console.log("OK:",ok,"| ÉCHECS:",ko);
})();
