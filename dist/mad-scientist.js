import * as THREE from './vendor/three.module.js';
import {surface,shell,radialProfile,faceBand} from './character-surfaces.js';

const colour = {
  skin:0xe3bb98, eyeWhite:0xe5d7bd, ink:0x372e30, iris:0x574c42, crease:0x986f57,
  silver:0xd7d8de, silverLight:0xe6e6e7, silverShadow:0xb1b3be, silverDeep:0x868896,
  cloth:0xe3dfcd, fold:0xc3bdac, seam:0x979386, knit:0x292c2c, knitEdge:0x393c3c,
  trouser:0x3c4042, shoe:0x353334, sole:0x222326, ash:0x5b4f47, singe:0xa18a65
};
const v3 = (x,y,z) => new THREE.Vector3(x,y,z);
const identity = [1,1,1], origin = [0,0,0];
const sphere = new THREE.SphereGeometry(1,20,14);
const skull=[
  [-.445,.075,.095,.055],[-.413,.158,.146,.055],[-.315,.232,.206,.046],
  [-.20,.292,.239,.024],[-.105,.347,.276,.005],[-.035,.355,.307,-.009],
  [.07,.353,.314,-.019],[.18,.364,.313,-.026],[.294,.348,.292,-.029],
  [.39,.294,.244,-.031],[.447,.177,.16,-.028],[.468,.02,.03,-.029]
];
function faceDepth(x,y) {
  const [w,d,z]=radialProfile(skull,y);
  return z+d*Math.sqrt(Math.max(.012,1-(x/w)**2));
}

const stroke=(head,value,rows,lift)=>faceBand(head,value,rows,lift,faceDepth);
function expression(head,part) {
  for(const side of [-1,1]) {
    const eye=(value,rows,lift)=>stroke(head,value,rows.map(([x,hi,lo])=>[side*x,hi,lo]),lift);
    eye(colour.crease,[[.042,.026,.024],[.088,.049,.036],[.189,.062,.055],[.252,.060,.052],[.302,.039,.038]],.003);
    eye(colour.ink,[[.048,.071,.052],[.082,.097,.071],[.146,.127,.106],[.224,.137,.126],[.286,.128,.122]],.010);
    eye(colour.eyeWhite,[[.045,.003,.002],[.092,.009,-.019],[.19,.013,-.033],[.251,.025,-.015],[.296,.03,.029]],.006);
    eye(colour.iris,[[.137,.009,.006],[.146,.011,-.017],[.169,.013,-.027],[.192,.014,-.019],[.201,.014,.009]],.011);
    eye(colour.ink,[[.048,.010,.001],[.091,.018,.006],[.178,.023,.006],[.242,.03,.014],[.286,.035,.021],[.310,.040,.039]],.015);
    eye(colour.crease,[[.068,-.040,-.041],[.108,-.066,-.074],[.184,-.078,-.086],[.242,-.061,-.066],[.274,-.041,-.042]],.006);
    eye(colour.crease,[[.228,-.126,-.13],[.256,-.103,-.114],[.29,-.083,-.086]],.004);
    eye(colour.crease,[[.029,.108,.097],[.043,.143,.133],[.058,.159,.158]],.005);
  }
  // Plane changes at the bridge and nostrils keep the long nose distinctive in profile.
  const nose=surface(6,5,(u,v)=>{
    const profile=[[-.190,.025,.021],[-.158,.068,.071],[-.119,.056,.102],[-.039,.038,.077],[.056,.023,.030],[.092,.013,.004]];
    const [y,w,d]=profile[Math.round(v*5)], x=(2*u-1)*w;
    return [x,y,faceDepth(x,y)+d*(.16+.84*(1-Math.abs(2*u-1)))];
  });
  part(head,nose,colour.skin,origin,identity,false);
  stroke(head,colour.ink,[[-.122,-.269,-.273],[-.09,-.252,-.264],[-.041,-.249,-.259],[.038,-.250,-.26],[.094,-.253,-.263],[.12,-.268,-.27]],.008);
  stroke(head,colour.crease,[[-.063,-.285,-.286],[-.027,-.281,-.288],[.041,-.282,-.287],[.073,-.285,-.286]],.004);
}

