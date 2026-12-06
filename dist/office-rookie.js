import * as THREE from './vendor/three.module.js';
import {surface,shell,pigment,radialProfile,faceBand} from './character-surfaces.js';
import {reachMasterHand as reachHand} from './hidden-master.js';

const palette={
  skin:0xffb79e, blush:0xf19887, ink:0x271d22, white:0xfff9ed, iris:0x64352f,
  hair:0x36201a, hairLight:0x493027, hairDark:0x261816, tie:0xa9a9c1,
  shirt:0x97c6fa, fold:0x679ed6, cuff:0xb4dafe, strap:0x253b79, buckle:0xbac4d1,
  slacks:0x222944, welt:0x37405e, shoes:0x322d38, sole:0x262635,
  cover:0xffe9a4, divider:0xebce83, pages:0xfff8d6, tab:0xff805f
};
const zero=[0,0,0],one=[1,1,1],ball=new THREE.SphereGeometry(1,16,10),block=new THREE.BoxGeometry(1,1,1);
const tau=Math.PI*2,vec=(x,y,z)=>new THREE.Vector3(x,y,z);
const skull=[
  [-.347,.044,.062,.094],[-.321,.142,.124,.077],[-.264,.232,.201,.045],
  [-.176,.307,.257,.018],[-.076,.349,.292,.001],[.04,.36,.313,-.007],
  [.14,.354,.315,-.015],[.24,.329,.286,-.024],[.322,.27,.234,-.025],
  [.387,.157,.152,-.023],[.407,.008,.012,-.02]
];
function faceZ(x,y) {
  const [w,d,z]=radialProfile(skull,y);
  return z+d*Math.sqrt(Math.max(.018,1-(x/w)**2));
}
function drawExpression(head) {
  const {ink,white,iris,blush}=palette;
  const draw=(tone,rows,depth)=>faceBand(head,tone,rows,depth,faceZ);
  for(const s of [-1,1]) {
    const eye=(tone,rows,depth)=>draw(tone,rows.map(([x,y1,y2])=>[s*x,y1,y2]),depth);
    eye(white,[[.044,-.012,-.016],[.083,.013,-.043],[.166,.034,-.054],[.244,.038,-.044],[.289,.04,.016],[.296,.04,.037]],.007);
    const x=s===1?.212:.130;
    eye(iris,[[x-.059,.019,.017],[x-.051,.027,-.026],[x-.029,.030,-.047],[x+.016,.031,-.047],[x+.046,.032,-.027],[x+.052,.033,.019]],.012);
    eye(ink,[[x-.022,.030,.013],[x-.020,.032,-.026],[x-.004,.030,-.038],[x+.016,.030,-.024],[x+.020,.030,.01]],.015);
    eye(white,[[x-.014,.016,.005],[x-.006,.021,-.005],[x+.003,.015,.002],[x+.005,.012,.009]],.018);
    eye(ink,[[.038,-.006,-.021],[.092,.025,.010],[.175,.051,.030],[.247,.062,.038],[.297,.073,.038],[.319,.077,.072]],.020);
    eye(ink,[[.068,.12,.111],[.121,.143,.126],[.189,.149,.132],[.247,.142,.136]],.008);
    eye(blush,[[.191,-.085,-.087],[.221,-.081,-.098],[.260,-.078,-.096],[.286,-.077,-.084]],.006);
  }
  draw(ink,[[.000,-.124,-.128],[.015,-.112,-.128],[.020,-.111,-.116]],.012);
  draw(ink,[[-.103,-.197,-.201],[-.076,-.212,-.220],[-.028,-.223,-.232],[.016,-.224,-.232],[.069,-.212,-.220],[.101,-.188,-.194]],.012);
}

