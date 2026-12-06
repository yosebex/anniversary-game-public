import {speedRoutes, buildCourseLandscape} from './race-course-landscape.js?v=warmup-1';
import {lapsPerRound} from './kart-rules.mjs?v=14';

// Distances, elevation and lane offsets are in metres. Karts face their local +Z.
export const raceBarrier=Object.freeze({height:.56,thickness:.22,kerbWidth:.78,face:'#7a8792'});
export const speedRoadPaint=Object.freeze({period:18,dash:6,halfWidth:.14,kerb:5});
export const TRACKS = [
  {id:'harbor', name:'달빛 부두', halfWidth:6.3, sky:'#102849', horizon:'#536a83', fogDistance:245,
    surface:'#3e4a59', shoulder:'#38495a', edge:'#74e0df', curb:'#f08869', ink:'#e7e6da', light:'#c4e2ff', ambient:'#cae3ff',
    knots:[[-42,-26],[-8,-39],[29,-42],[53,-23],[48,2],[25,12],[16,39],[-11,49],[-39,38],[-29,16],[-53,6],[-58,-11]]},
  {id:'orchard', name:'귤빛 고갯길', halfWidth:6.1, sky:'#93cff0', horizon:'#f3ddbc', fogDistance:222,
    surface:'#616166', shoulder:'#a59272', edge:'#f4dc9e', curb:'#da7247', ink:'#fff3d6', light:'#ffedbe', ambient:'#fff0d5',
    knots:[[-37,-37],[-5,-48],[25,-40],[46,-17],[29,-3],[39,18],[56,32],[34,47],[2,38],[-12,18],[-35,26],[-54,9],[-55,-15]]},
  {id:'workshop', name:'장난감 공작소', halfWidth:6.0, sky:'#a6bed0', horizon:'#c3ae98', fogDistance:192,
    surface:'#545b71', shoulder:'#d69b72', edge:'#a0e2ea', curb:'#e28a87', ink:'#fff2cf', light:'#fff1da', ambient:'#f1e5f2',
    knots:[[-44,-31],[-14,-44],[10,-28],[37,-42],[59,-21],[40,2],[54,26],[27,44],[2,36],[-9,12],[-29,12],[-48,32],[-61,9],[-55,-12]]},
  {id:'glacier', name:'별빛 빙하', halfWidth:6.7, sky:'#354c88', horizon:'#a8b9e8', fogDistance:245,
    surface:'#799ec4', shoulder:'#b7cfe2', edge:'#a6fff5', curb:'#9286cd', ink:'#f5fcff', light:'#d9ebff', ambient:'#c6e5ff',
    knots:[[-63,-27],[-32,-56],[4,-52],[38,-64],[68,-41],[42,-16],[21,-8],[38,12],[65,29],[35,55],[4,52],[-12,32],[-29,51],[-59,35],[-68,5]]},
  {id:'metro', name:'네온 순환선', halfWidth:6.4, sky:'#221a45', horizon:'#655382', fogDistance:250,
    surface:'#414359', shoulder:'#48405b', edge:'#63eee0', curb:'#ed64ad', ink:'#f2f1ff', light:'#efbbff', ambient:'#c4baf3',
    knots:[[-69,-32],[-67,-54],[-27,-57],[14,-56],[64,-54],[68,-24],[44,-10],[11,-14],[6,6],[44,15],[54,38],[31,52],[-7,45],[-35,56],[-59,30],[-46,10],[-24,-8],[-54,-10]]}
];

const TAU=Math.PI*2;
export const racePracticeIndex=TRACKS.length;
const practiceTrack={id:'practice',name:'피트 연습장',sky:'#a4d4df',horizon:'#e3e4cd',fogDistance:245,
  surface:'#566068',shoulder:'#a4a99a',edge:'#83d0c3',curb:'#dc825a',ink:'#faf2dc',light:'#fff1cb',ambient:'#e7f3f0'};
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const wrap=(x,n)=>((x%n)+n)%n;
function trackInfo(id) {
  const info=typeof id==='number'?TRACKS[id]:TRACKS.find(t=>t.id===id);
  if(!info) throw new RangeError('Unknown kart track: '+id);
  return info;
}
function ground(info,x,z) {
  if(info.id==='glacier')return 4+2.7*Math.cos(z*.047)+2.0*Math.sin(x*.042+z*.018);
  if(info.id==='metro')return 4.5+2.9*Math.sin((x-z)*.031)+.8*Math.cos(z*.053);
  if(info.id==='orchard')return 1.25+4.2*Math.sin(x*.026+.4)+2.1*Math.cos(z*.042-.8)+1.2*Math.sin((x+z)*.041);
  if(info.id==='workshop')return .2+4.5*Math.exp(-((x-40)**2+(z+22)**2)/330);
  return 1.6+.22*Math.sin(z*.065);
}
function smooth(a,b,c,d,t) {
  // Uniform cubic B-spline. C2 joins keep the wide kerbs from folding at hairpins.
  const u=1-t,t2=t*t,t3=t2*t;
  return (u*u*u*a+(3*t3-6*t2+4)*b+(-3*t3+3*t2+3*t+1)*c+t3*d)/6;
}

// A dense arc-length table keeps the CPU physics and the rendered road coincident.
export function createCourse(id=0) {
  const track=trackInfo(id);
  const soften=track.id==='orchard'?.24:track.id==='workshop'?.17:.05;
  return splineCourse(track,track.knots,soften);
}

