import * as THREE from './vendor/three.module.js';

const color = {
  shell: 0xcf3477, jacket: 0xc63772, rose: 0xa5245b, cream: 0xf5e8ad,
  rubber: 0x302633, visor: 0x252534, reflection: 0x777b91, metal: 0xb6afbb,
  hair: 0xb92867, hairDark: 0x801a48, skin: 0xffd0b6, cheek: 0xf6b9a2,
  ink: 0x332431, eye: 0x56b7a9, eyeDark: 0x245453, white: 0xfff8ec,
  trousers: 0x373641, sole: 0x2a2633
};

// The same curved surfaces go to the workshop, the combat rig and the baked driver.
function patch(columns, rows, position, reverse = false) {
  const vertices = [], indices = [];
  for (let row = 0; row <= rows; row++) {
    for (let col = 0; col <= columns; col++) {
      vertices.push(...position(col / columns, row / rows));
      if (col === columns || row === rows) continue;
      const a = row * (columns + 1) + col, b = a + 1, c = a + columns + 1, d = c + 1;
      if (reverse) indices.push(a,c,b,b,c,d);
      else indices.push(a,b,c,b,d,c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function ringPoint(angle, ring) {
  const [y,w,d,z=0] = ring;
  return [Math.sin(angle)*w,y,Math.cos(angle)*d+z];
}
function tailored(profile, segments = 32) {
  // Ascending rings: height, half-width, half-depth, forward offset.
  return patch(segments, profile.length - 1, (u,v) => {
    return ringPoint(u * Math.PI * 2, profile[Math.round(v * (profile.length - 1))]);
  });
}

const surfacePaint = new Map();
function paint(parent, value, geometry) {
  if (!surfacePaint.has(value)) surfacePaint.set(value, new THREE.MeshBasicMaterial({color:value}));
  const mesh = new THREE.Mesh(geometry, surfacePaint.get(value));
  parent.add(mesh);
  return mesh;
}

const faceRadius = [.455,.454,.392];
function faceDepth(x, y) {
  return faceRadius[2] * Math.sqrt(Math.max(.015, 1 - (x / faceRadius[0]) ** 2 - (y / faceRadius[1]) ** 2));
}

// Draw each ink shape onto the round cheek in small triangles, including the interior.
function faceShape(head, value, points, lift) {
  const loop = new THREE.CatmullRomCurve3(points.map(([x,y]) => new THREE.Vector3(x,y,0)), true, 'centripetal');
  const center = points.reduce(([x,y], [a,b]) => [x+a/points.length,y+b/points.length], [0,0]);
  const clockwise = THREE.ShapeUtils.isClockWise(points.map(([x,y]) => new THREE.Vector2(x,y)));
  paint(head, value, patch(32, 5, (u,v) => {
    const edge = loop.getPoint(u), x = center[0] + (edge.x - center[0]) * v, y = center[1] + (edge.y - center[1]) * v;
    return [x,y,faceDepth(x,y) + lift];
  }, !clockwise));
}

function drawFace(head) {
  for (const side of [-1,1]) {
    const eye = (value, points, depth) => faceShape(head,value,points.map(([x,y]) => [side * x,y]),depth);
    eye(color.cheek, [[.19,-.144],[.236,-.127],[.302,-.13],[.322,-.144],[.275,-.161],[.226,-.16]], .005);
    eye(color.white, [[.072,.002],[.16,.019],[.309,.038],[.294,-.044],[.213,-.087],[.115,-.07]], .010);
    eye(color.eyeDark, [[.126,.008],[.23,.02],[.229,-.04],[.203,-.071],[.166,-.071],[.133,-.048]], .015);
    eye(color.eye, [[.145,.008],[.215,.017],[.212,-.041],[.192,-.062],[.165,-.055],[.148,-.033]], .019);
    eye(color.ink, [[.164,.018],[.193,.02],[.188,-.018],[.177,-.033],[.166,-.015]], .023);
    eye(color.ink, [[.065,.006],[.126,.028],[.224,.039],[.33,.066],[.31,.029],[.248,.018],[.142,.009],[.076,-.01]], .027);
    eye(color.white, [[.152,.006],[.162,.006],[.161,-.005],[.153,-.005]], .029);
    eye(color.hairDark, [[.095,.106],[.159,.118],[.283,.135],[.256,.118],[.155,.095]], .011);
  }
  faceShape(head,0xda9d85,[[-.013,-.14],[-.001,-.126],[.006,-.131],[.003,-.145]],.006);
  faceShape(head, color.ink, [[-.093,-.222],[-.048,-.24],[.025,-.236],[.093,-.204],[.072,-.231],[.007,-.252],[-.055,-.251]], .012);
}

const shellWidth = .548, shellHeight = .559, shellDepth = .472;
function helmetEnd(angle) {
  const facing = Math.cos(angle);
  const opening = THREE.MathUtils.smoothstep(facing,.12,.85);
  return 2.25 - opening * .87 + .10 * Math.sin(angle) ** 2;
}
function shellPoint(angle, latitude, extra = 0) {
  return [(shellWidth + extra) * Math.sin(latitude) * Math.sin(angle),
    .122 + (shellHeight + extra) * Math.cos(latitude),
    -.028 + (shellDepth + extra) * Math.sin(latitude) * Math.cos(angle)];
}

function buildHelmet(head, {part, tube}) {
  const ring = (u) => (u - .5) * 2 * Math.PI;
  const shell = patch(64,24,(u,v) => {
    const a = ring(u);
    return shellPoint(a, THREE.MathUtils.lerp(helmetEnd(a),.001,v));
  });
  part(head,shell,color.shell,[0,0,0],[1,1,1],false);
  // Seal the open-face shell with a dark rubber liner visible from below.
  const rim = patch(64,2,(u,v) => {
    const a = ring(u), p = shellPoint(a,helmetEnd(a),-.035 * v);
    return [p[0],p[1]-.011*Math.sin(Math.PI*v),p[2]];
  },true);
  part(head,rim,color.rubber,[0,0,0],[1,1,1],false);
  const edge = Array.from({length:65},(_,i) => shellPoint(ring(i/64),helmetEnd(ring(i/64))));
  tube(head,color.rubber,edge,.012);

  // A single stripe runs from the brow, over the crown, and down the back.
  const stripe = patch(8,46,(u,v) => {
    const width = (u-.5)*.51, span = THREE.MathUtils.lerp(1.375,-2.243,v);
    const k = Math.cos(width);
    return [(shellWidth+.002)*Math.sin(width),.122+(shellHeight+.002)*k*Math.cos(span),
      -.028+(shellDepth+.002)*k*Math.sin(span)];
  });
  part(head,stripe,color.cream,[0,0,0],[1,1,1],false);

  function visorPoint(u,v,extra=0) {
    const a = (u-.5)*2.87, temple = Math.sin(a)**2;
    const lower = .085 + .032*temple + .017*Math.cos(2*a);
    const upper = .296 - .055*temple;
    const y = THREE.MathUtils.lerp(lower,upper,v);
    const radius = Math.sqrt(1-((y-.122)/shellHeight)**2);
    return [(.557+extra)*radius*Math.sin(a),y, -.004+(.51+extra)*radius*Math.cos(a)];
  }
  part(head,patch(36,6,visorPoint),color.visor,[0,0,0],[1,1,1],false);
  const visorLip = patch(36,2,(u,v) => {
    const p=visorPoint(u,1);
    return [p[0]*(1-.04*v), p[1]+.007*v, p[2]*(1-.13*v)];
  });
  part(head,visorLip,color.visor,[0,0,0],[1,1,1],false);
  // Smoked visor with a single reflected streak, as in the seated illustration.
  paint(head,color.reflection,patch(4,8,(u,v) => visorPoint(.245 + .042*u + .035*v,v*.92+.04,.002)));
  for (const side of [-1,1]) {
    const pin = part(head,new THREE.CylinderGeometry(.066,.066,.035,20),color.rubber,[side*.535,.168,.032]);
    pin.rotation.z = Math.PI/2;
    const screw = part(head,new THREE.CylinderGeometry(.027,.027,.038,16),color.metal,[side*.54,.168,.032],[1,1,1],false);
    screw.rotation.z = Math.PI/2;
  }
}

export function createPinkRider(tools) {
  const {part,joint,tube,hairLock,block} = tools;
  const root = new THREE.Group(), body = joint(root,[0,0,0]);
  const sphere = new THREE.SphereGeometry(1,24,16);
  const oval = (p,c,at,scale,edge=true) => part(p,sphere,c,at,scale,edge);
  const garment = (p,c,rings) => {
    // Outline scaling pivots around the piece itself, including rings far from the hip.
    const center=(rings[0][0]+rings.at(-1)[0])/2;
    return part(p,tailored(rings).translate(0,-center,0),c,[0,center,0]);
  };
  const legs=[], arms=[];

  garment(body,color.trousers,[[1.11,.16,.14],[1.19,.302,.189],[1.39,.282,.19],[1.41,.1,.1]]);
  for (const side of [-1,1]) {
    const leg = joint(body,[side*.163,1.22,0]);
    garment(leg,color.trousers,[[-.55,.126,.137],[-.47,.152,.154],[-.27,.161,.177],[-.07,.16,.185],[.08,.139,.157]]);
    const shin = joint(leg,[0,-.505,0]);
    garment(shin,color.trousers,[[-.33,.112,.121],[-.295,.142,.131],[-.24,.138,.144],[-.19,.148,.148],[-.07,.145,.142],[.025,.123,.13]]);
    garment(shin,color.shell,[[-.645,.134,.148,.025],[-.54,.109,.11],[-.30,.126,.127],[-.264,.132,.137]]);
    const boot = oval(shin,color.cream,[0,-.594,.083],[.139,.106,.211]);
    boot.rotation.x = .035;
    oval(shin,color.sole,[0,-.668,.082],[.146,.043,.213]);
    const frontPanel = patch(10,8,(u,v) => {
      const a = (u-.5)*(1.68-.24*v), z = .009 + .128*Math.cos(a);
      return [.124*Math.sin(a),-.596+.283*v,z+.012*(1-v)];
    });
    paint(shin,color.cream,frontPanel);
    legs.push({leg,shin});
  }

  const jacketRings=[[1.235,.264,.179],[1.28,.314,.206],[1.35,.324,.217],[1.49,.296,.207],[1.71,.318,.223],[1.86,.366,.228],[1.92,.374,.226],[1.986,.328,.201],[2.044,.159,.137]];
  garment(body,color.jacket,jacketRings);
  garment(body,color.rose,[[1.24,.266,.181],[1.254,.298,.199],[1.295,.314,.207]]);
  tube(body,color.rubber,jacketRings.slice(1).map(([y,,d])=>[0,y,d+.008]),.008);
  for(const side of [-1,1]) {
    const shoulder = joint(body,[side*.345,1.929,0]);
    garment(shoulder,color.jacket,[[-.418,.105,.112],[-.30,.114,.126],[-.15,.14,.144],[-.050,.148,.158]]);
    garment(shoulder,color.cream,[[-.050,.148,.158],[-.007,.147,.152],[.047,.118,.124],[.078,.057,.071],[.080,.001,.001]]);
    const elbow = joint(shoulder,[0,-.379,.012]);
    garment(elbow,color.jacket,[[-.304,.092,.10],[-.257,.118,.121],[-.145,.123,.13],[-.047,.115,.12],[.032,.101,.112]]);
    garment(elbow,color.rose,[[-.333,.083,.089],[-.294,.096,.101],[-.272,.103,.107]]);
    oval(elbow,color.shell,[0,-.381,.025],[.086,.096,.073]);
    for (let j=0;j<4;j++) {
      const x=(j-1.5)*.031;
      oval(elbow,color.skin,[x,-.458+.011*Math.abs(j-1),.048],[.023,.047-.004*Math.abs(j-1),.029],false);
    }
    oval(elbow,color.skin,[-side*.069,-.383,.062],[.027,.048,.033],false);
    arms.push({shoulder,elbow});
    const yokeRings=jacketRings.slice(5);
    const yoke = patch(24,yokeRings.length-1,(u,v) => {
      const a = side*(.57+1.99*u);
      const [y,w,d]=yokeRings[Math.round(v*(yokeRings.length-1))];
      return ringPoint(a,[y,w+.0025,d+.0025]);
    },side<0);
    part(body,yoke,color.cream,[0,0,0],[1,1,1],false);
  }
  garment(body,color.skin,[[2.013,.112,.104],[2.26,.115,.103]]);
  garment(body,color.rose,[[1.997,.164,.139],[2.07,.169,.143],[2.103,.151,.134]]);
  tube(body,color.rubber,[[0,2.012,.145],[.025,1.971,.186]],.015);

  const head = joint(body,[0,2.515,.025]);
  const skin=paint(head,color.skin,sphere);
  skin.scale.set(...faceRadius);
  oval(head,color.hairDark,[0,.012,-.082],[.475,.442,.361]);
  for (const side of [-1,1]) {
    hairLock(head,color.hair,[[side*.36,.18,.07],[side*.421,.02,.14],[side*.409,-.234,.188],[side*.315,-.318,.223]],.087,.073);
    hairLock(head,color.hair,[[side*.33,.01,-.16],[side*.39,-.17,-.205],[side*.446,-.31,-.209],[side*.511,-.32,-.233]],.084,.095);
    hairLock(head,color.hairDark,[[side*.20,-.06,-.27],[side*.27,-.22,-.30],[side*.28,-.352,-.288],[side*.36,-.375,-.28]],.105,.085);
  }
  hairLock(head,color.hair,[[-.12,.32,.18],[-.15,.182,.354],[-.098,.089,.408],[-.033,.053,.411]],.138,.034);
  hairLock(head,color.hair,[[.034,.34,.18],[.062,.226,.344],[.112,.124,.392],[.181,.068,.383]],.128,.031);
  hairLock(head,color.hair,[[-.26,.278,.136],[-.301,.141,.282],[-.344,-.038,.296],[-.320,-.143,.297]],.086,.039);
  drawFace(head);
  const strap = [[-.42,-.17,.095],[-.31,-.313,.114],[-.13,-.411,.112],[.075,-.435,.101],[.277,-.349,.102],[.419,-.172,.09]];
  const chinCurve = new THREE.CatmullRomCurve3(strap.map(p=>new THREE.Vector3(...p)));
  const chinStrap = patch(32,3,(u,v) => {
    const p = chinCurve.getPoint(u);
    return [p.x,p.y+(v-.5)*.068,p.z+.008*Math.sin(Math.PI*v)];
  });
  buildHelmet(head,tools);
  part(head,chinStrap,color.rubber,[0,0,0],[1,1,1],false);
  const buckle = block(head,color.metal,[.197,-.393,.12],[.089,.072,.031]);
  buckle.rotation.z=.36;
  const tongue = block(head,color.rubber,[.197,-.393,.14],[.050,.041,.01]);
  tongue.rotation.z=.36;
  head.traverse(node=>{if(node.isMesh)node.receiveShadow=false;});
  return {root,body,head,arms,legs,type:'pink-rider',rosterId:'pink-rider'};
}

export function animatePinkRider(rig, motion, time) {
  const walk=motion==='walk', victory=motion==='victory';
  const beat=Math.sin(time*6.8), breathe=Math.sin(time*2.1);
  const recoil=motion==='hit' ? Math.max(0,Math.sin(time*3))**4 : 0;
  rig.body.position.y = walk ? Math.abs(beat)*.026 : breathe*.008;
  rig.body.rotation.set(.018-recoil*.17,0,walk ? beat*.019 : -.024);
  rig.head.rotation.set(.042+recoil*.11, -.09+Math.sin(time*.88)*.047, -.045-recoil*.075);
  for (let i=0;i<2;i++) {
    const side=i?1:-1, arm=rig.arms[i], leg=rig.legs[i];
    arm.shoulder.rotation.set(walk ? side*beat*.44 : -.035-recoil*.43,0,side*.12);
    arm.elbow.rotation.set(-.14-recoil*.43,0,0);
    leg.leg.rotation.set(walk ? -side*beat*.39 : 0,0,0);
    leg.shin.rotation.set(walk ? Math.max(0,side*beat)*.38 : 0,0,0);
  }
  // Lift the gloved hand to the helmet for a short victory salute.
  if (victory) {
    const arm=rig.arms[1];
    const lift=THREE.MathUtils.smoothstep(Math.min(time,1),0,.46);
    arm.shoulder.rotation.set(.28*lift,0,.12+2.265*lift);
    arm.elbow.rotation.set(-.14-.10*lift,0,.97*lift);
    rig.head.rotation.z -= .075*lift;
  }
}
