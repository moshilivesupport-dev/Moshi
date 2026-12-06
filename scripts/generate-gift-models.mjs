import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Keep the generated 3D catalog deterministic; visual colors are audited from glTF PBR materials.
const root = process.cwd();
const migration = path.join(root, "supabase/migrations/20261205202644_moshi_virtual_gifts_242_and_creator_split.sql");
const canonicalMigration = path.join(root, "supabase/migrations/20261205213000_moshi_enforce_canonical_242_gift_catalog.sql");
const source = fs.readFileSync(migration, "utf8");
const canonicalSource = fs.readFileSync(canonicalMigration, "utf8");
const legacyFantasySlugs = new Set([
 "fantaisie-02-petite-note-magique", "fantaisie-04-micro-moshi",
 "fantaisie-07-casque-musical", "fantaisie-08-guitare-magique",
 "fantaisie-10-piano-enchante", "fantaisie-14-scene-musicale",
 "fantaisie-17-concert-intergalactique"
]);
const catalog = [...source.matchAll(/\('((?:[^']|'')*)','([^']+)',(\d+),'([^']*)','([^']+)',true/g)]
  .map(m => ({ name:m[1].replace(/''/g,"'"), slug:m[2], price:Number(m[3]), category:m[5] }))
  .filter(gift => !legacyFantasySlugs.has(gift.slug));
const canonicalSeed = canonicalSource.slice(0, canonicalSource.toLowerCase().indexOf("on conflict"));
const replacementFantasy = [...canonicalSeed.matchAll(/\('((?:[^']|'')*)'\s*,\s*'([^']+)'\s*,\s*(\d+)\s*,\s*'([^']*)'\s*,\s*'([^']+)'\s*,\s*true/g)]
  .map(m => ({ name:m[1].replace(/''/g,"'"), slug:m[2], price:Number(m[3]), category:m[5] }));
