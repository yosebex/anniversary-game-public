import * as THREE from './vendor/three.module.js';
import {createPinkRider,animatePinkRider} from './pink-rider.js';
import {createLongCat,animateLongCat} from './long-cat.js';
import {createMadScientist,animateMadScientist} from './mad-scientist.js';
import {createHiddenMaster,animateHiddenMaster} from './hidden-master.js';
import {createPlazaPigeon,animatePlazaPigeon} from './plaza-pigeon.js';
import {createOfficeRookie,animateOfficeRookie} from './office-rookie.js';
import {createSchoolgirl,animateSchoolgirl} from './schoolgirl.js';
import {createGoldRapper,animateGoldRapper} from './gold-rapper.js';
import {createSupplyPilot,animateSupplyPilot} from './supply-pilot.js';

// Shared, deliberately sparse materials. The small palette belongs to the cast,
// while silhouettes and animation carry each character's identity.
const ramp = new THREE.DataTexture(new Uint8Array([92,178,255]),3,1,THREE.RedFormat);
ramp.minFilter=THREE.NearestFilter;ramp.magFilter=THREE.NearestFilter;ramp.needsUpdate=true;
const ink=new THREE.MeshBasicMaterial({color:0x26372f,side:THREE.BackSide});
const materials=new Map();
function mat(color){if(!materials.has(color))materials.set(color,new THREE.MeshToonMaterial({color,gradientMap:ramp}));return materials.get(color);}
const ball=new THREE.SphereGeometry(1,12,8),box=new THREE.BoxGeometry(1,1,1);
function part(parent,geometry,color,pos=[0,0,0],scale=[1,1,1],outline=true){
 const mesh=new THREE.Mesh(geometry,mat(color));mesh.position.set(...pos);mesh.scale.set(...scale);mesh.castShadow=true;mesh.receiveShadow=true;parent.add(mesh);
 if(outline){const edge=new THREE.Mesh(geometry,ink);edge.scale.setScalar(1.025);edge.userData.isOutline=true;mesh.add(edge);}return mesh;
}
const ell=(p,c,at,s)=>part(p,ball,c,at,s);
const block=(p,c,at,s)=>part(p,box,c,at,s);
function joint(p,at){const g=new THREE.Group();g.position.set(...at);p.add(g);return g;}
function bar(p,c,a,b,r=.07){const start=new THREE.Vector3(...a),end=new THREE.Vector3(...b),d=end.clone().sub(start);const m=part(p,new THREE.CylinderGeometry(r,r,d.length(),7),c,start.clone().add(end).multiplyScalar(.5).toArray());m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),d.normalize());return m;}
function plate(p,c,points,depth,at=[0,0,0]){const shape=new THREE.Shape();points.forEach(([x,y],i)=>i?shape.lineTo(x,y):shape.moveTo(x,y));shape.closePath();const geo=new THREE.ExtrudeGeometry(shape,{depth,bevelEnabled:false});geo.translate(0,0,-depth/2);return part(p,geo,c,at);}
function limb(p,side,colors,robot=false){
 const shoulder=joint(p,[side*(robot?.67:.65),robot?2.24:2.12,robot?0:-.01]);
 if(robot){
  plate(shoulder,colors.body,[[-.23,.1],[.18,.18],[.27,-.16],[.15,-.5],[-.14,-.48]],.35);
  bar(shoulder,colors.joint,[0,-.3,0],[side*.08,-.91,.08],.11);
 }else{ell(shoulder,colors.skin,[side*.09,-.17,0],[.28,.33,.28]);ell(shoulder,colors.skin,[side*.13,-.43,.015],[.245,.32,.235]);}
 const elbow=joint(shoulder,[side*(robot?.1:.13),robot?-.88:-.64,.015]);
 if(robot){
  ell(elbow,colors.joint,[0,0,0],[.16,.16,.16]);
  plate(elbow,colors.body,[[-.16,.02],[.2,.02],[.23,-.64],[.08,-.89],[-.2,-.67]],.3,[0,-.05,.05]);
  block(elbow,colors.accent,[side*.12,-.33,.215],[.035,.31,.023]);
  block(elbow,colors.joint,[0,-.83,.11],[.39,.18,.26]);
  for(let i=0;i<3;i++)bar(elbow,colors.bone,[(i-1)*.12,-.87,.07],[(i-1)*.15,-1.12,.20],.055);
 }else{ell(elbow,colors.skin,[0,-.24,.03],[.21,.31,.22]);ell(elbow,colors.skin,[0,-.51,.05],[.22,.22,.19]);for(let i=0;i<3;i++)block(elbow,colors.skin,[(i-1)*.09,-.49,.212],[.055,.11,.025]);}
 return {shoulder,elbow};
}
function tube(p,color,points,radius=.015){
 const curve=new THREE.CatmullRomCurve3(points.map(v=>new THREE.Vector3(...v)));
 return part(p,new THREE.TubeGeometry(curve,18,radius,6,false),color,[0,0,0],[1,1,1],false);
}
function hairLock(parent,color,points,width,depth){
 const curve=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p))),vertices=[],indices=[],rings=16,sides=10;
 for(let i=0;i<=rings;i++){
  const u=i/rings,p=curve.getPoint(u),r=Math.max(.005,Math.pow(1-u,.48))*(.75+.25*Math.sin(u*Math.PI));
  for(let j=0;j<sides;j++){const a=j/sides*Math.PI*2;vertices.push(p.x+Math.cos(a)*width*r,p.y,p.z+Math.sin(a)*depth*r);}
 }
 for(let i=0;i<rings;i++)for(let j=0;j<sides;j++){const a=i*sides+j,b=i*sides+(j+1)%sides,c=a+sides,d=b+sides;indices.push(a,b,c,b,d,c);}
 const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geometry.setIndex(indices);geometry.computeVertexNormals();
 return part(parent,geometry,color);
}
function frill(parent,color,y,radius,height,waves=14){
 const vertices=[],indices=[],segments=56;
 for(let i=0;i<=segments;i++){
  const a=i/segments*Math.PI*2,wave=Math.cos(a*waves);
  for(let j=0;j<2;j++){const r=radius+(j?.035:-.025)+wave*.022;vertices.push(Math.sin(a)*r,y+(j?-.5:.5)*height+wave*.011,Math.cos(a)*r);}
 }
 for(let i=0;i<segments;i++){const a=i*2;indices.push(a,a+1,a+2,a+1,a+3,a+2);}
 const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geo.setIndex(indices);geo.computeVertexNormals();
 return part(parent,geo,color);
}
function faceMark(head,color,cx,cy,rx,ry,offset=.008,tilt=0){
 // Curved paint follows the face instead of stacking eyeball-shaped solids.
 const vertices=[],indices=[],rings=5,sides=32;
 function vertex(x,y){vertices.push(x,y,.41*Math.sqrt(Math.max(.01,1-(x/.52)**2-(y/.49)**2))+offset);}
 vertex(cx,cy);
 for(let r=1;r<=rings;r++)for(let j=0;j<sides;j++){const a=j/sides*Math.PI*2,x=Math.cos(a)*rx*r/rings,y=Math.sin(a)*ry*r/rings;vertex(cx+x*Math.cos(tilt)-y*Math.sin(tilt),cy+x*Math.sin(tilt)+y*Math.cos(tilt));}
 for(let j=0;j<sides;j++)indices.push(0,1+j,1+(j+1)%sides);
 for(let r=1;r<rings;r++)for(let j=0;j<sides;j++){const a=1+(r-1)*sides+j,b=1+(r-1)*sides+(j+1)%sides,c=a+sides,d=b+sides;indices.push(a,c,d,a,d,b);}
 const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geo.setIndex(indices);geo.computeVertexNormals();
 const mesh=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({color}));mesh.userData.facePaint=true;head.add(mesh);return mesh;
}
function yomang(){
 const root=new THREE.Group(),body=joint(root,[0,0,0]);
 const c={hair:0x88bee6,hairShade:0x659fcd,skin:0xffddce,blush:0xe7a18c,black:0x202232,panel:0x303446,edge:0x131a2c,white:0xf5eff0,iris:0x4c91d3,silver:0xbac9e4,heart:0xd6e3f5};
 const legs=[];
 for(const s of [-1,1]){
  const leg=joint(body,[s*.16,1.04,0]);bar(leg,c.black,[0,-.02,0],[0,-.42,0],.09);
  const shin=joint(leg,[0,-.42,0]);bar(shin,c.black,[0,0,0],[0,-.43,0],.083);
  ell(shin,c.edge,[0,-.50,.085],[.145,.11,.235]);block(shin,c.panel,[0,-.43,.14],[.25,.045,.07]);legs.push({leg,shin});
 }
 const skirt=joint(body,[0,0,0]);
 const skirtGeo=new THREE.LatheGeometry([[.65,.73],[.66,.81],[.57,1.03],[.43,1.29],[.27,1.53]].map(p=>new THREE.Vector2(...p)),48);
 const p=skirtGeo.attributes.position;
 for(let i=0;i<p.count;i++){const x=p.getX(i),z=p.getZ(i),angle=Math.atan2(x,z),fold=1+Math.cos(angle*10)*.032;p.setXYZ(i,x*fold,p.getY(i),z*fold);}skirtGeo.computeVertexNormals();
 part(skirt,skirtGeo,c.black);frill(skirt,c.panel,.745,.66,.105);frill(skirt,c.edge,.81,.65,.065);frill(skirt,c.panel,.99,.58,.07);
 ell(body,c.black,[0,1.78,0],[.31,.34,.235]);block(body,c.edge,[0,1.50,0],[.60,.09,.43]);
 for(const s of [-1,1]){
  const seam=block(body,c.panel,[s*.17,1.77,.20],[.025,.33,.02]);seam.rotation.z=s*-.13;
 }
 ell(body,c.skin,[0,2.10,0],[.105,.16,.105]);
 part(body,new THREE.TorusGeometry(.145,.045,6,20),c.edge,[0,2.045,0]).rotation.x=Math.PI/2;
 for(let i=0;i<10;i++){const a=i/10*Math.PI*2;ell(body,c.black,[Math.sin(a)*.15,2.085,Math.cos(a)*.15],[.045,.06,.04]);}
 for(const s of [-1,1]){
  plate(body,c.black,[[0,0],[s*.25,.12],[s*.24,-.14]],.06,[0,1.97,.28]);
  plate(body,c.edge,[[s*.03,-.025],[s*.13,-.04],[s*.15,-.30],[s*.065,-.26]],.04,[0,1.97,.28]);
 }
 const heart=new THREE.Shape();heart.moveTo(0,-.09);heart.bezierCurveTo(-.18,.02,-.11,.16,0,.08);heart.bezierCurveTo(.11,.16,.18,.02,0,-.09);
 const gemGeo=new THREE.ExtrudeGeometry(heart,{depth:.025,bevelEnabled:false});
 part(body,gemGeo,c.silver,[0,1.97,.335],[.88,.88,1]);part(body,gemGeo,c.heart,[0,1.975,.368],[.66,.66,.6],false);
 const pearlPoints=heart.getSpacedPoints(12);pearlPoints.slice(0,-1).forEach(pt=>ell(body,c.white,[pt.x*.92,1.97+pt.y*.92,.373],[.015,.015,.012]));
 const arms=[];
 for(const s of [-1,1]){
  const shoulder=joint(body,[s*.35,1.97,0]);ell(shoulder,c.panel,[s*.025,-.14,0],[.18,.205,.185]);
  bar(shoulder,c.black,[0,-.23,0],[0,-.39,.015],.10);
  const elbow=joint(shoulder,[0,-.39,.015]);bar(elbow,c.black,[0,0,0],[0,-.29,.02],.085);
  part(elbow,new THREE.CylinderGeometry(.11,.13,.07,12),c.panel,[0,-.27,.02]);
  ell(elbow,c.skin,[0,-.36,.025],[.075,.10,.065]);arms.push({shoulder,elbow});
 }
 const head=joint(body,[0,2.53,.025]);part(head,new THREE.SphereGeometry(1,32,24),c.skin,[0,0,0],[.52,.49,.41]);
 ell(head,c.hair,[0,.045,-.12],[.60,.535,.43]);
 part(head,new THREE.SphereGeometry(1,24,16),c.hair,[0,.34,.17],[.49,.19,.20],false);
 const hair=[];
 for(const s of [-1,1]){
  const side=joint(head,[0,0,0]);hair.push(side);
  part(side,new THREE.SphereGeometry(1,16,12),c.hair,[s*.47,-.21,-.12],[.19,.45,.245],false);
  hairLock(side,c.hairShade,[[s*.39,.22,-.21],[s*.46,-.14,-.25],[s*.49,-.56,-.20],[s*.56,-.84,-.10]],.18,.18);
  hairLock(side,c.hair,[[s*.48,.20,.015],[s*.56,-.12,.035],[s*.51,-.45,.13],[s*.34,-.62,.16]],.185,.135);
  const bow=joint(head,[s*.57,-.22,-.12]);
  for(const k of [-1,1])plate(bow,c.black,[[0,0],[k*.19,.13],[k*.23,-.12]],.09);
  ell(bow,c.edge,[0,0,.065],[.06,.06,.05]);
  plate(bow,c.black,[[-.04,-.01],[-.15,-.04],[-.23,-.56],[-.08,-.51]],.05);
  plate(bow,c.edge,[[.02,-.01],[.12,-.03],[.15,-.45],[.04,-.41]],.05,[0,0,.015]);
  faceMark(head,c.white,s*.21,-.095,.14,.14,.007);
  faceMark(head,c.iris,s*.21,-.095,.09,.12,.012);
  faceMark(head,c.edge,s*.21,.013,.15,.025,.022);
 }
 faceMark(head,c.edge,0,-.29,.065,.016,.010);
 hairLock(head,c.hair,[[.03,.38,.06],[.11,.29,.39],[.065,.035,.46],[-.04,-.14,.47]],.175,.075);
 hairLock(head,c.hair,[[-.16,.36,.06],[-.33,.23,.37],[-.43,-.07,.37],[-.34,-.28,.34]],.20,.075);
 hairLock(head,c.hair,[[.22,.36,.02],[.40,.19,.30],[.45,-.045,.32],[.37,-.23,.36]],.16,.075);
 tube(head,c.hair,[[.16,.51,-.05],[.12,.68,-.04],[.28,.70,-.035],[.39,.59,-.03]],.033);
 const outline=new THREE.MeshBasicMaterial({color:0x19213b,side:THREE.BackSide});
 root.traverse(o=>{if(o.userData.isOutline)o.material=outline;});
 // Keep the illustrated expression legible under the studio's hard shadows.
 head.traverse(o=>{if(o.isMesh)o.receiveShadow=false;});
 return {root,body,head,arms,legs,skirt,hair,type:'yomang',rosterId:'host-yomang'};
}
function boss(){
 const root=new THREE.Group(),body=joint(root,[0,0,0]);
 const c={hair:0xe9c969,hairShade:0xc59b4a,skin:0xffd9c5,navy:0x28304f,pants:0x1d243b,purple:0x8e72c9,shirt:0xdedce7,edge:0x2d2441,white:0xfff4ec,iris:0xc66b93};
 const legs=[];
 for(const s of [-1,1]){
  const leg=joint(body,[s*.18,1.20,0]);bar(leg,c.pants,[0,-.02,0],[0,-.50,0],.12);
  const shin=joint(leg,[0,-.51,0]);bar(shin,c.pants,[0,0,0],[0,-.49,0],.105);
  ell(shin,c.edge,[0,-.56,.09],[.15,.12,.245]);block(shin,c.purple,[0,-.61,.105],[.26,.045,.37]);legs.push({leg,shin});
 }
 ell(body,c.navy,[0,1.72,0],[.34,.39,.24]);
 block(body,c.pants,[0,1.28,0],[.63,.16,.42]);block(body,c.purple,[0,1.37,.025],[.67,.08,.46]);
 plate(body,c.shirt,[[-.14,.25],[.14,.25],[.12,-.25],[-.12,-.25]],.04,[0,1.79,.235]);
 for(const s of [-1,1]){
  plate(body,c.purple,[[s*.13,.28],[s*.30,.17],[s*.16,-.10],[s*.06,-.24]],.04,[0,1.80,.265]);
  const pocket=block(body,c.purple,[s*.23,1.49,.205],[.15,.025,.025]);pocket.rotation.z=s*.1;
 }
 ell(body,c.skin,[0,2.10,0],[.105,.16,.105]);part(body,new THREE.CylinderGeometry(.13,.14,.16,12),c.navy,[0,2.04,0]);
 const head=joint(body,[0,2.53,.025]);const skin=part(head,new THREE.SphereGeometry(1,32,24),c.skin,[0,0,0],[.52,.49,.41]);skin.material=new THREE.MeshBasicMaterial({color:c.skin});
 ell(head,c.hair,[0,.05,-.115],[.59,.53,.425]);part(head,new THREE.SphereGeometry(1,24,16),c.hair,[0,.34,.14],[.49,.19,.20],false);
 const tails=[];
 for(const s of [-1,1]){
  const tail=joint(head,[0,0,0]);tails.push(tail);
  ell(tail,c.hair,[s*.59,.02,-.19],[.22,.30,.22]);
  hairLock(tail,c.hair,[[s*.58,.18,-.19],[s*.78,-.19,-.24],[s*.85,-.62,-.21],[s*.63,-1.12,-.10]],.26,.22);
  hairLock(tail,c.hairShade,[[s*.66,.10,-.30],[s*.87,-.33,-.32],[s*.84,-.80,-.25],[s*.69,-1.14,-.10]],.12,.10);
  const bow=joint(head,[s*.59,.20,-.05]);
  for(const k of [-1,1])plate(bow,c.navy,[[0,0],[k*.15,.12],[k*.19,-.10]],.07);
  ell(bow,c.purple,[0,0,.055],[.055,.055,.045]);
  hairLock(head,c.hair,[[s*.35,.28,.04],[s*.46,.04,.21],[s*.44,-.27,.28],[s*.34,-.43,.25]],.12,.09);
 }
 hairLock(head,c.hair,[[-.09,.37,.045],[-.19,.21,.37],[-.20,.015,.43],[-.08,-.10,.44]],.20,.07);
 hairLock(head,c.hair,[[.19,.37,.035],[.31,.19,.34],[.36,-.015,.36],[.29,-.16,.36]],.17,.07);
 const smug=joint(head,[0,0,0]),fluster=joint(head,[0,0,0]);
 for(const s of [-1,1]){
  const x=s*.215;
  faceMark(smug,c.white,x,-.075,.145,.075,.007,s*.17);
  faceMark(smug,c.iris,x,-.095,.065,.057,.012);
  faceMark(smug,c.edge,x,-.095,.022,.043,.017);
  faceMark(smug,c.edge,x,-.025,.16,.024,.021,s*.17);
  faceMark(smug,c.hairShade,x,.09+(s===-1?.025:0),.11,.012,.012,-s*.09);
  faceMark(fluster,c.white,x,-.065,.13,.12,.007);
  faceMark(fluster,c.iris,x,-.07,.045,.073,.012);
  faceMark(fluster,c.edge,x,.085,.10,.015,.018,-s*.22);
 }
 faceMark(smug,c.edge,.035,-.285,.12,.041,.010,.23);faceMark(smug,c.white,.035,-.278,.09,.014,.017,.23);
 faceMark(fluster,c.edge,0,-.285,.046,.060,.010);fluster.visible=false;
 const arms=[];
 for(const s of [-1,1]){
  const shoulder=joint(body,[s*.36,1.98,.045]);ell(shoulder,c.navy,[0,-.14,0],[.15,.20,.15]);bar(shoulder,c.navy,[0,-.12,0],[0,-.35,.025],.12);
  const elbow=joint(shoulder,[0,-.35,.025]);bar(elbow,c.navy,[0,0,0],[0,-.28,.045],.10);
  part(elbow,new THREE.CylinderGeometry(.115,.12,.07,12),c.purple,[0,-.26,.04]);
  const hand=joint(elbow,[0,-.34,.065]),peace=joint(hand,[0,0,0]),fist=joint(hand,[0,0,0]);
  ell(peace,c.skin,[0,-.025,0],[.075,.085,.048]);
  for(const k of [-1,1]){bar(peace,c.skin,[k*.025,-.065,.01],[k*.075,-.23,.01],.023);ell(peace,c.skin,[k*.075,-.23,.01],[.024,.027,.024]);}
  ell(peace,c.skin,[.012,-.02,.05],[.055,.045,.025]);bar(peace,c.skin,[-.06,.005,.02],[-.035,-.045,.055],.024);
  ell(fist,c.skin,[0,-.025,0],[.075,.085,.06]);fist.visible=false;arms.push({shoulder,elbow,peace,fist});
 }
 const outline=new THREE.MeshBasicMaterial({color:c.edge,side:THREE.BackSide});root.traverse(o=>{if(o.userData.isOutline)o.material=outline;});head.traverse(o=>{if(o.isMesh)o.receiveShadow=false;});
 return {root,body,head,arms,legs,tails,smug,fluster,type:'boss',rosterId:'boss-ai'};
}
function bot(team='ally'){
 const root=new THREE.Group(),body=joint(root,[0,0,0]);
 const enemy=team==='enemy',c=enemy?{shell:0x343b3e,body:0x2b3235,joint:0x171e20,visor:0x0c1113,signal:0xb3bcbd}:{shell:0xdbe0df,body:0xc8cfcd,joint:0x727c7b,visor:0x303938,signal:0xaeb8b5};
 const legs=[];
 for(const s of [-1,1]){
  const leg=joint(body,[s*.18,1.16,0]);block(leg,c.body,[0,-.255,0],[.24,.54,.27]);
  const shin=joint(leg,[0,-.51,0]);block(shin,c.joint,[0,-.06,0],[.19,.17,.22]);block(shin,c.body,[0,-.24,.01],[.22,.37,.25]);
  block(shin,c.joint,[0,-.52,.09],[.29,.14,.43]);legs.push({leg,shin});
 }
 ell(body,c.body,[0,1.68,0],[.34,.45,.24]);block(body,c.joint,[0,1.27,0],[.53,.13,.36]);
 block(body,c.signal,[0,1.83,.235],[.09,.035,.017]);block(body,c.signal,[0,1.83,-.235],[.09,.035,.017]);
 part(body,new THREE.CylinderGeometry(.13,.13,.17,8),c.joint,[0,2.11,0]);
 const head=joint(body,[0,2.53,0]);part(head,new THREE.SphereGeometry(1,16,12),c.shell,[0,0,0],[.46,.40,.35]);
 block(head,c.visor,[0,-.02,.334],[.65,.16,.035]);
 for(const s of [-1,1])part(head,new THREE.SphereGeometry(1,8,6),c.signal,[s*.13,-.02,.361],[.032,.025,.008],false);
 const arms=[];
 for(const s of [-1,1]){
  const shoulder=joint(body,[s*.39,1.98,0]);ell(shoulder,c.shell,[0,-.13,0],[.145,.19,.145]);
  block(shoulder,c.body,[0,-.25,.01],[.18,.29,.21]);
  const elbow=joint(shoulder,[0,-.35,.025]);part(elbow,new THREE.SphereGeometry(1,8,6),c.joint,[0,-.02,0],[.105,.105,.105]);
  block(elbow,c.body,[0,-.17,.015],[.17,.27,.20]);ell(elbow,c.joint,[0,-.34,.065],[.09,.09,.065]);arms.push({shoulder,elbow});
 }
 return {root,body,head,arms,legs,type:enemy?'bot-enemy':'bot',rosterId:enemy?'bot-generic-enemy':'bot-generic-ally',team,palette:c};
}
function elder(){
 const root=new THREE.Group(),body=joint(root,[0,0,0]);
 const c={skin:0xc99f7d,suit:0xeee7d7,lapel:0xd8d2c1,shirt:0xf6f1e5,hair:0xf0eddf,dark:0x25322f,metal:0x8c9387,cane:0x69513b};
 const legs=[];
 for(const s of [-1,1]){
  const leg=joint(body,[s*.24,1.02,0]);block(leg,c.suit,[0,-.24,0],[.40,.56,.40]);
  const shin=joint(leg,[0,-.49,0]);block(shin,c.suit,[0,-.17,.01],[.36,.40,.37]);
  ell(shin,c.dark,[0,-.39,.14],[.235,.13,.34]);legs.push({leg,shin});
 }
 ell(body,c.suit,[0,1.55,-.015],[.66,.65,.43]);
 // Broad lapels and a narrow ribbon give the white jacket a readable front.
 plate(body,c.shirt,[[-.24,.29],[.24,.29],[.19,-.25],[-.19,-.25]],.06,[0,1.88,.399]);
 for(const s of [-1,1]){
  const lapel=plate(body,c.lapel,[[s*.10,.27],[s*.39,.18],[s*.23,-.15],[s*.05,-.28]],.065,[0,1.86,.423]);
  lapel.rotation.y=s*.12;
 }
 ell(body,c.skin,[0,2.15,.015],[.20,.16,.21]);
 for(const s of [-1,1]){
  const bow=plate(body,c.dark,[[0,0],[s*.22,.08],[s*.20,-.10]],.065,[s*.02,2.065,.49]);
  bow.rotation.z=s*.03;
  const ribbon=block(body,c.dark,[s*.065,1.88,.48],[.075,.27,.04]);ribbon.rotation.z=s*-.16;
 }
 ell(body,c.dark,[0,2.065,.52],[.055,.055,.04]);
 for(const y of [1.61,1.40,1.20])ell(body,c.dark,[.055,y,.426],[.025,.025,.018]);
 const head=joint(body,[0,2.53,.015]);
 ell(head,c.skin,[0,0,0],[.47,.47,.39]);
 for(const s of [-1,1]){
  ell(head,c.skin,[s*.455,-.015,-.015],[.09,.14,.10]);
  ell(head,c.skin,[s*.25,-.16,.205],[.22,.20,.19]);
 }
 ell(head,c.hair,[0,.255,-.12],[.485,.30,.365]);
 const sweep=ell(head,c.hair,[-.12,.385,.10],[.31,.14,.22]);sweep.rotation.z=.12;
 const crest=ell(head,c.hair,[.15,.405,.015],[.29,.13,.23]);crest.rotation.z=-.18;
 for(const s of [-1,1]){
  ell(head,c.hair,[s*.40,.16,-.07],[.105,.24,.24]);
  const brow=ell(head,c.hair,[s*.19,.17,.36],[.12,.027,.025]);brow.rotation.z=s*-.13;
  ell(head,c.dark,[s*.185,.045,.405],[.047,.030,.018]);
  // Open lenses: a dark upper rim and fine metal lower rim, with side arms.
  const x=s*.19;
  tube(head,c.metal,[[x-.16,.075,.411],[x-.145,-.065,.417],[x,-.11,.422],[x+.145,-.065,.417],[x+.16,.075,.411]],.012);
  tube(head,c.dark,[[x-.17,.075,.416],[x-.08,.105,.432],[x+.08,.105,.432],[x+.17,.075,.416]],.027);
  bar(head,c.dark,[s*.35,.075,.411],[s*.46,.065,-.08],.018);
  const moustache=ell(head,c.hair,[s*.115,-.175,.387],[.145,.07,.065]);moustache.rotation.z=s*-.10;
 }
 tube(head,c.metal,[[-.03,.07,.436],[0,.082,.445],[.03,.07,.436]],.018);
 ell(head,c.skin,[0,-.065,.415],[.105,.12,.12]);
 plate(head,c.dark,[[-.19,0],[-.08,-.025],[.10,-.025],[.20,.015],[.13,-.075],[0,-.10],[-.12,-.06]],.025,[0,-.26,.362]);
 plate(head,c.shirt,[[-.14,0],[.14,0],[.10,-.025],[-.09,-.03]],.025,[0,-.281,.381]);
 plate(head,c.hair,[[-.085,.03],[.085,.03],[.073,-.10],[.01,-.16],[-.065,-.105]],.075,[0,-.35,.30]);
 const cane=joint(body,[0,0,0]);
 bar(cane,c.cane,[.10,.055,.73],[.10,1.335,.73],.035);
 part(cane,new THREE.TorusGeometry(.11,.038,7,16,Math.PI),c.cane,[0,1.335,.73]);
 ell(cane,c.cane,[-.11,1.335,.73],[.04,.04,.04]);
 ell(cane,c.dark,[.10,.055,.73],[.044,.055,.044]);
 const arms=[];
 for(const s of [-1,1]){
  const shoulder=joint(body,[s*.60,2.0,0]);
  ell(shoulder,c.suit,[s*.025,-.17,.015],[.205,.285,.22]);
  bar(shoulder,c.suit,[0,-.09,0],[s*.10,-.42,.08],.175);
  const elbow=joint(shoulder,[s*.10,-.42,.08]);
  bar(elbow,c.suit,[0,0,0],[-s*.52,-.11,.49],.155);
  ell(elbow,c.shirt,[-s*.55,-.12,.535],[.13,.12,.13]);
  const hand=ell(elbow,c.skin,[-s*.62,-.13,.63],[.145,.115,.12]);
  for(let i=0;i<3;i++)bar(elbow,c.skin,[-s*.62+(i-1)*.06,-.12,.73],[-s*.62+(i-1)*.06,-.18,.73],.018);
  arms.push({shoulder,elbow,hand});
 }
 return {root,body,head,arms,legs,cane,type:'elder',rosterId:'male-elder-01'};
}
function robot(){
 const root=new THREE.Group(),body=joint(root,[0,0,0]);
 const c={body:0xc9824d,joint:0x303936,accent:0xddd7c5,eye:0xa9dfe8,bone:0xddd7c5};
 const legs=[];
 for(const s of [-1,1]){
  const leg=joint(body,[s*.28,1.23,-.09]);
  bar(leg,c.joint,[0,0,0],[s*.10,-.48,.16],.13);plate(leg,c.body,[[-.16,.06],[.16,.06],[.10,-.43],[-.10,-.51]],.23,[s*.03,-.03,.11]);
  const shin=joint(leg,[s*.10,-.49,.16]);ell(shin,c.joint,[0,0,0],[.17,.17,.17]);bar(shin,c.body,[0,0,0],[-s*.07,-.57,-.04],.12);
  plate(shin,c.body,[[-.10,.06],[.17,.06],[.12,-.51],[-.06,-.59]],.22,[0,-.07,.06]);
  block(shin,c.accent,[0,-.21,.19],[.035,.24,.02]);
  for(let i=0;i<2;i++)bar(shin,c.body,[-s*.07+(i-.5)*.17,-.58,-.05],[-s*.07+(i-.5)*.2,-.65,.36],.065);
  legs.push({leg,shin});
 }
 ell(body,c.joint,[0,1.35,-.04],[.31,.30,.24]);
 for(let i=0;i<3;i++)block(body,c.body,[0,1.48+i*.16,-.02],[.53+i*.10,.11,.37]);
 plate(body,c.body,[[-.38,.43],[.38,.43],[.57,.17],[.35,-.36],[0,-.54],[-.35,-.36],[-.57,.17]],.52,[0,2.0,-.025]);
 plate(body,c.joint,[[-.28,.25],[.28,.25],[.20,-.19],[0,-.31],[-.20,-.19]],.06,[0,2.0,.277]);
 block(body,c.accent,[0,2.05,.321],[.085,.3,.035]);
 for(const s of [-1,1]){
  const shoulder=plate(body,c.body,[[-.29,.08],[.07,.15],[.30,-.02],[.19,-.24],[-.25,-.18]],.44,[s*.61,2.40,-.10]);shoulder.rotation.z=-s*.17;
  block(body,c.accent,[s*.53,2.47,.139],[.22,.045,.026]);
 }
 const arms=[limb(body,-1,c,true),limb(body,1,c,true)];
 const head=joint(body,[0,2.55,.22]);
 plate(head,c.body,[[-.29,.23],[.29,.23],[.36,.01],[.22,-.24],[0,-.33],[-.22,-.24],[-.36,.01]],.43);
 for(const s of [-1,1]){const eye=block(head,c.eye,[s*.145,-.035,.227],[.19,.055,.025]);eye.rotation.z=s*.18;}
 plate(head,c.joint,[[-.18,-.1],[.18,-.1],[0,-.29]],.08,[0,-.03,.24]);
 block(head,c.bone,[0,-.22,.307],[.075,.07,.03]);
 return {root,body,head,arms,legs,type:'robot'};
}
function slime(){
 const root=new THREE.Group(),body=joint(root,[0,0,0]);
 const c={body:0xb7a0d5,face:0x443350};
 const shape=new THREE.LatheGeometry([
  new THREE.Vector2(0,.06),new THREE.Vector2(.42,.06),new THREE.Vector2(.62,.15),
  new THREE.Vector2(.59,.43),new THREE.Vector2(.46,.78),new THREE.Vector2(.44,1.25),
  new THREE.Vector2(.47,1.82),new THREE.Vector2(.49,2.40),new THREE.Vector2(.41,2.80),
  new THREE.Vector2(.29,2.99),new THREE.Vector2(.14,3.05),new THREE.Vector2(0,3.04)
 ],18);shape.computeVertexNormals();
 const mesh=part(body,shape,c.body);const base=shape.attributes.position.array.slice();
 const face=joint(body,[0,2.45,.515]);
 for(const s of [-1,1]){
  const eye=ell(face,c.face,[s*.18,0,0],[.066,.11,.04]);eye.rotation.z=s*-.09;
  const brow=block(face,c.face,[s*.18,.20,-.012],[.17,.035,.03]);brow.rotation.z=s*-.26;
 }
 // Uneven downturned mouth: this slime would rather not be here.
 const mouth=plate(face,c.face,[[-.10,0],[.025,.025],[.12,-.035],[.10,-.07],[.01,-.025],[-.10,-.04]],.026,[.015,-.245,0]);
 const puddles=[ell(body,c.body,[-.47,.115,.17],[.25,.11,.27]),ell(body,c.body,[.43,.11,-.02],[.26,.105,.25])];
 const outline=new THREE.MeshBasicMaterial({color:c.face,side:THREE.BackSide});root.traverse(o=>{if(o.userData.isOutline)o.material=outline;});
 return {root,body,face,mesh,base,puddles,mouth,type:'slime'};
}
export const characterInfo={
 all:{name:'같은 무대, 다른 성격.',description:'재질과 명암은 공유하고, 체형과 자세는 다르게. 옆과 뒤에서도 알아볼 수 있는지 봐줘.',colors:['#88bee6','#e9c969','#dbe0df','#343b3e','#eee7d7','#c9824d','#b7a0d5']},
 yomang:{name:'김요망',description:'파란 머리, 파란 눈, 검정 고스로리 드레스.',colors:['#88bee6','#4c91d3','#202232']},
 boss:{name:'개나리',description:'금발 트윈테일에 반쯤 뜬 눈. 평소엔 여유롭게, 이겼을 때는 더블 피스.',colors:['#e9c969','#28304f','#8e72c9','#c66b93']},
 bot:{name:'아군 봇 · 백색',description:'밝은 회백색 몸체와 작은 얼굴 창. 아군의 빈자리를 채우는 공용 봇이야.',colors:['#dbe0df','#c8cfcd','#727c7b','#303938']},
 'bot-enemy':{name:'적군 봇 · 흑색',description:'짙은 먹색 몸체와 작은 얼굴 창. 적군용으로 준비한 공용 봇 디자인이야.',colors:['#343b3e','#2b3235','#171e20','#b3bcbd']},
 'bot-pair':{name:'백색 아군, 흑색 적군.',description:'같은 체형에 팀 색을 나눴어. 백색은 우리 팀, 흑색은 보스 팀. 권총전에서 같은 인원으로 맞붙어.',colors:['#dbe0df','#727c7b','#343b3e','#171e20']},
 elder:{name:'남캐_노인1',description:'자칫하면 지팡이로 맞을 수 있음',colors:['#eee7d7','#25322f','#c99f7d','#69513b']},
 robot:{name:'긴팔 정비 로봇',description:'팔이 너무 길어서 손이 바닥에 닿을 지경. 이 정도면 정비보다 물건 주워주는 일이 적성이야.',colors:['#c9824d','#303936','#ddd7c5','#a9dfe8']},
 slime:{name:'세로로 큰 슬라임',description:'왜 이렇게 길어졌는지는 본인도 몰라. 당당히 서 있지만 한 번 움직이면 전부 출렁여.',colors:['#b7a0d5','#443350']},
 'pink-rider':{name:'핑크 라이더',description:'크림색 줄무늬 헬멧과 반장갑. 승리하면 바이저에 손을 올려 인사합니다.',colors:['#cf3477','#f5e8ad','#373641','#56b7a9']},
 'long-cat':{name:'늘어난 고양이',description:'짧은 뒷발로 종종 걷다가, 이기면 배를 한 번 더 쭉 폅니다.',colors:['#f7f6ef','#e39896','#aaa982','#342e2b']},
 'mad-scientist':{name:'매드 사이언티스트',description:'은발 한 가닥이 꼿꼿하게 서 있습니다. 승리하면 타 버린 가운 어깨를 툭툭 털어 냅니다.',colors:['#d3d1c6','#e3dfcd','#292c2c','#5b4f47']},
 'hidden-master':{name:'무공을 숨긴 할머니',description:'꽃무늬 블라우스의 옷깃을 여미고 곁눈으로 바라봅니다. 승리하면 다른 손을 가볍게 들어 보입니다.',colors:['#c6c2c9','#884568','#abb68a','#494052']},
 'plaza-pigeon':{name:'광장 비둘기',description:'두 날개를 꼭 접고 광장을 성큼성큼 걷습니다. 고개를 돌릴 때마다 초록빛 목깃과 주황색 눈이 드러납니다.',colors:['#637f99','#4c996e','#94709a','#c57d84']},
 'office-rookie':{name:'덤벙대는 신입사원',description:'서류 한 장이 슬며시 빠집니다. 소매를 걷은 팔로 얼른 눌러 잡고 다시 태연한 미소를 짓습니다.',colors:['#36201a','#97c6fa','#ffe9a4','#ff805f']},
 schoolgirl:{name:'교복 소녀',description:'노란 핀으로 단발을 고정하고, 초록 체크 리본을 맸습니다. 가방끈을 쥐고 걷다가 친구를 보면 손을 흔듭니다.',colors:['#302b31','#f6bd36','#f3d8a2','#285a45']},
 'gold-rapper':{name:'금태양 래퍼',description:'금니를 드러내고 박자에 맞춰 고개를 까딱입니다. 승리하면 마지막 소절을 관객에게 넘깁니다.',colors:['#e9c16f','#b9714e','#f5f2eb','#f4bd34']},
 'supply-pilot':{name:'보급 담당',description:'서류를 정리하는 보급 담당입니다.',colors:['#36201a','#97c6fa','#ffe9a4','#ff805f']}
};
const characterFactories = {yomang,boss,bot,'bot-enemy':()=>bot('enemy'),elder,robot,slime,
 'pink-rider':()=>createPinkRider({part,joint,tube,hairLock,block}),
 'long-cat':()=>createLongCat({part,joint,tube}),
 'mad-scientist':()=>createMadScientist({part,joint,tube}),
 'hidden-master':()=>createHiddenMaster({part,joint}),
 'plaza-pigeon':()=>createPlazaPigeon({part,joint}),
 'office-rookie':()=>createOfficeRookie({part,joint}),
 schoolgirl:()=>createSchoolgirl({part,joint}),
 'gold-rapper':()=>createGoldRapper({part,joint}),
 'supply-pilot':()=>createSupplyPilot({part,joint})};
