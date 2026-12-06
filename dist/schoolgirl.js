import * as THREE from './vendor/three.module.js';
import {surface,shell,pigment,radialProfile,faceBand} from './character-surfaces.js';
import {reachMasterHand} from './hidden-master.js';

const c={
  skin:0xffd8c2, cheek:0xe7a998, ink:0x30232a, ivory:0xfffcf3, iris:0x875035, amber:0xe8a453,
  hair:0x302b31, hairShade:0x251f27, shine:0x5b5156, clip:0xf6bd36, clipEdge:0xad772d,
  cream:0xf3d8a2, knit:0xdfb880, button:0xab855b, shirt:0xfffcf2, forest:0x285a45,
  navy:0x2b354b, hem:0x3a455c, bag:0x263047, seam:0x454e61, leather:0x574039, sole:0x352e30
};
const tau=Math.PI*2,zero=[0,0,0],unit=[1,1,1],sphere=new THREE.SphereGeometry(1,20,12);
const mix=THREE.MathUtils.lerp,smooth=THREE.MathUtils.smoothstep;
const skull=[
  [-.339,.036,.046,.105],[-.306,.137,.142,.071],[-.246,.227,.213,.04],[-.15,.303,.265,.015],
  [-.051,.343,.298,-.001],[.083,.352,.308,-.01],[.207,.331,.299,-.020],[.301,.271,.252,-.022],
  [.378,.181,.164,-.024],[.417,.013,.012,-.024]
];
const sweater=[
  [1.274,.237,.154,.001],[1.310,.266,.17,0],[1.381,.29,.186,.006],[1.49,.276,.184,.007],
  [1.69,.294,.197,.006],[1.86,.326,.196,.008],[1.981,.342,.166,0],[2.04,.245,.138,-.006],[2.085,.117,.10,0]
];
function front(rings,x,y) {
  const [width,depth,z]=radialProfile(rings,y);
  return z+depth*Math.sqrt(Math.max(.015,1-(x/width)**2));
}
function addFace(head) {
  const draw=(tone,rows,depth)=>faceBand(head,tone,rows,depth,(x,y)=>front(skull,x,y));
  for(const side of [-1,1]) {
    const mirrored=(tone,rows,depth)=>draw(tone,rows.map(([x,h,l])=>[side*x,h,l]),depth);
    // Scale the eye artwork around each iris before projecting it onto the curved face.
    const eye=(tone,rows,depth)=>mirrored(tone,rows.map(([x,top,bottom])=>[
      .153+(x-.153)*.82, top*.76, bottom*.76
    ]),depth);
    eye(c.ivory,[[.034,-.009,-.013],[.067,.038,-.047],[.122,.062,-.077],[.187,.070,-.078],[.243,.062,-.055],[.278,.041,.006],[.286,.037,.032]],.006);
    eye(c.iris,[[.084,.032,.018],[.092,.052,-.029],[.112,.062,-.055],[.147,.067,-.072],[.182,.067,-.069],[.202,.066,-.052],[.213,.061,-.02],[.215,.058,.03]],.010);
    eye(c.amber,[[.102,-.039,-.043],[.130,-.043,-.065],[.158,-.033,-.072],[.184,-.034,-.062],[.202,-.041,-.045]],.012);
    eye(c.ink,[[.134,.057,.037],[.148,.063,-.020],[.166,.062,-.020],[.176,.057,.022]],.014);
    eye(c.ivory,[[.138,.039,.020],[.149,.051,.014],[.158,.047,.014],[.162,.038,.026]],.017);
    eye(c.ink,[[.03,-.010,-.024],[.065,.048,.026],[.121,.082,.056],[.193,.096,.066],[.243,.089,.055],[.276,.071,.029],[.298,.069,.056],[.313,.077,.075]],.02);
    eye(c.ink,[[.236,-.051,-.057],[.253,-.043,-.049],[.268,-.032,-.036]],.013);
    mirrored(c.hairShade,[[.066,.136,.124],[.119,.161,.144],[.167,.172,.157],[.214,.169,.162],[.245,.153,.150]],.010);
    for(let j=0;j<3;j++){const x=.183+j*.027;mirrored(c.cheek,[[x,-.101,-.105],[x+.015,-.082,-.087]],.008);}
  }
  draw(c.cheek,[[-.012,-.105,-.110],[.002,-.100,-.121],[.013,-.104,-.108]],.008);
  draw(c.ink,[[-.095,-.163,-.168],[-.063,-.163,-.202],[-.012,-.156,-.235],[.032,-.150,-.229],[.067,-.143,-.199],[.094,-.139,-.145]],.011);
  draw(0xec9692,[[-.061,-.190,-.194],[-.024,-.184,-.221],[.011,-.177,-.224],[.046,-.180,-.205],[.062,-.183,-.188]],.014);
}

