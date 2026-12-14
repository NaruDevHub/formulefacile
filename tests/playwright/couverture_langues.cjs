const {ouvrir}=require("./harness.cjs");
(async()=>{
 const miss={};
 for(const role of ["visiteur","gratuit","annuel","fondateur"]){
  const o=await ouvrir({role,lang:"en",viewport:{width:1280,height:900},attente:900,
    traduire:b=>({langue:b.langue,resultats:Object.fromEntries(b.ids.map(i=>[i,{statut:"ok",titre:"T"+i,texte:"Translated "+i}]))}),
    fond:{apercu:{}}});
  const vues=["accueil","tarifs","classement","nouveautes","messagerie","compte","profil/Naru","mentions","cgu","confidentialite"].concat(role==="fondateur"?["fondateur"]:[]);
  for(const v of vues){ await o.page.evaluate(h=>{location.hash="#"+h},v); await o.page.waitForTimeout(450); }
  if(role==="fondateur"){ for(const t of ["graph","finance","users","journal","contenus"]){ await o.page.click(`[data-fd="${t}"]`).catch(()=>{}); await o.page.waitForTimeout(400);} }
  const m=await o.page.evaluate(()=>I18N.manques());
  m.forEach(x=>miss[x]=(miss[x]||new Set()).add(role));
  if(o.erreurs.length)console.log(role,"ERR",o.erreurs);
  await o.fermer();
 }
 for(const k of Object.keys(miss))console.log(JSON.stringify(k));
 console.log("total manques:",Object.keys(miss).length);
})();
