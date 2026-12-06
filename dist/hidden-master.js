import * as THREE from './vendor/three.module.js';
import {surface,shell,pigment,radialProfile,faceBand} from './character-surfaces.js';

const c={
  skin:0xf3c39d, ink:0x382a30, crease:0xb78470, softCrease:0xcb9d83, eye:0xfff2d8,
  silver:0xc6c2c9, silverLight:0xd6d3d7, silverDeep:0xa8a2ae, nape:0x898491,
  plum:0x884568, binding:0x5e344f, thread:0x74405b, button:0x60334d,
  sage:0xabb68a, sageShade:0x7e906c, petals:0xe8dfb0, pollen:0xb7a370,
  slacks:0x494052, cuff:0x3d3845, shoe:0x584853, sole:0x383638
};
const origin=[0,0,0], unit=[1,1,1], tau=Math.PI*2;
const ball=new THREE.SphereGeometry(1,16,12);
const skull=[
  [-.344,.062,.09,.075],[-.314,.161,.16,.063],[-.265,.246,.217,.050],
  [-.189,.302,.263,.030],[-.107,.347,.283,.019],[-.025,.356,.297,.012],
  [.077,.347,.31,-.001],[.18,.339,.303,-.014],[.267,.308,.276,-.023],
  [.330,.243,.234,-.035],[.386,.125,.145,-.046],[.399,.012,.018,-.047]
];
function faceZ(x,y) {
  const [w,d,z]=radialProfile(skull,y);
  return z+d*Math.sqrt(Math.max(.012,1-(x/w)**2));
}

// Small repeated details on one joint share a mesh, including the flowers
// on each printed sleeve, the quilting thread, and the grooves in the hair.
function mergePatches(patches) {
  const xyz=[],indices=[];
  for(const g of patches) {
    const offset=xyz.length/3;
    xyz.push(...g.attributes.position.array);
    for(const i of g.index.array) indices.push(i+offset);
    g.dispose();
  }
  const combined=new THREE.BufferGeometry();
  combined.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
  combined.setIndex(indices);combined.computeVertexNormals();
  return combined;
}
function drawFace(head,part,oval) {
  const mark=(value,rows,offset)=>faceBand(head,value,rows,offset,faceZ);
  for(const side of [-1,1]) {
    // Asymmetric lids and pupils pitched toward the same side in both eyes.
    const lift=side===1?.014:-.012;
    const eye=(colour,rows,depth)=>mark(colour,rows.map(([x,t,b])=>[side*x,t+lift,b+lift]),depth);
    eye(c.eye,[[.050,-.023,-.024],[.082,-.004,-.037],[.146,.001,-.045],[.221,.010,-.037],[.274,.007,-.019],[.283,-.004,-.007]],.006);
    const irisX=side===1?.209:.100;
    eye(c.ink,[[irisX-.033,.003,-.003],[irisX-.025,.005,-.024],[irisX-.009,.006,-.034],[irisX+.018,.006,-.032],[irisX+.031,.006,-.014],[irisX+.034,.006,.005]],.011);
    eye(c.eye,[[irisX+.003,-.005,-.006],[irisX+.007,-.002,-.010],[irisX+.011,-.005,-.006]],.014);
    eye(c.ink,[[.044,-.022,-.032],[.08,.001,-.010],[.145,.013,-.001],[.206,.018,.006],[.26,.016,.002],[.292,.010,.001]],.016);
    eye(c.crease,[[.053,-.032,-.034],[.096,-.052,-.059],[.164,-.062,-.068],[.230,-.050,-.057],[.265,-.031,-.035]],.005);
    eye(c.softCrease,[[.096,-.070,-.073],[.149,-.083,-.09],[.209,-.080,-.083]],.005);
    eye(c.crease,[[.057,.050,.047],[.082,.083,.074],[.114,.098,.091],[.178,.095,.092],[.253,.064,.063]],.006);
    eye(c.ink,[[.070,.146,.137],[.112,.164,.148],[.157,.168,.157],[.215,.158,.154],[.26,.142,.14]],.008);
    eye(c.crease,[[.28,.002,.000],[.313,.024,.019],[.324,.027,.026]],.004);
    eye(c.crease,[[.276,-.016,-.018],[.306,-.016,-.020],[.327,-.025,-.026]],.004);
    eye(c.crease,[[.093,-.12,-.124],[.129,-.148,-.156],[.15,-.174,-.183],[.165,-.211,-.216]],.005);
  }
  mark(c.softCrease,[[-.196,.203,.201],[-.101,.218,.213],[-.026,.214,.210],[.047,.217,.215]],.006);
  mark(c.softCrease,[[-.061,.241,.239],[.019,.249,.245],[.098,.25,.247],[.15,.244,.243]],.005);
  const nose=surface(12,5,(u,v)=>{
    const rows=[[-.139,.036,.014],[-.124,.078,.050],[-.098,.073,.087],[-.067,.046,.083],[-.012,.033,.048],[.047,.023,.005]];
    const [y,w,depth]=rows[Math.round(v*5)],x=(u*2-1)*w;
    return [x,y,faceZ(x,y)+depth*(.08+.92*Math.sin(Math.PI*u))];
  });
  part(head,nose,c.skin,origin,unit,false);
  for(const s of [-1,1]) oval(head,c.crease,[s*.047,-.121,faceZ(.047,-.121)+.035],[.016,.006,.009]);
  mark(c.ink,[[-.164,-.210,-.213],[-.146,-.196,-.205],[-.111,-.201,-.209],[-.043,-.205,-.212],[.018,-.2,-.207],[.098,-.201,-.209],[.140,-.198,-.206],[.153,-.189,-.196]],.011);
  mark(c.crease,[[-.051,-.232,-.235],[-.016,-.234,-.242],[.039,-.233,-.238],[.06,-.230,-.232]],.007);
  mark(c.crease,[[.149,-.182,-.184],[.162,-.193,-.207],[.170,-.218,-.229],[.168,-.245,-.247]],.005);
  mark(c.softCrease,[[-.267,-.176,-.178],[-.247,-.206,-.215],[-.234,-.248,-.250]],.006);
  for(const s of [-1,1]) {
    oval(head,c.skin,[s*.337,-.07,-.006],[.079,.108,.064]);
    oval(head,c.crease,[s*.385,-.063,.029],[.026,.054,.032]);
    oval(head,c.skin,[s*.386,-.083,.049],[.022,.028,.025]);
  }
}

