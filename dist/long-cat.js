import * as THREE from './vendor/three.module.js';

const ivory = 0xf1f2f5, chin = 0xf8f6f2, earPink = 0xe3acaa, nosePink = 0xe39896;
const ink = 0x342e2b, iris = 0xaaa982, whisker = 0xb0a99f;
const headHeight = 2.69, hipHeight = .64, shoulderHeight = 2.15;
const upperLength = shoulderHeight - hipHeight;

// Sections are [height, half-width, half-depth, forward offset]. Use the same
// smooth surface to sculpt the skull and to lay the eyes against its cheeks.
const skull = [
  [-.257,.008,.012,.043],[-.217,.134,.142,.049],[-.147,.227,.198,.035],
  [-.065,.282,.228,.014],[.039,.276,.235,.006],[.133,.263,.206,-.006],
  [.202,.221,.168,-.024],[.249,.126,.105,-.036],[.263,.003,.005,-.037]
];
const belly = [
  [-.20,.012,.014,.003],[-.138,.183,.159,.003],[-.022,.321,.227,-.008],
  [.178,.355,.253,-.021],[.47,.348,.248,-.024],[.82,.331,.224,-.017],
  [1.19,.316,.215,-.010],[1.43,.328,.224,-.007],[1.56,.30,.21,-.004],
  [1.69,.245,.183,-.006],[1.81,.205,.18,-.011],[1.94,.151,.15,-.009]
];

function sampleSection(sections,y) {
  let end=1;
  while(end<sections.length-1 && y>sections[end][0]) end++;
  const a=sections[end-1], b=sections[end], prev=sections[Math.max(0,end-2)], next=sections[Math.min(sections.length-1,end+1)];
  const dy=b[0]-a[0], t=THREE.MathUtils.clamp((y-a[0])/dy,0,1), t2=t*t, t3=t2*t;
  return [1,2,3].map(i=>
    (2*t3-3*t2+1)*a[i]+(t3-2*t2+t)*dy*(b[i]-prev[i])/(b[0]-prev[0])+
    (-2*t3+3*t2)*b[i]+(t3-t2)*dy*(next[i]-a[i])/(next[0]-a[0]));
}

function surface(columns,rows,at,reverse=false) {
  const positions=[], indices=[];
  for(let row=0;row<=rows;row++){
    for(let col=0;col<=columns;col++){
      positions.push(...at(col/columns,row/rows));
      if(col===columns||row===rows)continue;
      const a=row*(columns+1)+col, b=a+1, c=a+columns+1, d=c+1;
      indices.push(...(reverse?[a,c,b,b,c,d]:[a,b,c,b,d,c]));
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setIndex(indices);geometry.computeVertexNormals();
  return geometry;
}

function shapedFur(sections,from=sections[0][0],to=sections.at(-1)[0],origin=0) {
  return surface(32,36,(u,v)=>{
    const y=THREE.MathUtils.lerp(from,to,v);
    const [w,d,z]=sampleSection(sections,y);
    return [Math.sin(u*2*Math.PI)*w,y-origin,Math.cos(u*2*Math.PI)*d+z];
  });
}

function faceZ(x,y) {
  const [w,d,z]=sampleSection(skull,y);
  return z+d*Math.sqrt(Math.max(.015,1-(x/w)**2));
}

function forepaw(side) {
  // One continuous mitten from the crook of the foreleg to the three toe tips.
  const sections=[
    [-.184,.006,.008,.094],[-.173,.056,.035,.093],[-.152,.086,.057,.091],
    [-.115,.097,.074,.088],[-.069,.096,.083,.075],[-.02,.093,.079,.044],
    [.026,.084,.070,.013],[.061,.052,.04,-.024],[.082,.006,.01,-.038]
  ];
  return surface(40,24,(u,v)=>{
    const y=THREE.MathUtils.lerp(sections[0][0],sections.at(-1)[0],v), a=u*2*Math.PI;
    const [w,d,z]=sampleSection(sections,y), x=Math.sin(a)*w, front=Math.max(0,Math.cos(a));
    const groove=Math.exp(-((Math.abs(x)-.032)**2)/.000040)*front;
    const tips=1-THREE.MathUtils.smoothstep(y,-.17,-.075);
    const bend=.046*(1-THREE.MathUtils.smoothstep(y,-.08,.075));
    return [side*bend+x,y+.009*groove*tips,z+Math.cos(a)*d-.006*groove*tips];
  });
}

const paints=new Map();
const contour=new THREE.MeshBasicMaterial({color:0x544f4a,side:THREE.BackSide});
function inkEdge(mesh,width) {
  const shell=mesh.geometry.clone(), vertices=shell.attributes.position, normals=shell.attributes.normal;
  for(let i=0;i<vertices.count;i++){
    vertices.setXYZ(i,vertices.getX(i)+width*normals.getX(i),vertices.getY(i)+width*normals.getY(i),vertices.getZ(i)+width*normals.getZ(i));
  }
  const edge=new THREE.Mesh(shell,contour);
  edge.userData.isOutline=true;mesh.add(edge);
}
function mark(parent,color,geometry) {
  if(!paints.has(color))paints.set(color,new THREE.MeshBasicMaterial({color}));
  const mesh=new THREE.Mesh(geometry,paints.get(color));
  parent.add(mesh);
  return mesh;
}

// Rounded fur, limbs and tail. A changing radius follows the bend in each piece.
function sweep(points,radii,segments=20,sides=12) {
  const curve=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)));
  const frames=curve.computeFrenetFrames(segments,false);
  return surface(sides,segments,(u,v)=>{
    const j=Math.round(v*segments), t=v*(radii.length-1), k=Math.min(Math.floor(t),radii.length-2);
    const radius=THREE.MathUtils.lerp(radii[k],radii[k+1],t-k), angle=u*2*Math.PI;
    return curve.getPointAt(v).addScaledVector(frames.normals[j],Math.cos(angle)*radius)
      .addScaledVector(frames.binormals[j],Math.sin(angle)*radius).toArray();
  });
}

