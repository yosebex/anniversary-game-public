import * as THREE from './vendor/three.module.js';
import {faceBand,radialProfile,shell,surface} from './character-surfaces.js';
import {reachMasterHand} from './hidden-master.js';

const c={
  skin:0xb9714e,ear:0x8c4936,ink:0x241c20,white:0xfff5e6,amber:0xa86123,
  blond:0xe9c16f,blondLight:0xf4d386,roots:0x211e24,side:0x302b30,
  mouth:0x352023,tongue:0xd9897d,gold:0xf4bd34,goldLight:0xffda66,
  tee:0x27252c,jacket:0xf5f2eb,rib:0xdbd9d3,zip:0x8e9294,
  pants:0x373941,cuff:0x2d2f36,shoe:0xf3f0df,sole:0x62636b
};
const zero=[0,0,0],one=[1,1,1],tau=2*Math.PI;
const ball=new THREE.SphereGeometry(1,18,12),link=new THREE.TorusGeometry(1,.31,6,14);
let chainMeshes;
const mix=THREE.MathUtils.lerp,smooth=THREE.MathUtils.smoothstep;
const vec=(x,y,z)=>new THREE.Vector3(x,y,z);

const skull=[
  [-.365,.035,.058,.082],[-.346,.112,.127,.073],[-.285,.215,.184,.046],
  [-.21,.281,.218,.025],[-.114,.301,.257,.017],[-.024,.324,.288,.006],
  [.092,.331,.307,-.002],[.214,.320,.288,-.012],[.31,.276,.241,-.016],
  [.385,.162,.156,-.019],[.416,.009,.010,-.018]
];
const torso=[
  [1.225,.257,.166,.001],[1.29,.292,.18,.005],[1.43,.283,.177,.003],
  [1.62,.30,.193,.005],[1.82,.346,.206,.006],[1.954,.355,.195,0],
  [2.02,.267,.159,-.005],[2.08,.13,.104,-.004]
];
function front(profile,x,y){
  const [w,d,z]=radialProfile(profile,y);
  return z+d*Math.sqrt(Math.max(.01,1-(x/w)**2));
}
function expression(head){
  const draw=(color,points,lift)=>faceBand(head,color,points,lift,(x,y)=>front(skull,x,y));
  for(const s of [-1,1]){
    const tilt=s<0?.008:-.012;
    const eye=(color,points,depth)=>draw(color,points.map(([x,a,b])=>[s*x,a+tilt,b+tilt]),depth);
    eye(c.white,[[.035,.013,.009],[.079,.028,-.002],[.15,.043,-.013],[.212,.045,-.012],[.264,.040,.016],[.273,.039,.036]],.006);
    eye(c.amber,[[.098,.032,.007],[.11,.035,-.005],[.143,.04,-.011],[.174,.042,-.009],[.191,.043,.007],[.193,.043,.027]],.011);
    eye(c.ink,[[.131,.039,.028],[.139,.04,-.001],[.153,.041,-.005],[.161,.041,.025]],.014);
    eye(c.white,[[.146,.031,.02],[.151,.037,.016],[.157,.034,.02],[.161,.030,.025]],.016);
    eye(c.ink,[[.031,.014,.008],[.077,.040,.025],[.151,.056,.039],[.211,.060,.042],[.265,.053,.037],[.28,.050,.045]],.019);
    const brow=s<0
      ? [[.047,.102,.093],[.091,.102,.078],[.155,.135,.105],[.212,.158,.133],[.263,.149,.14]]
      : [[.045,.107,.093],[.085,.108,.083],[.137,.102,.074],[.209,.116,.091],[.256,.128,.117]];
    eye(c.roots,brow,.010);
  }
  draw(c.ear,[[-.019,-.09,-.095],[.008,-.099,-.108],[.029,-.091,-.098],[.045,-.076,-.082]],.008);
  draw(c.mouth,[[-.154,-.138,-.146],[-.132,-.151,-.173],[-.102,-.155,-.196],[-.04,-.157,-.229],[.022,-.151,-.234],[.084,-.144,-.211],[.129,-.135,-.174],[.155,-.126,-.142],[.171,-.12,-.124]],.010);
  draw(c.tongue,[[-.063,-.216,-.219],[-.025,-.211,-.224],[.012,-.207,-.226],[.049,-.204,-.218],[.068,-.203,-.208]],.014);
  draw(c.white,[[-.018,-.162,-.178],[.03,-.157,-.180],[.084,-.150,-.173],[.122,-.143,-.158],[.146,-.137,-.143]],.016);
  // Separate the three gold caps so the jagged edge of the smile reads at thumbnail size.
  for(const [left,right,base] of [[-.127,-.10,-.183],[-.096,-.065,-.193],[-.061,-.024,-.206]]){
    draw(c.goldLight,[[left,-.158,base+.008],[(left+right)/2,-.161,base],[right,-.162,base+.012]],.017);
  }
}