// The front hairline rolls away from the forehead. Each band follows the
// same curved path as the underlying silver volume, including at the nape.
function bouffant(head,part) {
  function comb(a,v,offset=0) {
    const front=Math.cos(a);
    const edge=2.43-1.10*THREE.MathUtils.smoothstep(front,.04,.94)+.045*Math.sin(2*a);
    const t=edge*(1-v), spread=THREE.MathUtils.smoothstep(v,0,.22);
    const angle=a+.45*Math.sin(Math.PI*v*.94)-.16*v;
    const ridge=1+.012*Math.cos(11*a+.3)*Math.sin(Math.PI*v)**.75;
    const w=(.336+.199*spread)*ridge+offset, d=(.296+.145*spread)*ridge+offset;
    const y=(.53+offset)*Math.cos(t),z=d*Math.sin(t)*Math.cos(angle);
    // All locks turn back from the forehead and settle toward the nape.
    // Move the meeting point behind the crown, so there is no top knot.
    const bend=.94*THREE.MathUtils.smoothstep(v,0,.95);
    return [.037*v+w*Math.sin(t)*Math.sin(angle),.085+y*Math.cos(bend)+z*Math.sin(bend),
      -.061+.026*(1-v)-y*Math.sin(bend)+z*Math.cos(bend)];
  }
  part(head,surface(88,28,(u,v)=>comb(tau*u,v)),c.silver,origin,unit,false);
  const lows=[],highs=[];
  for(let i=0;i<22;i++) {
    const start=tau*(i+.12*Math.sin(i*2.1))/22, stop=.91-.11*Math.cos(i*1.93);
    for(const [patches,shift,width,limit] of [[lows,0,.025,stop],[highs,.055,.036,stop-.16]]) {
      patches.push(surface(2,25,(u,t)=>{
        const v=.017+t*limit;
        const tapered=width*Math.sin(Math.PI*t)**.62;
        return comb(start+shift+.021*Math.sin(Math.PI*t)*Math.sin(i)+(u-.5)*tapered,v,.0036);
      }));
    }
  }
  part(head,mergePatches(lows),c.silverDeep,origin,unit,false);
  part(head,mergePatches(highs),c.silverLight,origin,unit,false);
  // Fold the hair under at the neck and temples. The dark band tapers into
  // the front hairline, so it reads as the underside of the swept hair.
  part(head,surface(64,4,(u,v)=>{
    const a=u*tau, p=comb(a,0);
    const under=(1-Math.cos(a))*.5;
    return [p[0]*(.86+.14*v),p[1]-(1-v)*(.012+.042*under),p[2]*(.85+.15*v)];
  }),c.nape,origin,unit,false);
}