// Online team races have their own full-size circuits. The original routes are
// still used by the offline cup and by its saved ghosts.
export function createSpeedCourse(id=0) {
  const theme=id===racePracticeIndex||id===practiceTrack.id?practiceTrack:trackInfo(id), route=speedRoutes[theme.id];
  const course=splineCourse({...theme,halfWidth:route.width},route.knots,0,route);
  const zones=(route.zones??[]).map(zone=>({...zone,from:zone.from*course.length,to:zone.to*course.length}));
  return {...course,laps:theme===practiceTrack?1:lapsPerRound,style:route.style,hills:!!route.hills,zones,
    zoneAt(s){
      const distance=wrap(s,course.length);
      return zones.find(zone=>zone.from<=distance&&distance<zone.to);
    }};
}

function splineCourse(track,raw,soften,route) {
  const knots=raw.map((p,i)=>p.map((n,k)=>(1-2*soften)*n+soften*(raw[wrap(i-1,raw.length)][k]+raw[(i+1)%raw.length][k])));
  const count=knots.length*48, points=[], distances=[0];
  for(let i=0;i<count;i++){
    const section=Math.floor(i/48),t=(i%48)/48;
    const a=knots[wrap(section-1,knots.length)], b=knots[section], c=knots[(section+1)%knots.length], d=knots[(section+2)%knots.length];
    const x=smooth(a[0],b[0],c[0],d[0],t), z=smooth(a[1],b[1],c[1],d[1],t);
    points.push({x,y:route?0:ground(track,x,z),z});
  }
  if(route){
    let perimeter=0;
    for(let i=0;i<count;i++){
      const a=points[i],b=points[(i+1)%count];
      perimeter+=Math.hypot(b.x-a.x,b.z-a.z);
    }
    const scale=route.metres/perimeter;
    for(let i=0;i<count;i++){
      const p=points[i],t=i/count*TAU;
      p.x*=scale;p.z*=scale;
      p.y=4+route.rise*(.61*Math.sin(t*2)+.27*Math.sin(3*t-.8)+.12*Math.cos(6*t+.8));
    }
  }
  for(let i=0;i<count;i++) {
    const a=points[i], b=points[(i+1)%count], prev=points[wrap(i-1,count)];
    distances.push(distances[i]+Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z));
    const n=Math.hypot(b.x-prev.x,b.y-prev.y,b.z-prev.z);
    Object.assign(a,{tx:(b.x-prev.x)/n,ty:(b.y-prev.y)/n,tz:(b.z-prev.z)/n});
  }
  const length=distances[count];
  function sample(distance,lateral=0,out={}) {
    const s=wrap(distance,length);
    let lo=0,hi=count;
    while(lo+1<hi){const mid=(lo+hi)>>>1;if(distances[mid]<=s)lo=mid;else hi=mid;}
    const a=points[lo],b=points[(lo+1)%count],t=(s-distances[lo])/(distances[lo+1]-distances[lo]);
    const dx=a.tx+(b.tx-a.tx)*t, dy=a.ty+(b.ty-a.ty)*t, dz=a.tz+(b.tz-a.tz)*t;
    const horizontal=Math.hypot(dx,dz),n=Math.hypot(horizontal,dy);
    out.tx=dx/n;out.ty=dy/n;out.tz=dz/n;
    // In a right-handed scene viewed towards +Z, the driver's right is -X.
    out.rightX=-dz/horizontal;out.rightZ=dx/horizontal;
    out.x=a.x+(b.x-a.x)*t+lateral*out.rightX;
    out.y=a.y+(b.y-a.y)*t;
    out.z=a.z+(b.z-a.z)*t+lateral*out.rightZ;
    out.yaw=Math.atan2(dx,dz);out.slope=Math.atan2(dy,horizontal);
    return out;
  }
  return {track,length,halfWidth:track.halfWidth,sample};
}

function seeded(seed) {
  return ()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296;};
}

// One geometry per primitive type for the entire environment. Instance colours
// vary independently, including unlit signal lamps, without cloning materials.
function batchBuilder(T,parent) {
  const types={
    box:()=>new T.BoxGeometry(1,1,1),
    round:()=>new T.CylinderGeometry(.5,.5,1,12),
    cone:()=>new T.ConeGeometry(.5,1,12),
    leaf:()=>new T.IcosahedronGeometry(.5,0),
    ball:()=>new T.SphereGeometry(.5,12,8)
  };
  const batches=new Map(),dummy=new T.Object3D(),color=new T.Color();
  function shape(type,x,y,z,w,h,d,c,options={}) {
    const key=type+(options.glow?'_lit':'');
    if(!batches.has(key))batches.set(key,{type,glow:!!options.glow,items:[]});
    dummy.position.set(x,y,z);
    if(options.quat)dummy.quaternion.copy(options.quat);
    else dummy.rotation.set(options.rx||0,options.ry||0,options.rz||0,'YXZ');
    dummy.scale.set(w,h,d);dummy.updateMatrix();
    batches.get(key).items.push([dummy.matrix.clone(),c]);
  }
  function beam(a,b,w,c,d=w,glow=false) {
    const delta=new T.Vector3(b[0]-a[0],b[1]-a[1],b[2]-a[2]),h=delta.length();
    const quat=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),delta.normalize());
    shape('box',(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2,w,h,d,c,{quat,glow});
  }
  function flush(){
    for(const {type,glow,items} of batches.values()){
      const mat=glow?new T.MeshBasicMaterial({color:0xffffff}):new T.MeshStandardMaterial({color:0xffffff,roughness:.88,metalness:.05});
      const mesh=new T.InstancedMesh(types[type](),mat,items.length);
      items.forEach(([m,c],i)=>{mesh.setMatrixAt(i,m);mesh.setColorAt(i,color.set(c));});
      mesh.computeBoundingSphere();parent.add(mesh);
    }
    batches.clear();
  }
  return {shape,beam,flush};
}

