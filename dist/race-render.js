import * as T from './vendor/three.module.js';
import {buildSpeedTrack,forEachFinishTile,forEachGantryTile,raceBarrier,speedRoadPaint} from './race-track-art.js?v=warmup-1';
import {createRaceVehicle,disposeRaceVehicle,drawRaceSprite} from './race-vehicle.js?v=viewer-roster-12';
import {kartBodyArm,kartBodyWidth,maxRaceSpeed,normalRaceSpeed} from './kart-rules.mjs?v=14';
import {addCircuitSigns,cornerBoards} from './race-circuit-signs.js?v=warmup-1';

import {lockMs,itemBoxRows} from './race-items.mjs?v=race-leader-1';
import {boxPickupScale,createBoxArt,ItemOverlay,kartLift} from './race-item-art.js?v=race-leader-1';

// The cube face spans 80 of its 96 texture pixels. Its drawn width matches
// the 1.52 m pickup body, in addition to the width of the approaching kart.
const boxSize=1.52*96/80;
function courseBoxes(course){
 const rows=itemBoxRows(course);
 return rows.flatMap(({distance,lanes},row)=>lanes.map((lane,laneIndex)=>({distance,row,laneIndex,rows:rows.length,point:course.sample(distance,lane)})));
}
function visibleBoxScale(box,own,course,sight,now,reducedMotion){
 const gap=laneDelta(box.distance,own.distance,course.length);
 const lap=Math.round((own.distance+gap-box.distance)/course.length);
 if(lap<0||lap>=3||gap<-8||gap>=sight)return 0;
 return boxPickupScale(own.boxPickup,lap*box.rows+box.row,box.laneIndex,now,reducedMotion);
}
const colors={blue:'#72d6ff',red:'#ff967d'};
const laneDelta=(s,origin,length)=>((s-origin+length/2)%length+length)%length-length/2;
const unit=v=>Math.max(0,Math.min(1,v));
const angleBetween=(from,to)=>Math.atan2(Math.sin(to-from),Math.cos(to-from));
export function followDriver(frame,course,car,aspect,dt,now=0,reducedMotion=false){
  const road=course.sample(car.distance,car.lane);
  const body=car.heading||0,travel=car.travelHeading??body;
  const seconds=dt??1/60,mix=1-Math.exp(-9*seconds);
  const sliding=car.drifting?1:0;
  frame.slideMix=(frame.slideMix??sliding)+(sliding-(frame.slideMix??sliding))*mix;
  // Follow the nose on a grip turn. Blend towards the travel direction
  // through a deliberate slide, without swinging the camera on a side impact.
  const yaw=road.yaw-body+angleBetween(travel,body)*(.08+.74*frame.slideMix);
  const yawMix=1-Math.exp(-(23-14*frame.slideMix)*seconds);
  frame.yaw=frame.yaw==null?yaw:frame.yaw+angleBetween(frame.yaw,yaw)*yawMix;
  frame.sin=Math.sin(frame.yaw);frame.cos=Math.cos(frame.yaw);
  const speed=unit(car.speed/normalRaceSpeed),overdrive=unit((car.speed-normalRaceSpeed)/(maxRaceSpeed-normalRaceSpeed));
  const speedMix=1-Math.exp(-4.2*seconds);
  frame.pace=(frame.pace??speed)+(speed-(frame.pace??speed))*speedMix;
  const pace=reducedMotion?0:frame.pace;
  const field=reducedMotion?62:59+14*pace+4*overdrive+(car.boosted>now?1.6:0);
  frame.fov=(frame.fov??field)+(field-(frame.fov??field))*speedMix;
  frame.sight=110+95*speed+25*overdrive;
  const chase=(aspect<.9?9.9:8.6)-.75*pace;
  const height=4.35-.65*pace;
  const grade=Math.tan(road.slope||0)*Math.cos(road.yaw-frame.yaw);
  const incline=Math.atan(grade-(height-.30)/(chase+12+2*pace));
  frame.pitch=frame.pitch==null?incline:frame.pitch+(incline-frame.pitch)*mix;
  frame.x=road.x-frame.sin*chase;frame.z=road.z-frame.cos*chase;
  frame.y=road.y-chase*grade+height+kartLift(car,now)*.48;
  return road;
}
const trailLimit=80,trailLife=1100;
class TyreTracks{
 constructor(){this.segments=[];this.previous=null;}
 update(road,car,now){
  while(this.segments.length&&now-this.segments[0].time>trailLife)this.segments.shift();
  const slip=Math.abs(angleBetween(car.travelHeading??car.heading,car.heading));
  if(!car.drifting||car.wallContact||car.airborneUntil>now||car.speed<6||slip<.065){this.previous=null;return;}
  const yaw=road.yaw-car.heading,sin=Math.sin(yaw),cos=Math.cos(yaw);
  const x=road.x-1.10*sin,z=road.z-1.10*cos;
  const prev=this.previous,dist=prev?Math.hypot(prev.x-x,prev.z-z):0;
  if(prev&&dist<.55&&now-prev.time<100)return;
  const edges=[-1.00,-.71,.71,1.00].map(lane=>{
   const px=x-lane*cos,pz=z+lane*sin;
   const height=road.y+((px-road.x)*road.tx+(pz-road.z)*road.tz)*Math.tan(road.slope)+.047;
   return [px,height,pz];
  });
  const point={time:now,x,z,edges};
  if(prev&&now>prev.time&&now-prev.time<140&&dist<(now-prev.time)*maxRaceSpeed*.0015+1){
   this.segments.push({from:prev,to:point,time:now,strength:.35+.45*unit((slip-.065)/.42)});
   if(this.segments.length>trailLimit)this.segments.shift();
  }
  this.previous=point;
 }
 quads(now,paint){
  for(const {from,to,time,strength} of this.segments){
   const opacity=strength*unit((trailLife-now+time)/450);
   for(const edge of [0,2])paint(from.edges[edge],from.edges[edge+1],to.edges[edge+1],to.edges[edge],opacity);
  }
 }
}
function tyreMesh(){
 const geometry=new T.BufferGeometry(),vertices=trailLimit*2*6;
 geometry.setAttribute('position',new T.BufferAttribute(new Float32Array(vertices*3),3).setUsage(T.DynamicDrawUsage));
 geometry.setAttribute('color',new T.BufferAttribute(new Float32Array(vertices*4),4).setUsage(T.DynamicDrawUsage));
 geometry.setDrawRange(0,0);
 const mesh=new T.Mesh(geometry,new T.MeshBasicMaterial({color:'#162131',vertexColors:true,transparent:true,depthWrite:false,side:T.DoubleSide}));
 mesh.frustumCulled=false;return mesh;
}
function chaseOpacity(gap,separation){
  // Fade the trailing car proportionally as it comes between the lens and the
  // driver. Cars alongside and ahead stay solid so the gap is readable.
  return 1-.88*unit((-gap-.1)/1.1)*unit((kartBodyWidth-separation)/.85);
}
function setCarOpacity(entry,opacity){
  if(entry.opacity===opacity)return;
  if(opacity<1&&!entry.faded){
    entry.faded=entry.model.children.map(part=>{
      const solid=part.material,ghost=solid.clone();
      ghost.transparent=true;ghost.depthWrite=false;
      return {part,solid,ghost};
    });
  }
  for(const {part,solid,ghost} of entry.faded??[]){
    ghost.opacity=opacity;part.material=opacity<1?ghost:solid;
  }
  entry.opacity=opacity;
}
function namePlate(car){
  const image=document.createElement('canvas');
  image.width=256;image.height=52;
  const c=image.getContext('2d');
  c.font='bold 26px "Sebang Gothic 2", sans-serif';
  const name=[...String(car.name)].slice(0,12).join(''),width=Math.min(250,c.measureText(name).width+27);
  c.fillStyle='rgba(15,26,45,.86)';c.fillRect((256-width)/2,6,width,39);
  c.fillStyle=car.individualItems?'#e6eef0':colors[car.team];c.fillRect((256-width)/2,6,5,39);
  c.fillStyle='white';c.textAlign='center';c.textBaseline='middle';c.fillText(name,130,26,222);
  const map=new T.CanvasTexture(image);map.colorSpace=T.SRGBColorSpace;
  const sprite=new T.Sprite(new T.SpriteMaterial({map,transparent:true,depthWrite:false}));
  sprite.scale.set(2.85,.58,1);sprite.position.y=2.40;sprite.userData.widthRatio=width/256;
  return sprite;
}
class ChaseView{
  constructor(canvas,course,cars,ownId,effectsCanvas){
    this.renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
    this.canvas=canvas;this.course=course;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.5));
    this.scene=new T.Scene();
    this.camera=new T.PerspectiveCamera(62,1,.12,330);
    this.motionPreference=window.matchMedia('(prefers-reduced-motion: reduce)');
    this.aim=new T.Vector3();this.projected=new T.Vector3();this.effects=new ItemOverlay(effectsCanvas);
    this.load(course,cars,ownId);
  }
  load(course,cars,ownId){
    this.clear();
    this.course=course;this.models=new Map();
    this.art=buildSpeedTrack(T,course);this.scene.add(this.art.group);
    this.decorations=addCircuitSigns(this.scene,course);
    this.scene.background=this.art.background;this.scene.fog=this.art.fog;
    this.follow={};this.tracks=new TyreTracks();this.tyres=tyreMesh();this.scene.add(this.tyres);
    this.shadowGeo=new T.CircleGeometry(1,16);this.shadowGeo.rotateX(-Math.PI/2);
    this.shadowMat=new T.MeshBasicMaterial({color:'#202940',transparent:true,opacity:.36,depthWrite:false});
    this.sparkGeo=new T.ConeGeometry(.19,1,7);this.sparkGeo.rotateX(-Math.PI/2);
    this.sparkMat=new T.MeshBasicMaterial({color:'#ffcb75'});
    this.boxTexture=new T.CanvasTexture(createBoxArt());this.boxTexture.colorSpace=T.SRGBColorSpace;
    this.boxMaterial=new T.SpriteMaterial({map:this.boxTexture,transparent:true,alphaTest:.12});
    this.boxes=courseBoxes(course);
    for(const box of this.boxes){
      const sprite=new T.Sprite(this.boxMaterial);box.sprite=sprite;
      sprite.scale.setScalar(boxSize);sprite.position.set(box.point.x,box.point.y+1.6,box.point.z);this.scene.add(sprite);
    }
    this.syncCars(cars,ownId);
  }
  removeCar({pivot,model,plate,faded}){
    pivot.removeFromParent();disposeRaceVehicle(model);
    for(const {ghost} of faded??[])ghost.dispose();
    if(plate){plate.material.map.dispose();plate.material.dispose();}
  }
  syncCars(cars,ownId){
    const ids=new Set(cars.map(c=>c.id));
    for(const [id,entry] of this.models)if(!ids.has(id)){this.removeCar(entry);this.models.delete(id);}
    for(const car of cars){
      const signature=JSON.stringify([car.team,car.individualItems,car.name,car.model,car.character,car.color,car.bot,car.id===ownId]);
      const old=this.models.get(car.id);if(old?.signature===signature)continue;
      if(old)this.removeCar(old);
      const pivot=new T.Group(),model=createRaceVehicle(car);
      pivot.add(model);
      const shadow=new T.Mesh(this.shadowGeo,this.shadowMat);shadow.scale.set(1.12,1,1.8);shadow.position.y=.012;pivot.add(shadow);
      const sparks=[-.65,.65].map(x=>{const spark=new T.Mesh(this.sparkGeo,this.sparkMat);spark.position.set(x,.25,-1.75);pivot.add(spark);return spark;});
      const plate=car.id!==ownId&&(!car.bot||car.seat==='red-0')?namePlate(car):null;if(plate)pivot.add(plate);
      this.scene.add(pivot);this.models.set(car.id,{pivot,model,sparks,plate,signature});
    }
  }
  draw(cars,own,snapshot,now,dt){
    const width=this.canvas.clientWidth,height=this.canvas.clientHeight;
    if(!width||!height)return;
    if(width!==this.width||height!==this.height){this.width=width;this.height=height;this.renderer.setSize(width,height,false);this.camera.aspect=width/height;this.camera.updateProjectionMatrix();}
    const course=this.course;
    const frame=this.follow,focus=followDriver(frame,course,own,width/height,dt,now,this.motionPreference.matches);
    this.camera.position.set(frame.x,frame.y,frame.z);
    this.aim.set(frame.x+frame.sin,frame.y+Math.tan(frame.pitch),frame.z+frame.cos);
    this.camera.lookAt(this.aim);
    if(Math.abs(frame.fov-this.camera.fov)>.04){this.camera.fov=frame.fov;this.camera.updateProjectionMatrix();}
    this.tracks.update(focus,own,now);
    const marks=this.tyres.geometry.attributes;let count=0;
    this.tracks.quads(now,(a,b,c,d,opacity)=>{
      for(const point of [a,b,c,a,c,d]){
        marks.position.setXYZ(count,...point);marks.color.setXYZW(count,1,1,1,opacity);count++;
      }
    });
    this.tyres.geometry.setDrawRange(0,count);this.tyres.visible=count>0;
    if(count){marks.position.needsUpdate=true;marks.color.needsUpdate=true;}
    this.camera.updateMatrixWorld();const plates=[];
    for(const car of cars){
      const entry=this.models.get(car.id);if(!entry)continue;
      const gap=laneDelta(car.distance,own.distance,course.length);
      // A trailing bumper must never cover the driver's view of the road.
      entry.pivot.visible=gap<Math.max(165,frame.sight)&&gap>-6.1;
      if(!entry.pivot.visible)continue;
      const p=course.sample(car.distance,car.lane),dx=p.x-focus.x,dz=p.z-focus.z;
      const opacity=chaseOpacity(dx*frame.sin+dz*frame.cos,Math.abs(dx*frame.cos-dz*frame.sin));
      setCarOpacity(entry,opacity);
      entry.pivot.position.set(p.x,p.y+.04,p.z);
      entry.pivot.rotation.set(-p.slope,p.yaw-car.heading,(car.steering||0)*unit(car.speed/25)*(car.drifting?.065:.028),'YXZ');
      const lift=kartLift(car,now);
      entry.model.position.y=lift;entry.model.rotation.z=lift*.045;
      const boost=car.boosted>now&&lift===0;
      for(const spark of entry.sparks){
        spark.visible=boost&&gap<32&&opacity>.9;
        if(spark.visible){
          spark.scale.z=1.2+.2*Math.sin(now*.025);spark.position.z=-1.65-spark.scale.z*.5;
        }
      }
      if(entry.plate){
        entry.plate.position.y=2.40+lift;
        const depthSq=(p.x-focus.x)**2+(p.z-focus.z)**2;entry.plate.visible=false;
        if(depthSq<22**2&&opacity>.9){
          const point=new T.Vector3(p.x,p.y+entry.plate.position.y,p.z),distance=point.distanceTo(this.camera.position);point.project(this.camera);
          if(point.z>0&&point.z<1&&Math.abs(point.x)<1&&Math.abs(point.y)<1){
            const unit=height/(2*distance*Math.tan(this.camera.fov*Math.PI/360));
            plates.push({plate:entry.plate,distance,x:(point.x+1)*width/2,y:(1-point.y)*height/2,w:2.85*unit*entry.plate.userData.widthRatio,h:.58*unit});
          }
        }
      }
    }
    const visible=[];
    for(const plate of plates.sort((a,b)=>a.distance-b.distance)){
      if(visible.length===2)break;
      if(visible.some(o=>Math.abs(o.x-plate.x)<(o.w+plate.w)/2+3&&Math.abs(o.y-plate.y)<(o.h+plate.h)/2+2))continue;
      plate.plate.visible=true;visible.push(plate);
    }
    for(const box of this.boxes){
      const pickedScale=visibleBoxScale(box,own,course,frame.sight,now,this.motionPreference.matches);
      box.sprite.visible=pickedScale>0;
      if(box.sprite.visible){
        box.sprite.scale.setScalar(boxSize*pickedScale);
        box.sprite.position.y=box.point.y+1.6+.10*Math.sin(now*.003+box.row);
      }
    }
    this.decorations.update(this.camera);
    this.renderer.render(this.scene,this.camera);
    const scale=height/(2*Math.tan(this.camera.fov*Math.PI/360));
    this.effects.draw(cars,own,course,now,(x,y,z)=>{
      const v=this.projected.set(x,y,z).applyMatrix4(this.camera.matrixWorldInverse),depth=-v.z;
      if(depth<.45)return null;
      return {x:width*.5+v.x*scale/depth,y:height*.5-v.y*scale/depth,k:scale/depth};
    },lockMs,this.motionPreference.matches);
  }
  clear(){
    if(!this.art)return;
    this.decorations?.dispose();this.art.dispose();
    this.tyres.removeFromParent();this.tyres.geometry.dispose();this.tyres.material.dispose();
    for(const entry of this.models.values())this.removeCar(entry);
    for(const box of this.boxes)box.sprite.removeFromParent();
    for(const resource of [this.shadowGeo,this.shadowMat,this.sparkGeo,this.sparkMat,this.boxMaterial,this.boxTexture])resource.dispose();
  }
  destroy(){this.clear();this.renderer.dispose();this.renderer.forceContextLoss();}
}