const vestRings=[
  [.865,.258,.200,-.004],[.908,.296,.229,.006],[.998,.316,.239,.014],
  [1.164,.342,.249,.016],[1.297,.350,.245,.015],[1.459,.330,.225,0],
  [1.569,.337,.195,-.008],[1.634,.286,.171,-.011],[1.703,.132,.114,0]
];
function vestTop(a) {
  const front=Math.cos(a);
  const collar=.285*Math.max(0,1-Math.abs(Math.sin(a))/.50)*Math.max(0,front);
  const armhole=.16*Math.exp(-((Math.abs(front)/.39)**2));
  return 1.685-collar-armhole;
}
function quilt(body,part,oval) {
  // Map the same diamond grid onto the shell and the actual thread strips.
  const pitch=tau/10, rise=2.5, bottom=.89;
  function point(a,v,extra=0) {
    const y=THREE.MathUtils.lerp(bottom,vestTop(a),v),[w,d,z]=radialProfile(vestRings,y);
    const relief=.010*Math.abs(Math.sin(Math.PI*(a/pitch-rise*v))*Math.sin(Math.PI*(a/pitch+rise*v)));
    return [(w+relief+extra)*Math.sin(a),y,z+(d+relief+extra)*Math.cos(a)];
  }
  part(body,surface(82,23,(u,v)=>point(u*tau,v)),c.plum,origin,unit,false);
  const seams=[];
  for(let i=0;i<10;i++) for(const s of [-1,1]) {
    seams.push(surface(1,27,(u,v)=>point((i+s*rise*v)*pitch+(u-.5)*.023,v,.0038)));
  }
  part(body,mergePatches(seams),c.thread,origin,unit,false);
  const trims=[
    surface(64,2,(u,v)=>point(u*tau,1-.041+.041*v,.004)),
    surface(64,2,(u,v)=>point(u*tau,.045*v,.004)),
    surface(4,24,(u,v)=>point((u-.5)*.152,v,.004))
  ];
  part(body,mergePatches(trims),c.binding,origin,unit,false);
  for(const v of [.19,.48,.79]) {
    const [x,y,z]=point(0,v,.013);
    oval(body,c.button,[x,y,z],[.028,.029,.011]);
    oval(body,c.thread,[x+.005,y+.004,z+.010],[.013,.013,.003]);
  }
}

// The floral print is made of small flat patches, so it survives both
// 3D lighting and the vertex-colour bake used for racing drivers.
function flowers(parent,profile,locations) {
  function fabric(a,y,r) {
    const [w,d,z]=radialProfile(profile,y);
    return [(w+r)*Math.sin(a),y,z+(d+r)*Math.cos(a)];
  }
  const petals=[],centres=[];
  for(const [a,y,size] of locations) {
    const [w,d]=radialProfile(profile,y);
    const arcScale=Math.hypot(w*Math.cos(a),d*Math.sin(a));
    function print(u,v,centre) {
      const theta=tau*u;
      const radius=centre?size*.21:size*(.39+.61*(.5+.5*Math.cos(5*theta+.7*a)));
      const dx=Math.cos(theta)*radius*v,dy=Math.sin(theta)*radius*v;
      return fabric(a+dx/arcScale,y+dy,centre?.0035:.0028);
    }
    petals.push(surface(30,2,(u,v)=>print(u,v,false),true));
    centres.push(surface(10,1,(u,v)=>print(u,v,true),true));
  }
  pigment(parent,mergePatches(petals),c.petals);
  pigment(parent,mergePatches(centres),c.pollen);
}

