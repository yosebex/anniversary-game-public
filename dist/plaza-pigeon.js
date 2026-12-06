import * as THREE from './vendor/three.module.js';
import {surface} from './character-surfaces.js';

const tau=Math.PI*2;
const {clamp,smoothstep,lerp}=THREE.MathUtils;
const egg=new THREE.SphereGeometry(1,14,9);
const colors=new Map();
function color(value) {
  if(!colors.has(value)) colors.set(value,new THREE.Color(value));
  return colors.get(value);
}
let plumageMaterial;
// Sample the widths on a smooth silhouette. The last component moves each ring
// forward, letting the chest, throat and crown share a continuous profile.
function profile(rows,v) {
  const t=v*(rows.length-1), i=Math.min(Math.floor(t),rows.length-2), k=t-i;
  const a=rows[Math.max(0,i-1)], b=rows[i], c=rows[i+1], d=rows[Math.min(rows.length-1,i+2)];
  return b.map((n,j)=>{
    if(j===0) return lerp(n,c[j],k);
    const startSlope=(c[j]-a[j])*.5,endSlope=(d[j]-n)*.5,delta=c[j]-n;
    const value=n+k*(startSlope+k*(3*delta-2*startSlope-endSlope+k*(startSlope+endSlope-2*delta)));
    return j===3?value:Math.max(0,value);
  });
}
function featherShell(part,parent,name,rows,dye,offset=[0,0,0],columns=40,steps=32) {
  const rgb=[];
  const geometry=surface(columns,steps,(u,v)=>{
    const a=u*tau,[y,w,d,z]=profile(rows,v);
    const shade=dye(y,a,v);
    rgb.push(shade.r,shade.g,shade.b);
    return [Math.sin(a)*w,y,z+Math.cos(a)*d];
  });
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
  // Stitch the normals across the UV seam at the center of the breast.
  const normals=geometry.attributes.normal, avg=new THREE.Vector3(), other=new THREE.Vector3();
  for(let row=0;row<=steps;row++) {
    const first=row*(columns+1),last=first+columns;
    avg.fromBufferAttribute(normals,first).add(other.fromBufferAttribute(normals,last)).normalize();
    normals.setXYZ(first,avg.x,avg.y,avg.z);normals.setXYZ(last,avg.x,avg.y,avg.z);
  }
  const mesh=part(parent,geometry,0xffffff,offset,[1,1,1],false);
  if(!plumageMaterial) {plumageMaterial=mesh.material.clone();plumageMaterial.vertexColors=true;}
  mesh.material=plumageMaterial;
  mesh.name=name;
  return mesh;
}

const lowerBody=[
  [.34,.01,.02,-.075],[.42,.22,.21,-.072],[.59,.36,.30,-.071],
  [.91,.46,.39,-.063],[1.28,.514,.456,-.044],[1.56,.536,.485,-.018],
  [1.82,.503,.463,.000],[2.02,.449,.403,.012],[2.20,.374,.346,.008],
];
const skull=[
  [-.045,.361,.328,.004],[.082,.365,.341,.015],[.202,.345,.323,.018],
  [.316,.286,.264,.012],[.399,.19,.174,.004],[.445,.076,.072,0],[.456,.003,.004,0]
];
const featherTint=new THREE.Color();
function breast(y,a) {
  const front=(1+Math.cos(a))*.5, bibDepth=front**.65;
  const hem=1.91-.34*bibDepth+.016*Math.cos(a*10)+.008*Math.cos(a*6);
  const v=y-hem;
  return featherTint.copy(color('#657e94')).lerp(color('#cbd0c7'),smoothstep(front,.08,.92))
    .lerp(color('#94709a'),smoothstep(v,-.08,.05))
    .lerp(color('#4c996e'),smoothstep(v,.13,.28))
    .lerp(color('#46969b'),smoothstep(v,.36,.50))
    .lerp(color('#637f99'),smoothstep(y,2.12,2.34))
    .lerp(color('#738797'),(1-smoothstep(front,.02,.53))*.86);
}
function wingTint(y,a) {
  const fore=Math.cos(a);
  // The two charcoal secondary bars sweep toward the back of the folded wing.
  const h=y-.095*fore;
  const band=Math.max(1-smoothstep(Math.abs(h+.20),.024,.060),1-smoothstep(Math.abs(h+.43),.031,.066));
  return featherTint.copy(color('#a9bac4')).lerp(color('#8095a6'),.58*(1-fore)/2)
    .lerp(color('#39475c'),band).lerp(color('#35465a'),1-smoothstep(h,-.55,-.34));
}