// Buffer geometry for continuous, bank-free strips; slopes affect the entire cross section equally.
function roadMesh(T,course,step=.92,sidewalls=false) {
  const group=new T.Group(),pos=[],rgb=[],idx=[], col=new T.Color();
  const {track,length,halfWidth:w,sample}=course, segments=Math.ceil(length/step);
  function point(s,x,h){const p=sample(s,x);return [p.x,p.y+h,p.z];}
  function quad(a,b,c,d,paint) {
    const base=pos.length/3;
    pos.push(...a,...b,...c,...d);col.set(paint);
    for(let n=0;n<4;n++)rgb.push(col.r,col.g,col.b);
    idx.push(base,base+1,base+2,base,base+2,base+3);
  }
  const strip=(s,e,l,r,h,paint)=>quad(point(s,l,h),point(s,r,h),point(e,r,h),point(e,l,h),paint);
  for(let i=0;i<segments;i++){
    const s=i*length/segments,e=(i+1)*length/segments;
    strip(s,e,-w,w,0,course.zoneAt?.((s+e)*.5)?.color??track.surface);
    for(const sign of [-1,1]){
      const band=(a,b,h,c)=>strip(s,e,Math.min(a*sign,b*sign),Math.max(a*sign,b*sign),h,c);
      const kerb=Math.floor(s/(sidewalls?speedRoadPaint.kerb:2.65))%2?track.curb:track.ink;
      if(sidewalls){
        // The server stops the outside wheel at w. Put the rumble strip on
        // its approach and a solid face at that same world coordinate.
        band(w-raceBarrier.kerbWidth,w,.012,kerb);
        const lane=sign*w;
        const h=raceBarrier.height;
        quad(point(s,lane,0),point(e,lane,0),point(e,lane,h),point(s,lane,h),raceBarrier.face);
        band(w,w+raceBarrier.thickness,h,s%20<2.5?track.ink:track.edge);
      }else band(w,w+.75,0,kerb);
      band(sidewalls?w:w+.75,w+1.6,-.04,track.shoulder);
      if (track.id!=='orchard') {
        const z=sign*(w+1.6);
        quad(point(s,z,-.04),point(e,z,-.04),point(e,z,-2.8),point(s,z,-2.8),track.shoulder);
      }
      if(!sidewalls)band(w-.26,w-.13,.014,track.edge);
    }
    if(!sidewalls&&i%12<4)strip(s,e,-.055,.055,.017,track.ink);
  }
  if(sidewalls){
    const {period,dash,halfWidth}=speedRoadPaint;
    // Long centre dashes and short shoulder ticks pass the car at different
    // depths. Both stay anchored in metres, even through the lap seam.
    for(let s=0;s<length;s+=period){
      strip(s,Math.min(s+dash,length),-halfWidth,halfWidth,.021,track.ink);
      const at=s+period/2;
      if(at>=length)continue;
      for(const side of [-1,1]){
        const lane=side*(w-1.38);
        strip(at,Math.min(at+1.25,length),lane-.35,lane+.35,.023,track.ink);
      }
    }
  }
  const check=2*w/16;
  for(let j=0;j<16;j++)for(let k=0;k<2;k++)strip(k*check,(k+1)*check,-w+j*check,-w+(j+1)*check,.031,(j+k)%2?'#ecefe5':'#2b3340');
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3));geo.setIndex(idx);geo.computeVertexNormals();
  group.add(new T.Mesh(geo,new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.92,metalness:.06})));
  return group;
}

function baseSurface(T,group,course){
  const {track}=course;
  if(track.id==='orchard'){
    // A planted verge follows the road height, even across a steep side slope.
    const ring=Array.from({length:160},(_,i)=>course.sample(course.length*i/160));
    const side=240,geo=new T.PlaneGeometry(side,side,70,70);geo.rotateX(-Math.PI/2);
    const attr=geo.attributes.position,colors=[],c=new T.Color(),random=seeded(19);
    for(let i=0;i<attr.count;i++){
      const x=attr.getX(i),z=attr.getZ(i);
      let min=Infinity,roadY=0;
      for(const p of ring){const sq=(p.x-x)**2+(p.z-z)**2;if(sq<min){min=sq;roadY=p.y;}}
      const blend=clamp((Math.sqrt(min)-10)/6,0,1);
      const y=(1-blend)*(roadY-.8)+blend*(ground(track,x,z)-.85);
      attr.setY(i,y);
      c.set((Math.floor((x+5)/9)%2)?'#a7b16d':'#b6bb77');c.multiplyScalar(.91+random()*.09);
      colors.push(c.r,c.g,c.b);
    }
    geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));geo.computeVertexNormals();
    group.add(new T.Mesh(geo,new T.MeshStandardMaterial({vertexColors:true,roughness:1})));
  }else{
    const geo=new T.PlaneGeometry(450,450);geo.rotateX(-Math.PI/2);
    const groundColors={harbor:'#24506b',workshop:'#b79371',glacier:'#89c4e5',metro:'#263453'};
    const mat=new T.MeshStandardMaterial({color:groundColors[track.id],roughness:track.id==='harbor'?.42:.93,metalness:.13});
    const plane=new T.Mesh(geo,mat);plane.position.y=track.id==='workshop'?-.32:-3.5;group.add(plane);
    if(track.id==='harbor')plane.position.y=-1.3;
  }
}

