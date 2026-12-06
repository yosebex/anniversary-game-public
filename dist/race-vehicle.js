import * as T from './vendor/three.module.js';
import {createCharacter} from './character-models.js?v=viewer-roster-12';
import {RACE_MODELS, RACE_CHARACTERS} from './race-styles.mjs?v=viewer-roster-12';
import {kartBodyArm,kartBodyWidth} from './kart-rules.mjs?v=14';
export {drawRaceSprite} from './race-sprites.js?v=viewer-roster-12';

const models = new Map(), drivers = new Map();
const primitiveBox = new T.BoxGeometry(1, 1, 1);
const primitiveBall = new T.SphereGeometry(1, 16, 10);
const primitiveCylinder = new T.CylinderGeometry(1, 1, 1, 16);
const materials = new Map();
const shellPaint = new T.MeshStandardMaterial();
const colorsMaterial = new T.MeshStandardMaterial({vertexColors: true, roughness: .56, metalness: .12});
const driverMaterial = new T.MeshLambertMaterial({vertexColors: true});
const flatMaterial = new T.MeshBasicMaterial({vertexColors: true});
const doubleSidedFlatMaterial = new T.MeshBasicMaterial({vertexColors: true,side:T.DoubleSide});

function colorMaterial(value) {
  if (!materials.has(value)) materials.set(value, new T.MeshBasicMaterial({color: value}));
  return materials.get(value);
}
function part(parent, geometry, color, x, y, z, w=1, h=1, d=1) {
  const mesh = new T.Mesh(geometry, color === 'paint' ? shellPaint : colorMaterial(color));
  mesh.position.set(x,y,z);
  mesh.scale.set(w,h,d);
  parent.add(mesh);
  return mesh;
}
const box = (p,c,x,y,z,w,h,d) => part(p,primitiveBox,c,x,y,z,w,h,d);
const ell = (p,c,x,y,z,w,h,d) => part(p,primitiveBall,c,x,y,z,w,h,d);
function bar(parent, color, a, b, radius) {
  const start = new T.Vector3(...a), end = new T.Vector3(...b);
  const along = end.clone().sub(start), midpoint = start.clone().lerp(end,.5);
  const piece = part(parent,primitiveCylinder,color,...midpoint.toArray(),radius,along.length(),radius);
  piece.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),along.normalize());
  return piece;
}