// A continuous ring of neck feathers joins the two moving surfaces. Blending
// their rim normals keeps the plumage continuous even when the neck retracts.
function neckSkin(part,body,breastMesh,headMesh) {
  const columns=40,rows=4,stride=columns+1;
  const geometry=surface(columns,rows,()=>[0,0,0]);
  const bottom=breastMesh.geometry.attributes,top=headMesh.geometry.attributes;
  const start=bottom.position.count-stride, rgb=[], tint=new THREE.Color(), otherTint=new THREE.Color();
  for(let j=0;j<=rows;j++) for(let i=0;i<stride;i++) {
    tint.fromBufferAttribute(bottom.color,start+i).lerp(otherTint.fromBufferAttribute(top.color,i),j/rows);
    rgb.push(tint.r,tint.g,tint.b);
  }
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
  const mesh=part(body,geometry,0xffffff,[0,0,0],[1,1,1],false);
  mesh.material=plumageMaterial;mesh.name='neck-feathers';mesh.frustumCulled=false;
  const low=breastMesh.parent, high=headMesh.parent, ln=new THREE.Matrix3(),hn=new THREE.Matrix3();
  const lo=new THREE.Vector3(),hi=new THREE.Vector3(),loNorm=new THREE.Vector3(),hiNorm=new THREE.Vector3(),v=new THREE.Vector3();
  return function updateNeck() {
    low.updateMatrix();high.updateMatrix();
    ln.getNormalMatrix(low.matrix);hn.getNormalMatrix(high.matrix);
    // The FPS renderer clones the model's geometry for each player.
    const posed=mesh.geometry,{position,normal}=posed.attributes;
    for(let i=0;i<stride;i++) {
      lo.fromBufferAttribute(bottom.position,start+i).applyMatrix4(low.matrix);
      hi.fromBufferAttribute(top.position,i).applyMatrix4(high.matrix);
      loNorm.fromBufferAttribute(bottom.normal,start+i).applyNormalMatrix(ln);
      hiNorm.fromBufferAttribute(top.normal,i).applyNormalMatrix(hn);
      for(let j=0;j<=rows;j++) {
        const t=j/rows,idx=j*stride+i;
        v.lerpVectors(lo,hi,t);position.setXYZ(idx,v.x,v.y,v.z);
        v.lerpVectors(loNorm,hiNorm,t).normalize();normal.setXYZ(idx,v.x,v.y,v.z);
      }
    }
    position.needsUpdate=true;normal.needsUpdate=true;
    posed.boundingSphere=null;posed.boundingBox=null;
  };
}