export function createCharacters(){return Object.values(characterFactories).map(create=>create());}
export function createCharacter(type){if(!Object.hasOwn(characterFactories,type))throw new Error('Unknown character: '+type);return characterFactories[type]();}
export function setOutlines(model,visible){model.root.traverse(o=>{if(o.userData.isOutline)o.visible=visible;});}
export function animateCharacter(m,motion,t){
 const walk=motion==='walk',win=motion==='victory',hit=motion==='hit';
 const phase=t*(walk?7:2.2),step=Math.sin(phase),impact=hit?Math.pow(Math.max(0,Math.sin(t*3)),5):0;
 m.body.rotation.set(0,0,0);m.body.position.y=0;m.body.scale.set(1,1,1);
 if(m.type==='pink-rider'){animatePinkRider(m,motion,t);return;}
 if(m.type==='long-cat'){animateLongCat(m,motion,t);return;}
 if(m.type==='mad-scientist'){animateMadScientist(m,motion,t);return;}
 if(m.type==='hidden-master'){animateHiddenMaster(m,motion,t);return;}
 if(m.type==='plaza-pigeon'){animatePlazaPigeon(m,motion,t);return;}
 if(m.type==='office-rookie'){animateOfficeRookie(m,motion,t);return;}
 if(m.type==='schoolgirl'){animateSchoolgirl(m,motion,t);return;}
 if(m.type==='gold-rapper'){animateGoldRapper(m,motion,t);return;}
 if(m.type==='supply-pilot'){animateSupplyPilot(m,motion,t);return;}
 if(m.type==='bot'||m.type==='bot-enemy'){
  m.body.position.y=walk?Math.abs(step)*.012:Math.sin(t*2)*.003;m.body.rotation.x=-impact*.10;
  m.head.rotation.set(win?Math.sin(t*2)*.035:0,0,0);
  m.arms.forEach((a,i)=>{const s=i?1:-1;a.shoulder.rotation.set(walk?step*s*.32:-impact*.3,0,s*.06);a.elbow.rotation.set(-.08,0,0);});
  m.legs.forEach((l,i)=>{const s=i?1:-1;l.leg.rotation.x=walk?-step*s*.30:0;l.shin.rotation.x=walk?Math.max(0,step*s)*.22:0;});
  return;
 }
 if(m.type==='boss'){
  const peace=win;
  m.body.position.y=walk?Math.abs(step)*.025:win?Math.sin(t*4)*.025:Math.sin(t*2)*.008;
  m.body.rotation.z=walk?step*.018:win?Math.sin(t*3)*.035:.025;
  m.body.rotation.x=-impact*.12;
  m.head.rotation.set(hit?impact*.08:-.07,Math.sin(t*.9)*.075,win?-.12:-.065);
  m.smug.visible=!hit;m.fluster.visible=hit;
  m.tails.forEach((tail,i)=>tail.rotation.z=Math.sin(t*(walk?7:2.3)+i)*(walk?.055:.025));
  m.arms.forEach((a,i)=>{
   const s=i?1:-1;a.peace.visible=peace;a.fist.visible=!peace;
   a.shoulder.rotation.set(peace?-.10:walk?step*s*.38:-impact*.40,0,peace?s*(1.70+(win?Math.sin(t*4)*.055:0)):s*.10);
   a.elbow.rotation.set(hit?-impact*1.1:-.08,0,peace?s*1.45:0);
  });
  m.legs.forEach((l,i)=>{const s=i?1:-1;l.leg.rotation.x=walk?-step*s*.30:0;l.shin.rotation.x=walk?Math.max(0,step*s)*.25:0;});
  return;
 }
 if(m.type==='yomang'){
  m.body.position.y=walk?Math.abs(step)*.024:Math.sin(t*2)*.008;
  m.body.rotation.z=walk?step*.018:0;m.body.rotation.x=-impact*.14;
  m.head.rotation.set(impact*.10,Math.sin(t*.8)*.06,.035+Math.sin(t*1.4)*.015);
  m.skirt.rotation.set(0,walk?step*.015:0,walk?-step*.012:0);
  m.hair.forEach((h,i)=>h.rotation.z=Math.sin(t*(walk?7:2)+i)*(walk?.04:.015));
  m.arms.forEach((a,i)=>{
   const s=i?1:-1;a.shoulder.rotation.set(walk?step*s*.40:0,0,s*.11);a.elbow.rotation.set(-.13,0,0);
   if(win&&i===1){a.shoulder.rotation.set(-.15,0,2.20+Math.sin(t*5)*.13);a.elbow.rotation.z=.45;}
   if(hit){a.shoulder.rotation.x=-impact*.55;a.elbow.rotation.x=-.13-impact*.35;}
  });
  m.legs.forEach((l,i)=>{const s=i?1:-1;l.leg.rotation.x=walk?-step*s*.30:0;l.shin.rotation.x=walk?Math.max(0,step*s)*.25:0;});
  return;
 }
 if(m.rosterId==='male-elder-01'){
  const pace=t*4.4,sway=Math.sin(pace),tap=win?Math.max(0,Math.sin(t*5.5))*.08:0;
  m.body.position.y=walk?Math.abs(sway)*.012:Math.sin(t*1.6)*.005;
  m.body.rotation.z=walk?sway*.014:0;m.body.rotation.x=-impact*.14;
  m.head.rotation.set(impact*.08,Math.sin(t*.7)*.055,impact*.06);
  m.cane.position.y=tap-m.body.position.y;m.cane.rotation.set(0,0,hit?-impact*.06:0);
  m.arms.forEach((a,i)=>{
   const s=i?1:-1;
   a.shoulder.rotation.set(hit?-impact*.14:0,0,hit?s*impact*.04:0);
   a.shoulder.position.y=2.0+tap*.4;
   a.elbow.rotation.set(0,0,0);
  });
  m.legs.forEach((l,i)=>{const s=i?1:-1;l.leg.rotation.x=walk?-s*sway*.20:0;l.shin.rotation.x=walk?Math.max(0,s*sway)*.22:0;});
  return;
 }
 if(m.type==='slime'){
  const squash=walk?Math.sin(t*7)*.11:win?Math.sin(t*5)*.17:-impact*.18+Math.sin(t*2)*.022;
  const stretch=1+squash,wide=1/Math.sqrt(stretch),a=m.mesh.geometry.attributes.position;
  for(let i=0;i<a.count;i++){
   const k=i*3,x=m.base[k],y=m.base[k+1],z=m.base[k+2],f=y/3.05;
   const bend=Math.sin(t*(walk?7:2)-f*2)*(walk?.16:.025)*f;
   a.setXYZ(i,x*wide+bend+impact*.28*f,y*stretch,z*wide+Math.sin(f*3+t*3)*.026*f);
  }
  a.needsUpdate=true;m.mesh.geometry.computeVertexNormals();
  m.face.position.set(Math.sin(t*(walk?7:2)-1.6)*(walk?.16:.025)*.8+impact*.22,2.45*stretch,.515*wide);m.face.rotation.z=walk?-step*.035:impact*.1;
  m.body.position.y=win?Math.max(0,Math.sin(t*5))*.14:0;
  m.puddles.forEach((p,i)=>{p.scale.y=(i?.105:.11)*(1-squash*1.5);});
  return;
 }
 const robot=m.type==='robot';
 m.body.position.y=(walk?Math.abs(step)*(robot?.035:.05):Math.sin(t*2)*.012)+(win&&!robot?Math.max(0,Math.sin(t*5))*.06:0);
 m.body.rotation.z=walk?step*(robot?.035:.02):0;m.body.rotation.x=impact*-.22;
 m.head.rotation.set(robot?.13:0,Math.sin(t*.8)*(walk?.04:.10),impact*.18);
 m.arms.forEach((a,i)=>{
  const s=i?1:-1;
  a.shoulder.rotation.set(walk?step*s*(robot?.30:.58):0,0,s*(robot?.11:.08));
  a.elbow.rotation.set(robot?-.13:-.16,0,0);
  if(win){a.shoulder.rotation.z=robot?-s*.45:s*1.45;a.shoulder.rotation.x=robot?-.9:-.15;a.elbow.rotation.x=robot?-.3:0;a.elbow.rotation.z=robot?0:s*1.55;}
  if(hit){a.shoulder.rotation.x=-impact*.8;a.shoulder.rotation.z+=s*impact*.2;}
 });
 m.legs.forEach((l,i)=>{const s=i?1:-1;l.leg.rotation.x=walk?-step*s*.45:0;l.shin.rotation.x=walk?Math.max(0,step*s)*.5:0;});
 if(win&&robot)m.head.rotation.z=Math.sin(t*3)*.09;
}