// Taper each lock in its own plane. The two thin strands have depth even in profile.
function lock(part,head,points,widths,color,normal=[0,0,1]){
  const curve=new THREE.CatmullRomCurve3(points.map(p=>vec(...p))),face=vec(...normal);
  const geometry=surface(10,(points.length-1)*4,(u,v)=>{
    const p=curve.getPoint(v),tangent=curve.getTangent(v);
    const across=vec(0,0,0).crossVectors(face,tangent).normalize();
    const out=vec(0,0,0).crossVectors(tangent,across).normalize();
    const t=v*(widths.length-1),i=Math.min(Math.floor(t),widths.length-2);
    const width=mix(widths[i],widths[i+1],t-i);
    return p.addScaledVector(across,width*Math.cos(tau*u)).addScaledVector(out,width*.48*Math.sin(tau*u)).toArray();
  });
  part(head,geometry,color,zero,one,false);
}
function haircut(part,head){
  const rim=a=>{
    const side=Math.sin(a),frontness=.5+.5*Math.cos(a);
    return .116+.154*frontness+.063*side+.016*Math.sin(3*a+.3)
      -.019*Math.max(0,Math.cos(8*a+.35))**3;
  };
  const hairline=a=>{
    const f=Math.cos(a),temple=-.205+.245*smooth(f,-.83,.10);
    return mix(temple,rim(a)+.017,smooth(f,.12,.73));
  };
  part(head,surface(54,9,(u,v)=>{
    const a=mix(.68,tau-.68,u),y=mix(hairline(a),rim(a)+.021,v),[w,d,z]=radialProfile(skull,y);
    const thickness=.014*(1-smooth(y,rim(a),rim(a)+.021));
    return [(w+thickness)*Math.sin(a),y,z+(d+thickness)*Math.cos(a)];
  }),c.roots,zero,one,false);
  const crown=(a,v)=>{
    const base=rim(a),lat=(1-v)*Math.acos((base-.029)/.446),radius=Math.sin(lat);
    const side=Math.sin(a),crest=v*v;
    const x=(.374+.011*Math.cos(a+.7))*radius*side-.042*crest;
    const y=.029+.446*Math.cos(lat)+.030*crest,z=-.009+.363*radius*Math.cos(a)-.039*crest;
    if(y>=skull.at(-1)[0])return [x,y,z];
    // Enclose the asymmetric, wider temple at every height. This also keeps
    // the skin under the blond shell as the camera circles the character.
    const [w,d,cz]=radialProfile(skull,y);
    const expansion=Math.max(1,1/Math.hypot(x/(w+.024),(z-cz)/(d+.024)));
    return [x*expansion,y,cz+(z-cz)*expansion];
  };
  part(head,surface(56,18,(u,v)=>crown(tau*u,v)),c.blond,zero,one,false);
  // The blond top overhangs the clipped hair. Close the lower edge down to
  // the scalp so the temples, forehead and nape read continuously in profile.
  part(head,surface(56,1,(u,v)=>{
    const a=tau*u,edge=crown(a,0),y=rim(a)+.008,[w,d,z]=radialProfile(skull,y);
    return [mix(w*.98*Math.sin(a),edge[0],v),mix(y,edge[1],v),mix(z+d*.98*Math.cos(a),edge[2],v)];
  }),c.blond,zero,one,false);
  // Sweep the longer top over the clipped left temple into a small jagged quiff.
  for(const [a,b,tip] of [[-.55,-1.35,[-.372,.244,.12]],[-.93,-1.75,[-.391,.202,.029]],[-1.32,-2.12,[-.365,.165,-.098]],[-1.76,-2.56,[-.29,.133,-.218]]]){
    lock(part,head,[crown(a,.79),crown(mix(a,b,.45),.64),crown(b,.34),crown(b,.09),tip],[.014,.043,.059,.046,.001],c.blond,[-.84,.45,.3]);
  }
  for(const [a,b] of [[.12,-1.63],[.74,-1.12]]){
    const ridge=[.83,.68,.48,.26,.12].map((v,j)=>{const p=crown(mix(a,b,j/4),v);p[1]+=.004;return p;});
    lock(part,head,ridge,[.002,.012,.018,.012,.001],c.blondLight,[0,1,.45]);
  }
  lock(part,head,[[.132,.371,.197],[.106,.315,.267],[.049,.232,.308],[.024,.145,.321],[.045,.062,.315]],[.010,.027,.023,.016,.001],c.blondLight);
  lock(part,head,[[.189,.335,.176],[.248,.265,.202],[.271,.155,.218],[.278,.043,.205],[.274,-.062,.183]],[.009,.025,.022,.012,.001],c.blond);
  for(const s of [-1,1]){
    lock(part,head,[[s*.308,.139,.09],[s*.326,.035,.110],[s*.317,-.088,.105]],[.029,.035,.004],c.roots,[s,.1,.4]);
    lock(part,head,[[s*.199,-.103,-.187],[s*.207,-.163,-.191],[s*.233,-.212,-.170]],[.039,.040,.001],c.roots,[s,.1,-.4]);
  }
}