export function createPlazaPigeon({part,joint}) {
  const root=new THREE.Group(),body=joint(root,[0,0,0]),trunk=joint(body,[0,0,0]);
  const oval=(p,t,at,scale)=>part(p,egg,t,at,scale,false);
  function stem(p,t,points,radius) {
    const curve=new THREE.CatmullRomCurve3(points.map(v=>new THREE.Vector3(...v)));
    return part(p,new THREE.TubeGeometry(curve,7,radius,6,false),t,[0,0,0],[1,1,1],false);
  }
  const breastMesh=featherShell(part,trunk,'breast',lowerBody,breast);
  const tail=joint(trunk,[0,.93,-.32]);
  for(let i=-3;i<=3;i++) {
    const f=oval(tail,Math.abs(i)%2?0x3b4c5d:0x47586a,[i*.072,-.31+Math.abs(i)*.025,-.098+Math.abs(i)*.012],[.088,.455,.045]);
    f.rotation.set(.24,0,i*.066);
  }
  const arms=[],legs=[];
  for(const s of [-1,1]) {
    const shoulder=joint(body,[s*.41,2.14,0]), elbow=joint(shoulder,[s*.055,-.46,-.035]),hand=joint(elbow,[0,-.58,-.12]);
    shoulder.name='folded-wing';elbow.name='secondary-feathers';hand.name='primary-tip';
    const upper=[[-.61,.076,.192,-.053],[-.46,.124,.284,-.028],[-.28,.145,.296,.00],[-.08,.136,.252,.01],[.06,.097,.166,-.002],[.14,.035,.072,-.012],[.151,.003,.003,-.012]];
    featherShell(part,shoulder,'wing-coverts',upper,(y,a)=>wingTint(y,a),[s*.025,-.018,-.018],32,31);
    const lower=[[-.61,.008,.029,-.155],[-.52,.057,.116,-.129],[-.39,.091,.175,-.101],[-.21,.111,.225,-.076],[-.045,.12,.257,-.024],[.075,.102,.216,-.003],[.109,.046,.102,-.02],[.112,.005,.006,-.02]];
    featherShell(part,elbow,'flight-feathers',lower,(y,a)=>wingTint(y-.46,a),[s*.012,0,0],32,25);
    for(let i=0;i<4;i++) {
      const f=oval(elbow,i%2?0x415368:0x52687b,[s*(.054-.014*i),-.381-i*.036,-.007-i*.071],[.039,.254,.063]);
      f.rotation.x=.28;
    }
    arms.push({shoulder,group:shoulder,elbow,hand});
    const leg=joint(body,[s*.198,.59,-.018]),shin=joint(leg,[0,-.255,.026]),foot=joint(shin,[0,-.269,.016]);
    oval(leg,0xb2bab8,[0,-.035,0],[.12,.22,.127]);
    stem(shin,0xc57d84,[[0,.13,-.008],[0,-.04,0],[s*.013,-.23,.003],[0,-.27,.013]],.036);
    for(let k=0;k<3;k++) oval(shin,0xb47179,[s*.008,-.085-k*.049,.004],[.037,.012,.039]);
    oval(foot,0xca8790,[0,-.010,.012],[.055,.043,.075]);
    for(const [x,z] of [[-.155,.16],[.024,.245],[.164,.125],[-.033,-.131]]) {
      const tip=[s*x,-.039,z];
      stem(foot,0xcd858d,[[0,-.013,.012],[s*x*.44,-.014,z*.48],tip],.023);
      stem(foot,0x726979,[tip,[s*x*1.10,-.033,z*1.10],[s*x*1.15,-.043,z*1.17]],.009);
    }
    legs.push({leg,shin,foot});
  }
  const head=joint(body,[0,2.54,0]);
  const headMesh=featherShell(part,head,'head-plumage',skull,(y,a)=>featherTint.copy(color('#637f99')).lerp(color('#aabbae'),smoothstep(y,.17,.45)*(.51+.22*Math.cos(a))));
  const updateNeck=neckSkin(part,body,breastMesh,headMesh);
  const eyes=[];
  for(const s of [-1,1]) {
    const socket=joint(head,[s*.252,.012,.244]);
    socket.rotation.y=s*.79;socket.rotation.z=s*.095;socket.name='eye';
    oval(socket,0x495564,[0,0,0],[.094,.098,.029]);
    oval(socket,0xb56642,[0,0,.016],[.083,.086,.022]);
    oval(socket,0xf2a24b,[0,.002,.031],[.070,.074,.014]);
    oval(socket,0x211f2b,[-s*.009,.005,.043],[.043,.060,.010]);
    oval(socket,0xffefd4,[-.016,.032,.052],[.014,.017,.004]);
    eyes.push(socket);
  }
  // Each half of the bill has its own convex upper surface and a flat biting edge.
  const bill=joint(head,[0,-.044,.294]);bill.name='bill';
  for(const top of [true,false]) {
    const geo=surface(24,12,(u,v)=>{
      const a=tau*u, taper=(1-v)**.67, y=Math.sin(a),w=(.103+.025*Math.sin(v*Math.PI))*taper+.002;
      const h=(top?Math.max(0,y)*.088:Math.min(0,y)*.060)*taper;
      return [w*Math.cos(a),h-.086*v**1.5+(top?.003:-.006),.284*v];
    });
    part(bill,geo,top?0xd2c3aa:0x9b8a7b,[0,0,0],[1,1,1],false);
  }
  for(const s of [-1,1]) {
    const cere=oval(bill,0xe4dbca,[s*.044,.060,.071],[.053,.025,.076]);cere.rotation.x=.27;
    oval(bill,0x817d7b,[s*.078,.068,.099],[.012,.008,.023]);
  }
  function setGather(amount) {
    const k=clamp(amount,0,1);
    trunk.scale.y=1-.404*k;trunk.position.y=.12*k;
    head.position.y=2.54-.90*k;head.scale.y=1-.15*k;
    for(const {shoulder} of arms) shoulder.position.y=2.14-.76*k;
  }
  updateNeck();
  return {type:'plaza-pigeon',rosterId:'plaza-pigeon',root,body,trunk,head,bill,eyes,arms,legs,tail,setGather,updateNeck};
}

export function animatePlazaPigeon(rig,motion,time) {
  const walk=motion==='walk',phase=time*7,step=walk?Math.sin(phase):0;
  const recoil=motion==='hit'?Math.max(0,Math.sin(time*4))**3:0;
  const salute=motion==='victory'?(1-Math.cos(time*3))*.5:0;
  const glance=Math.sin(time*1.05);
  rig.setGather(.10*recoil+.046*salute);
  rig.body.position.y=walk?.018*Math.abs(step):.002*Math.sin(time*2);
  rig.body.rotation.z=.027*step;
  // Head holds still briefly during each stride, then rapidly catches up.
  rig.head.position.z=walk?.067*Math.tanh(2*Math.sin(phase*2)):.012*Math.sin(time*2);
  rig.head.rotation.set(.11*recoil-.10*salute+.029*step,.18*glance+.31*salute,.055*glance);
  rig.tail.rotation.x=.065*step-.11*salute;
  for(let i=0;i<2;i++) {
    const side=i?1:-1,arm=rig.arms[i],leg=rig.legs[i],lift=Math.max(0,side*step);
    arm.shoulder.rotation.set(.048*side*step,0,side*(.026+.23*salute+.12*recoil));
    arm.elbow.rotation.set(.067*salute,0,0);arm.hand.rotation.set(0,0,0);
    leg.leg.rotation.x=-.44*side*step;leg.shin.rotation.x=.40*lift;leg.foot.rotation.x=-.15*lift;
  }
  rig.updateNeck();
}