// Each transverse section describes z, half-width, base, shoulder and crown.
// Inset shoulders give each deck its chamfered highlights under the race lights.
function hull(parent, color, sections, offset=0) {
  const vertices=[], index=[];
  for (const [z,w,b,s,t] of sections) {
    for (const [x,y] of [[-w*.80,b],[-w,b+.055],[-w,s],[-w*.83,t],[w*.83,t],[w,s],[w,b+.055],[w*.80,b]]) {
      vertices.push(x+offset,y,z);
    }
  }
  for(let ring=0;ring<sections.length-1;ring++) for(let i=0;i<8;i++) {
    const a=ring*8+i,b=ring*8+(i+1)%8;
    index.push(a,a+8,b,b,a+8,b+8);
  }
  for(let i=1;i<7;i++) {
    const end=(sections.length-1)*8;
    index.push(0,i,i+1,end,end+i+1,end+i);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geo.setIndex(index);
  // Slab order winds clockwise when viewed from the nose; faces point outward.
  const unindexed=geo.toNonIndexed(); unindexed.computeVertexNormals();
  geo.dispose();
  return part(parent,unindexed,color,0,0,0);
}

// All visible pieces of a stationary model share a handful of draw calls.
function bake(root, category) {
  root.updateMatrixWorld(true);
  const groups = new Map(), v = new T.Vector3(), nm = new T.Matrix3();
  root.traverseVisible(node=>{
    if (!node.isMesh || node.userData.isOutline) return;
    const group=category(node), geom=node.geometry, m=node.material;
    let batch=groups.get(group);
    if (!batch) {batch={p:[],n:[],c:[],ix:[]};groups.set(group,batch);}
    const offset=batch.p.length/3, attrs=geom.attributes;
    const colors=m.vertexColors && attrs.color;
    nm.getNormalMatrix(node.matrixWorld);
    for (let i=0;i<attrs.position.count;i++) {
      v.fromBufferAttribute(attrs.position,i).applyMatrix4(node.matrixWorld);
      batch.p.push(v.x,v.y,v.z);
      v.fromBufferAttribute(attrs.normal,i).applyMatrix3(nm).normalize();
      batch.n.push(v.x,v.y,v.z);
      if (group!=='paint') {
        if(colors) batch.c.push(m.color.r*colors.getX(i),m.color.g*colors.getY(i),m.color.b*colors.getZ(i));
        else batch.c.push(m.color.r,m.color.g,m.color.b);
      }
    }
    if (geom.index) {
      for(let i=0;i<geom.index.count;i++) batch.ix.push(offset+geom.index.getX(i));
    } else {
      for(let i=0;i<attrs.position.count;i++) batch.ix.push(offset+i);
    }
  });
  const result=[];
  for(const [key,batch] of groups) {
    const geometry=new T.BufferGeometry();
    geometry.setIndex(batch.ix);
    geometry.setAttribute('position',new T.Float32BufferAttribute(batch.p,3));
    geometry.setAttribute('normal',new T.Float32BufferAttribute(batch.n,3));
    if(batch.c.length) geometry.setAttribute('color',new T.Float32BufferAttribute(batch.c,3));
    geometry.computeBoundingSphere();
    result.push({key,geometry});
  }
  return result;
}

function buildDriver(type) {
  const rig=createCharacter(type);
  if(type==='plaza-pigeon') rig.setGather(.65);
  rig.setCarry?.('racing');
  if(rig.cane) rig.cane.visible=false;
  if(rig.skirt) rig.skirt.scale.y=.93;
  // Hip and knees fold forward into the cockpit, with the shoulders above its sill.
  for(const {leg,shin} of rig.legs??[]) {leg.rotation.x=-1.35; shin.rotation.x=1.30;}
  (rig.arms??[]).forEach((arm,i)=>{
    const side=i?1:-1;
    if(type==='elder') {
      arm.shoulder.rotation.set(-.56,-side*.28,side*.12);
      arm.elbow.rotation.z=side*.18;
    } else if(type==='long-cat') {
      arm.shoulder.rotation.set(.10,-side*.16,-side*.60);
      arm.elbow.rotation.set(-.24,0,0);
    } else if(type==='mad-scientist') {
      arm.shoulder.rotation.set(-.72,-side*.12,-side*.024);
      arm.elbow.rotation.x=-1.54;
    } else if(type==='hidden-master') {
      arm.shoulder.rotation.set(-.73,-side*.10,-side*.224);
      arm.elbow.rotation.x=-1.51;
    } else if(type==='office-rookie'||type==='schoolgirl'||type==='gold-rapper'||type==='supply-pilot') {
      arm.shoulder.rotation.set(-.67,-side*.10,-side*.052);
      arm.elbow.rotation.x=-1.36;
      arm.hand.rotation.set(1.10,side*.13,side*.42);
    } else if(type==='plaza-pigeon') {
      // Fold the wing at the wrist so the last flight feathers meet the rim.
      arm.shoulder.rotation.set(.085,-side*.415,side*.15);
      arm.elbow.rotation.x=-1.752;
    } else if(type==='robot') {
      arm.shoulder.rotation.set(-.96,0,-side*.10);
      arm.elbow.rotation.set(-1.35,side*.14,-side*.42);
      arm.shoulder.scale.setScalar(.72);
    } else {
      arm.shoulder.rotation.set(-.75,-side*.12,-side*.15);
      arm.elbow.rotation.x=-1.04;
    }
    if(arm.peace) {arm.peace.visible=false;arm.fist.visible=true;}
  });
  const isSlime=type==='slime', scale=type==='robot'?.60:.66;
  rig.root.scale.set(scale,isSlime?.48:scale,scale);
  rig.root.position.set(0,isSlime?.47:-.19,isSlime?-.20:-.24);
  if(type==='mad-scientist') {
    rig.root.position.y=-.25;
    for(const tail of rig.coatTails)tail.rotation.x=-.93;
  }
  if(type==='hidden-master') {
    rig.root.scale.setScalar(.74);
    rig.root.position.set(0,-.115,-.18);
  }
  if(type==='plaza-pigeon') {
    rig.root.scale.setScalar(.62);
    rig.root.position.set(0,.34,-.20);
  }
  if(type==='long-cat') {
    // Gather the cat's long belly into the seat and bring the two short paws to wheel height.
    rig.setSpineLength(.64);
    rig.root.scale.setScalar(.62);
    rig.root.position.set(0,.165,-.08);
    // Curl around the left bolster so the tip rises beside the backrest.
    rig.tail.rotation.set(0,-.44,-.37);
    rig.tail.scale.setScalar(1.55);
  }
  for(const puddle of rig.puddles??[]) puddle.visible=false;
  if(rig.head) rig.head.rotation.x=.055;
  if(type==='plaza-pigeon') rig.updateNeck();
  rig.poseSkirt?.();
  return bake(rig.root,node=>{
    if(!node.material.isMeshBasicMaterial)return 'driver';
    return node.material.side===T.DoubleSide?'flatDouble':'flat';
  });
}

const charcoal='#202937', rubber='#202534', alloy='#d3dfe7', metal='#657988', ivory='#ecf5f4';
const tail='#ff3654', tailHot='#ff9996', lamp='#fff4c7', azure='#9addeb';
const flames = new Set([tail,tailHot,lamp,azure].map(colorMaterial));

function wheels(group, axle, rimType) {
  for(const z of [-axle,axle]) for(const side of [-1,1]) {
    const x=side*.83, radius=.33;
    const tire=part(group, primitiveCylinder,rubber,x,.34,z,radius,.28,radius);
    tire.rotation.z=Math.PI/2;
    const inset=part(group,primitiveCylinder,'#404957',x+side*.14,.34,z,.235,.012,.235);
    inset.rotation.z=Math.PI/2;
    const count=rimType==='cruiser'?10:rimType==='tourer'?8:5;
    for(let i=0;i<count;i++) {
      const angle=i*Math.PI*2/count;
      const spoke=box(group,alloy,x+side*.154,.34+Math.cos(angle)*.13,z+Math.sin(angle)*.13,.018,.19,rimType==='cruiser'?.031:.055);
      spoke.rotation.x=angle;
    }
    const hub=part(group,primitiveCylinder,rimType==='cruiser'?ivory:metal,x+side*.169,.34,z,.085,.018,.085);
    hub.rotation.z=Math.PI/2;
  }
}

function cockpit(group) {
  box(group,charcoal,0,.57,-.17,1.02,.14,1.0);
  const back=ell(group,'#483b42',0,.78,-.53,.38,.31,.13);
  back.rotation.x=-.18;
  for(const side of [-1,1]) {
    ell(group,'#493f47',side*.32,.68,-.22,.09,.16,.26);
    box(group,charcoal,side*.68,.65,-.12,.072,.09,.99);
    bar(group,metal,[side*.50,.68,.28],[side*.53,.90,.33],.024);
    const mirror=ell(group,'paint',side*.79,.77,.28,.14,.065,.09);
    mirror.rotation.y=side*.23;
    ell(group,'#92b6cb',side*.79,.77,.235,.105,.042,.034);
  }
  const panel=box(group,charcoal,0,.72,.32,1.05,.13,.19);panel.rotation.x=-.15;
  bar(group,charcoal,[0,.65,.35],[0,.90,.18],.055);
  const wheel=part(group,new T.TorusGeometry(.224,.028,6,18),charcoal,0,.935,.18);wheel.rotation.x=-.48;
  for(const angle of [-.70,.70,Math.PI]) {
    const x=Math.sin(angle)*.20,y=Math.cos(angle)*.18;
    bar(group,metal,[0,.934,.18],[x,.934+y,.18-y*.45],.014);
  }
  ell(group,'#374252',0,.93,.18,.07,.06,.036);
}

function classic(group) {
  hull(group,'paint',[[-1.43,.72,.30,.62,.73],[-1.31,.89,.30,.64,.76],[-.66,.90,.30,.66,.75],[-.53,.82,.30,.62,.66]]);
  hull(group,'paint',[[.27,.78,.29,.64,.72],[.49,.82,.29,.69,.78],[1.31,.78,.29,.67,.75],[1.44,.71,.31,.64,.70]]);
  box(group,charcoal,0,.405,1.455,1.26,.12,.058);
  box(group,'paint',0,.486,1.445,1.18,.048,.085);
  for(const s of [-1,1]) {
    box(group,lamp,s*.57,.59,1.452,.28,.105,.03);
    box(group,alloy,s*.679,.57,-1.441,.126,.268,.045);
    box(group,tail,s*.679,.57,-1.470,.086,.208,.03);
    box(group,tailHot,s*.679,.57,-1.489,.027,.15,.01);
    box(group,alloy,s*.861,.58,-.77,.022,.035,.99);
    box(group,alloy,s*.861,.56,.31,.022,.034,1.12);
    box(group,metal,s*.48,.283,-1.42,.20,.08,.09);
  }
  box(group,alloy,0,.378,-1.46,1.44,.073,.09);
  box(group,'#28363e',0,.51,-1.45,.33,.14,.019);
  box(group,alloy,0,.574,-1.462,.23,.022,.020);
}

function wedge(group) {
  hull(group,'paint',[[-1.45,.67,.25,.47,.62],[-1.31,.93,.25,.57,.67],[-.61,.93,.26,.58,.70],[-.47,.74,.30,.56,.64]]);
  hull(group,'paint',[[.25,.75,.26,.55,.72],[.56,.88,.24,.47,.63],[1.18,.80,.22,.36,.45],[1.51,.53,.25,.31,.35]]);
  for(const s of [-1,1]) {
    bar(group,lamp,[s*.39,.501,1.12],[s*.67,.486,1.07],.027);
    bar(group,lamp,[s*.67,.486,1.07],[s*.74,.475,1.00],.022);
    box(group,charcoal,s*.51,.74,-1.21,.065,.36,.08);
    box(group,'paint',s*.82,.90,-1.22,.065,.15,.38);
    bar(group,tail,[s*.18,.54,-1.457],[s*.51,.54,-1.457],.026);
    bar(group,tailHot,[s*.51,.54,-1.457],[s*.64,.602,-1.445],.028);
    bar(group,tail,[s*.51,.54,-1.457],[s*.65,.48,-1.451],.028);
    box(group,charcoal,s*.88,.45,-.26,.035,.13,.63).rotation.x=-.12;
  }
  box(group,'#28303b',0,.90,-1.20,1.66,.09,.27).rotation.x=.11;
  box(group,'#141e29',0,.335,-1.437,1.11,.13,.06);
  for(let i=-3;i<=3;i++) box(group,metal,i*.14,.31,-1.473,.028,.12,.07);
  for(let i=0;i<4;i++) box(group,charcoal,0,.685+i*.01,-.99+i*.078,.70,.022,.035);
}
function sport(group) {
  hull(group,'paint',[[-1.37,.51,.29,.49,.56],[-1.28,.77,.27,.57,.65],[-1.06,.89,.27,.64,.72],[-.66,.88,.27,.67,.74],[-.49,.75,.27,.61,.64]]);
  hull(group,'paint',[[.27,.76,.28,.54,.66],[.59,.80,.28,.55,.68],[1.04,.78,.27,.44,.51],[1.34,.59,.27,.39,.45],[1.41,.42,.28,.35,.37]]);
  for(const s of [-1,1]) {
    ell(group,'paint',s*.64,.53,.91,.222,.21,.44);
    bar(group,lamp,[s*.41,.543,1.321],[s*.70,.602,1.265],.032);
    ell(group,'paint',s*.70,.57,-.88,.201,.18,.37);
    bar(group,'#621f35',[s*.52,.54,-1.346],[s*.73,.55,-1.275],.049);
    bar(group,tail,[s*.52,.551,-1.368],[s*.73,.564,-1.288],.028);
    ell(group,alloy,s*.48,.30,-1.343,.087,.052,.064);
    ell(group,charcoal,s*.48,.30,-1.384,.061,.031,.027);
  }
  box(group,'#66243b',0,.548,-1.368,1.03,.083,.027);
  box(group,tail,0,.557,-1.388,1.05,.033,.016);
  for(let i=-3;i<=3;i++) box(group,charcoal,i*.088,.711,-.94,.041,.024,.29).rotation.x=.16;
  box(group,'paint',0,.655,-1.248,1.23,.068,.12);
  box(group,charcoal,0,.307,1.402,.67,.041,.03);
}
function touring(group) {
  hull(group,'paint',[[-1.43,.64,.31,.60,.66],[-1.32,.83,.29,.62,.70],[-.97,.90,.29,.65,.74],[-.56,.86,.29,.65,.72]]);
  hull(group,'paint',[[.26,.76,.29,.59,.69],[.51,.84,.29,.67,.78],[.96,.79,.27,.57,.70],[1.31,.67,.27,.54,.65],[1.43,.55,.28,.52,.58]]);
  for(const s of [-1,1]) {
    box(group,charcoal,s*.37,.43,1.401,.62,.14,.058);
    bar(group,lamp,[s*.38,.59,1.371],[s*.72,.52,1.352],.038);
    for(const [x,r] of [[.62,.111],[.43,.070]]) {
      ell(group,tail,s*x,.545,-1.421,r,.080,.043);
      ell(group,'#781c42',s*x,.548,-1.451,r*.62,.044,.024);
    }
    bar(group,alloy,[s*.72,.623,-1.29],[s*.84,.676,-.80],.014);
    ell(group,alloy,s*.52,.318,-1.425,.12,.056,.079);
    ell(group,charcoal,s*.52,.314,-1.476,.084,.033,.030);
    bar(group,ivory,[s*.18,.772,.47],[s*.12,.691,1.04],.014);
  }
  box(group,alloy,0,.40,-1.439,1.22,.042,.046);
  box(group,alloy,0,.558,-1.444,.20,.028,.017);
}
const builders={cruiser:classic,sprint:wedge,curve:sport,tourer:touring};

function buildBody(model) {
  const group=new T.Group();
  hull(group,charcoal,[[-1.35,.69,.20,.30,.32],[-1.12,.86,.18,.36,.39],[1.12,.84,.18,.34,.37],[1.34,.55,.20,.29,.31]]);
  hull(group,'paint',[[-1.32,.74,.28,.39,.43],[-.80,.85,.27,.43,.51],[.80,.84,.27,.43,.51],[1.29,.66,.27,.40,.45]]);
  for(const s of [-1,1]) hull(group,'paint',[[-.71,.145,.34,.60,.68],[-.45,.13,.33,.59,.67],[.10,.13,.33,.56,.63],[.51,.14,.33,.60,.67]],s*.735);
  builders[model](group);
  cockpit(group);
  wheels(group, model==='cruiser'?.92:model==='curve'?.82:.88, model);
  // Put a low rubber bumper at the actual contact surface of every skin.
  // The axle hubs on the original models span 2.016 m, including both caps.
  group.scale.x=kartBodyWidth/2.016;
  const kart=new T.Group();
  kart.add(group);
  for(const end of [-1,1]){
    const z=end*kartBodyArm;
    part(kart,primitiveCylinder,charcoal,0,.278,z,kartBodyWidth/2,.115,kartBodyWidth/2);
    part(kart,primitiveCylinder,metal,0,.344,z,(kartBodyWidth-.07)/2,.025,(kartBodyWidth-.07)/2);
  }
  return bake(kart,node=>node.material===shellPaint?'paint':flames.has(node.material)?'flat':'trim');
}

export function createRaceVehicle(config={}) {
  const model=RACE_MODELS.some(m=>m.id===config.model)?config.model:'curve';
  const character=RACE_CHARACTERS.some(c=>c.id===config.character)?config.character:'bot';
  const color=/^#[0-9a-f]{6}$/i.test(config.color)?config.color:'#55c9ef';
  if(!models.has(model)) models.set(model,buildBody(model));
  if(!drivers.has(character)) drivers.set(character,buildDriver(character));
  const paint=new T.MeshStandardMaterial({color,roughness:.34,metalness:.14});
  const group=new T.Group(); group.name=model+'-'+character; group.userData.paint=paint;
  const finish={paint,flat:flatMaterial,flatDouble:doubleSidedFlatMaterial,driver:driverMaterial,trim:colorsMaterial};
  for(const {key,geometry} of [...models.get(model),...drivers.get(character)]) {
    const mesh=new T.Mesh(geometry,finish[key]); group.add(mesh);
  }
  return group;
}
export function disposeRaceVehicle(group) {
  group?.userData.paint?.dispose();
  group?.removeFromParent();
}