function addJacket(part,body){
  const profile=torso.map(([y,w,d,z])=>[y,w+.032,d+.027,z]);
  const edgeAngle=y=>.47+.25*smooth(y,1.28,1.92);
  const panel=(u,v)=>{
    const i=Math.round(v*(profile.length-1)),[y,w,d,z]=profile[i],edge=edgeAngle(y),a=mix(edge,tau-edge,u);
    return [w*Math.sin(a),y,z+d*Math.cos(a)];
  };
  part(body,surface(40,profile.length-1,panel),c.jacket,zero,one,false);
  shell(part,body,c.rib,[[1.217,.281,.177,0],[1.235,.294,.185,.001],[1.315,.316,.203,.004]],.47,tau-.47);
  shell(part,body,c.rib,[[2.018,.201,.159,-.009],[2.073,.177,.145,-.009],[2.129,.154,.134,-.01]],.76,tau-.76);
  for(const s of [-1,1]){
    const trim=surface(2,profile.length-1,(u,v)=>{
      const [y,w,d,z]=profile[Math.round(v*(profile.length-1))],a=s*(edgeAngle(y)+.035*u);
      return [(w+.002)*Math.sin(a),y,z+(d+.003)*Math.cos(a)];
    },s<0);
    part(body,trim,c.zip,zero,one,false);
    const pocket=surface(6,1,(u,v)=>{
      const y=1.39+.155*u+.010*v,x=s*(.235+.052*u);
      return [x,y,front(profile,x,y)+.005];
    },s<0);
    part(body,pocket,c.rib,zero,one,false);
  }
}
function chainGeometry(){
  const path=new THREE.CatmullRomCurve3([
    [0,1.704,.231],[-.085,1.738,.226],[-.149,1.827,.219],[-.165,1.94,.196],
    [-.144,2.03,.137],[-.131,2.078,.031],[-.104,2.073,-.074],[0,2.063,-.116],
    [.104,2.073,-.074],[.131,2.078,.031],[.144,2.03,.137],[.165,1.94,.196],
    [.149,1.827,.219],[.085,1.738,.226]
  ].map(p=>vec(...p)),true);
  const count=32,half=path.getLength()/count*.595,scale=vec(half,half*.69,half*.80);
  const batches=[{positions:[],normals:[],indices:[]},{positions:[],normals:[],indices:[]}];
  const transform=new THREE.Matrix4(),orientation=new THREE.Quaternion(),roll=new THREE.Quaternion(),xAxis=vec(1,0,0);
  const normalMatrix=new THREE.Matrix3(),vertex=vec(0,0,0);
  for(let i=0;i<count;i++){
    const t=i/count,p=path.getPointAt(t),tangent=path.getTangentAt(t).normalize();
    const normal=vec(p.x,.22,p.z).normalize(),up=vec(0,0,0).crossVectors(normal,tangent).normalize();
    const z=vec(0,0,0).crossVectors(tangent,up).normalize();
    orientation.setFromRotationMatrix(transform.makeBasis(tangent,up,z)).multiply(roll.setFromAxisAngle(xAxis,i%2?.84:-.26));
    transform.compose(p,orientation,scale);normalMatrix.getNormalMatrix(transform);
    const batch=batches[i%2],offset=batch.positions.length/3;
    for(let j=0;j<link.attributes.position.count;j++){
      vertex.fromBufferAttribute(link.attributes.position,j).applyMatrix4(transform).toArray(batch.positions,batch.positions.length);
      vertex.fromBufferAttribute(link.attributes.normal,j).applyNormalMatrix(normalMatrix).toArray(batch.normals,batch.normals.length);
    }
    for(const index of link.index.array)batch.indices.push(offset+index);
  }
  return batches.map(({positions,normals,indices})=>{
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    geometry.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
    return geometry.setIndex(indices);
  });
}
function addMic(part,joint,oval,parent){
  const mic=joint(parent,[0,-.012,.031]);
  const metal=(rTop,rBottom,h,y,color)=>part(mic,new THREE.CylinderGeometry(rTop,rBottom,h,16),color,[0,y,0],one,false);
  metal(.035,.026,.260,-.021,0x46464e);metal(.030,.029,.014,-.15,0x24252e);
  metal(.042,.035,.032,.108,0x292a32);
  oval(mic,0x454853,[0,.157,0],[.067,.072,.067]);
  for(const [y,r] of [[.115,.05],[.133,.064],[.156,.068],[.177,.065],[.197,.054]]){
    const stripe=part(mic,new THREE.TorusGeometry(r,.0036,5,16),0x85848a,[0,y,0],one,false);
    stripe.rotation.x=Math.PI/2;
  }
  metal(.069,.069,.010,.155,0x282831);
  return mic;
}
export function createGoldRapper({part,joint}){
  const root=new THREE.Group(),body=joint(root,zero),arms=[],legs=[];
  const oval=(parent,color,position,scale)=>part(parent,ball,color,position,scale,false);
  const cloth=(parent,color,profile)=>shell(part,parent,color,profile);
  cloth(body,c.pants,[[1.147,.247,.14,0],[1.21,.286,.186,0],[1.34,.261,.174,0]]);
  for(const s of [-1,1]){
    const leg=joint(body,[s*.15,1.21,0]),shin=joint(leg,[0,-.535,.005]),foot=joint(shin,[0,-.536,.010]);
    cloth(leg,c.pants,[[-.56,.119,.125,0],[-.48,.14,.144,0],[-.26,.146,.155,0],[-.10,.158,.164,0],[.021,.143,.149,0],[.078,.101,.107,0]]);
    cloth(shin,c.pants,[[-.509,.095,.104,.003],[-.47,.117,.125,.003],[-.39,.121,.132,-.003],[-.16,.135,.147,-.006],[-.033,.134,.145,-.003],[.050,.119,.129,0]]);
    cloth(shin,c.cuff,[[-.518,.095,.106,.003],[-.481,.109,.117,.004],[-.459,.114,.123,0]]);
    oval(foot,c.sole,[0,-.117,.069],[.13,.028,.197]);
    oval(foot,c.shoe,[0,-.074,.077],[.128,.073,.192]);
    oval(foot,c.rib,[0,-.023,.082],[.085,.051,.096]);
    for(let i=0;i<3;i++){
      const seam=oval(foot,c.shoe,[0,.006-i*.008,.074+i*.027],[.059,.007,.012]);seam.rotation.y=(i%2?1:-1)*.26;
    }
    legs.push({leg,shin,foot});
  }
  cloth(body,c.tee,torso);addJacket(part,body);
  // A static chain costs two draws regardless of how many links it has.
  chainMeshes??=chainGeometry();
  chainMeshes.forEach((geo,i)=>part(body,geo,i?c.gold:c.goldLight,zero,one,false));
  oval(body,c.skin,[0,2.134,-.002],[.115,.158,.113]);
  for(const s of [-1,1]){
    const shoulder=joint(body,[s*.34,1.995,0]),elbow=joint(shoulder,[0,-.375,.009]),hand=joint(elbow,[0,-.355,.014]);
    cloth(shoulder,c.jacket,[[-.40,.105,.115,0],[-.32,.125,.137,0],[-.16,.144,.148,0],[-.035,.151,.157,0],[.044,.12,.12,0],[.087,.066,.071,0],[.097,.007,.01,0]]);
    cloth(elbow,c.jacket,[[-.294,.082,.087,.006],[-.264,.109,.118,.007],[-.202,.121,.127,0],[-.065,.122,.132,0],[.058,.108,.122,0]]);
    cloth(elbow,c.rib,[[-.337,.071,.077,.009],[-.313,.079,.085,.009],[-.265,.091,.101,.007]]);
    const fingers=joint(hand,zero);
    oval(hand,c.skin,[0,.001,0],[.068,.083,.049]);
    oval(fingers,c.skin,[-s*.054,-.014,.030],[.029,.049,.025]);
    for(let j=0;j<4;j++) oval(fingers,c.skin,[(j-1.5)*.027,-.064+.007*Math.abs(j-1),.012],[.018,.043-.005*Math.abs(j-1),.021]);
    arms.push({shoulder,elbow,hand,fingers});
  }
  const micHand=arms[1],mic=addMic(part,joint,oval,micHand.hand);
  const grip=joint(micHand.hand,zero);
  for(let i=0;i<4;i++)oval(grip,c.skin,[.006,.038-.027*i,.047],[.045,.017,.021]);
  oval(grip,c.skin,[-.041,.016,.031],[.023,.042,.026]).rotation.z=-.38;
  const head=joint(body,[0,2.54,.013]);
  cloth(head,c.skin,skull);
  for(const s of [-1,1]){
    oval(head,c.skin,[s*.317,-.045,-.003],[.061,.085,.042]);
    oval(head,c.ear,[s*.352,-.047,.016],[.022,.048,.026]);
  }
  expression(head);haircut(part,head);
  head.traverse(node=>{if(node.isMesh)node.receiveShadow=false;});
  const rig={type:'gold-rapper',rosterId:'gold-rapper',root,body,head,arms,legs,mic,carry:'workshop'};
  rig.setCarry=mode=>{
    rig.carry=mode;mic.visible=grip.visible=mode==='workshop';micHand.fingers.visible=!mic.visible;
  };
  rig.setCarry('workshop');return rig;
}