// The bob is one continuous volume from the crown to its scalloped hem. Longer
// side panels frame the cheek without hiding the eyes in the three-quarter view.
const bobProfile=[
  [-.393,.309,.223,-.036],[-.33,.380,.293,-.037],[-.24,.414,.325,-.038],
  [-.07,.419,.352,-.035],[.095,.411,.371,-.025],[.227,.369,.341,-.027],
  [.325,.301,.277,-.029],[.402,.191,.178,-.031],[.449,.083,.073,-.030],[.458,.003,.003,-.03]
];
function hairPoint(angle,y,offset=0) {
  const [w,d,z]=radialProfile(bobProfile,y);
  return [(w+offset)*Math.sin(angle),y,z+(d+offset)*Math.cos(angle)];
}
function hairEdge(angle) {
  const a=Math.acos(Math.cos(angle));
  const fringe=1-smooth(a,.58,1.06);
  return mix(-.345,.140,fringe)+(.010+.017*fringe)*Math.sin(angle*15+.6)
    +.018*Math.cos(angle*11)-.028*Math.sin(angle*3);
}
function addBob(part,joint,head) {
  const hair=joint(head,zero);
  // Rolled-under tips give the bottom edge thickness from a low viewpoint.
  const cap=surface(130,26,(u,v)=>{
    const a=u*tau,edge=hairEdge(a);
    return v<.037?hairPoint(a,edge+.018,-.068):hairPoint(a,mix(edge,.458,(v-.037)/.963));
  });
  part(hair,cap,c.hair,zero,unit,false);
  function streak(tone,a0,a1,lower,upper,width) {
    const shape=surface(4,15,(u,v)=>{
      const spread=Math.sin(Math.PI*v)**.72*width;
      return hairPoint(mix(a0,a1,v)+(u-.5)*spread,mix(lower,upper,v),.005);
    });
    pigment(hair,shape,tone);
  }
  for(const a of [-2.2,-1.5,-1.01,-.47,.12,.57,1.10,1.76,2.5])
    streak(c.hairShade,a+.17,a-.17,hairEdge(a)+.055,.423,.052);
  streak(c.shine,-.84,-.59,.208,.390,.190);
  streak(c.shine,-.54,-.45,.281,.360,.07);
  streak(c.shine,1.03,.67,.233,.386,.085);
  // A small, convex enamel barrette follows the temple around the head.
  const pinGeometry=surface(24,5,(u,v)=>{
    const a=.40+.61*u,half=.031*Math.sqrt(Math.max(0,1-(2*u-1)**2));
    return hairPoint(a,.202+.026*u+(v*2-1)*half,.015);
  });
  pigment(hair,pinGeometry,c.clipEdge);
  pigment(hair,surface(24,5,(u,v)=>{
    const a=.417+.58*u,half=.025*Math.sqrt(Math.max(0,1-(2*u-1)**2));
    return hairPoint(a,.207+.026*u+(v*2-1)*half,.020);
  }),c.clip);
  pigment(hair,surface(10,2,(u,v)=>hairPoint(.58+.245*u,.214+.010*u+(v-.5)*.008*Math.sin(Math.PI*u),.025)),c.clipEdge);
  return hair;
}

