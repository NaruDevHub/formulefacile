const {ouvrir}=require("./harness.cjs");
const {devices}=require("playwright");
const out=""+require("path").resolve(__dirname,"..","..","captures")+"/";require("fs").mkdirSync(out,{recursive:true});
const iph=devices["iPhone 14 Pro"], pix=devices["Pixel 7"], ipad=devices["iPad (gen 7)"]||devices["iPad Mini"];
(async()=>{
 const cas=[
  ["pc_fondateur_clair",{role:"fondateur",viewport:{width:1280,height:800},theme:"clair",lang:"fr"}],
  ["pc_fondateur_sombre",{role:"fondateur",viewport:{width:1280,height:800},theme:"sombre",lang:"fr"}],
  ["iphone14pro_fondateur_clair",{role:"fondateur",viewport:iph.viewport,userAgent:iph.userAgent,isMobile:true,hasTouch:true,deviceScaleFactor:3,theme:"clair",lang:"fr"}],
  ["iphone14pro_fondateur_sombre",{role:"fondateur",viewport:iph.viewport,userAgent:iph.userAgent,isMobile:true,hasTouch:true,deviceScaleFactor:3,theme:"sombre",lang:"fr"}],
  ["android_gratuit",{role:"gratuit",viewport:pix.viewport,userAgent:pix.userAgent,isMobile:true,hasTouch:true,deviceScaleFactor:2,theme:"clair",lang:"fr"}],
  ["tablette_premium",{role:"annuel",viewport:{width:768,height:1024},isMobile:true,hasTouch:true,deviceScaleFactor:2,theme:"clair",lang:"fr"}],
  ["pc_fondateur_allemand_sombre",{role:"fondateur",viewport:{width:1280,height:800},theme:"sombre",lang:"de"}],
 ];
 for(const [nom,opts] of cas){const o=await ouvrir({...opts,attente:600});await o.page.screenshot({path:out+nom+".png"});console.log(nom,o.erreurs.length?o.erreurs:"ok");await o.fermer();}
})();