function skyDome(T,track) {
  const top=new T.Color(track.sky), horizon=new T.Color(track.horizon), tint=new T.Color();
  const geo=new T.SphereGeometry(1,36,18), attr=geo.attributes.position, rgb=[];
  for(let i=0;i<attr.count;i++){
    const y=attr.getY(i);
    tint.copy(horizon).lerp(top,Math.pow(clamp(y+.025,0,1),.52));
    rgb.push(tint.r,tint.g,tint.b);
  }
  geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  const sky=new T.Mesh(geo,new T.MeshBasicMaterial({vertexColors:true,side:T.BackSide,fog:false,depthWrite:false}));
  sky.renderOrder=-20;sky.frustumCulled=false;
  // Render at the camera rather than at track origin so a short far plane also works.
  sky.onBeforeRender=(_renderer,_scene,camera)=>{
    sky.position.copy(camera.position);sky.scale.setScalar(camera.far*.92);
    sky.updateMatrixWorld();
  };
  return sky;
}

const finishColors=['#f8faf4','#263642'];
export function forEachGantryTile(halfWidth,draw){
  const edge=halfWidth+1.3,columns=Math.round(2*edge/.88),size=2*edge/columns;
  for(let row=0;row<2;row++)for(let column=0;column<columns;column++){
    const left=-edge+column*size,bottom=4.25+row*size;
    draw(left,left+size,bottom,bottom+size,finishColors[(row+column)%2]);
  }
}

function startGantry(course,b){
  const {sample,halfWidth:w,track}=course;
  const p=sample(0),left=sample(0,-w-1.05),right=sample(0,w+1.05);
  for(const q of [left,right]){
    b.shape('box',q.x,q.y+2.25,q.z,.32,4.5,.46,track.shoulder,{ry:p.yaw});
    b.shape('box',q.x,q.y+.22,q.z,.9,.44,.85,track.curb,{ry:p.yaw});
  }
  forEachGantryTile(w,(left,right,bottom,top,color)=>{
    const q=sample(0,(left+right)/2);
    b.shape('box',q.x,q.y+(bottom+top)/2,q.z,right-left,top-bottom,.52,color,{ry:p.yaw,glow:true});
  });
}

function buildHarbor(course,b){
  const random=seeded(241), {sample,length,halfWidth:w}=course;
  const cream='#e5ccb1', rust='#b5614d', navy='#394c60', teal='#397b87';
  const colors=[rust,'#608a94','#a8aca0','#c38b55',navy];
  // A loose cluster of cargo containers on a separate inner pier.
  b.shape('box',-3,-.28,-2,28,2.8,30,'#566679');
  for(let ix=0;ix<3;ix++)for(let iz=0;iz<4;iz++){
    const x=-13+ix*9.5,z=-13+iz*6.4,tiers=iz%3===1?2:1;
    for(let t=0;t<tiers;t++){
      const y=2.52+t*2.84,c=colors[(ix+iz+t*2)%5];
      b.shape('box',x,y,z,8.6,2.76,3.4,c);
      for(let rib=0;rib<10;rib++)for(const sign of [-1,1])
        b.shape('box',x-3.8+rib*.84,y,z+sign*1.72,.085,2.45,.08,c);
      b.shape('box',x+4.32,y,z,.05,2.25,.08,cream);
    }
  }
  // Dock crane silhouettes frame the outside turn against the night sky.
  for(const [x,z] of [[70,-28],[78,4],[-82,-20]]){
    b.shape('box',x,-.2,z,16,2.6,21,'#596d78');
    for(const off of [-4,4]){
      b.beam([x+off*1.5,1,z-5],[x+off,17,z],.84,rust);
      b.beam([x+off*1.5,1,z+5],[x+off,17,z],.84,rust);
    }
    b.beam([x-12,17,z],[x+12,17,z],1.3,rust);b.beam([x-12,17,z],[x-3,22,z],.42,cream);
    b.beam([x-3,22,z],[x+8,17,z],.42,cream);
    b.shape('box',x-9,13.4,z,.09,7,.09,cream);b.shape('box',x-9,9.7,z,3.1,.4,.8,navy);
    b.shape('box',x+4,17.8,z+1.5,3.4,2.2,2.8,teal);
  }
  const bridgeZ=93;
  b.shape('box',0,6,bridgeZ,276,1.3,5.4,navy);
  for(const x of [-60,0,60]){
    for(const side of [-1,1])b.beam([x+side*3,-1.3,bridgeZ],[x,25,bridgeZ],1.1,cream);
    for(const side of [-1,1])for(let n=1;n<=5;n++)
      b.beam([x,24-(n-1)*1.4,bridgeZ],[x+side*(6+n*3.75),6.5,bridgeZ],.18,'#90c5d7',.18,true);
  }
  for(let i=0;i<38;i++){
    const x=-152+i*8,z=-85-random()*24,h=5+random()*19;
    b.shape('box',x,h/2-1,z,6+random()*3,h,6,navy);
    for(let k=0;k<4;k++)b.shape('box',x-1.75+k*1.1,h*.63,z+3.05,.43,.47,.06,k%2?cream:'#5a99b2',{glow:true});
  }
  const lx=-80,lz=37;
  b.shape('round',lx,.2,lz,11,3.2,11,navy);
  b.shape('round',lx,5,lz,3.8,7.2,3.8,cream);
  b.shape('round',lx,9.5,lz,3.15,2.5,3.15,rust);
  b.shape('round',lx,11.6,lz,3.7,2.4,3.7,cream,{glow:true});
  b.shape('cone',lx,13.3,lz,5,1.8,5,navy);
  for(let i=0;i<44;i++){
    const s=i*length/44,p=sample(s,(i%2===0?1:-1)*(w+1.05));
    b.shape('round',p.x,p.y+.38,p.z,.37,.76,.37,navy);
    if(i%3===0){
      b.shape('round',p.x,p.y+2.55,p.z,.13,5.1,.13,'#8b9ca7');
      b.shape('box',p.x,p.y+5.15,p.z,.66,.18,.76,'#ffdf9e',{ry:p.yaw,glow:true});
    }
  }
  for(let n=0;n<140;n++){
    const x=(random()-.5)*230,z=(random()-.5)*230;
    b.shape('box',x,-1.27,z,.55+random()*3,.025,.08,n%4?'#315a78':'#6b99aa');
  }
  // Sea foam and reflected lamp pools hug the edge of the elevated dock.
  for(let i=0;i<95;i++){
    const p=sample(i*length/95,w+2.2+random()*2.3);
    b.shape('box',p.x,-1.24,p.z,.14,.025,1.0+random()*1.2,i%3?'#53748b':'#6f8e9e',{ry:p.yaw});
  }
}

