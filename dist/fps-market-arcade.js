import * as T from './vendor/three.module.js';

export const fabricBay = {x:12.68, width:2.91, opening:1.59, depth:.76};

function buildFabricDisplay(parent, z) {
 const {x,width,opening,depth}=fabricBay;
 const room=new T.Group();room.position.set(x,0,z);parent.add(room);
 const cube=new T.BoxGeometry(), roll=new T.CylinderGeometry(1,1,1,18), pose=new T.Object3D();
 const plain=new T.MeshStandardMaterial({roughness:.9});
 const weave=new T.TextureLoader().load(new URL('shop-cotton.png',import.meta.url).href);
 weave.colorSpace=T.SRGBColorSpace;
 const cloth=new T.MeshStandardMaterial({map:weave,roughness:.98,emissive:0x31190c,emissiveIntensity:.35});
 const lamp=new T.MeshBasicMaterial({color:0xffdf96}), batches=new Map();
 // The cut ends show wound fabric and a hollow paper core.
 const endCanvas=document.createElement('canvas');endCanvas.width=endCanvas.height=96;
 const ink=endCanvas.getContext('2d');
 ink.fillStyle='#f1dcc1';ink.fillRect(0,0,96,96);ink.strokeStyle='#b49a82';ink.lineWidth=1.6;ink.beginPath();
 for(let i=0;i<=250;i++){
  const angle=i*.135,r=9+i*.16,px=48+r*Math.cos(angle),py=48+r*Math.sin(angle);
  if(i===0)ink.moveTo(px,py);else ink.lineTo(px,py);
 }
 ink.stroke();ink.fillStyle='#b79a75';ink.beginPath();ink.arc(48,48,11,0,2*Math.PI);ink.fill();
 ink.fillStyle='#513d30';ink.beginPath();ink.arc(48,48,7,0,2*Math.PI);ink.fill();
 const endMap=new T.CanvasTexture(endCanvas);endMap.colorSpace=T.SRGBColorSpace;
 const endMaterial=new T.MeshStandardMaterial({map:endMap,roughness:1});
 const cutEnd=new T.CircleGeometry(1,18);
 function place(geometry,material,color,px,y,pz,w,h,d,angle=0){
  if(!batches.has(material)) batches.set(material,new Map());
  const shapes=batches.get(material);if(!shapes.has(geometry)) shapes.set(geometry,[]);
  pose.position.set(px,y,pz);pose.rotation.set(angle,0,0);pose.scale.set(w,h,d);pose.updateMatrix();
  shapes.get(geometry).push([pose.matrix.clone(),color]);
 }
 // The stock at the threshold also makes the raised shutter read as a display window.
 place(cube,plain,0x553325,0,.79,-depth+.04,width,1.58,.08);
 place(cube,plain,0x99744b,0,.13,-.31,width-.05,.24,.65);
 place(cube,plain,0xcd975e,0,.88,-.39,width-.05,.055,.61);
 place(cube,plain,0x7a543b,-.25,1.21,-.41,.045,.62,.54);
 const dyes=[0xb28068,0xb9aa80,0x778e86,0x996452,0xb9a5a1,0x747b91];
 for(const [cx,count,offset] of [[-.92,5,1],[-.16,4,3],[.67,5,5]]){
  for(let i=0;i<count;i++){
   const w=.68-.025*(i%3), px=cx+.027*Math.sin(i*2+offset), y=.297+i*.101;
   place(cube,cloth,dyes[(i+offset)%6],px,y,-.25,w,.092,.49);
   place(cube,plain,0xd4bda0,px+w*.24,y,-.25,.032,.095,.495);
  }
 }
 for(let i=0;i<8;i++){
  const px=-1.17+(i%6)*.332+(i>=6?.15:0), y=i<6?1.049:1.303;
  place(roll,cloth,dyes[(i+2)%6],px,y,-.35,.145,.52,.145,Math.PI/2);
  place(cutEnd,endMaterial,dyes[(i+2)%6],px,y,-.088,.145,.145,1);
 }
 place(cube,plain,0x92673a,.99,1.09,-.40,.62,.35,.50);
 place(cube,plain,0xc09a62,.96,1.093,-.40,.08,.361,.51);
 place(cube,lamp,0xffffff,0,opening-.055,-.23,width*.67,.032,.073);
 for(const [material,shapes] of batches)for(const [geo,items] of shapes){
  const mesh=new T.InstancedMesh(geo,material,items.length);
  items.forEach(([matrix,color],i)=>{mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,new T.Color(color));});room.add(mesh);
 }
 const canvas=document.createElement('canvas');canvas.width=96;canvas.height=64;
 const ctx=canvas.getContext('2d'), fade=ctx.createLinearGradient(0,0,0,64);
 fade.addColorStop(0,'rgba(255,186,80,.54)');fade.addColorStop(.45,'rgba(247,163,63,.23)');fade.addColorStop(1,'transparent');
 ctx.fillStyle=fade;ctx.fillRect(0,0,96,64);
 const sides=ctx.createLinearGradient(0,0,96,0);
 sides.addColorStop(0,'transparent');sides.addColorStop(.18,'black');sides.addColorStop(.82,'black');sides.addColorStop(1,'transparent');
 ctx.globalCompositeOperation='destination-in';ctx.fillStyle=sides;ctx.fillRect(0,0,96,64);
 const spill=new T.Mesh(new T.PlaneGeometry(width+.25,1.18),new T.MeshBasicMaterial({map:new T.CanvasTexture(canvas),transparent:true,depthWrite:false}));
 spill.rotation.x=-Math.PI/2;spill.position.set(0,.003,.57);spill.renderOrder=1;room.add(spill);
}