export function createLoungeGuest(){
 const root=new THREE.Group(),navy=0x253446,skin=0xe8ad89,gold=0xd6ae73;
 const torso=joint(root,[0,.99,0]);
 ell(torso,navy,[0,.21,0],[.32,.44,.21]);
 block(torso,0xf8f4e8,[0,.40,.174],[.18,.28,.05]);
 plate(torso,0xb63d39,[[0,-.16],[.05,-.09],[.025,.15],[-.025,.15],[-.05,-.09]],.023,[0,.27,.215]);
 const head=joint(torso,[0,.78,.015]);
 ell(head,skin,[0,0,0],[.205,.237,.195]);
 ell(head,gold,[-.02,.166,-.01],[.218,.107,.206]).rotation.z=-.15;
 for(const x of [-.083,.083])ell(head,0x343437,[x,.015,.179],[.015,.014,.012]);
 ell(head,skin,[0,-.015,.191],[.035,.043,.034]);
 for(const side of [-1,1]){
  block(root,navy,[side*.155,.83,.18],[.23,.22,.46]);
  block(root,navy,[side*.155,.55,.36],[.20,.45,.20]);
  ell(root,0x202329,[side*.155,.33,.41],[.12,.095,.18]);
  bar(torso,navy,[side*.25,.40,.0],[side*.34,.02,.13],.09);
  bar(torso,navy,[side*.34,.02,.13],[side*.24,.12,.35],.08);
  ell(torso,skin,[side*.225,.13,.37],[.066,.059,.058]);
 }
 const papers=joint(torso,[0,.17,.39]);papers.rotation.x=-.66;
 block(papers,0xf2eddc,[0,0,0],[.45,.30,.009]);
 for(let i=0;i<4;i++)block(papers,0x93948b,[0,.085-i*.04,.006],[i===3?.19:.33,.009,.003]);
 root.userData.read=time=>{head.rotation.x=.18+.065*Math.sin(time*.0018);papers.rotation.z=.035*Math.sin(time*.0012);};
 return root;
}