function buildOrchard(course,b){
  const {track,sample,length,halfWidth:w}=course, random=seeded(437);
  const ring=Array.from({length:180},(_,i)=>sample(i*length/180));
  function clear(x,z,r){return ring.every(p=>(p.x-x)**2+(p.z-z)**2>r*r);}
  for(let j=-7;j<=7;j++)for(let i=-8;i<=8;i++){
    const x=i*10+(j%2)*3.0+random(),z=j*10+random();
    if(!clear(x,z,w+5)||Math.hypot(x-12,z+4)<16||Math.hypot(x+77,z-31)<12)continue;
    const y=ground(track,x,z)-.8, h=2.8+random()*.9;
    b.shape('box',x,y+h/2,z,.46,h,.46,'#755944');
    b.shape('leaf',x,y+h,z,5.6,4.3,4.8,j%2?'#507a45':'#638746',{ry:random()*3});
    b.shape('leaf',x+.72,y+h+.64,z-.35,3.95,3.05,3.75,'#819847',{ry:random()*3});
    for(let n=0;n<6;n++){
      const ang=n*TAU/6+random()*.45;
      b.shape('leaf',x+Math.sin(ang)*2.14,y+h-.5+random()*.76,z+Math.cos(ang)*2.03,.68,.65,.68,n%3?'#ed923b':'#f8b549');
    }
  }
  // Packing shed, with a corrugated pitched roof and stacked fruit crates.
  const sx=12,sz=-4,sy=ground(track,sx,sz)-.85;
  b.shape('box',sx,sy+2.7,sz,12,6.2,8.5,'#e5ceb0');
  b.shape('box',sx-3.14,sy+6.44,sz,7,.43,10.1,'#527b7b',{rz:.29});
  b.shape('box',sx+3.14,sy+6.44,sz,7,.43,10.1,'#527b7b',{rz:-.29});
  b.shape('box',sx,sy+2,sz+4.27,5.2,4.1,.07,'#79634c');
  for(let i=0;i<10;i++){
    const x=sx-6+(i%5)*2.2,z=sz+7+Math.floor(i/5)*1.6;
    b.shape('box',x,sy+.65,z,1.96,1.28,1.35,'#c5985f');
    for(let j=0;j<3;j++)b.shape('ball',x-.59+j*.6,sy+1.35,z,.57,.51,.57,'#f1983a');
  }
  for(let i=0;i<96;i++){
    const s=i*length/96,p=sample(s,w+2.1),q=sample(s+length/96,w+2.1);
    if(i%12>8)continue;
    b.shape('box',p.x,p.y+.54,p.z,.19,1.36,.19,'#986b49');
    for(const h of [.42,.92]) b.beam([p.x,p.y+h,p.z],[q.x,q.y+h,q.z],.13,'#d4af87');
  }
  for(let j=0;j<8;j++){
    const a=TAU*j/8+.16,rad=131+13*random(); const x=Math.sin(a)*rad,z=Math.cos(a)*rad;
    b.shape('leaf',x,-5,z,78+random()*45,26+random()*23,85,j%2?'#829f94':'#9aaa86',{ry:a});
  }
  const wx=-77,wz=31,wy=ground(track,wx,wz)-1;
  b.shape('cone',wx,wy+4.4,wz,5.6,9.5,5.6,'#dec49b');
  b.shape('cone',wx,wy+9,wz,5.1,2.8,5.1,'#a96453');
  for(let i=0;i<4;i++){
    const a=i*Math.PI/2+.42;
    b.beam([wx,wy+8,wz+2],[wx+5.8*Math.sin(a),wy+8+5.8*Math.cos(a),wz+2],.35,'#765746');
    b.shape('box',wx+4*Math.sin(a),wy+8+4*Math.cos(a),wz+2.1,.92,3.4,.24,'#f2d9aa',{rz:-a});
  }
}