// Broad, tapered sections give the fringe and ponytail their drawn silhouette.
function hairLock(part,parent,points,radii,tone,front=[0,0,1]) {
  const curve=new THREE.CatmullRomCurve3(points.map(p=>vec(...p)));
  const facing=vec(...front);
  const mesh=surface(14,(points.length-1)*4,(u,v)=>{
    const p=curve.getPoint(v),tangent=curve.getTangent(v),across=vec(0,0,0).crossVectors(facing,tangent).normalize();
    const outward=vec(0,0,0).crossVectors(tangent,across).normalize();
    const t=v*(radii.length-1),i=Math.min(Math.floor(t),radii.length-2),fraction=t-i;
    const [width,depth]=radii[i].map((r,j)=>THREE.MathUtils.lerp(r,radii[i+1][j],fraction));
    return p.addScaledVector(across,width*Math.cos(tau*u)).addScaledVector(outward,depth*Math.sin(tau*u)).toArray();
  });
  return part(parent,mesh,tone,zero,one,false);
}
function addHair(part,joint,oval,head) {
  const c=palette;
  const cap=surface(52,20,(u,v)=>{
    const a=tau*u,open=THREE.MathUtils.smoothstep(Math.cos(a),-.16,.88);
    const lat=THREE.MathUtils.lerp(2.56-1.24*open+.035*Math.sin(3*a),.001,v);
    return [.397*Math.sin(lat)*Math.sin(a),.024+.455*Math.cos(lat),-.036+.36*Math.sin(lat)*Math.cos(a)];
  });
  part(head,cap,c.hair,zero,one,false);
  // The central fringe grazes the inner brows, leaving both pupils visible.
  hairLock(part,head,[[.092,.431,.066],[.077,.367,.202],[.039,.249,.289],[-.035,.121,.316],[-.103,.053,.309]],[[.046,.021],[.108,.034],[.114,.033],[.066,.025],[.002,.002]],c.hairLight);
  hairLock(part,head,[[.18,.383,.091],[.18,.306,.223],[.155,.206,.284],[.101,.103,.307],[.034,.044,.315]],[[.046,.02],[.105,.038],[.097,.038],[.064,.026],[.002,.002]],c.hair);
  hairLock(part,head,[[-.035,.402,.121],[-.142,.319,.222],[-.206,.202,.271],[-.235,.116,.242],[-.291,.034,.199]],[[.047,.02],[.099,.037],[.082,.030],[.044,.021],[.001,.002]],c.hair);
  for(const s of [-1,1]) {
    hairLock(part,head,[[s*.215,.341,.132],[s*.307,.198,.164],[s*.341,.009,.171],[s*.325,-.188,.164],[s*.333,-.341,.10],[s*.36,-.385,.048]],[[.046,.026],[.085,.044],[.075,.042],[.055,.034],[.027,.020],[.002,.001]],c.hair,[s*.65,.02,.82]);
    oval(head,c.skin,[s*.341,-.058,-.005],[.063,.084,.046]);
    oval(head,0xe69781,[s*.384,-.053,.014],[.023,.042,.027]);
  }
  const pony=joint(head,[-.17,-.135,-.285]);
  oval(pony,c.tie,[0,0,0],[.096,.080,.082]);
  hairLock(part,pony,[[0,.009,-.019],[-.062,-.069,-.07],[-.105,-.198,-.114],[-.107,-.345,-.120],[-.131,-.479,-.108],[-.20,-.567,-.081]],
    [[.067,.064],[.126,.107],[.132,.119],[.111,.095],[.075,.062],[.002,.002]],c.hair);
  hairLock(part,pony,[[-.023,-.025,-.046],[-.141,-.157,-.118],[-.161,-.299,-.132],[-.196,-.407,-.113],[-.241,-.444,-.076]],
    [[.049,.047],[.078,.057],[.074,.052],[.035,.029],[.001,.001]],c.hairLight);
  return pony;
}
const shirt=[
  [1.225,.215,.145,.002],[1.266,.261,.175,.014],[1.319,.283,.183,.013],
  [1.407,.246,.174,.005],[1.564,.267,.184,.007],[1.73,.312,.214,.018],
  [1.873,.338,.204,.013],[1.965,.347,.175,-.003],[2.023,.268,.144,-.005],[2.092,.116,.102,0]
];
function shirtZ(x,y) {
  const [w,d,z]=radialProfile(shirt,y);
  return z+d*Math.sqrt(Math.max(.016,1-(x/w)**2));
}
function card(w,h,r) {
  const shape=new THREE.Shape(),x=-w*.5,y=-h*.5;
  shape.moveTo(x+r,y);shape.lineTo(-x-r,y);shape.quadraticCurveTo(-x,y,-x,y+r);
  shape.lineTo(-x,-y-r);shape.quadraticCurveTo(-x,-y,-x-r,-y);shape.lineTo(x+r,-y);
  shape.quadraticCurveTo(x,-y,x,-y-r);shape.lineTo(x,y+r);shape.quadraticCurveTo(x,y,x+r,y);
  return new THREE.ExtrudeGeometry(shape,{depth:.008,bevelEnabled:false,curveSegments:3});
}
function paperwork(part,joint,parent) {
  const c=palette,folders=joint(parent,zero),cover=card(.564,.744,.021),paper=card(.537,.728,.009);
  for(let i=0;i<3;i++) {
    const file=joint(folders,[(i-1)*.013,(2-i)*.016,(i-1)*.040]);
    file.rotation.z=(i-1)*.038;
    part(file,cover,i===2?c.cover:c.divider,[0,0,-.014],one,false);
    part(file,paper,c.pages,[0,.008,-.008],[1,1,3.3],false);
    part(file,cover,c.cover,[0,-.011,.02],one,false);
  }
  const label=part(folders,card(.141,.079,.005),c.tab,[.165,.22,.074],one,false);
  label.rotation.z=.024;
  const loose=joint(folders,[.016,.254,-.049]);
  const sheet=surface(10,10,(u,v)=>{
    const x=(u-.5)*.49+.046*v*v*u,y=(v-.5)*.51+(.110*u*u-.015)*v;
    return [x,y,-.022+.092*u*u*v*v+.025*v*v];
  });
  pigment(loose,sheet,0xfffcf1);
  return {folders,loose};
}
export function createOfficeRookie({part,joint}) {
  const c=palette,root=new THREE.Group(),body=joint(root,zero),legs=[],arms=[];
  const oval=(p,t,at,scale)=>part(p,ball,t,at,scale,false);
  const box=(p,t,at,scale)=>part(p,block,t,at,scale,false);
  const cloth=(p,t,rings)=>shell(part,p,t,rings);
  cloth(body,c.slacks,[[1.095,.234,.146,0],[1.164,.270,.168,0],[1.265,.248,.166,0],[1.31,.19,.136,0]]);
  for(const s of [-1,1]) {
    const leg=joint(body,[s*.15,1.21,0]),shin=joint(leg,[0,-.535,.005]),foot=joint(shin,[0,-.536,.010]);
    cloth(leg,c.slacks,[[-.57,.105,.122,.007],[-.49,.116,.135,.011],[-.23,.142,.146,0],[-.045,.141,.146,0],[.066,.118,.120,0]]);
    cloth(shin,c.slacks,[[-.495,.088,.097,0],[-.458,.103,.112,0],[-.24,.110,.119,-.007],[-.073,.120,.13,-.006],[.03,.104,.117,0]]);
    oval(foot,c.sole,[0,-.117,.073],[.115,.027,.189]);
    oval(foot,c.shoes,[0,-.075,.072],[.114,.074,.185]);
    box(foot,c.welt,[0,-.027,.116],[.180,.025,.078]);
    legs.push({leg,shin,foot});
  }
  cloth(body,c.shirt,shirt);
  cloth(body,c.fold,[[1.231,.223,.153,.004],[1.255,.259,.173,.014],[1.269,.262,.176,.014]]);
  faceBand(body,c.fold,[[0,2.02,1.31],[.008,2.02,1.31]],.003,shirtZ);
  for(const y of [1.45,1.60,1.76,1.91]) oval(body,0xe6eaf2,[.003,y,shirtZ(0,y)+.008],[.013,.013,.006]);
  oval(body,c.skin,[0,2.133,-.001],[.114,.168,.113]);
  for(const s of [-1,1]) {
    const collar=surface(10,4,(u,v)=>{
      const x=s*THREE.MathUtils.lerp(.039+.066*v,.138+.062*v,u);
      const y=2.11-.051*u-v*(.16-.09*u);
      return [x,y,shirtZ(x,Math.min(y,2.087))+.032+.02*(1-v)];
    });
    pigment(body,collar,c.fold);
    const shoulder=joint(body,[s*.34,1.995,0]),elbow=joint(shoulder,[0,-.375,.009]),hand=joint(elbow,[0,-.355,.014]);
    cloth(shoulder,c.shirt,[[-.37,.102,.120,.008],[-.29,.132,.136,.004],[-.13,.14,.143,0],[-.002,.139,.142,0],[.073,.091,.097,0],[.094,.009,.012,0]]);
    cloth(elbow,c.skin,[[-.367,.047,.043,.012],[-.298,.060,.061,.01],[-.200,.082,.080,.008],[-.136,.087,.087,.008],[-.093,.080,.080,.008]]);
    cloth(elbow,c.shirt,[[-.126,.110,.115,.01],[-.073,.131,.132,.005],[.046,.116,.128,0]]);
    cloth(elbow,c.cuff,[[-.151,.110,.116,.011],[-.136,.122,.126,.010],[-.060,.134,.135,.005]]);
    oval(hand,c.skin,[0,.003,0],[.063,.086,.046]);
    oval(hand,c.skin,[-s*.049,-.01,.037],[.027,.055,.024]);
    for(let j=0;j<4;j++) oval(hand,c.skin,[(j-1.5)*.026,-.069+.006*Math.abs(j-1),.012],[.018,.041-.005*Math.abs(j-1),.024]);
    arms.push({shoulder,elbow,hand});
  }
  // Both runs of the lanyard follow the blouse and meet at the metal clip.
  for(const s of [-1,1]) {
    const strap=surface(2,26,(u,v)=>{
      const y=2.067-.798*v, x=THREE.MathUtils.lerp(s*.119,.172,v)+(u-.5)*.034;
      return [x,y,shirtZ(x,y)+.018];
    });
    pigment(body,strap,c.strap);
  }
  const badge=joint(body,[.172,1.243,.164]);
  box(badge,c.buckle,[0,.005,0],[.041,.062,.020]);
  part(badge,card(.199,.134,.010),c.strap,[0,-.083,0],one,false);
  part(badge,card(.173,.106,.005),0xf5f3ec,[0,-.082,.010],one,false);
  const head=joint(body,[0,2.54,.013]);
  cloth(head,c.skin,skull);drawExpression(head);
  const pony=addHair(part,joint,oval,head);
  head.traverse(o=>{if(o.isMesh)o.receiveShadow=false;});
  const {folders,loose}=paperwork(part,joint,body);
  const sleeve=box(folders,0x343f5c,[0,-.088,.086],[.603,.611,.022]);
  const loop=box(folders,c.welt,[0,-.134,-.080],[.579,.091,.036]);
  const rig={type:'office-rookie',rosterId:'office-rookie',root,body,head,arms,legs,pony,badge,folders,loose,carry:'workshop'};
  rig.setCarry=mode=>{
    rig.carry=mode;
    const handHeld=mode==='workshop';
    sleeve.visible=loop.visible=!handHeld;
    folders.scale.setScalar(handHeld?.96:mode==='fps'?.62:.65);
    if(handHeld) {folders.position.set(.113,1.696,.251);folders.rotation.set(-.085,-.15,-.087);}
    else if(mode==='fps') {folders.position.set(-.104,1.388,-.191);folders.rotation.set(.06,Math.PI-.13,-.12);}
    else {folders.position.set(-.662,1.58,.18);folders.rotation.set(-.22,-1.19,.07);}
    loose.position.set(.016,.254,-.049);loose.rotation.set(0,0,-.035);
  };
  rig.setCarry('workshop');
  return rig;
}