export function createHiddenMaster({part,joint}) {
  const root=new THREE.Group(),body=joint(root,origin),arms=[],legs=[];
  const oval=(p,colour,at,size)=>part(p,ball,colour,at,size,false);
  const cloth=(p,colour,profile)=>shell(part,p,colour,profile);
  const blouse=vestRings.map(([y,w,d,z])=>[y,w*.957,d*.955,z]);
  cloth(body,c.sage,blouse);
  flowers(body,blouse,[[-.22,1.588,.028],[.167,1.529,.032],[.39,1.620,.026],[-.52,1.625,.026],[2.8,1.657,.017]]);
  cloth(body,c.skin,[[1.63,.105,.095,.008],[1.768,.127,.107,.013]]);
  cloth(body,c.sageShade,[[1.655,.164,.131,.005],[1.677,.156,.124,.006],[1.704,.129,.111,.005]]);
  quilt(body,part,oval);
  cloth(body,c.slacks,[[.823,.199,.149,-.009],[.911,.274,.182,-.008],[1.087,.267,.180,-.004]]);

  for(const s of [-1,1]) {
    const leg=joint(body,[s*.145,1.03,0]);
    cloth(leg,c.slacks,[[-.445,.117,.123,.013],[-.375,.129,.146,.011],[-.199,.153,.170,.002],[-.034,.154,.175,0],[.045,.129,.149,0]]);
    const shin=joint(leg,[0,-.42,0]);
    cloth(shin,c.slacks,[[-.457,.101,.11,.012],[-.423,.111,.12,.012],[-.388,.128,.134,0],[-.298,.126,.14,-.005],[-.109,.129,.144,.004],[.028,.117,.121,.008]]);
    cloth(shin,c.cuff,[[-.467,.099,.106,.012],[-.437,.109,.119,.012]]);
    const foot=joint(shin,[0,-.48,0]);
    oval(foot,c.sole,[0,-.096,.068],[.122,.034,.195]);
    oval(foot,c.shoe,[0,-.045,.069],[.120,.068,.187]);
    oval(foot,c.cuff,[0,.008,.008],[.100,.071,.105]);
    legs.push({leg,shin,foot});

    const shoulder=joint(body,[s*.35,1.61,0]);
    const upper=[[-.317,.092,.102,.005],[-.23,.104,.117,0],[-.115,.122,.14,-.004],[-.020,.139,.145,-.003],[.049,.106,.105,-.005],[.070,.036,.041,0],[.072,.002,.002,0]];
    cloth(shoulder,c.sage,upper);
    flowers(shoulder,upper,[[s*.14,-.092,.033],[s*1.26,-.038,.035],[s*1.83,-.147,.027],[s*.64,-.222,.031],[s*2.84,-.202,.034],[s*3.7,-.052,.027],[s*4.33,-.19,.026],[s*5.32,-.117,.028]]);
    const elbow=joint(shoulder,[0,-.31,0]);
    oval(elbow,c.sage,origin,[.095,.084,.105]);
    const fore=[[-.217,.079,.087,0],[-.198,.092,.099,.009],[-.148,.104,.114,.009],[-.055,.105,.115,.006],[.014,.090,.102,.005]];
    cloth(elbow,c.sage,fore);
    flowers(elbow,fore,[[s*.07,-.123,.032],[s*1.58,-.068,.034],[s*2.77,-.12,.030],[s*4.24,-.079,.027],[s*5.2,-.14,.025]]);
    cloth(elbow,c.sageShade,[[-.222,.079,.088,.005],[-.199,.094,.102,.006]]);
    const hand=joint(elbow,[0,-.285,.018]);
    oval(hand,c.skin,[0,.005,0],[.062,.086,.053]);
    oval(hand,c.skin,[-s*.046,.004,.044],[.024,.043,.024]);
    for(let f=0;f<3;f++) {
      oval(hand,c.skin,[(f-1)*.028,-.043,.025],[.019,.040-.005*Math.abs(f-1),.029]);
    }
    arms.push({shoulder,elbow,hand});
  }
  const head=joint(body,[0,2.05,.046]);
  cloth(head,c.skin,skull);
  drawFace(head,part,oval);
  bouffant(head,part);
  head.traverse(node=>{if(node.isMesh)node.receiveShadow=false;});
  for(const {leg} of legs) leg.traverse(node=>{if(node.isMesh)node.receiveShadow=false;});
  return {type:'hidden-master',rosterId:'hidden-master',root,body,head,arms,legs};
}