function facePatch(head,color,points,depth) {
  const loop=new THREE.CatmullRomCurve3(points.map(([x,y])=>new THREE.Vector3(x,y,0)),true);
  const cx=points.reduce((sum,p)=>sum+p[0],0)/points.length, cy=points.reduce((sum,p)=>sum+p[1],0)/points.length;
  const clockwise=THREE.ShapeUtils.isClockWise(points.map(p=>new THREE.Vector2(...p)));
  return mark(head,color,surface(28,5,(u,v)=>{
    const edge=loop.getPoint(u), x=THREE.MathUtils.lerp(cx,edge.x,v), y=THREE.MathUtils.lerp(cy,edge.y,v);
    return [x,y,faceZ(x,y)+depth(v)];
  },!clockwise));
}

function makeEar(head,side,part) {
  // Bowl-shaped pinna, with a pale rim in front and a rounded furred back.
  const points=[[.082,.169,.085],[.124,.244,.041],[.271,.401,-.035],
    [.29,.38,-.068],[.291,.221,-.082],[.26,.104,-.009],[.182,.121,.058]];
  const edge=new THREE.CatmullRomCurve3(points.map(([x,y,z])=>new THREE.Vector3(side*x,y,z)),true);
  const center=new THREE.Vector3(side*.215,.236,-.012);
  function cup(radius,u,back=false) {
    const p=center.clone().lerp(edge.getPoint(u),radius);
    p.z+=back?-.135*(1-radius*radius):.026*Math.sin(Math.PI*radius)-.01*(1-radius);
    return p.toArray();
  }
  const back=part(head,surface(36,8,(u,v)=>cup(v,u,true),side>0),ivory,[0,0,0],[1,1,1],false);
  inkEdge(back,.003);
  part(head,surface(36,4,(u,v)=>cup(.68+.32*v,u),side<0),ivory,[0,0,0],[1,1,1],false);
  part(head,surface(36,6,(u,v)=>cup(.68*v,u),side<0),earPink,[0,0,0],[1,1,1],false);
}