// A tapered lock follows its own curve. Its broad side stays tangent to the
// scalp as the lock sweeps from the centre part, over the ear, to the nape.
function lock(part,parent,points,width,thickness,value,crest=false) {
  const curve=new THREE.CatmullRomCurve3(points.map(p=>v3(...p)));
  const geometry=surface(8,16,(u,v)=>{
    const p=curve.getPoint(v), tangent=curve.getTangent(v);
    let normal=crest?v3(0,0,1):v3(p.x,p.y*.85,p.z+.025).normalize();
    const across=new THREE.Vector3().crossVectors(normal,tangent).normalize();
    normal=new THREE.Vector3().crossVectors(tangent,across).normalize();
    const a=2*Math.PI*u;
    const radius=(crest?1:(.4+.60*Math.sin(Math.PI*v)**.55))*Math.max(.012,(1-v)**.46);
    return p.addScaledVector(across,width*radius*Math.cos(a)).addScaledVector(normal,thickness*radius*Math.sin(a)).toArray();
  });
  return part(parent,geometry,value,origin,identity,false);
}
function hair(head,part,joint) {
  // A high hairline opens around the forehead. At the ears it descends into a bob.
  const capRows=[
    [-.35,.28,.24,-.065],[-.22,.337,.272,-.059],[-.065,.390,.319,-.048],
    [.08,.398,.351,-.039],[.20,.399,.347,-.033],[.30,.371,.323,-.032],
    [.39,.325,.277,-.034],[.435,.258,.229,-.033],[.476,.154,.145,-.03],[.495,.01,.01,-.03]
  ];
  const hairline=a=>-.31+.647*THREE.MathUtils.smoothstep(Math.cos(a),.10,.94)-.041*Math.exp(-(Math.sin(a)**2)/.024);
  function capPoint(a,y,offset=0) {
    const [w,d,z]=radialProfile(capRows,y);
    return [(w+offset)*Math.sin(a),y,z+(d+offset)*Math.cos(a)];
  }
  const cap=surface(64,32,(u,v)=>{
    const a=Math.PI*2*u;
    return capPoint(a,THREE.MathUtils.lerp(hairline(a),.495,v));
  });
  part(head,cap,colour.silver,origin,identity,false);
  for(const s of [-1,1]) {
    // Swept, tapered bands break up the highlights across the centre part and nape.
    for(const [start,end,top,tip,arch] of [
      [.015,1.34,.309,-.155,.16],[.025,1.67,.370,-.232,.127],
      [.045,1.92,.424,-.25,.091],[.08,2.17,.466,-.26,.050],
      [3.09,2.46,.471,-.267,.038],[3.11,2.74,.438,-.276,.041],
      [3.12,2.94,.380,-.290,.037]
    ]) {
      const band=surface(2,22,(u,v)=>{
        const a=THREE.MathUtils.lerp(start,end,v**.83);
        const y=THREE.MathUtils.lerp(top,tip,v**1.78)+arch*Math.sin(v*Math.PI);
        const width=.065*Math.sin(Math.PI*v)**.65;
        return capPoint(s*(a+(u-.5)*width),y,.004+.001*Math.sin(Math.PI*u));
      },s>0);
      part(head,band,colour.silverShadow,origin,identity,false);
    }
    lock(part,head,[[s*.009,.31,.234],[s*.124,.378,.186],[s*.289,.276,.159],[s*.376,.045,.105],[s*.369,-.113,.131],[s*.438,-.179,.136]],.098,.041,colour.silverLight);
    lock(part,head,[[s*.016,.434,.111],[s*.174,.439,.071],[s*.332,.291,.094],[s*.394,.056,.041],[s*.418,-.152,.009],[s*.369,-.258,.050]],.116,.042,colour.silver);
    lock(part,head,[[s*.021,.478,-.024],[s*.202,.414,-.081],[s*.354,.209,-.087],[s*.417,-.050,-.088],[s*.392,-.214,-.078],[s*.457,-.256,-.066]],.118,.048,colour.silverLight);
    lock(part,head,[[s*.021,.441,-.153],[s*.21,.368,-.192],[s*.34,.161,-.211],[s*.368,-.074,-.225],[s*.313,-.278,-.201],[s*.374,-.326,-.149]],.113,.046,colour.silverShadow);
    lock(part,head,[[s*.015,.34,-.256],[s*.113,.248,-.32],[s*.191,.03,-.341],[s*.188,-.196,-.297],[s*.244,-.335,-.247]],.147,.041,colour.silver);
  }
  const strand=joint(head,[0,.315,.245]);
  lock(part,strand,[[0,0,0],[-.018,.158,-.035],[-.022,.320,-.069],[-.010,.437,-.070],[.014,.531,-.052]],.028,.020,colour.silverDeep,true);
  lock(part,strand,[[.003,.009,.007],[-.012,.160,-.021],[-.017,.32,-.055],[-.007,.435,-.063],[.014,.53,-.052]],.017,.013,colour.silverLight,true);
  return strand;
}