function buildWorkshop(course,b){
  const {sample,length,halfWidth:w}=course, colors=['#df7976','#efbc59','#719ab7','#76aa94'];
  // The circuit lives on a wooden workbench; its rear shelves establish the tiny scale.
  for(let i=-10;i<=10;i++) {
    b.shape('box',i*11,-.45,0,10.94,.34,232,i%3?'#c19a78':'#cba786');
    b.shape('box',i*11+4.72,-.25,55,.1,.025,17,'#aa8365');
  }
  for(const z of [-81,77]){
    b.shape('box',0,18,z,176,40,1.3,'#97aeba');
    for(const x of [-73,-28,22,70])b.shape('box',x,14,z-Math.sign(z)*4,1.0,28,8,'#ac876b');
    for(const height of [6,16,26]){
      b.shape('box',0,height,z-Math.sign(z)*4,154,1.05,10.5,'#d2aa81');
      for(let i=0;i<16;i++){
        const x=-67+i*8.7, y=height+2.2, c=colors[(i+Math.floor(height/8))%4], zz=z-Math.sign(z)*5.1;
        if(i%3){
          b.shape('round',x,y,zz,3.35,3.4,3.35,c);b.shape('round',x,y+1.74,zz,3.53,.29,3.53,'#e2dbbe');
          b.shape('round',x,y-.1,zz,3.4,1,3.4,'#efe4ca');
        }else b.shape('box',x,y+.39,zz,5.8,4,4.2,c,{ry:i*.11});
      }
    }
  }
  function spool(x,z,scale,c){
    const y=-.23;
    b.shape('round',x,y+.35*scale,z,5.4*scale,.7*scale,5.4*scale,'#d1b58d');
    b.shape('round',x,y+2.7*scale,z,4.4*scale,4.2*scale,4.4*scale,c);
    b.shape('round',x,y+5*scale,z,5.4*scale,.72*scale,5.4*scale,'#e2c9a2');
    b.shape('round',x,y+5.39*scale,z,1.1*scale,.04,1.1*scale,'#886e59');
    for(let i=0;i<9;i++)b.shape('round',x,y+(1+i*.4)*scale,z,4.51*scale,.075*scale,4.51*scale,c);
  }
  spool(-3,-7,2.1,'#bc717f');spool(9,2,1.25,'#629da6');spool(-82,-19,2.5,'#7888b0');
  function robot(x,z){
    const y=-.23;
    for(const dx of [-2,2]){
      b.shape('box',x+dx,y+1.1,z,3.4,2.2,5,'#466a8b');
      b.shape('box',x+dx,y+3.0,z,2.3,2.4,2.7,'#b4bfbb');
      b.shape('round',x+dx*2.4,y+6.4,z,2.2,4.4,2.2,'#76a4a0',{rz:dx*.08});
    }
    b.shape('box',x,y+6.5,z,6.6,5.4,4,'#70a49d');
    b.shape('box',x,y+11,z,7.3,4.5,4.2,'#dfbb73');
    for(const dx of [-1.7,1.7])b.shape('ball',x+dx,y+11.35,z+2.08,1.22,1.25,.52,'#233e5d');
    b.shape('box',x,y+9.95,z+2.13,2.25,.3,.17,'#7a5a4c');
    b.shape('round',x,y+14,z,.26,2,.26,'#61798c');b.shape('ball',x,y+15.15,z,1.35,1.35,1.35,'#df8282');
  }
  robot(-23,-8);
  // A block tunnel and connecting pegs turn the bench into a built toy course.
  const archS=length*.46, ax=sample(archS), top=ax.y+5.55;
  for(const offset of [-w-1.85,w+1.85]){
    const q=sample(archS,offset);
    for(let j=0;j<4;j++)b.shape('box',q.x,q.y+j*1.4+.67,q.z,1.95,1.31,2.4,colors[(j+(offset>0?0:2))%4],{ry:ax.yaw});
  }
  b.shape('box',ax.x,top+.72,ax.z,w*2+5.7,1.38,2.6,colors[1],{ry:ax.yaw});
  for(let i=-5;i<=5;i++){
    const p=sample(archS,i*1.4);b.shape('round',p.x,top+1.52,p.z,.91,.27,.91,colors[1]);
  }
  for(let i=0;i<7;i++){
    const x=75+i%3*3.8,z=-20+Math.floor(i/3)*4.7,h=12+(i%4)*2.1;
    b.shape('round',x,h*.5,z,2.6,h,2.6,colors[i%4]);
    b.shape('cone',x,h+1.75,z,2.6,3.5,2.6,'#e3c99b');
    b.shape('cone',x,h+3.25,z,.64,1,.64,'#4f5865');
  }
  for(let i=0;i<80;i++){
    if(i%13>6)continue;
    const p=sample(i*length/80,(i%26<13?1:-1)*(w+1.5)), c=colors[Math.floor(i/5)%4];
    b.shape('box',p.x,p.y+.35,p.z,1.12,.78,2.1,c,{ry:p.yaw});
    for(const s of [-.47,.47])b.shape('round',p.x+p.tx*s,p.y+.83,p.z+p.tz*s,.59,.19,.59,c);
  }
}