// Vertex-coloured plaid survives baking the racing driver into a single mesh.
const tartanInk=new THREE.MeshBasicMaterial({color:0xffffff,vertexColors:true,side:THREE.DoubleSide});
const tartanColors=[0x1c4737,0x2a674c,0x487e57,0x8ca271].map(color=>new THREE.Color(color));
function plaidPatch(parent,point) {
  const vertices=[],colors=[],indices=[],n=16;
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const k=vertices.length/3,warp=i%8===2||j%8===2,slender=i%8===5||j%8===5;
    const tone=tartanColors[warp?(i%8===2&&j%8===2?3:2):slender?0:1];
    for(const [x,y] of [[i,j],[i+1,j],[i,j+1],[i+1,j+1]]){
      vertices.push(...point(x/n,y/n));colors.push(tone.r,tone.g,tone.b);
    }
    indices.push(k,k+1,k+2,k+1,k+3,k+2);
  }
  const geo=new THREE.BufferGeometry();
  geo.setIndex(indices);geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geo.computeVertexNormals();
  parent.add(new THREE.Mesh(geo,tartanInk));
}
function addUniform(part,oval,body) {
  shell(part,body,c.cream,sweater);
  const depth=(x,y)=>front(sweater,x,y);
  shell(part,body,c.knit,[[1.273,.238,.156,.001],[1.284,.248,.161,.002],[1.313,.268,.172,.001]]);
  // Sample down the knit as well as across it to follow the chest and V-neck.
  pigment(body,surface(22,24,(u,v)=>{
    const y=mix(1.688,2.077,v),x=(2*u-1)*.153*v;
    return [x,y,depth(x,y)+.016];
  }),c.shirt);
  for(const s of [-1,1]) {
    faceBand(body,c.knit,[[0,1.696,1.645],[s*.084,1.823,1.771],[s*.161,2.039,1.996]],.014,depth);
    faceBand(body,c.ivory,[[s*.004,2.081,2.052],[s*.081,2.08,1.938],[s*.155,2.041,2.024]],.022,depth);
    plaidPatch(body,(u,v)=>{
      const x=s*(.018+.133*u),y=1.973-.019*u+(v*2-1)*(.021+.046*u-.014*u*u);
      return [x,y,depth(x,y)+.055+.031*Math.sin(Math.PI*u)+.010*v];
    });
    plaidPatch(body,(u,v)=>{
      const x=s*(.018+.061*v+.055*u),y=1.964-.176*v+.015*u*v;
      return [x,y,depth(x,y)+.037+.010*Math.sin(v*Math.PI)];
    });
  }
  oval(body,c.forest,[0,1.973,.239],[.037,.039,.027]);
  for(const y of [1.385,1.52,1.655])oval(body,c.button,[0,y,depth(0,y)+.011],[.019,.019,.009]);
}
function addSatchel(part,joint,body) {
  // The strap wraps over one shoulder and returns down the back to the side bag.
  const anchors=[[.30,1.43,.13],[.240,1.59,.153],[.171,1.84,.184],[.21,2.012,.125],
    [.226,2.052,.005],[.226,2.005,-.125],[.221,1.81,-.167],[.286,1.56,-.153],[.30,1.43,-.106]];
  const path=new THREE.CatmullRomCurve3(anchors.map(a=>new THREE.Vector3(...a)));
  const strap=surface(3,48,(u,v)=>{
    const p=path.getPoint(v);return [p.x+.058*(u-.5),p.y,p.z];
  });
  pigment(body,strap,c.bag);
  const bag=joint(body,[.313,1.302,-.035]);
  const shape=new THREE.Shape();
  shape.moveTo(-.165,-.139);shape.quadraticCurveTo(-.218,-.138,-.218,-.085);
  shape.lineTo(-.208,.111);shape.quadraticCurveTo(-.207,.15,-.156,.15);
  shape.lineTo(.164,.15);shape.quadraticCurveTo(.209,.15,.210,.10);
  shape.lineTo(.219,-.081);shape.quadraticCurveTo(.22,-.139,.165,-.139);shape.closePath();
  const pouch=part(bag,new THREE.ExtrudeGeometry(shape,{depth:.077,bevelEnabled:true,bevelSize:.014,bevelThickness:.014,bevelSegments:2}),c.bag,zero,unit,false);
  pouch.rotation.y=Math.PI/2;
  const pocket=part(bag,new THREE.ExtrudeGeometry(shape,{depth:.016,bevelEnabled:false}),c.seam,[.098,-.015,0],[.83,.62,1],false);
  pocket.rotation.y=Math.PI/2;
  return bag;
}