// Angular opening in the sleeve. The ragged edge reveals the dark knit
// underneath; the pale fabric and its inside edge still have real depth.
function burntSleeve(shoulder,part) {
  const rings=[
    [-.41,.091,.107,0],[-.32,.11,.117,0],[-.17,.126,.137,0],
    [-.143,.128,.14,0],[-.129,.13,.142,.19],[-.11,.134,.145,.15],[-.091,.141,.15,.47],
    [-.073,.145,.153,.40],[-.052,.15,.154,.67],[-.033,.152,.153,.53],[-.014,.148,.15,.77],
    [.003,.145,.148,.65],[.024,.135,.141,.57],[.039,.122,.131,.60],[.058,.10,.112,.29],
    [.068,.087,.096,.36],[.082,.068,.076,.03],[.089,.050,.056,0],[.098,.004,.006,0]
  ];
  const top=rings.length-1;
  function sleeveBand(value,columns,bounds,scale=1) {
    const piece=part(shoulder,surface(columns,top,(u,v)=>{
      const [y,w,d,gap]=rings[Math.round(v*top)], [left,right]=bounds(gap);
      const a=THREE.MathUtils.lerp(left,right,u)+.67;
      return [scale*w*Math.sin(a),y,scale*d*Math.cos(a)];
    }),value,origin,identity,false);
    piece.receiveShadow=false;
  }
  sleeveBand(colour.cloth,32,g=>[g,2*Math.PI-g]);
  sleeveBand(colour.singe,3,g=>[-g-.14*Math.min(1,g*5),-g],1.006);
  sleeveBand(colour.ash,3,g=>[g,g+.12*Math.min(1,g*6)],1.009);
  sleeveBand(colour.knit,10,g=>[-g-.12,g+.12],.87);
}

function lapel(body,side,part) {
  const points=[
    [.14,2.166,.074],[.285,2.041,.148],[.245,1.985,.184],
    [.302,1.964,.172],[.114,1.598,.215],[.137,1.902,.230]
  ].map(([x,y,z])=>v3(side*x,y,z));
  const vertices=points.flatMap(p=>p.toArray());
  const triangles=THREE.ShapeUtils.triangulateShape(points.map(p=>new THREE.Vector2(p.x,p.y)),[]);
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geo.setIndex(triangles.flat());geo.computeVertexNormals();
  part(body,geo,colour.fold,origin,identity,false);
}