const bendLeft=vec(-.78,-.78,.85),bendRight=vec(.96,-.47,.85);
const leftWrist=vec(0,0,0),rightWrist=vec(0,0,0);
const handAngle=new THREE.Euler(),grasp=new THREE.Quaternion();
function restPalm(arm,roll) {
  // The palms follow the face of the folder as the elbows bend around its edges.
  arm.hand.quaternion.copy(arm.shoulder.quaternion).multiply(arm.elbow.quaternion).invert()
    .multiply(grasp.setFromEuler(handAngle.set(-.18,0,roll)));
}
export function animateOfficeRookie(rig,motion,time) {
  const walk=motion==='walk',step=walk?Math.sin(time*5.8):0;
  const impact=motion==='hit'?Math.max(0,Math.sin(time*3.25))**3:0;
  const phase=time%(motion==='victory'?3.1:5.5);
  const slip=THREE.MathUtils.smoothstep(phase,1.00,1.73)*(1-THREE.MathUtils.smoothstep(phase,2.08,2.57));
  const catchBeat=THREE.MathUtils.smoothstep(phase,1.63,1.81)*(1-THREE.MathUtils.smoothstep(phase,2.12,2.44));
  const holding=rig.carry==='workshop';
  rig.body.position.y=walk?.026*Math.abs(step):.004*Math.sin(time*1.7);
  rig.body.rotation.set(.025+impact*.065,0,step*.021);
  rig.head.rotation.set(holding?.025+.095*slip:-.012,holding?.13+.21*slip:.047*Math.sin(time),holding?-.025+.044*catchBeat:0);
  rig.pony.rotation.set(.088*step+.035*Math.sin(time*2.1),.055*step,.054*step+.064*slip);
  rig.badge.rotation.set(.065+.106*Math.abs(step),0,-.17+.144*step);
  for(let i=0;i<2;i++) {
    const s=i?1:-1,{leg,shin,foot}=rig.legs[i],{shoulder,elbow,hand}=rig.arms[i];
    leg.rotation.set(-s*step*.44,0,0);shin.rotation.set(Math.max(0,s*step)*.39,0,0);foot.rotation.set(-.095*Math.max(0,s*step),0,0);
    shoulder.rotation.set(s*step*.25-.052,0,s*.06);elbow.rotation.set(-.13,0,0);hand.rotation.set(0,0,0);
  }
  if(holding) {
    rig.loose.position.set(.016+.138*slip,.254-.093*slip,-.049);
    rig.loose.rotation.set(.062*slip,.036*slip,-.035-.23*slip);
    rig.folders.rotation.z=-.087+.026*step+.071*catchBeat;
    leftWrist.set(.154+.033*catchBeat,1.712+.052*catchBeat,.416);
    rightWrist.set(.151+.024*slip,1.448+.021*catchBeat,.415);
    reachHand(rig.arms[0],leftWrist,bendLeft);
    reachHand(rig.arms[1],rightWrist,bendRight);
    restPalm(rig.arms[0],1.51+.13*catchBeat);
    restPalm(rig.arms[1],-1.16);
  }
}