function buildGlacier(course,b){
  const {sample,length,halfWidth}=course,random=seeded(1412);
  // Prismatic snow caps form the skyline; nearer ice spires mark the outer turns.
  for(let i=0;i<31;i++){
    const a=TAU*i/31,r=105+random()*32,x=Math.cos(a)*r,z=Math.sin(a)*r,h=22+random()*30,w=30+random()*30;
    b.shape('cone',x,h/2-6,z,w,h,w*.88,i%2?'#7888bf':'#8297c2',{ry:a});
    b.shape('cone',x,h*.78-5.8,z,w*.46,h*.46,w*.41,'#e6f7ff',{ry:a});
  }
  for(let i=0;i<65;i++){
    const s=length*i/65,side=i%3?-1:1,p=sample(s,side*(halfWidth+3+random()*2)),h=1.1+random()*3.5;
    b.shape('cone',p.x,p.y+h*.41,p.z,h*.55,h,h*.56,i%3?'#80dbea':'#bcaaef',{rz:side*.2,ry:i});
    if(i%5===0)b.shape('leaf',p.x,p.y-.3,p.z,4.8,1.8,3.6,'#e4f7ff');
  }
  for(const f of [.22,.55,.80]){
    const s=f*length,peak=sample(s,0),y=peak.y+8;
    for(const side of [-1,1]){
      const p=sample(s,side*(halfWidth+1.8)),q=sample(s,side*(halfWidth*.53));
      b.beam([p.x,p.y-1,p.z],[q.x,y,q.z],1.65,'#6cc9dc',2.6);
      b.beam([q.x,y,q.z],[peak.x,y+1,peak.z],1.6,'#baeaf2',2.5);
      for(let n=1;n<4;n++){
        const tip=sample(s,side*n*1.15);
        b.shape('cone',tip.x,y-.48,tip.z,.38,1.6+n*.25,.4,'#c6fdff',{rz:Math.PI});
      }
    }
  }
}

function polarSky(T){
  const vertices=[],rgba=[],indices=[];
  for(let band=0;band<2;band++)for(let j=0;j<=150;j++){
    const t=j/150*TAU,angle=t+.08*band,r=107+band*8+Math.cos(t*4)*2.4,base=28+band*3+Math.sin(t*3.3)*6;
    const fade=.5+.5*Math.cos(t*2.5);
    for(let k=0;k<3;k++){
      const u=k/2,height=base+u*(7+Math.sin(t*5)*2);
      vertices.push(Math.cos(angle+u*.025)*r,height,Math.sin(angle+u*.025)*r);
      const color=new T.Color(k===0?'#72e7dd':k===1?'#a1e2e5':'#b0acff');
      rgba.push(color.r,color.g,color.b,[.025,.54,0][k]*(.45+.55*fade));
    }
    if(j>0){
      const n=band*151*3+j*3;
      indices.push(n-3,n,n-2,n,n+1,n-2,n-2,n+1,n-1,n+1,n+2,n-1);
    }
  }
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));geo.setAttribute('color',new T.Float32BufferAttribute(rgba,4));geo.setIndex(indices);
  return new T.Mesh(geo,new T.MeshBasicMaterial({vertexColors:true,transparent:true,side:T.DoubleSide,depthWrite:false,blending:T.AdditiveBlending}));
}

function buildMetro(course,b){
  const {sample,length,halfWidth}=course,random=seeded(6891);
  const lights=['#67ebdf','#ffa7d1','#c1a6ff','#ffda83'];
  for(let i=0;i<51;i++){
    const a=TAU*i/51,r=91+random()*32,x=Math.cos(a)*r,z=Math.sin(a)*r,h=12+random()*34,w=5+random()*6;
    b.shape('box',x,h/2-3,z,w,h,7,i%2?'#353b63':'#415373',{ry:-a+Math.PI/2});
    for(let floor=3;floor<h-2;floor+=4){
      const glow=lights[(Math.floor(floor)+i)%4];
      b.shape('box',x-Math.cos(a)*3.54,floor-2,z-Math.sin(a)*3.54,w*.8,.42,.11,glow,{ry:-a-Math.PI/2,glow:true});
    }
    if(i%6===0)b.shape('round',x,h+.6,z,.14,6,.14,'#dfb6ff',{glow:true});
  }
  for(let i=0;i<87;i++)for(const side of [-1,1]){
    const s=i/87*length,p=sample(s,side*(halfWidth+.95)),q=sample(s+length/87,side*(halfWidth+.95));
    b.beam([p.x,p.y+.47,p.z],[q.x,q.y+.47,q.z],.17,side<0?'#bc91ff':'#65ddd6',.16,true);
    if(i%3===0)b.shape('box',p.x,p.y+.21,p.z,.27,.9,.33,'#58637d',{ry:p.yaw});
  }
  for(let i=0;i<5;i++){
    const s=(i+.36)*length/5,base=sample(s),top=base.y+5.8;
    for(const side of [-1,1]){
      const foot=sample(s,side*(halfWidth+1.4));
      b.beam([foot.x,foot.y,foot.z],[foot.x,top,foot.z],.52,'#394858');
      b.shape('box',foot.x,foot.y+3,foot.z,.58,3,.6,lights[(i+1)%4],{ry:base.yaw,glow:true});
    }
    b.shape('box',base.x,top,base.z,2*halfWidth+3,.82,.78,'#36465c',{ry:base.yaw});
    for(let k=-4;k<=4;k++){
      const q=sample(s,k*1.28);
      b.shape('box',q.x,top,q.z,.58,.33,.88,lights[i%4],{ry:base.yaw,rz:k%2?.3:-.3,glow:true});
    }
  }
  for(let i=-3;i<=3;i++){
    b.shape('box',i*10,8,13,9.6,2.55,3.4,'#cecee2');
    b.shape('box',i*10,8.3,14.72,8.3,.82,.12,'#5c7bb1',{glow:true});
    b.shape('box',i*10,6.8,13,9.8,.23,3.45,'#ca74b7');
  }
  b.shape('box',0,5.9,13,87,.94,4.2,'#626485');
  for(const x of [-32,0,32])b.shape('box',x,1.2,13,2.8,8,3.1,'#626485');
}