const wrist=vec(0,0,0),bend=vec(.78,-.68,.20),rhythmElbow=vec(-.87,-.62,.13);
const gripOrientation=new THREE.Quaternion(),gripEuler=new THREE.Euler();
export function animateGoldRapper(rig,motion,time){
  const beat=Math.sin(time*5.2),breath=Math.sin(time*1.95),step=motion==='walk'?Math.sin(time*6.3):0;
  const recoil=motion==='hit'?Math.max(0,Math.sin(time*3.3))**3:0,t=time%3.15;
  const cheer=motion==='victory'?smooth(t,.25,.74)*(1-smooth(t,2.14,2.81)):0;
  const offer=cheer*smooth(t,.95,1.40);
  rig.body.position.y=.006*beat+.023*Math.abs(step)-.024*recoil;
  rig.body.rotation.set(.024-.14*recoil,.009*breath,-.025+step*.018-.040*cheer);
  rig.head.rotation.set(-.012+beat*.028-.085*cheer,-.13+.052*breath+.13*cheer,-.076+.020*beat+.048*recoil);
  for(let i=0;i<2;i++){
    const s=i?1:-1,{leg,shin,foot}=rig.legs[i],{shoulder,elbow,hand}=rig.arms[i];
    leg.rotation.set(-s*step*.40+.045*recoil,0,s*.022);
    shin.rotation.set(Math.max(0,s*step)*.41+.07*recoil,0,0);foot.rotation.set(-.080*Math.max(0,s*step),0,0);
    shoulder.rotation.set(s*step*.30-.065-recoil*.21,0,s*.15);elbow.rotation.set(-.22,0,0);hand.rotation.set(0,0,0);
  }
  if(rig.carry!=='workshop')return;
  const arm=rig.arms[1];
  reachMasterHand(arm,wrist.set(.327+.084*offer,2.045+beat*.013+.18*cheer-.13*offer,.315+.044*cheer+.179*offer),bend);
  // Keep the handle in the fist while turning the grille toward the crowd.
  gripOrientation.setFromEuler(gripEuler.set(.12+offer*1.16,-.05,.43-.48*offer));
  arm.hand.quaternion.copy(arm.shoulder.quaternion).multiply(arm.elbow.quaternion).invert().multiply(gripOrientation);
  if(cheer>0)reachMasterHand(rig.arms[0],wrist.set(-.47-.14*offer,1.87+.11*beat,.32+.052*beat),rhythmElbow,cheer);
}
