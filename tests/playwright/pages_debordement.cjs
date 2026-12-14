const {chromium}=require("playwright");
const {ouvrir}=require("./harness.cjs");
const W=[320,390,768,1280,3840];
const vues=["accueil","tarifs","classement","nouveautes","messagerie","compte","profil/Naru","mentions","cgu","confidentialite","fondateur"];
(async()=>{
 let n=0,pb=[];
 for(const lang of ["fr","de"]) for(const theme of ["clair","sombre"]) for(const w of W){
  const o=await ouvrir({role:"fondateur",lang,theme,viewport:{width:w,height:800},attente:300,
    traduire:b=>({langue:b.langue,resultats:Object.fromEntries(b.ids.map(i=>[i,{statut:"ok",titre:"Titre très long traduit "+i,texte:"Texte traduit ".repeat(30)}]))})});
  const mesure=async(nom)=>{const r=await o.page.evaluate(()=>{const d=document.documentElement;const dep=[...document.querySelectorAll("body *")].filter(e=>e.offsetParent!==null&&!e.closest(".tableau-defile,.graph,.table-fin,[class*=defil]")&&e.getBoundingClientRect().right>d.clientWidth+1&&getComputedStyle(e).position!=="fixed"&&!e.closest("svg")).slice(0,3).map(e=>e.tagName+"."+e.className);return {sx:d.scrollWidth,cw:d.clientWidth,dep}});n++;if(r.sx>r.cw+1)pb.push({lang,theme,w,vue:nom,...r});};
  for(const v of vues){await o.page.evaluate(h=>{location.hash="#"+h},v);await o.page.waitForTimeout(280);await mesure(v);}
  for(const t of ["graph","finance","users","journal","contenus"]){await o.page.click(`[data-fd="${t}"]`).catch(()=>{});await o.page.waitForTimeout(250);await mesure("fd-"+t);}
  if(o.erreurs.length)pb.push({lang,theme,w,erreurs:o.erreurs.slice(0,2)});
  await o.fermer();
 }
 console.log("mesures:",n,"| problèmes:",pb.length);pb.slice(0,15).forEach(x=>console.log(JSON.stringify(x)));
})();