// A projected road remains playable on systems where the browser disables WebGL.
const bumperOutline=Array.from({length:18},(_,i)=>{
  const back=i>=9,angle=(i%9)*Math.PI/8+(back?Math.PI:0);
  return [Math.cos(angle)*kartBodyWidth/2,Math.sin(angle)*kartBodyWidth/2+(back?-1:1)*kartBodyArm];
});
class CanvasChase{
  constructor(canvas,course,effectsCanvas){
    this.effects=new ItemOverlay(effectsCanvas);this.boxImage=createBoxArt();
    this.canvas=canvas;this.ctx=canvas.getContext('2d');this.motionPreference=window.matchMedia('(prefers-reduced-motion: reduce)');this.load(course);
  }
  load(course){this.course=course;this.follow={};this.tracks=new TyreTracks();this.boards=cornerBoards(course);this.boxes=courseBoxes(course);}
  draw(cars,own,snapshot,now,dt){
    const {canvas,ctx:c,course}=this,w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h)return;
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
    const track=course.track,cam=this.follow;
    const focus=followDriver(cam,course,own,w/h,dt,now,this.motionPreference.matches);
    const {yaw,sin,cos,pitch}=cam,cs=Math.cos(pitch),sn=Math.sin(pitch);
    const f=h*.5/Math.tan(cam.fov*Math.PI/360);
    const horizon=h*.5+f*Math.tan(pitch);
    function worldToCamera(wx,wy,wz){
      const x=wx-cam.x,y=wy-cam.y,z=wz-cam.z,forward=x*sin+z*cos;
      return {x:-x*cos+z*sin,y:y*cs-forward*sn,depth:forward*cs+y*sn};
    }
    const sections=new Map();
    function cameraSpace(s,lane,height=0){
      let q=sections.get(s);
      if(!q){q=course.sample(s);sections.set(s,q);}
      return worldToCamera(q.x+lane*q.rightX,q.y+height,q.z+lane*q.rightZ);
    }
    const project=p=>({x:w*.5+p.x/p.depth*f,y:h*.5-p.y/p.depth*f,k:f/p.depth});
    const grad=c.createLinearGradient(0,0,0,h*.6);grad.addColorStop(0,track.sky);grad.addColorStop(1,track.horizon);c.fillStyle=grad;c.fillRect(0,0,w,h);
    const mountains=track.id==='orchard'||track.id==='glacier';
    c.fillStyle=track.horizon;c.beginPath();c.moveTo(0,horizon);
    const steps=36;
    for(let i=0;i<=steps;i++){
      const angle=yaw+(i/steps-.5)*1.6;
      const height=mountains?(.035+.014*Math.sin(angle*7)+.020*Math.cos(angle*15)):(.012+.028*Math.abs(Math.cos(Math.floor(angle*30)*16)));
      const x=i*w/steps,y=horizon-h*height;
      if(!mountains)c.lineTo(x-w/steps,y);
      c.lineTo(x,y);
    }
    c.lineTo(w,horizon);c.closePath();c.fill();
    c.fillStyle=track.shoulder;c.fillRect(0,horizon,w,h-horizon);
    const near=.45;
    // When facing across the track a road strip can straddle the lens. Clip
    // that strip at the near plane so the foreground still covers the road.
    function paintQuad(points,color){
      c.beginPath();
      let prior=points[3];
      for(const p of points){
        if((p.depth>=near)!==(prior.depth>=near)){
          const u=(near-prior.depth)/(p.depth-prior.depth);
          const edge=project({x:prior.x+(p.x-prior.x)*u,y:prior.y+(p.y-prior.y)*u,depth:near});
          c.lineTo(edge.x,edge.y);
        }
        if(p.depth>=near){const dot=project(p);c.lineTo(dot.x,dot.y);}
        prior=p;
      }
      c.closePath();c.fillStyle=color;c.fill();
    }
    function paint(s,t,left,right,color,leftHeight=0,rightHeight=0){
      paintQuad([cameraSpace(s,left,leftHeight),cameraSpace(s,right,rightHeight),cameraSpace(t,right,rightHeight),cameraSpace(t,left,leftHeight)],color);
    }
    const half=course.halfWidth,nearEnd=Math.ceil((own.distance+42)/2)*2,midEnd=Math.ceil((own.distance+94)/4)*4;
    const farEnd=Math.ceil((own.distance+cam.sight)/4)*4,back=Math.floor(own.distance)-16;
    const {period,dash,halfWidth,kerb}=speedRoadPaint,postEvery=course.length/Math.ceil(course.length/32);
    // Use finer strips near the tyres and longer strips at the horizon. The
    // vanishing point stays beyond two seconds of driving even at boost speed.
    for(let end=farEnd;end>back;){
      const stride=end>midEnd?4:end>nearEnd?2:1;
      const s=end-stride,t=end+.04;end=s;
      const local=(s%course.length+course.length)%course.length;
      const curb=Math.floor(local/kerb)%2?track.curb:track.ink;
      paint(s,t,-half,half,course.zoneAt?.((s+t)*.5)?.color??track.surface);
      for(const side of [-1,1]){
        const wall=side*half;
        const h=raceBarrier.height;
        paint(s,t,wall-side*raceBarrier.kerbWidth,wall,curb);
        paint(s,t,wall,wall,raceBarrier.face,0,h);
        paint(s,t,wall,wall+side*raceBarrier.thickness,local%20<2.5?track.ink:track.edge,h,h);
      }
      const paintBase=s-local%period;
      for(const base of [paintBase,paintBase+period]){
        const from=Math.max(s,base),to=Math.min(t,base+dash);
        if(to>from)paint(from,to,-halfWidth,halfWidth,track.ink,.021,.021);
        const tick=base+period/2,first=Math.max(s,tick),last=Math.min(t,tick+1.25);
        if(last>first)for(const side of [-1,1]){
          const lane=side*(half-1.38);paint(first,last,lane-.35,lane+.35,track.ink,.023,.023);
        }
      }
      const postAt=(Math.ceil(s/postEvery-.45)+.45)*postEvery;
      if(postAt<s+stride)for(const side of [-1,1]){
        const base=cameraSpace(postAt,side*(half+2));if(base.depth<near)continue;
        const post=project(base);
        const thickness=Math.max(1,post.k*.20);c.fillStyle=track.shoulder;
        c.fillRect(post.x,post.y-post.k,thickness,post.k);c.fillStyle=track.ink;
        c.fillRect(post.x,post.y-post.k,thickness,post.k*.22);
      }
    }
    const finishGap=laneDelta(0,own.distance,course.length);
    if(finishGap>-12&&finishGap<cam.sight){
      const line=own.distance+finishGap;
      forEachFinishTile(half,(s,t,left,right,color)=>paint(line+s,line+t,left,right,color,.026,.026));
      function upright(left,right,bottom,top,color){
        paintQuad([cameraSpace(line,left,bottom),cameraSpace(line,right,bottom),cameraSpace(line,right,top),cameraSpace(line,left,top)],color);
      }
      for(const side of [-1,1]){
        const post=side*(half+1.05);
        upright(post-.16,post+.16,0,4.5,track.shoulder);
      }
      forEachGantryTile(half,upright);
    }
    for(const board of this.boards){
      const ahead=laneDelta(board.s,own.distance,course.length);
      if(ahead<-8||ahead>cam.sight)continue;
      const p=worldToCamera(board.x,board.y+1.68,board.z);
      if(p.depth<=near)continue;
      const {x,y,k}=project(p),face=Math.cos(board.yaw-yaw);
      if(face<.2)continue;
      c.save();c.translate(x,y);c.scale(k*face,k);
      c.fillStyle='#273646';c.fillRect(-.09,0,.18,1.68);c.fillRect(-2.3,-.66,4.6,1.32);
      c.fillStyle=track.edge;c.fillRect(-2.3,-.66,4.6,.09);
      c.scale(-board.direction,1);c.fillStyle='#fff8de';
      for(const at of [-1.58,-.52,.54]){
        c.beginPath();c.moveTo(at,-.45);c.lineTo(at+.32,-.45);c.lineTo(at+.77,0);
        c.lineTo(at+.32,.45);c.lineTo(at,.45);c.lineTo(at+.45,0);c.closePath();c.fill();
      }
      c.restore();
    }
    this.tracks.update(focus,own,now);c.fillStyle='#162131';
    this.tracks.quads(now,(a,b,d,e,opacity)=>{
      const dots=[a,b,d,e].map(p=>worldToCamera(...p));
      if(dots.some(p=>p.depth<near))return;
      c.globalAlpha=opacity;c.beginPath();
      for(const p of dots){const screen=project(p);c.lineTo(screen.x,screen.y);}
      c.closePath();c.fill();
    });
    c.globalAlpha=1;
    const sorted=[];
    for(const car of cars){
      const delta=laneDelta(car.distance,own.distance,course.length);
      if(delta>=cam.sight||delta<=-6.1)continue;
      const p=course.sample(car.distance,car.lane),base=worldToCamera(p.x,p.y,p.z);
      if(base.depth>near)sorted.push({car,p,base});
    }
    for(const box of this.boxes){
      const pickedScale=visibleBoxScale(box,own,course,cam.sight,now,this.motionPreference.matches);
      if(!pickedScale)continue;
      const {x,y,z}=box.point,base=worldToCamera(x,y+1.6+.10*Math.sin(now*.003+box.row),z);
      if(base.depth>near)sorted.push({box,base,pickedScale});
    }
    sorted.sort((a,b)=>b.base.depth-a.base.depth);
    for(const {car,p,base,box,pickedScale} of sorted){
        const ground=project(base);
        if(box){
          const size=ground.k*boxSize*pickedScale;
          c.drawImage(this.boxImage,ground.x-size/2,ground.y-size/2,size,size);continue;
        }
        const lift=kartLift(car,now),raised=lift?worldToCamera(p.x,p.y+lift,p.z):base;
        if(raised.depth<near)continue;
        const {k,x,y}=project(raised),body=p.yaw-(car.heading||0),turn=angleBetween(body,yaw);
        const sx=Math.sin(body),cz=Math.cos(body),dx=p.x-focus.x,dz=p.z-focus.z;
        c.save();c.globalAlpha=chaseOpacity(dx*sin+dz*cos,Math.abs(dx*cos-dz*sin));
        if(lift){
          c.beginPath();c.ellipse(ground.x,ground.y,ground.k*1.1,ground.k*.38,0,0,2*Math.PI);c.fillStyle='#15263880';c.fill();
        }
        if(car.boosted>now&&!lift&&c.globalAlpha>.9){
          c.fillStyle='#ffcb75';
          for(const side of [-.65,.65]){
            c.beginPath();
            for(const [offset,tail] of [[-.19,1.65],[.19,1.65],[0,2.85+.2*Math.sin(now*.025)]]){
              const plume=worldToCamera(p.x+(side+offset)*cz-tail*sx,p.y+.25,p.z-(side+offset)*sx-tail*cz);
              if(plume.depth>near){const dot=project(plume);c.lineTo(dot.x,dot.y);}
            }
            c.closePath();c.fill();
          }
        }
        // The flat driver's portrait sits on a bumper projected in the same
        // metre coordinates as WebGL, including at the inside of a hairpin.
        c.beginPath();
        let minX=Infinity,maxX=-Infinity,nearY=-Infinity,count=0;
        for(const [lx,lz] of bumperOutline){
          const pt=worldToCamera(p.x+cz*lx+sx*lz,p.y+.30+lift,p.z-sx*lx+cz*lz);
          if(pt.depth<near)continue;
          const q=project(pt);c.lineTo(q.x,q.y);
          minX=Math.min(minX,q.x);maxX=Math.max(maxX,q.x);nearY=Math.max(nearY,q.y);count++;
        }
        c.closePath();c.fillStyle='#202937';c.fill();
        c.strokeStyle='#73808b';c.lineWidth=Math.max(1,k*.045);c.stroke();
        const front=Math.cos(turn)<0,atlasWidth=front?3.06:2.04;
        const widthScale=count>2?Math.max(.65,Math.min(1.5,(maxX-minX)/(atlasWidth*k))):1;
        const skew=-Math.sin(turn)*(car.drifting?.62:.22);
        if(count>2)c.translate((minX+maxX)*.5-x,nearY-y-.06*k);
        c.transform(widthScale,0,skew,1,x*(1-widthScale)-skew*y,0);
        // The photograph includes transparent margins below the wheels. Seat
        // its visible tyres on the near edge, the same as the untextured kart.
        const spriteY=y-(front?.42:.29)*k;
        if(drawRaceSprite(c,car,x,spriteY,k,front?'front':'rear')){c.restore();continue;}
        c.fillStyle='#1e2432';c.fillRect(x-k*.99,y-k*.50,k*.4,k*.50);c.fillRect(x+k*.6,y-k*.50,k*.4,k*.50);
        c.fillStyle=car.color;c.beginPath();c.moveTo(x-k,y-k*.31);c.lineTo(x-k*.70,y-k*1.00);c.lineTo(x+k*.70,y-k*1.00);c.lineTo(x+k,y-k*.31);c.closePath();c.fill();
        c.fillStyle={yomang:'#88bee6',boss:'#e9c969',elder:'#eee7d7',slime:'#b7a0d5',robot:'#c9824d','pink-rider':'#cb3979','long-cat':'#f6f2e9','mad-scientist':'#e0dfd5','hidden-master':'#d1d1cc',bot:'#dbe0df','bot-enemy':'#343b3e'}[car.character]||colors[car.team];
        if(['bot','bot-enemy','robot'].includes(car.character))c.fillRect(x-k*.39,y-k*1.49,k*.78,k*.68);
        else if(car.character==='long-cat'){
          c.beginPath();
          c.ellipse(x,y-k*1.06,k*.24,k*.37,0,0,Math.PI*2);c.fill();
          c.beginPath();c.ellipse(x,y-k*1.38,k*.26,k*.20,0,0,Math.PI*2);c.fill();
          for(const s of [-1,1]){
            c.beginPath();c.moveTo(x+s*k*.26,y-k*1.40);
            c.lineTo(x+s*k*.22,y-k*1.69);c.lineTo(x+s*k*.05,y-k*1.51);c.fill();
          }
        }
        else if(car.character==='gold-rapper'){
          c.fillStyle='#f6f4ed';c.beginPath();c.ellipse(x,y-k*1.02,k*.36,k*.19,0,0,Math.PI*2);c.fill();
          c.fillStyle='#221e21';c.beginPath();c.ellipse(x,y-k*1.32,k*.25,k*.27,0,0,Math.PI*2);c.fill();
          if(front){
            c.fillStyle='#b77450';c.beginPath();c.ellipse(x,y-k*1.30,k*.20,k*.22,0,0,Math.PI*2);c.fill();
            c.fillStyle='#201f24';c.fillRect(x-k*.10,y-k*1.10,k*.20,k*.17);
            c.strokeStyle='#edb743';c.lineWidth=k*.027;c.beginPath();c.arc(x,y-k*1.08,k*.084,0,Math.PI);c.stroke();
          }
          c.fillStyle='#e9bf68';c.beginPath();c.ellipse(x-k*.018,y-k*1.48,k*.26,k*.13,-.17,0,Math.PI*2);c.fill();
          if(front){c.beginPath();c.moveTo(x-k*.01,y-k*1.52);c.lineTo(x+k*.11,y-k*1.49);c.lineTo(x+k*.045,y-k*1.35);c.fill();}
        }
        else if(car.character==='schoolgirl'){
          c.fillStyle='#eacb92';c.beginPath();c.ellipse(x,y-k*1.01,k*.32,k*.19,0,0,Math.PI*2);c.fill();
          c.fillStyle='#322a30';c.beginPath();c.ellipse(x,y-k*1.31,k*.28,k*.29,0,0,Math.PI*2);c.fill();
          c.fillRect(x-k*.27,y-k*1.34,k*.54,k*.22);
          if(front){
            c.fillStyle='#facab2';c.beginPath();c.ellipse(x,y-k*1.30,k*.19,k*.17,0,0,Math.PI*2);c.fill();
            c.fillStyle='#322a30';c.fillRect(x-k*.19,y-k*1.49,k*.38,k*.10);
            c.fillStyle='#235439';c.fillRect(x-k*.09,y-k*1.06,k*.18,k*.07);
          }
          c.fillStyle='#edb933';c.fillRect(x+(front?.14:-.23)*k,y-k*1.43,k*.10,k*.04);
        }
        else if(car.character==='office-rookie'||car.character==='supply-pilot'){
          c.fillStyle='#91c5f2';c.beginPath();c.ellipse(x,y-k*1.01,k*.33,k*.19,0,0,Math.PI*2);c.fill();
          c.fillStyle='#38231e';c.beginPath();c.ellipse(x,y-k*1.34,k*.26,k*.31,0,0,Math.PI*2);c.fill();
          c.beginPath();c.ellipse(x-k*.19,y-k*1.16,k*.12,k*.24,.32,0,Math.PI*2);c.fill();
          if(front){
            c.fillStyle='#f5b298';c.beginPath();c.ellipse(x+k*.022,y-k*1.29,k*.185,k*.192,0,0,Math.PI*2);c.fill();
            c.fillStyle='#38231e';c.beginPath();c.ellipse(x,y-k*1.49,k*.211,k*.092,-.16,0,Math.PI*2);c.fill();
          }
        }
        else if(car.character==='plaza-pigeon'){
          c.fillStyle='#73999d';c.beginPath();c.ellipse(x,y-k*1.13,k*.265,k*.32,0,0,Math.PI*2);c.fill();
          c.fillStyle='#726182';c.beginPath();c.ellipse(x,y-k*1.04,k*.245,k*.095,0,0,Math.PI*2);c.fill();
          c.fillStyle='#59728a';c.beginPath();c.ellipse(x,y-k*1.40,k*.22,k*.23,0,0,Math.PI*2);c.fill();
          if(front){
            c.fillStyle='#ecd6ab';c.beginPath();c.moveTo(x-k*.07,y-k*1.40);c.lineTo(x+k*.07,y-k*1.40);c.lineTo(x,y-k*1.31);c.fill();
            for(const s of [-1,1]){c.fillStyle='#edaa51';c.beginPath();c.arc(x+s*k*.13,y-k*1.45,k*.035,0,Math.PI*2);c.fill();}
          }
        }
        else if(car.character==='hidden-master'){
          c.beginPath();c.ellipse(x,y-k*1.22,k*.32,k*.26,0,0,Math.PI*2);c.fill();
          if(front){
            c.fillStyle='#d2b097';c.beginPath();c.ellipse(x,y-k*1.16,k*.20,k*.17,0,0,Math.PI*2);c.fill();
          }
          c.fillStyle='#79546c';c.beginPath();c.ellipse(x,y-k*.93,k*.30,k*.085,0,0,Math.PI*2);c.fill();
        }
        else if(car.character==='mad-scientist'){
          c.beginPath();c.ellipse(x,y-k*1.15,k*.28,k*.33,0,0,Math.PI*2);c.fill();
          c.beginPath();c.moveTo(x-k*.04,y-k*1.42);c.lineTo(x+k*.02,y-k*1.81);c.lineTo(x+k*.035,y-k*1.42);c.fill();
          if(front){
            c.fillStyle='#d8b08d';c.beginPath();c.ellipse(x,y-k*1.15,k*.17,k*.24,0,0,Math.PI*2);c.fill();
            c.fillStyle='#302c2c';c.fillRect(x-k*.14,y-k*1.19,k*.095,k*.024);c.fillRect(x+k*.045,y-k*1.19,k*.095,k*.024);
          }
        }
        else{
          c.beginPath();c.ellipse(x,y-k*1.13,k*.4,k*(car.character==='slime'?.62:.4),0,0,Math.PI*2);c.fill();
          if(car.character==='pink-rider'){
            c.fillStyle='#f0e5aa';c.fillRect(x-k*.07,y-k*1.52,k*.14,k*.64);
            if(front){c.fillStyle='#252631';c.fillRect(x-k*.36,y-k*1.32,k*.72,k*.15);}
          }
          if(car.character==='boss')for(const s of [-1,1]){c.beginPath();c.ellipse(x+s*k*.43,y-k*1.1,k*.13,k*.31,-s*.2,0,Math.PI*2);c.fill();}
        }
        c.fillStyle='#ff927d';for(const side of [-1,1])c.fillRect(x+side*k*.66-k*.15,y-k*.60,k*.30,k*.12);
        c.restore();
    }
    this.effects.draw(cars,own,course,now,(x,y,z)=>{const q=worldToCamera(x,y,z);return q.depth>near?project(q):null;},lockMs,this.motionPreference.matches);
  }
  destroy(){}
}

export function createRaceRenderer(canvas,course,cars,ownId,effectsCanvas){
  try{return new ChaseView(canvas,course,cars,ownId,effectsCanvas);}
  catch(error){
    console.warn('Racing uses the canvas renderer.',error);
    const alternate=canvas.cloneNode(false);canvas.replaceWith(alternate);
    return new CanvasChase(alternate,course,effectsCanvas);
  }
}