export function buildTrack(T,id=0) {
  const course=createCourse(id), {track}=course, group=new T.Group();
  group.name='kart-track-'+track.id;
  group.add(skyDome(T,track));
  baseSurface(T,group,course);
  group.add(roadMesh(T,course));
  const b=batchBuilder(T,group);
  if(track.id==='glacier')group.add(polarSky(T));
  startGantry(course,b);
  if(track.id==='harbor')buildHarbor(course,b);
  else if(track.id==='orchard')buildOrchard(course,b);
  else if(track.id==='workshop')buildWorkshop(course,b);
  else if(track.id==='glacier')buildGlacier(course,b);
  else if(track.id==='metro')buildMetro(course,b);
  b.flush();
  return finishTrack(T,course,group);
}

export function forEachFinishTile(halfWidth,draw){
  const edge=halfWidth-.22,step=edge/6;
  for(let row=0;row<2;row++)for(let col=0;col<12;col++){
    const lane=-edge+col*step,s=(row-1)*.93;
    draw(s,s+.93,lane,lane+step,finishColors[(row+col)%2]);
  }
}

export function buildSpeedTrack(T,course) {
  const {track}=course,group=new T.Group();
  group.name='team-speed-'+track.id;
  group.add(skyDome(T,track),roadMesh(T,course,2.5,true));
  const b=batchBuilder(T,group);
  startGantry(course,b);
  forEachFinishTile(course.halfWidth,(s,t,left,right,color)=>{
    const p=course.sample((s+t)/2,(left+right)/2);
    b.shape('box',p.x,p.y+.027,p.z,right-left,.022,t-s,color,{ry:p.yaw,rx:-p.slope});
  });
  buildCourseLandscape(T,course,group,b);
  b.flush();
  return finishTrack(T,course,group);
}

function finishTrack(T,course,group){
  const {track}=course;
  group.add(new T.HemisphereLight(track.ambient,track.id==='harbor'?'#494965':'#9a8d76',1.8));
  const sunlight=new T.DirectionalLight(track.light,track.id==='harbor'?1.65:2.0);
  sunlight.position.set(-44,65,-28);group.add(sunlight);
  let disposed=false;
  return {...course,group,background:new T.Color(track.sky),fog:new T.Fog(track.horizon,70,track.fogDistance),
    dispose(){if(disposed)return;disposed=true;group.removeFromParent();group.traverse(n=>{if(n.isMesh){n.geometry.dispose();n.material.dispose();if(n.isInstancedMesh)n.dispose();}});}
  };
}

// The kart is one vertex-coloured mesh, so a field of 20 costs 20 kart draw calls.
export function createKart(T,{color='#61bee5',role='player'}={}) {
  const parent=new T.Group(),p=[],normal=[],rgb=[],c=new T.Color();
  const transform=new T.Object3D(),v=new T.Vector3(),normalMatrix=new T.Matrix3();
  const base={box:new T.BoxGeometry(1,1,1),round:new T.CylinderGeometry(.5,.5,1,12),ball:new T.SphereGeometry(.5,12,8)};
  function part(type,x,y,z,w,h,d,paint,rx=0,rz=0){
    transform.position.set(x,y,z);transform.rotation.set(rx,0,rz);transform.scale.set(w,h,d);transform.updateMatrix();
    normalMatrix.getNormalMatrix(transform.matrix);
    const {index,attributes}=base[type];c.set(paint);
    for(let n=0;n<index.count;n++){
      const i=index.getX(n);
      v.fromBufferAttribute(attributes.position,i).applyMatrix4(transform.matrix);p.push(v.x,v.y,v.z);
      v.fromBufferAttribute(attributes.normal,i).applyNormalMatrix(normalMatrix);normal.push(v.x,v.y,v.z);
      rgb.push(c.r,c.g,c.b);
    }
  }
  const dark='#233443', rubber='#30303a',white='#fff3d6';
  part('box',0,.34,0,1.46,.31,2.28,dark);
  part('box',0,.54,.02,1.47,.34,1.98,color);
  part('box',0,.57,.9,1.1,.35,.8,color,.12);
  part('box',0,.763,.82,.23,.035,.71,white,.12);
  part('box',0,.37,1.19,1.53,.16,.19,'#707f91');
  part('box',0,.58,-.55,.78,.29,.72,dark);
  part('box',0,.77,-.74,.74,.53,.18,dark,-.12);
  part('box',0,.89,-1.02,1.61,.15,.32,color,-.13);
  for(const s of [-1,1]){
    part('box',s*.49,.7,-1.02,.12,.33,.11,dark);
    part('box',s*.55,.5,1.05,.24,.1,.11,'#f8deb0');
    part('box',s*.55,.49,-1.04,.22,.105,.12,'#e47869');
    for(const z of [-.76,.75]){
      part('round',s*.76,.33,z,.66,.32,.66,rubber,0,Math.PI/2);
      part('round',s*.93,.33,z,.34,.055,.34,'#bcc9d0',0,Math.PI/2);
    }
  }
  const helmet=role==='boss'?'#f4c671':role==='enemy'?'#595779':color;
  part('ball',0,.88,-.24,.63,.85,.64,'#526778');
  part('ball',0,1.32,-.19,.81,.78,.82,helmet);
  part('ball',0,1.34,.09,.74,.31,.37,'#263d54');
  part('box',0,1.72,-.19,.13,.035,.33,white);
  for(const s of [-1,1])part('ball',s*.35,.91,.17,.26,.26,.31,white);
  for(const g of Object.values(base))g.dispose();
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(p,3));geo.setAttribute('normal',new T.Float32BufferAttribute(normal,3));geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  const mesh=new T.Mesh(geo,new T.MeshStandardMaterial({vertexColors:true,roughness:.7,metalness:.1}));
  parent.name='kart-'+role;parent.add(mesh);
  return parent;
}
