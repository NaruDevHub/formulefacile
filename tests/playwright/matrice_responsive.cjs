// Matrice responsive : largeurs x rôles x thèmes x langues. Contrôles : pas de défilement horizontal de la page, pas de chevauchement dans la barre du haut, pas d'erreur JS.
const {ouvrir}=require("./harness.cjs");
const W=[320,375,390,393,430,768,1024,1280,1920,2560,3840];
const roles=["visiteur","gratuit","mensuel","annuel","admin","fondateur"];
const langues=["fr","en","es","de","it","pt"];
(async()=>{
 let n=0,pb=[];
 for(const role of roles){
  for(const w of W){
   for(const [theme,lang] of [["clair","fr"],["sombre","de"],["clair","pt"]]){
    const o=await ouvrir({role,lang,theme,viewport:{width:w,height:Math.max(700,Math.round(w*0.6))},attente:350});
    const r=await o.page.evaluate(()=>{
      const d=document.documentElement;
      const b=document.querySelector(".bande");
      const els=[...b.querySelectorAll(".groupe > *, .logo")].filter(e=>e.offsetParent!==null).map(e=>e.getBoundingClientRect());
      let chev=0;for(let i=0;i<els.length;i++)for(let j=i+1;j<els.length;j++){const a=els[i],c=els[j];if(a.left<c.right-1&&a.right>c.left+1&&a.top<c.bottom-1&&a.bottom>c.top+1)chev++;}
      const hors=els.filter(e=>e.right>d.clientWidth+1||e.left<-1).length;
      return {sx:d.scrollWidth,cw:d.clientWidth,chev,hors,cls:b.className};
    });
    n++;
    if(r.sx>r.cw+1||r.chev||r.hors||o.erreurs.length)pb.push({role,w,theme,lang,...r,err:o.erreurs.slice(0,2)});
    await o.fermer();
   }
  }
 }
 console.log("cas testés:",n,"| problèmes:",pb.length);
 pb.slice(0,20).forEach(x=>console.log(JSON.stringify(x)));
})();