export function createMadScientist({part,joint,tube}) {
  const root=new THREE.Group(), body=joint(root,origin), arms=[], legs=[], coatTails=[];
  const oval=(p,c,at,size)=>part(p,sphere,c,at,size,false);
  const cut=(p,c,rings,start,end,hem)=>shell(part,p,c,rings,start,end,hem);
  for(const s of [-1,1]) {
    const leg=joint(body,[s*.155,1.205,0]);
    cut(leg,colour.trouser,[[-.523,.103,.117],[-.438,.111,.129],[-.21,.133,.15],[-.025,.144,.160],[.07,.12,.141]]);
    const shin=joint(leg,[0,-.50,.004]);
    cut(shin,colour.trouser,[[-.57,.103,.11],[-.525,.115,.119],[-.49,.103,.118],[-.18,.114,.13],[-.055,.108,.133],[.016,.10,.115]]);
    const foot=joint(shin,[0,-.52,0]);
    cut(foot,colour.shoe,[[-.158,.118,.191,.057],[-.129,.12,.201,.064],[-.088,.117,.178,.064],[-.032,.103,.129,.011],[.038,.092,.107,0]]);
    oval(foot,colour.sole,[0,-.151,.064],[.127,.033,.210]);
    legs.push({leg,shin,foot});
  }
  cut(body,colour.trouser,[[1.12,.225,.13],[1.20,.275,.162],[1.40,.249,.158]]);
  cut(body,colour.knit,[[1.306,.253,.166],[1.41,.262,.18],[1.73,.295,.192],[1.974,.335,.197],[2.053,.26,.158],[2.105,.139,.12]]);
  cut(body,colour.knit,[[2.032,.139,.122],[2.139,.147,.122],[2.224,.137,.121],[2.254,.105,.094]]);
  cut(body,colour.knitEdge,[[2.184,.147,.123],[2.198,.148,.124]]);
  cut(body,colour.skin,[[2.190,.102,.094],[2.318,.118,.102]]);
  for(const s of [-1,1]) {
    const torso=[[1.28,.328,.210],[1.408,.302,.205],[1.576,.282,.198],[1.80,.326,.212],[1.98,.363,.211],[2.042,.314,.174],[2.11,.143,.116]];
    cut(body,colour.cloth,torso,s*.34,s*Math.PI);
    const tail=joint(body,[0,1.286,0]);
    cut(tail,colour.cloth,[[-.60,.382,.227,-.014],[-.575,.381,.226,-.013],[-.25,.355,.227,-.005],[0,.328,.210]],s*.34,s*(Math.PI-.024),
      (a,v)=>(1-v)**2*(.050*Math.cos(a)+.026*Math.cos(3*a)));
    coatTails.push(tail);
    lapel(body,s,part);
    tube(body,colour.seam,[[s*.300,1.436,.077],[s*.241,1.418,.123],[s*.164,1.416,.174]],.008);
    const shoulder=joint(body,[s*.341,1.993,0]);
    if(s===1) burntSleeve(shoulder,part);
    else cut(shoulder,colour.cloth,[[-.41,.091,.107],[-.32,.11,.117],[-.17,.126,.137],[-.030,.151,.153],[.007,.145,.148],[.06,.10,.112],[.098,.004,.006]]);
    const elbow=joint(shoulder,[0,-.39,.009]);
    const sleeveJoint=oval(elbow,colour.cloth,[0,0,0],[.096,.091,.101]);
    sleeveJoint.receiveShadow=false;
    cut(elbow,colour.cloth,[[-.325,.087,.10],[-.302,.095,.107],[-.16,.104,.112],[-.05,.105,.117],[.035,.091,.108]]);
    cut(elbow,colour.fold,[[-.326,.088,.10],[-.311,.095,.106]]);
    oval(elbow,colour.skin,[0,-.389,.016],[.071,.102,.061]);
    oval(elbow,colour.skin,[-s*.051,-.377,.064],[.029,.057,.026]);
    arms.push({shoulder,elbow});
  }
  // Smaller fleck on the lapel, under the scorched shoulder.
  const fleck=oval(body,colour.ash,[.230,1.943,.203],[.032,.042,.007]);
  fleck.rotation.z=-.43;
  oval(body,colour.ash,[.208,1.927,.213],[.01,.012,.005]);
  const head=joint(body,[0,2.53,.022]);
  shell(part,head,colour.skin,skull);
  for(const s of [-1,1]) {
    oval(head,colour.skin,[s*.34,-.079,.013],[.06,.099,.064]);
    oval(head,colour.crease,[s*.378,-.075,.041],[.017,.052,.031]);
  }
  expression(head,part);
  const strand=hair(head,part,joint);
  head.traverse(mesh=>{if(mesh.isMesh)mesh.receiveShadow=false;});
  // The coat hangs almost against the trousers. Tiny overlapping cast
  // shadows on these neighbouring cloth layers turn into noise at game scale.
  for(const tail of coatTails) tail.traverse(mesh=>{if(mesh.isMesh)mesh.receiveShadow=false;});
  return {root,body,head,arms,legs,coatTails,strand,type:'mad-scientist',rosterId:'mad-scientist'};
}