function makeFace(head,part,tube,oval,tuft) {
  const skullMesh=part(head,shapedFur(skull),ivory,[0,0,0],[1,1,1],false);
  inkEdge(skullMesh,.0035);
  for(const side of [-1,1]){
    makeEar(head,side,part);
    tuft(head,side,[.26,-.043,.025],.048,.07);
    tuft(head,side,[.243,-.081,.022],.046,.078);
    const eye=(color,points,lift)=>facePatch(head,color,points.map(([x,y])=>[side*x,y]),lift);
    eye(ink,[[.055,.033],[.075,.075],[.129,.096],[.176,.087],[.182,.054],[.161,.004],[.104,-.002],[.066,.008]], v=>.003+.004*(1-v*v));
    eye(iris,[[.065,.035],[.081,.072],[.131,.087],[.167,.077],[.171,.054],[.152,.012],[.107,.006],[.076,.016]], v=>.009+.004*(1-v*v));
    eye(0x231e1b,[[.080,.046],[.095,.074],[.122,.082],[.151,.068],[.157,.038],[.142,.013],[.114,.009],[.092,.016]], v=>.015+.003*(1-v*v));
    eye(0xfffcf2,[[.093,.060],[.097,.07],[.106,.071],[.108,.062],[.101,.057]], ()=>.020);
    // The muzzle is shallow so the triangular nose and whisker roots read in profile.
    oval(head,chin,[side*.064,-.094,.211],[.089,.050,.051]);
    tube(head,0x635448,[[side*.002,-.099,.261],[side*.032,-.117,.265],[side*.067,-.126,.258],[side*.099,-.119,.255],[side*.123,-.103,.253]],.0038);
    for(let j=0;j<3;j++){
      const y=-.074-j*.019, z=.257-j*.002;
      mark(head,whisker,sweep([[side*.116,y,z],[side*.203,y+.010,.252],[side*.312,y+.015-j*.014,.219],[side*(.41-j*.008),y-.010-j*.025,.172]],
        [.0018,.0014,.001,.0002],10,5));
    }
  }
  const nose=(color,points,lift)=>facePatch(head,color,points,()=>lift);
  nose(0x8a645d,[[-.047,-.048],[-.031,-.037],[0,-.04],[.033,-.037],[.047,-.048],[.027,-.067],[0,-.086],[-.026,-.065]],.052);
  nose(nosePink,[[-.040,-.047],[-.028,-.041],[0,-.043],[.028,-.041],[.039,-.048],[.018,-.061],[0,-.075],[-.022,-.060]],.055);
  tube(head,0x635448,[[0,-.079,.279],[0,-.091,.274],[0,-.102,.260]],.004);
}