catalog.push(...replacementFantasy);
const existing = new Set(["Couronne dorée","Éléphant royal","Phénix flamboyant","Dragon de cristal","Hypercar légendaire","Baleine géante","Banquet royal","Banquet légendaire Moshi","Collection automobile Moshi"]);
if (catalog.length !== 242) throw new Error("Catalogue attendu: 242 cadeaux, reçu: "+catalog.length);
const palette = {
 animaux:[[.88,.52,.28,1],[.96,.8,.56,1],[.24,.56,.76,1],[.96,.68,.72,1]],
 royal:[[.9,.64,.16,1],[.66,.2,.44,1],[.14,.25,.48,1],[.88,.82,.64,1]],
 vehicules:[[.78,.1,.2,1],[.06,.36,.7,1],[.9,.66,.14,1],[.13,.16,.2,1]],
 nourriture:[[.86,.2,.22,1],[.96,.62,.2,1],[.38,.64,.28,1],[.94,.82,.62,1]],
 maisons:[[.86,.68,.5,1],[.7,.24,.34,1],[.22,.5,.58,1],[.9,.84,.7,1]],
 amour:[[.9,.14,.38,1],[.98,.58,.68,1],[.8,.68,.84,1],[.94,.8,.6,1]],
 fin_annee:[[.7,.1,.18,1],[.1,.4,.26,1],[.9,.68,.18,1],[.8,.88,.96,1]],
 ceremonies:[[.84,.58,.14,1],[.7,.18,.34,1],[.2,.3,.58,1],[.9,.84,.7,1]],
 nature:[[.18,.54,.3,1],[.94,.58,.64,1],[.12,.52,.7,1],[.88,.74,.3,1]],
 fantaisie:[[.44,.24,.8,1],[.14,.62,.82,1],[.88,.26,.62,1],[.8,.7,.96,1]],
 musique:[[.1,.12,.18,1],[.8,.6,.18,1],[.58,.16,.34,1],[.7,.76,.84,1]]
};
function geometry(type, seed) {
 const p=[],ix=[],v=(x,y,z)=>p.push(x,y,z);
 if(type==="box"){
  [[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]].forEach(a=>v(...a));
  [0,2,1,0,3,2,4,5,6,4,6,7,0,1,5,0,5,4,2,3,7,2,7,6,0,4,7,0,7,3,1,2,6,1,6,5].forEach(n=>ix.push(n));
 } else if(type==="sphere"){
  const s=32+seed%9,r=24+seed%7;
  for(let y=0;y<=r;y++)for(let x=0;x<=s;x++){const a=Math.PI*y/r,b=2*Math.PI*x/s;v(Math.sin(a)*Math.cos(b),Math.cos(a),Math.sin(a)*Math.sin(b));}
  for(let y=0;y<r;y++)for(let x=0;x<s;x++){const a=y*(s+1)+x,b=a+s+1;ix.push(a,b,a+1,a+1,b,b+1);}
 } else if(type==="cylinder"||type==="cone"){
  const s=36;for(let y=0;y<2;y++)for(let x=0;x<s;x++){const a=2*Math.PI*x/s,k=type==="cone"&&y?0.02:1;v(k*Math.cos(a),y?1:-1,k*Math.sin(a));}
  for(let x=0;x<s;x++){const n=(x+1)%s;ix.push(x,n,s+x,n,s+n,s+x);}
  v(0,-1,0);v(0,1,0);for(let x=0;x<s;x++){const n=(x+1)%s;ix.push(2*s,x,n,2*s+1,s+n,s+x);}
 } else if(type==="torus"){
  const s=48,t=18;for(let x=0;x<=s;x++)for(let y=0;y<=t;y++){const a=2*Math.PI*x/s,b=2*Math.PI*y/t;v((.72+.2*Math.cos(b))*Math.cos(a),.2*Math.sin(b),(.72+.2*Math.cos(b))*Math.sin(a));}
  for(let x=0;x<s;x++)for(let y=0;y<t;y++){const a=x*(t+1)+y,b=a+t+1;ix.push(a,b,a+1,a+1,b,b+1);}
 } else if(type==="heart"||type==="star"){
  const n=type==="heart"?32:10;
  for(let i=0;i<n;i++){let x,y;if(type==="heart"){const t=2*Math.PI*i/n;x=16*Math.sin(t)**3/18;y=(13*Math.cos(t)-5*Math.cos(2*t)-2*Math.cos(3*t)-Math.cos(4*t))/18;}else{const t=i*Math.PI/n,r=i%2?.42:1;x=Math.cos(t)*r;y=Math.sin(t)*r;}v(x,y,.14);v(x,y,-.14);}
  for(let i=0;i<n;i++){const a=2*i,b=2*((i+1)%n);ix.push(a,b,a+1,b,b+1,a+1);}
  v(0,0,.14);v(0,0,-.14);for(let i=0;i<n;i++){const a=2*i,b=2*((i+1)%n);ix.push(2*n,a,b,2*n+1,b+1,a+1);}
 }
 return {p,ix};
}
function build(gift,index) {
 const c=palette[gift.category],n=gift.slug.split("-").slice(2).join(" "),k=index%9,parts=[];
 const add=(t,x,y,z,sx,sy,sz,m)=>parts.push({t,p:[x,y,z],s:[sx,sy,sz],m});
 const orb=(x,y,z,s,m)=>add("sphere",x,y,z,s,s,s,m);
 switch(gift.category){
 case "animaux":
  add("sphere",0,-.12,0,.72,.58,.92,0);orb(0,.62,.05,.46,1);
  add(k%2?"cone":"sphere",-.34,1,.02,.18,.32,.18,2);add(k%2?"cone":"sphere",.34,1,.02,.18,.32,.18,2);
  orb(-.18,.68,.46,.07,3);orb(.18,.68,.46,.07,3);add("cylinder",0,-.68,0,.22,.42,.22,2);break;
 case "vehicules":
  add("box",0,.04,0,1.2,.3,.62,0);add("box",0,.4,-.03,.62,.36,.5,1);
  for(const x of [-.72,.72])for(const z of [-.52,.52])add("torus",x,-.28,z,.27,.27,.16,3);
  if(/h[eé]licopt|jet|vaisseau|avion/.test(n)){add("cylinder",0,.8,0,.14,.8,.14,2);add("box",0,.82,0,1.2,.06,.12,2);}
  break;
 case "nourriture":
  if(/donut/.test(n)){add("torus",0,0,0,.95,.95,.48,0);for(let i=0;i<6;i++)orb(Math.cos(i)*.42,.2,Math.sin(i)*.42,.07,1);}
  else if(/pizza|tarte/.test(n)){add("cylinder",0,0,0,1,.15,1,0);for(let i=0;i<7;i++)orb(Math.cos(i*6.28/7)*.55,.2,Math.sin(i*6.28/7)*.55,.13,1);}
  else if(/burger/.test(n)){add("cylinder",0,-.2,0,.85,.18,.85,1);add("cylinder",0,.08,0,.82,.15,.82,2);add("sphere",0,.34,0,.84,.32,.84,0);}
  else {add("cylinder",0,-.16,0,.82,.18,.82,1);add("cylinder",0,.24,0,.72,.35,.72,0);add("sphere",0,.62,0,.7,.24,.7,2);}
  break;
 case "maisons":
  add("box",0,0,0,.9,.68,.78,0);add("cone",0,.9,0,1.12,.72,.92,1);add("box",0,-.28,.8,.22,.42,.06,2);
  add("box",-.45,.22,.8,.22,.24,.06,3);add("box",.45,.22,.8,.22,.24,.06,3);break;
 case "amour":
  add("heart",0,.2,0,.9,.95,.45,0);add("torus",0,-.1,.3,.7,.7,.18,1);add("star",0,1.08,0,.24,.24,.16,2);break;
 case "fin_annee":
  add("cylinder",0,-.62,0,.22,.35,.22,2);for(let y=0;y<3;y++)add("cone",0,y*.48-.15,0,.9-y*.18,.75,.9-y*.18,1);
  add("star",0,1.55,0,.28,.28,.18,2);orb(.35,.25,.5,.16,0);break;
 case "royal":
  if(/sceptre/.test(n)){add("cylinder",0,-.1,0,.09,1.1,.09,0);orb(0,1.1,0,.35,1);add("star",0,1.55,0,.22,.22,.15,2);}
  else if(/tr[oô]ne|salle|palais|royaume|empire|dynastie/.test(n)){add("box",0,-.15,0,.95,.55,.65,0);add("box",0,.65,-.4,.82,.85,.2,1);add("box",-.78,.35,0,.18,.75,.65,2);add("box",.78,.35,0,.18,.75,.65,2);add("torus",0,.3,0,.55,.55,.2,3);}
  else {add("torus",0,.25,0,.88,.65,.22,0);for(let a=0;a<5;a++)add("cone",(a-2)*.28,.85+(a%2)*.12,0,.18,.52,.18,1);add("star",0,1.35,0,.22,.22,.14,2);}break;
 case "ceremonies":
  if(/troph|m[eé]daille/.test(n)){add("cylinder",0,.1,0,.62,.15,.62,0);add("torus",0,.75,0,.62,.62,.18,1);add("cylinder",0,-.48,0,.18,.42,.18,2);add("box",0,-.82,0,.48,.12,.35,0);}
  else if(/ballon/.test(n)){orb(0,.5,0,.7,0);add("cylinder",0,-.55,0,.025,.7,.025,2);}
  else {add("cylinder",0,-.4,0,.65,.14,.65,0);for(let a=0;a<5;a++){const t=a*6.28/5;add("sphere",Math.cos(t)*.42,.25,Math.sin(t)*.42,.3,.48,.22,1);}add("star",0,.85,0,.3,.3,.15,2);}break;
 case "nature":
  if(/papillon/.test(n)){add("sphere",-.42,.15,0,.48,.42,.12,1);add("sphere",.42,.15,0,.48,.42,.12,2);add("cylinder",0,0,0,.08,.55,.08,0);}
  else if(/arbre|for[eê]t|jardin/.test(n)){add("cylinder",0,-.4,0,.18,.65,.18,0);for(let y=0;y<3;y++)add("sphere",0,y*.38+.2,0,.8-y*.16,.55,.8-y*.16,1);}
  else {add("cylinder",0,-.55,0,.1,.72,.1,0);for(let a=0;a<6;a++){const t=a*6.28/6;add("sphere",Math.cos(t)*.38,.25,Math.sin(t)*.38,.35,.2,.2,1+a%2);}orb(0,.3,0,.22,2);}break;
 case "fantaisie":
  if(/portail|dimension|univers|galaxie/.test(n)){add("torus",0,.35,0,.9,1.1,.18,0);add("torus",0,.35,.03,.68,.88,.12,1);add("sphere",0,.35,0,.42,.62,.22,2);add("star",-.9,1.1,0,.2,.2,.1,3);add("star",.9,-.3,0,.16,.16,.1,3);}
  else {add("cone",0,.15,0,.72,1.25,.72,0);add("cone",0,.15,0,.42,.95,.42,1);add("star",0,1.45,0,.26,.26,.12,2);orb(.55,.55,.15,.18,3);}break;
 case "musique":
  if(/guitare|violon/.test(n)){add("sphere",0,-.25,0,.52,.68,.2,0);add("sphere",0,.32,0,.36,.42,.18,1);add("box",0,1,0,.14,.78,.13,2);add("box",0,1.68,0,.24,.18,.16,1);}
  else if(/piano|studio|platine/.test(n)){add("box",0,0,0,1,.42,.7,0);add("box",0,.48,0,.92,.08,.62,1);for(let i=0;i<7;i++)add("box",-.75+i*.25,.62,.3,.09,.12,.28,3);}
  else {add("cylinder",0,0,0,.38,.75,.38,0);add("torus",0,.78,0,.42,.42,.16,1);add("cylinder",0,-.8,0,.08,.25,.08,2);add("box",0,-1,0,.42,.08,.3,2);}break;
 }
 // Individual object features make models recognizable instead of using one generic shape per theme.
 const slug=gift.slug;
 if(gift.category==="animaux"){
  if(/poisson|dauphin|requin|baleine|koi/.test(slug)){add("sphere",0,.12,.5,.34,.2,.42,1);add("star",0,.05,-.88,.42,.3,.12,2);add("cone",-.28,.05,-.42,.18,.35,.12,2);}
  if(/aigle|perroquet|phenix|papillon/.test(slug)){add("sphere",-.62,.45,-.1,.52,.2,.16,1);add("sphere",.62,.45,-.1,.52,.2,.16,1);}
  if(/elephant/.test(slug)){add("cylinder",0,-.08,.72,.13,.55,.13,0);add("sphere",-.42,.55,.28,.3,.38,.12,1);add("sphere",.42,.55,.28,.3,.38,.12,1);}
  if(/lion|tigre/.test(slug)){for(let q=0;q<12;q++){const a=q*Math.PI/6;add("cone",Math.cos(a)*.48,.62+Math.sin(a)*.48,.02,.1,.24,.1,2);}}
  if(/dragon|griffon/.test(slug)){add("cone",-.38,.7,-.5,.24,.65,.14,2);add("cone",.38,.7,-.5,.24,.65,.14,2);add("sphere",-.62,-.35,-.3,.42,.15,.15,1);add("sphere",.62,-.35,-.3,.42,.15,.15,1);}
 }
 if(gift.category==="vehicules"){
  add("box",0,.42,.52,.42,.18,.07,2);add("box",0,.42,-.52,.42,.18,.07,2);
  for(const x of [-.55,.55]){add("sphere",x,.18,.55,.12,.08,.06,3);add("sphere",x,.18,-.55,.12,.08,.06,3);}
  if(/velo|scooter|moto|kart/.test(slug)){add("torus",-.72,-.3,0,.32,.32,.1,3);add("torus",.72,-.3,0,.32,.32,.1,3);}
  if(/helicoptere/.test(slug)){add("cylinder",0,1.1,0,.07,.18,.07,2);add("box",0,1.25,0,1.3,.035,.06,3);}
  if(/jet|avion/.test(slug)){add("cone",0,.05,-1.3,.2,.55,.2,2);add("box",0,.08,.15,1.3,.08,.4,1);}
  if(/yacht/.test(slug)){add("cone",0,-.1,-1.1,.8,.28,.5,0);add("cylinder",0,.55,0,.06,.8,.06,2);}
  if(/vaisseau/.test(slug)){add("cone",0,.15,-1.2,.5,.8,.5,2);for(let q=0;q<4;q++){const a=q*Math.PI/2;add("cylinder",Math.cos(a)*.8,-.15,Math.sin(a)*.8,.13,.35,.13,3);}}
 }
 if(gift.category==="nourriture"){
  if(/fraise/.test(slug)){for(let q=0;q<9;q++){const a=q*2.4;orb(Math.cos(a)*.28,.08+q%3*.12,Math.sin(a)*.28,.045,3);}add("cone",0,.58,0,.2,.22,.2,2);}
  if(/cupcake|gateau|anniversaire/.test(slug)){for(let q=0;q<8;q++){const a=q*Math.PI/4;orb(Math.cos(a)*.42,.55,Math.sin(a)*.42,.13,1);}add("cylinder",0,.78,0,.08,.2,.08,2);}
  if(/sushi/.test(slug)){for(let q=0;q<5;q++){const a=q*Math.PI*2/5;add("sphere",Math.cos(a)*.58,.12,Math.sin(a)*.58,.24,.18,.28,1);}}
  if(/fontaine|chocolat/.test(slug)){add("cylinder",0,.62,0,.13,.75,.13,2);add("torus",0,.2,0,.55,.55,.12,1);add("torus",0,-.2,0,.72,.72,.12,1);}
 }
 if(gift.category==="maisons"){
  for(const x of [-.48,.48])for(const y of [.18,.58]){add("box",x,y,.82,.17,.16,.035,3);add("box",x,y,.86,.025,.18,.02,2);add("box",x,y,.86,.18,.025,.02,2);}
  if(/chateau|palais|royaume|empire/.test(slug)){for(const x of [-.8,0,.8]){add("cylinder",x,.98,-.2,.12,.82,.12,2);add("cone",x,1.58,-.2,.22,.34,.22,1);}}
  if(/piscine|ile/.test(slug)){add("box",0,-.62,1,1.1,.08,.42,3);add("torus",0,-.48,1,.75,.25,.06,2);}
 }
 if(gift.category==="amour"){
  if(/bague/.test(slug)){add("torus",0,-.15,0,.56,.56,.16,1);add("star",0,.48,0,.3,.3,.16,2);}
  if(/rose|bouquet/.test(slug)){for(let q=0;q<5;q++){const a=q*Math.PI*2/5;add("cylinder",Math.cos(a)*.25,-.25,Math.sin(a)*.25,.035,.72,.035,2);add("sphere",Math.cos(a)*.25,.3,Math.sin(a)*.25,.16,.13,.13,1);}}
  if(/fleche/.test(slug)){add("cylinder",0,.2,-.4,.045,1.25,.045,2);add("cone",0,.95,-.4,.2,.34,.2,1);}
  if(/nounours/.test(slug)){add("sphere",-.42,.85,.1,.24,.25,.2,1);add("sphere",.42,.85,.1,.24,.25,.2,1);}
 }
 if(gift.category==="fin_annee"){
  if(/flocon/.test(slug)){for(let q=0;q<6;q++){const a=q*Math.PI/3;add("box",Math.cos(a)*.38,.35,Math.sin(a)*.38,.055,.48,.055,3);}}
  if(/boule/.test(slug)){add("torus",0,.82,0,.16,.16,.07,2);add("cylinder",0,.66,0,.12,.12,.12,2);}
  if(/traineau/.test(slug)){add("box",0,-.55,0,1.15,.18,.52,1);add("torus",-.55,-.78,0,.48,.18,.08,2);add("torus",.55,-.78,0,.48,.18,.08,2);}
  if(/bonhomme/.test(slug)){orb(0,.72,0,.5,3);orb(0,-.08,0,.68,3);add("cone",0,.76,.48,.12,.35,.12,1);}
 }
 if(gift.category==="ceremonies"){
  if(/ballon/.test(slug)){add("cone",0,-.45,0,.08,.25,.08,2);add("cylinder",0,-.78,0,.018,.5,.018,3);}
  if(/trophee|medaille/.test(slug)){add("torus",0,.7,0,.42,.42,.12,2);add("box",-.34,.42,0,.12,.52,.08,1);add("box",.34,.42,0,.12,.52,.08,1);}
  if(/tapis/.test(slug)){add("box",0,-.8,0,.8,.06,1.2,1);}
  if(/concert|festival|stade/.test(slug)){for(let x of [-.8,-.4,0,.4,.8])add("box",x,-.25,-.55,.12,.95,.1,2);add("torus",0,.65,-.55,.95,.25,.08,3);}
 }
 if(gift.category==="nature"){
  if(/fleur|marguerite|tulipe|hibiscus|tournesol|lotus/.test(slug)){add("cylinder",0,-.45,0,.055,.95,.055,2);for(let q=0;q<8;q++){const a=q*Math.PI/4;add("sphere",Math.cos(a)*.34,.48,Math.sin(a)*.34,.22,.12,.18,1);}orb(0,.5,0,.2,0);}
  if(/cascade|lac|ocean/.test(slug)){add("box",0,-.55,0,1.05,.08,.75,3);for(let q=0;q<4;q++)add("torus",0,-.35+q*.16,.4,.5+q*.08,.12,.04,2);}
  if(/arc-en-ciel/.test(slug)){for(let q=0;q<5;q++)add("torus",0,.2,0,.95-q*.12,.85-q*.12,.06,q%3);}
 }
 if(gift.category==="fantaisie"){
  if(/potion/.test(slug)){add("cylinder",0,.35,0,.38,.62,.38,1);add("cylinder",0,1.02,0,.16,.22,.16,2);add("torus",0,1.17,0,.2,.2,.08,3);}
  if(/griffon|dragon/.test(slug)){add("sphere",-.62,.35,-.15,.5,.16,.4,1);add("sphere",.62,.35,-.15,.5,.16,.4,1);}
  if(/phare/.test(slug)){add("cylinder",0,.4,0,.24,1.1,.24,3);add("cone",0,1.22,0,.32,.24,.32,2);add("torus",0,1.38,0,.48,.12,.08,1);}
  if(/cite|temple/.test(slug)){for(let x of [-.72,-.24,.24,.72]){add("cylinder",x,.15,0,.1,.95,.1,3);add("cone",x,.8,0,.2,.3,.2,2);}}
  if(/supernova|galaxie|univers/.test(slug)){for(let q=0;q<3;q++)add("torus",0,.25,0,.85-q*.2,.5-q*.12,.06,q);}
 }
 if(gift.category==="musique"){
  if(/guitare|violon|saxophone/.test(slug)){add("cylinder",0,.95,.15,.035,.95,.035,2);for(let q=0;q<4;q++)add("cylinder",-.12+q*.08,.95,.2,.009,.95,.009,3);}
  if(/piano/.test(slug)){for(let q=0;q<7;q++)add("box",-.72+q*.24,.7,.38,.07,.12,.24,3);add("box",0,.9,-.35,.8,.06,.08,2);}
  if(/batterie|tambour/.test(slug)){for(let q=0;q<3;q++){const a=q*Math.PI*2/3;add("cylinder",Math.cos(a)*.55,.2,Math.sin(a)*.55,.3,.28,.3,1);}}
  if(/microphone/.test(slug)){add("sphere",0,1.12,0,.18,.3,.18,3);add("cylinder",0,.55,0,.08,.65,.08,2);}
  if(/platine|dj/.test(slug)){add("torus",-.4,.65,.1,.38,.38,.06,3);add("torus",.4,.65,.1,.38,.38,.06,3);}
 }
 // A deterministic per-gift signature adds distinct silhouette details instead of
 // relying only on the shared category archetype. It never changes catalog data.
 let signature=2166136261;
 for (const ch of gift.slug) signature=Math.imul(signature ^ ch.charCodeAt(0),16777619)>>>0;
 const detailTypes=["star","torus","sphere","cone","box","cylinder"];
 const detailCount=0;
 for(let d=0;d<detailCount;d++){
  signature=(Math.imul(signature ^ (d+1),16777619)>>>0);
  const angle=(signature%10000)/10000*Math.PI*2;
  const radius=.48+((signature>>>8)%42)/100;
  const height=-.12+((signature>>>16)%100)/100*1.35;
  const size=.075+((signature>>>24)%12)/100;
  const type=detailTypes[(signature>>>4)%detailTypes.length];
  const x=Math.cos(angle)*radius,z=Math.sin(angle)*radius;
  if(type==="torus") add(type,x,height,z,size*2.2,size*2.2,size*.45,(signature>>>12)%4);
  else if(type==="box") add(type,x,height,z,size*1.5,size*.7,size,(signature>>>12)%4);
  else if(type==="cylinder") add(type,x,height,z,size*.7,size*1.8,size*.7,(signature>>>12)%4);
  else add(type,x,height,z,size,size*(type==="star"?1.35:1),size*.72,(signature>>>12)%4);
 }
 // No generic display pedestal: keep the gift silhouette unobstructed.
 const bin=[],views=[],accessors=[],meshes=[],nodes=[];let offset=0;
 for(let i=0;i<parts.length;i++){
  const part=parts[i],g=geometry(part.t,index+i),pb=Buffer.alloc(g.p.length*4),ib=Buffer.alloc(g.ix.length*2);
  g.p.forEach((v,j)=>pb.writeFloatLE(v,j*4));g.ix.forEach((v,j)=>ib.writeUInt16LE(v,j*2));
  const normalValues=new Float32Array(g.p.length);
  for(let q=0;q<g.ix.length;q+=3){const ia=g.ix[q],ibx=g.ix[q+1],ic=g.ix[q+2],ax=g.p[ia*3],ay=g.p[ia*3+1],az=g.p[ia*3+2];const ux=g.p[ibx*3]-ax,uy=g.p[ibx*3+1]-ay,uz=g.p[ibx*3+2]-az,vx=g.p[ic*3]-ax,vy=g.p[ic*3+1]-ay,vz=g.p[ic*3+2]-az;const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;for(const id of [ia,ibx,ic]){normalValues[id*3]+=nx;normalValues[id*3+1]+=ny;normalValues[id*3+2]+=nz;}}
  for(let q=0;q<normalValues.length;q+=3){const len=Math.hypot(normalValues[q],normalValues[q+1],normalValues[q+2])||1;normalValues[q]/=len;normalValues[q+1]/=len;normalValues[q+2]/=len;}
  const nb=Buffer.alloc(normalValues.length*4);normalValues.forEach((v,j)=>nb.writeFloatLE(v,j*4));
  while(offset%4){bin.push(0);offset++;}const po=offset;for(const b of pb)bin.push(b);offset+=pb.length;
  const pvi=views.push({buffer:0,byteOffset:po,byteLength:pb.length,target:34962})-1;
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];for(let j=0;j<g.p.length;j+=3)for(let q=0;q<3;q++){min[q]=Math.min(min[q],g.p[j+q]);max[q]=Math.max(max[q],g.p[j+q]);}
  const pai=accessors.push({bufferView:pvi,componentType:5126,count:g.p.length/3,type:"VEC3",min,max})-1;
  while(offset%4){bin.push(0);offset++;}const no=offset;for(const b of nb)bin.push(b);offset+=nb.length;
  const nvi=views.push({buffer:0,byteOffset:no,byteLength:nb.length,target:34962})-1;
  const nai=accessors.push({bufferView:nvi,componentType:5126,count:g.p.length/3,type:"VEC3"})-1;
  while(offset%4){bin.push(0);offset++;}const io=offset;for(const b of ib)bin.push(b);offset+=ib.length;
  const ivi=views.push({buffer:0,byteOffset:io,byteLength:ib.length,target:34963})-1;
  const iai=accessors.push({bufferView:ivi,componentType:5123,count:g.ix.length,type:"SCALAR"})-1;
  meshes.push({name:gift.name+"-"+(i+1),primitives:[{attributes:{POSITION:pai,NORMAL:nai},indices:iai,material:part.m,mode:4}]});
  nodes.push({name:gift.name+"-"+(i+1),mesh:i,translation:part.p,scale:part.s});
 }
 const doc={asset:{version:"2.0",generator:"Moshi Gift Atelier PBR v2"},scene:0,scenes:[{nodes:nodes.map((_,i)=>i)}],nodes,meshes,
  materials:c.map((color,i)=>({name:gift.category+"-pbr-"+i,pbrMetallicRoughness:{baseColorFactor:color,metallicFactor:i===0?.72:i===2?.86:.28,roughnessFactor:i===3?.2:i===2?.24:.42},emissiveFactor:i===2?[.08,.055,.16]:i===3?[.035,.055,.09]:[0,0,0]})),
  buffers:[{byteLength:bin.length,uri:"data:application/octet-stream;base64,"+Buffer.from(bin).toString("base64")}],bufferViews:views,accessors};
 return JSON.stringify(doc);
}
const manifestPath=path.join(root,"artifacts/gift-catalog-manifest.json");
fs.mkdirSync(path.dirname(manifestPath),{recursive:true});
fs.writeFileSync(manifestPath,JSON.stringify(catalog.map(({name,slug,price,category})=>({name,slug,price,category})),null,2));
const output=path.join(root,"public/gifts/models");fs.mkdirSync(output,{recursive:true});
let made=0,skipped=0;
for(let i=0;i<catalog.length;i++){const gift=catalog[i];if(existing.has(gift.name)){skipped++;continue;}
 const file=path.join(output,gift.slug+".gltf");
 // Regenerate all non-special models on every run; stale generic files must not survive.
 fs.writeFileSync(file,build(gift,i+11));made++;
}
// Remove the seven retired fantasy/music crossover models from the public catalog assets.
for (const slug of legacyFantasySlugs) fs.rmSync(path.join(output, slug + ".gltf"), { force: true });
if(made!==233||skipped!==9)throw new Error("Expected 233 regenerated assets and 9 preserved special assets; generated "+made+", preserved "+skipped);
console.log(JSON.stringify({catalog:catalog.length,generated:made,preservedSpecial:skipped,output:"public/gifts/models"}));