// A short roof between the existing rows of stalls. All its supports are overhead.
export function buildEastArcade(parent,roofTexture,compact) {
 const x0=8.1, x1=22.6, north=-5.36, south=-1.03, ridge=-3.28;
 const roofHeight= z => z < ridge
  ? 4.10+.67*(z-north)/(ridge-north)
  : 4.77-.73*(z-ridge)/(south-ridge);
 const parts=[], pose=new T.Object3D(), up=new T.Vector3(0,1,0);
 function beam(start,end,width,depth,color) {
  const a=new T.Vector3(...start), b=new T.Vector3(...end);
  pose.position.lerpVectors(a,b,.5);
  pose.scale.set(width,a.distanceTo(b),depth);
  pose.quaternion.setFromUnitVectors(up,b.sub(a).normalize());
  pose.updateMatrix();
  parts.push([pose.matrix.clone(),color]);
 }
 const points=[],colors=[],uv=[];
 const palette=[0xe1d4ba,0xd6daca,0xaec7c7,0xe2cfac];
 for(let bay=0;bay<8;bay++){
  const left=x0+(x1-x0)*bay/8, right=x0+(x1-x0)*(bay+1)/8;
  for(const [begin,end] of [[north,ridge],[ridge,south]]){
   const tint=new T.Color(palette[(bay+(begin===ridge?2:0))%4]);
   for(const [x,z] of [[left,begin],[left,end],[right,begin],[left,end],[right,end],[right,begin]]){
    points.push(x,roofHeight(z),z);colors.push(tint.r,tint.g,tint.b);uv.push((x-left)/(right-left),(z-begin)/(end-begin));
   }
  }
 }
 const covering=new T.BufferGeometry();
 covering.setAttribute('position',new T.Float32BufferAttribute(points,3));
 covering.setAttribute('color',new T.Float32BufferAttribute(colors,3));
 covering.computeVertexNormals();
 covering.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
 const panels=new T.Mesh(covering,new T.MeshBasicMaterial({map:roofTexture,vertexColors:true,side:T.DoubleSide}));
 panels.userData.skylight=true;parent.add(panels);
 const steel=0x58655d;
 // Closed bays fill the gaps between the open stalls, flush against their existing walls.
 const shutter=new T.TextureLoader().load(new URL('./yomang-shop-shutter.png',import.meta.url).href);
 shutter.colorSpace=T.SRGBColorSpace;
 const sheet=new T.PlaneGeometry(1,1,6,12);
 const sheetColors=[];
 for(let i=0;i<sheet.attributes.position.count;i++){
  const x=sheet.attributes.position.getX(i),y=sheet.attributes.position.getY(i)+.5;
  const dust=(1-Math.min(1,y*5))*(.07+.04*Math.sin(16*x));
  const lipShade=Math.max(0,(y-.82)*.86);
  sheetColors.push(1-lipShade,1-lipShade-dust,1-lipShade-1.8*dust);
 }
 sheet.setAttribute('color',new T.Float32BufferAttribute(sheetColors,3));
 const shutters=new T.InstancedMesh(sheet,new T.MeshStandardMaterial({map:shutter,vertexColors:true,roughness:.57,metalness:.19,...(compact?{}:{bumpMap:shutter,bumpScale:.045})}),5);
 const bays=[[fabricBay.x,-5.082,fabricBay.width,1,0x96a99b],[15.86,-5.082,3.12,1,0xbca188],[19.15,-5.082,3.13,1,0x9aa6a1],[9.03,-1.121,2.86,-1,0xb4ada0],[12.07,-1.121,2.91,-1,0x94aaa5]];
 bays.forEach(([x,z,w,side,color],i)=>{
  const bottom=i===0?fabricBay.opening:.05, top=2.77;
  pose.position.set(x,(top+bottom)/2,z);pose.rotation.set(0,side>0?0:Math.PI,0);pose.scale.set(w,top-bottom,1);pose.updateMatrix();
  shutters.setMatrixAt(i,pose.matrix);shutters.setColorAt(i,new T.Color(color));
  for(const edge of [x-w/2,x+w/2]) beam([edge,.025,z+.028*side],[edge,2.83,z+.028*side],.065,.075,0x696d64);
  beam([x-w/2,2.83,z+.075*side],[x+w/2,2.83,z+.075*side],.18,.20,0x6d7468);
  const handleY=bottom+(i===0?.11:.53);
  beam([x-.18,handleY,z+.055*side],[x+.18,handleY,z+.055*side],.029,.045,0x665e53);
  if(i===0)buildFabricDisplay(parent,z);
 });
 parent.add(shutters);
 for(const z of [north,(north+ridge)/2,ridge,(ridge+south)/2,south])
  beam([x0,roofHeight(z)-.025,z],[x1,roofHeight(z)-.025,z],.045,.055,steel);
 for(let i=0;i<=8;i++){
  const x=x0+(x1-x0)*i/8;
  beam([x,4.05,north],[x,4.72,ridge],.065,.07,steel);
  beam([x,4.72,ridge],[x,3.99,south],.065,.07,steel);
  if(i%2===0){
   beam([x,3.93,north],[x,3.93,south],.04,.05,steel);
   beam([x,3.93,ridge],[x,4.72,ridge],.042,.042,steel);
  }
 }
 const bulbGeometry=new T.SphereGeometry(1,10,6);
 const bulbs=new T.InstancedMesh(bulbGeometry,new T.MeshBasicMaterial({color:0xffe6b6}),4);
 for(let i=0;i<4;i++){
  const x=x0+(i+.52)*(x1-x0)/4, h=3.64+.07*Math.cos(i*2);
  beam([x,4.73,ridge],[x,h+.10,ridge],.019,.019,0x484940);
  beam([x,h+.06,ridge],[x,h+.15,ridge],.11,.11,0x50534b);
  pose.position.set(x,h,ridge);pose.quaternion.identity();pose.scale.set(.092,.12,.092);
  pose.updateMatrix();bulbs.setMatrixAt(i,pose.matrix);
 }
 parent.add(bulbs);
 const frame=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshStandardMaterial({roughness:.83}),parts.length);
 parts.forEach(([matrix,color],i)=>{frame.setMatrixAt(i,matrix);frame.setColorAt(i,new T.Color(color));});
 parent.add(frame);

 // A soft static shadow makes the passage read as covered in both quality settings.
 const canvas=document.createElement('canvas');canvas.width=128;canvas.height=64;
 const ctx=canvas.getContext('2d'), across=ctx.createLinearGradient(0,0,0,64);
 across.addColorStop(0,'rgba(24,36,51,0)');across.addColorStop(.18,'rgba(24,36,51,.40)');
 across.addColorStop(.78,'rgba(24,36,51,.38)');across.addColorStop(1,'rgba(24,36,51,0)');
 ctx.fillStyle=across;ctx.fillRect(0,0,128,64);
 const ends=ctx.createLinearGradient(0,0,128,0);
 ends.addColorStop(0,'transparent');ends.addColorStop(.1,'black');ends.addColorStop(.9,'black');ends.addColorStop(1,'transparent');
 ctx.globalCompositeOperation='destination-in';ctx.fillStyle=ends;ctx.fillRect(0,0,128,64);
 const shade=new T.Mesh(new T.PlaneGeometry(x1-x0+1.2,south-north+1),new T.MeshBasicMaterial({map:new T.CanvasTexture(canvas),transparent:true,depthWrite:false}));
 shade.rotation.x=-Math.PI/2;shade.position.set((x0+x1)/2,-.006,(north+south)/2);parent.add(shade);
}