export function createLongCat({part,joint,tube}) {
  const root=new THREE.Group(), body=joint(root,[0,0,0]), spine=joint(body,[0,hipHeight,0]);
  const trunk=joint(spine,[0,0,0]), upper=joint(spine,[0,upperLength,0]);
  const head=joint(upper,[0,headHeight-shoulderHeight,.006]);
  const ball=new THREE.SphereGeometry(1,20,14);
  const oval=(p,c,pos,size)=>part(p,ball,c,pos,size,false);
  const fur=(parent,points,radii)=>part(parent,sweep(points,radii),ivory,[0,0,0],[1,1,1],false);
  const tuft=(parent,side,[x,y,z],out,length)=>{
    const lock=fur(parent,[[side*x,y,z],[side*(x+out*.35),y-length*.38,z],[side*(x+out),y-length,z-.006]],[.033,.025,.001]);
    lock.scale.z=.71;
  };
  const arms=[], legs=[];
  // The scarf of fur under the jaw follows the head when the long belly folds.
  // Both halves share exactly one shoulder ring, even at the shortest crouch.
  const lowerFur=part(trunk,shapedFur(belly,belly[0][0],upperLength),ivory,[0,0,0],[1,1,1],false);
  const upperFur=part(upper,shapedFur(belly,upperLength,belly.at(-1)[0],upperLength),ivory,[0,0,0],[1,1,1],false);
  inkEdge(lowerFur,.0036);inkEdge(upperFur,.0036);
  makeFace(head,part,tube,oval,tuft);
  for(const side of [-1,1]){
    tuft(upper,side,[.206,.246,-.043],.051,.109);
    const shoulder=joint(upper,[side*.285,.09,.055]);
    const elbowAt=[side*.105,-.096,.179], elbow=joint(shoulder,elbowAt);
    const upperArm=fur(shoulder,[[-side*.087,.052,-.082],[-side*.014,.026,-.014],[side*.059,-.03,.086],elbowAt,[side*.108,-.116,.192]],
      [.070,.119,.108,.092,.062]);
    inkEdge(upperArm,.0025);
    const paw=joint(elbow,[side*.043,-.070,.081]);
    const mitten=part(elbow,forepaw(side),ivory,[0,0,0],[1,1,1],false);
    inkEdge(mitten,.0028);
    for(const s of [-1,1]){
      const x=s*.032+side*.046;
      mark(elbow,whisker,sweep([[x,-.17,.121],[x,-.158,.138],[x,-.147,.143]],[.0012,.0018,.0002],6,5));
    }
    arms.push({shoulder,elbow,paw});

    const leg=joint(body,[side*.157,hipHeight,0]), shin=joint(leg,[side*.009,-.305,-.036]);
    fur(leg,[[0,.155,-.009],[side*.012,.05,-.005],[side*.013,-.091,.009],[side*.012,-.205,-.016],[side*.010,-.297,-.036],[side*.009,-.344,-.04]],
      [.11,.171,.17,.14,.110,.071]);
    fur(shin,[[0,.094,.015],[0,.039,.006],[0,-.029,-.009],[-side*.012,-.134,-.008],[-side*.011,-.25,.018]],
      [.082,.112,.106,.085,.067]);
    const foot=joint(shin,[-side*.011,-.25,.044]);
    oval(foot,ivory,[0,-.005,.033],[.105,.078,.137]);
    for(let j=0;j<3;j++)oval(foot,ivory,[(j-1)*.046,-.024,.109-.015*Math.abs(j-1)],[.045,.052,.063]);
    legs.push({leg,shin,paw:foot});
  }
  const tail=joint(body,[-.045,.59,-.18]);
  const tailFur=fur(tail,[[0,.09,.03],[-.035,-.01,-.065],[-.23,-.055,-.141],[-.48,.025,-.158],
    [-.603,.181,-.151],[-.624,.328,-.134],[-.589,.414,-.123]], [.102,.087,.079,.074,.062,.044,.004]);
  inkEdge(tailFur,.0035);

  function setSpineLength(factor) {
    trunk.scale.y=factor;
    upper.position.y=upperLength*factor;
  }
  root.traverse(o=>{if(o.isMesh)o.receiveShadow=false;});
  return {root,body,spine,head,arms,legs,tail,setSpineLength,type:'long-cat',rosterId:'long-cat'};
}

export function animateLongCat(cat,motion,time) {
  const walk=motion==='walk', win=motion==='victory';
  const phase=time*9.1, step=Math.sin(phase), rest=Math.sin(time*2.25);
  const flinch=motion==='hit'?Math.max(0,Math.sin(time*3.3))**4:0;
  // A victory stretch starts in the belly; ears, head and paws keep their proportions.
  const stretch=win ? (1-Math.cos(Math.min(time,1)*Math.PI))*.5 : 0;
  cat.setSpineLength(1+.09*stretch-.065*flinch+.0018*rest);
  cat.spine.rotation.set(-flinch*.155,0,(walk?.026*step:.009*rest)+stretch*.025);
  const stride=Math.abs(step);
  cat.body.position.y=walk ? .012*stride-.034*stride**3 : .002*rest;
  cat.head.rotation.set(.009*rest-flinch*.12,-.045+.052*Math.sin(time*.84),-.027+.017*rest);
  cat.tail.rotation.set(.045*rest,.16*Math.sin(time*(walk?4.55:1.85)),-.07*rest-.19*stretch);
  cat.legs.forEach(({leg,shin},i)=>{
    const swing=(i?1:-1)*step;
    leg.rotation.set(walk?-.52*swing:0,0,0);
    shin.rotation.set(walk?.42*Math.max(0,swing):0,0,0);
  });
  cat.arms.forEach(({shoulder,elbow},i)=>{
    const s=i?1:-1;
    shoulder.rotation.set((walk?.15*step*s:0)-.18*flinch-.12*stretch,0,s*(.03+stretch*.27));
    elbow.rotation.set(.016*rest-flinch*.26,0,0);
  });
}