// Keep the light hand on the collar while the other arm and the knees move.
// Targets are body-local, so the fingers stay with the garment as she sways.
const restAxis=new THREE.Vector3(),direction=new THREE.Vector3(),hinge=new THREE.Vector3();
const upperAim=new THREE.Quaternion(),lowerAim=new THREE.Quaternion();
export function reachMasterHand(arm,wrist,bend,amount=1) {
  direction.copy(wrist).sub(arm.shoulder.position);
  const reach=Math.max(.001,direction.length()), upper=arm.elbow.position.length(),lower=arm.hand.position.length();
  direction.normalize();
  hinge.copy(bend).addScaledVector(direction,-bend.dot(direction)).normalize();
  const along=Math.min(upper,(upper*upper-lower*lower+reach*reach)/(2*reach));
  hinge.multiplyScalar(Math.sqrt(Math.max(0,upper*upper-along*along))).addScaledVector(direction,along);
  upperAim.setFromUnitVectors(restAxis.copy(arm.elbow.position).normalize(),hinge.normalize());
  direction.copy(wrist).sub(arm.shoulder.position).addScaledVector(hinge,-upper).normalize();
  lowerAim.setFromUnitVectors(restAxis.copy(arm.hand.position).normalize(),direction);
  arm.shoulder.quaternion.slerp(upperAim,amount);
  lowerAim.premultiply(upperAim.invert());
  arm.elbow.quaternion.slerp(lowerAim,amount);
}
const collar=new THREE.Vector3(-.088,1.482,.234),looseElbow=new THREE.Vector3(-.20,-.86,.34);
const openHand=new THREE.Vector3(.225,1.649,.515),lowElbow=new THREE.Vector3(.42,-.75,.10);
export function animateHiddenMaster(rig,motion,time) {
  const walk=motion==='walk',step=Math.sin(time*5.3),breath=Math.sin(time*1.55);
  const impact=motion==='hit'?Math.max(0,Math.sin(time*3))**4:0;
  const t=time%3.6;
  const stop=motion==='victory'?THREE.MathUtils.smoothstep(t,.28,.68)*(1-THREE.MathUtils.smoothstep(t,2.21,2.83)):0;
  rig.body.position.y=walk?.013*Math.abs(step):.003*breath;
  rig.body.rotation.set(.032-impact*.095,0,walk?.014*step:-.009);
  rig.head.rotation.set(.019+impact*.05,-.22+.047*Math.sin(time*.63)-.14*stop,.035+.024*stop);
  for(let i=0;i<2;i++) {
    const s=i?1:-1,arm=rig.arms[i],leg=rig.legs[i];
    arm.shoulder.rotation.set(walk?s*step*.24:-.043-impact*.27,0,s*.082);
    arm.elbow.rotation.set(-.14-impact*.19,0,0);
    arm.hand.rotation.set(0,0,0);
    leg.leg.rotation.set(walk?-s*step*.275:0,0,0);
    leg.shin.rotation.set(walk?Math.max(0,s*step)*.26:0,0,0);
    leg.foot.rotation.set(0,0,0);
  }
  reachMasterHand(rig.arms[0],collar,looseElbow,1-.32*impact);
  if(stop>0) {
    reachMasterHand(rig.arms[1],openHand,lowElbow,stop);
    // Counter the forearm's tilt so the little stop gesture presents her palm.
    rig.arms[1].hand.rotation.x=-.94*stop;
  }
}