function addPleatedSkirt(part,skirt,legs){
  const columns=120,rows=9;
  const geo=surface(columns,rows,(u,v)=>{
    const a=tau*u,fold=Math.cos(12*a+.1),height=Math.max(0,(v*rows-1)/(rows-1));
    const flair=(1-height)**2,radius=v===0?.001:mix(.353,.243,height)+.023*flair*fold;
    return [radius*Math.sin(a),-.482*(1-height)+.010*flair*fold+(v===0?.034:0),radius*.82*Math.cos(a)-.012];
  });
  const cloth=part(skirt,geo,c.navy,zero,unit,false),base=geo.attributes.position.array.slice();
  const sideMix=[],lift=[],forward=[],spread=[];
  for(let row=0;row<=rows;row++)for(let col=0;col<=columns;col++){
    const a=tau*col/columns,height=Math.max(0,(row-1)/(rows-1)),hem=1-height;
    const frontness=row===0?.5:(1+Math.cos(a))*.5;
    sideMix.push(row===0?.5:smooth(Math.sin(a),-.48,.48));
    // Knees sit above the hip line in the deepest crouch. The seam rises
    // over both thighs and the lower pleats fall just past their fronts.
    lift.push(hem*(.095+.365*frontness)+.042*Math.sin(hem*Math.PI)*frontness);
    forward.push(hem*(.110+.296*frontness));
    spread.push(row===0?0:.052*hem*Math.sin(a));
  }
  let previousLeft=0,previousRight=0;
  return ()=>{
    // Past a normal stride the pleats lay over the knees and close underneath.
    const bend=leg=>Math.round(40*smooth(-leg.rotation.x,.38,1.33))/40;
    const left=bend(legs[0].leg),right=bend(legs[1].leg);
    if(left===previousLeft&&right===previousRight)return;
    previousLeft=left;previousRight=right;
    // Combat gives each rig a private copy of its geometry after construction.
    const geometry=cloth.geometry,positions=geometry.attributes.position;
    for(let i=0;i<positions.count;i++){
      const weight=mix(left,right,sideMix[i]);
      positions.setX(i,base[i*3]+weight*spread[i]);
      positions.setY(i,base[i*3+1]+weight*lift[i]);
      positions.setZ(i,base[i*3+2]+weight*forward[i]);
    }
    positions.needsUpdate=true;geometry.computeVertexNormals();geometry.computeBoundingSphere();
  };
}

export function createSchoolgirl({part,joint}) {
  const root=new THREE.Group(),body=joint(root,zero),arms=[],legs=[];
  const oval=(parent,color,position,scale)=>part(parent,sphere,color,position,scale,false);
  const cloth=(parent,color,profile)=>shell(part,parent,color,profile);
  for(const side of [-1,1]){
    const leg=joint(body,[side*.15,1.21,0]),shin=joint(leg,[0,-.535,.005]),foot=joint(shin,[0,-.536,.01]);
    cloth(leg,c.skin,[[-.555,.094,.099,.008],[-.482,.105,.113,.014],[-.308,.116,.126,0],[-.17,.095,.105,0],[-.069,.053,.073,0],[.029,.018,.033,0]]);
    cloth(shin,c.skin,[[-.48,.058,.066,.010],[-.334,.075,.081,-.006],[-.158,.106,.116,-.023],[-.048,.098,.104,0],[.042,.092,.094,0]]);
    cloth(shin,c.shirt,[[-.548,.072,.079,.008],[-.482,.070,.079,0],[-.378,.083,.091,-.004],[-.357,.086,.092,-.006]]);
    oval(foot,c.sole,[0,-.119,.071],[.105,.026,.177]);
    oval(foot,c.leather,[0,-.075,.074],[.104,.068,.176]);
    oval(foot,0x75554a,[0,-.039,.107],[.099,.044,.054]);
    legs.push({leg,shin,foot});
  }
  const skirt=joint(body,[0,1.325,0]);
  const poseSkirt=addPleatedSkirt(part,skirt,legs);
  addUniform(part,oval,body);
  oval(body,c.skin,[0,2.128,0],[.109,.153,.106]);
  for(const s of [-1,1]){
    const shoulder=joint(body,[s*.34,1.995,0]),elbow=joint(shoulder,[0,-.375,.009]),hand=joint(elbow,[0,-.355,.014]);
    cloth(shoulder,c.cream,[[-.394,.093,.103,0],[-.286,.110,.122,0],[-.124,.129,.137,0],[.005,.126,.137,0],[.072,.071,.081,0],[.086,.008,.009,0]]);
    cloth(elbow,c.cream,[[-.292,.077,.081,.008],[-.251,.104,.109,.004],[-.087,.112,.123,0],[.017,.102,.113,0]]);
    cloth(elbow,c.knit,[[-.322,.073,.077,.01],[-.298,.079,.083,.009],[-.267,.085,.094,.005]]);
    oval(hand,c.skin,[0,.010,0],[.058,.091,.043]);
    oval(hand,c.skin,[-s*.045,-.012,.028],[.024,.051,.022]);
    for(let j=0;j<4;j++)oval(hand,c.skin,[(j-1.5)*.024,-.068+.007*Math.abs(j-1),.004],[.017,.043-.005*Math.abs(j-1),.019]);
    arms.push({shoulder,elbow,hand});
  }
  const bag=addSatchel(part,joint,body),head=joint(body,[0,2.54,.013]);
  cloth(head,c.skin,skull);addFace(head);
  const bob=addBob(part,joint,head);
  head.traverse(o=>{if(o.isMesh)o.receiveShadow=false;});
  const rig={type:'schoolgirl',rosterId:'schoolgirl',root,body,head,arms,legs,skirt,bob,bag,poseSkirt,carry:'workshop'};
  rig.setCarry=mode=>{
    rig.carry=mode;bag.visible=mode!=='racing';
    bag.position.set(mode==='fps'?.278:.313,1.302,mode==='fps'?-.085:-.035);
  };
  return rig;
}