// During victory the left hand flicks ash off the opposite shoulder.
function dustShoulder(arm,time,amount) {
  const beat=Math.sin(time*7);
  const wrist=v3(.285+.050*beat,.028-.043*beat,.112+.055*beat).sub(v3(-.341,0,0));
  const forward=wrist.clone().normalize(), length=wrist.length();
  const bend=v3(-.14,-.62,.80);
  bend.addScaledVector(forward,-bend.dot(forward)).normalize();
  const upper=.39, lower=.39, along=(upper*upper-lower*lower+length*length)/(2*length);
  const elbow=forward.multiplyScalar(along).addScaledVector(bend,Math.sqrt(Math.max(0,upper*upper-along*along)));
  const down=v3(0,-1,0);
  const shoulderAim=new THREE.Quaternion().setFromUnitVectors(down,elbow.clone().normalize());
  const forearmAim=new THREE.Quaternion().setFromUnitVectors(down,wrist.sub(elbow).normalize());
  const localElbow=shoulderAim.clone().invert().multiply(forearmAim);
  arm.shoulder.quaternion.slerp(shoulderAim,amount);
  arm.elbow.quaternion.slerp(localElbow,amount);
}
export function animateMadScientist(rig,motion,time) {
  const walking=motion==='walk', step=Math.sin(time*6.25), breath=Math.sin(time*1.8);
  const recoil=motion==='hit'?Math.max(0,Math.sin(time*3))**4:0;
  const dust=motion==='victory'?THREE.MathUtils.smoothstep(time%3.6,0,.55)*(1-THREE.MathUtils.smoothstep(time%3.6,2,2.7)):0;
  rig.body.position.y=walking?.018*Math.abs(step):.005*breath;
  rig.body.rotation.set(.026-.135*recoil,0,walking?.013*step:0);
  rig.head.rotation.set(.035+.17*dust+.07*recoil,.045*Math.sin(time*.7)+.44*dust,-.025-.095*dust);
  rig.strand.rotation.set(.045*breath+recoil*.21,0,walking?.09*step:.022*breath);
  for(let i=0;i<2;i++) {
    const s=i?1:-1,arm=rig.arms[i],leg=rig.legs[i];
    arm.shoulder.rotation.set(walking?s*step*.32:-.023-recoil*.42,0,s*.092);
    arm.elbow.rotation.set(-.13-recoil*.33,0,0);
    leg.leg.rotation.set(walking?-s*step*.32:0,0,0);
    leg.shin.rotation.set(walking?Math.max(0,s*step)*.29:0,0,0);
    leg.foot.rotation.x=0;
    rig.coatTails[i].rotation.set(walking?Math.max(0,s*step)*.19:0,0,s*.012*Math.max(0,breath));
  }
  if(dust>0) dustShoulder(rig.arms[0],time,dust);
}