const wrist=new THREE.Vector3(),strapElbow=new THREE.Vector3(.85,-.90,.3),waveElbow=new THREE.Vector3(-1,-.2,.53);
const palm=new THREE.Quaternion(),palmEuler=new THREE.Euler();
export function animateSchoolgirl(rig,motion,time){
  const step=motion==='walk'?Math.sin(time*6.4):0;
  const impact=motion==='hit'?Math.max(0,Math.sin(time*3.5))**3:0;
  const t=time%3.0,wave=motion==='victory'?smooth(t,.06,.49)*(1-smooth(t,1.85,2.40)):0;
  const swing=Math.sin(t*11.5)*wave,breath=Math.sin(time*1.8);
  rig.body.position.y=.027*Math.abs(step)+.004*breath+.018*wave;
  rig.body.rotation.set(.023-impact*.13,0,-step*.021);
  rig.head.rotation.set(.002+.018*breath-impact*.04,.095+.03*breath-.06*wave,-.052+.025*step+.06*wave);
  rig.bob.rotation.set(.018*step,0,.024*step-.023*impact);
  rig.skirt.rotation.set(.022*Math.abs(step),.036*step,step*.025);
  rig.bag.rotation.set(step*.10,0,-.07+.024*step);
  for(let i=0;i<2;i++){
    const s=i?1:-1,{leg,shin,foot}=rig.legs[i],{shoulder,elbow,hand}=rig.arms[i];
    leg.rotation.set(-s*step*.40,0,0);shin.rotation.set(Math.max(0,s*step)*.37,0,0);foot.rotation.set(-.095*Math.max(0,s*step),0,0);
    shoulder.rotation.set(s*step*.29-.042,0,s*.083);elbow.rotation.set(-.13,0,0);hand.rotation.set(0,0,0);
  }
  if(rig.carry==='workshop')reachMasterHand(rig.arms[1],wrist.set(.175,1.79+.018*step,.222),strapElbow);
  if(rig.carry==='workshop')rig.poseSkirt();
  if(wave>0){
    const arm=rig.arms[0];
    reachMasterHand(arm,wrist.set(-.55+.081*swing,2.39+.029*Math.abs(swing),.219),waveElbow,wave);
    palm.setFromEuler(palmEuler.set(.15,.12,Math.PI+.23*swing));
    arm.hand.quaternion.slerp(wristPalm(arm,palm),wave);
  }
}
const localPalm=new THREE.Quaternion();
function wristPalm(arm,worldPalm){
  return localPalm.copy(arm.shoulder.quaternion).multiply(arm.elbow.quaternion).invert().multiply(worldPalm);
}
