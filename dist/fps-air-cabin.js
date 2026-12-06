import * as THREE from './vendor/three.module.js';
import {makeCabinPanelMap,finishCabinBatch} from './fps-wall-finishes.js';

// A theatrical arcade cabin: all proportions and furnishings are invented.
export function buildAirCabin(scene,map){
 const root=new THREE.Group();root.name='airforce-arcade-cabin';scene.add(root);
 const palette={cream:0xdcd6c7,panel:0xc8c5bd,navy:0x283b50,blue:0x637d8b,gold:0xa99469,wood:0x73503a,dark:0x192c3a};
 scene.background=new THREE.Color(0xb7d4e3);scene.fog=new THREE.Fog(0xd2dce0,34,76);
 scene.add(new THREE.HemisphereLight(0xf3f6f7,0x45576c,2.2));scene.add(new THREE.AmbientLight(0xf4ead6,.55));const light=new THREE.DirectionalLight(0xfff1cf,2.2);light.position.set(-5,8,6);scene.add(light);
 const batches=new Map(),matrix=new THREE.Matrix4(),q=new THREE.Quaternion(),v=new THREE.Vector3();
 const box=(x,y,z,w,h,d,color)=>{if(!batches.has(color))batches.set(color,[]);batches.get(color).push({x,y,z,w,h,d});};
 function canvasTexture(draw,w=512,h=256){const c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'),w,h);const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t;}
 function placard(text,sub,w=4,h=.9){return new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshBasicMaterial({map:canvasTexture((c,W,H)=>{c.fillStyle='#172d47';c.fillRect(0,0,W,H);c.strokeStyle='#c3ae75';c.lineWidth=6;c.strokeRect(8,8,W-16,H-16);c.textAlign='center';c.fillStyle='#efe7cb';c.font='bold 43px sans-serif';c.fillText(text,W/2,H*.46);c.fillStyle='#9dbed1';c.font='23px sans-serif';c.fillText(sub,W/2,H*.76);})}));}
 const carpet=canvasTexture((c,w,h)=>{c.fillStyle='#273b4c';c.fillRect(0,0,w,h);for(let i=0;i<14000;i++){const x=(i*113+i*i*7)%w,y=(i*71+i*i*3)%h;c.fillStyle=i%3?'#364e5e':'#1c3040';c.fillRect(x,y,1,2);}},512,512);carpet.wrapS=carpet.wrapT=THREE.RepeatWrapping;carpet.repeat.set(13,25);carpet.anisotropy=4;
 const floor=new THREE.Mesh(new THREE.PlaneGeometry(map.width,map.depth),new THREE.MeshStandardMaterial({map:carpet,roughness:1}));floor.rotation.x=-Math.PI/2;floor.position.y=.003;root.add(floor);
 for(const x of [-10.5,0,10.5]){box(x,.009,0,x===0?4.8:2.4,.012,49,0x223a54);for(const side of [-1,1])box(x+side*(x===0?2.5:1.3),.02,0,.045,.012,49,palette.gold);}
 // Windowed walls use shallow panels; the authoritative boundary remains in the map.
 const flag=canvasTexture((c,w,h)=>{for(let i=0;i<13;i++){c.fillStyle=i%2?'#f4efe3':'#a94647';c.fillRect(0,i*h/13,w,h/13+1);}c.fillStyle='#243e67';c.fillRect(0,0,w*.43,h*7/13);c.fillStyle='#f6efde';for(let row=0;row<5;row++)for(let col=0;col<6;col++){c.beginPath();c.arc(w*(.04+col*.067),h*(.055+row*.105),3,0,Math.PI*2);c.fill();}},512,256);
 for(const side of [-1,1]){
  box(side*13,1.0,0,.6,2,50,palette.cream);box(side*12.65,1.1,0,.035,.15,50,palette.navy);box(side*12.62,1.23,0,.035,.035,50,palette.gold);
  box(side*13,4.8,0,.6,1.6,50,palette.cream);box(side*12.4,4.6,0,.8,.5,50,palette.panel);box(side*12.05,4.32,0,.035,.055,50,palette.gold);
 }
 const windowShape=(w,h,r)=>{const s=new THREE.Shape();s.moveTo(-w/2+r,-h/2);s.lineTo(w/2-r,-h/2);s.quadraticCurveTo(w/2,-h/2,w/2,-h/2+r);s.lineTo(w/2,h/2-r);s.quadraticCurveTo(w/2,h/2,w/2-r,h/2);s.lineTo(-w/2+r,h/2);s.quadraticCurveTo(-w/2,h/2,-w/2,h/2-r);s.lineTo(-w/2,-h/2+r);s.quadraticCurveTo(-w/2,-h/2,-w/2+r,-h/2);return new THREE.ShapeGeometry(s,8);};
 const cloudSky=new THREE.TextureLoader().load('market-cloud-sky.png');cloudSky.colorSpace=THREE.SRGBColorSpace;
 const outer=new THREE.MeshStandardMaterial({color:0xf5f3e9,roughness:.8}),glass=new THREE.MeshBasicMaterial({map:cloudSky});const outerGeo=windowShape(1.8,2.15,.63),innerGeo=windowShape(1.36,1.71,.5);
 // The sky texture uses model UVs normalized from the rounded geometry.
 const uv=innerGeo.attributes.uv;for(let i=0;i<uv.count;i++){uv.setXY(i,(innerGeo.attributes.position.getX(i)+.68)/1.36,(innerGeo.attributes.position.getY(i)+.855)/1.71);}uv.needsUpdate=true;
 for(const side of [-1,1])for(let z=-21;z<=21;z+=4.2){const frame=new THREE.Mesh(outerGeo,outer);frame.position.set(side*12.61,3.02,z);frame.rotation.y=-side*Math.PI/2;root.add(frame);const pane=new THREE.Mesh(innerGeo,glass);pane.position.set(side*12.58,3.02,z);pane.rotation.y=frame.rotation.y;root.add(pane);for(const dz of [-1.55,1.55])box(side*12.73,3.08,z+dz,.5,2.35,.38,palette.panel);}
 // Vaulted ribs, overhead bins and long ceiling strips give the cabin its silhouette.
 box(0,5.7,0,26,.2,50,palette.cream);
 for(const x of [-8,8]){box(x,5.18,0,3.3,.5,49,palette.panel);box(x,4.90,0,3.35,.045,48.9,palette.gold);}
 for(const x of [-3.5,3.5])box(x,5.53,0,.22,.06,49,0xf6f1da);
 const ribGeo=new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[-12.8,3.7,0],[-10.8,4.9,0],[-6,5.5,0],[0,5.55,0],[6,5.5,0],[10.8,4.9,0],[12.8,3.7,0]].map(p=>new THREE.Vector3(...p))),32,.045,5,false),ribMat=new THREE.MeshStandardMaterial({color:0xc8c7b9});
 for(let z=-23;z<=23;z+=4.6){const rib=new THREE.Mesh(ribGeo,ribMat);rib.position.z=z;root.add(rib);}
 for(const w of map.walls.slice(4)){
  if(w.kind==='seats'){
   const backZ=w.z-w.facing*.73;box(w.x,.24,w.z,w.w-.08,.48,w.d-.08,palette.dark);box(w.x,.81,backZ,w.w,.92,.34,palette.navy);box(w.x,1.31,backZ,w.w,.08,.38,palette.blue);
   for(let n=-1;n<=1;n++){const x=w.x+n*1.04;box(x,.55,w.z+w.facing*.12,.91,.22,1.35,palette.navy);box(x,1.10,backZ+w.facing*.18,.82,.31,.055,palette.blue);box(x,.88,backZ-w.facing*.19,.62,.4,.025,0xd8d8cc);}
   for(const x of [w.x-w.w/2+.11,w.x+w.w/2-.11])box(x,.76,w.z,.14,.16,1.7,palette.cream);
  }else{
   box(w.x,w.h/2,w.z,w.w,w.h,w.d,w.kind==='partition'?palette.cream:palette.wood);box(w.x,w.h*.47,w.z,w.w+.02,.09,w.d+.02,palette.gold);box(w.x,w.h+.025,w.z,w.w+.03,.05,w.d+.03,palette.navy);
   for(const facing of [-1,1]){const sign=placard(w.kind==='partition'?'Y4 CABIN':'ARCADE ONE',w.kind==='partition'?'ANNIVERSARY FLIGHT':'PISTOL / 05:00',Math.min(w.w*.78,3.5),.7);sign.position.set(w.x,w.h*.7,w.z+facing*(w.d/2+.018));sign.rotation.y=facing===1?0:Math.PI;root.add(sign);}
  }
 }
 for(const side of [-1,1]){
  box(0,2.8,side*25,26,5.6,.6,palette.cream);box(0,1.15,side*24.66,26,.22,.04,palette.navy);box(0,1.30,side*24.64,26,.035,.04,palette.gold);
  const sign=placard('AIR FORCE ONE','YOMANG / 4TH ANNIVERSARY',8,1.7);sign.position.set(0,3.55,side*24.64);sign.rotation.y=side===-1?0:Math.PI;root.add(sign);
  for(const x of [-6.2,6.2]){const banner=new THREE.Mesh(new THREE.PlaneGeometry(2.7,1.35),new THREE.MeshBasicMaterial({map:flag}));banner.position.set(x,3.55,side*24.62);banner.rotation.y=sign.rotation.y;root.add(banner);}
  for(const x of [-9.5,9.5]){box(x,1.25,side*24.61,2.2,2.5,.08,palette.navy);box(x,2.6,side*24.55,2.2,.12,.08,palette.gold);}
 }
 const sectionLabels=[['01 / FORWARD',-18],['02 / LOUNGE',0],['03 / AFT',18]];
 for(const [text,z]of sectionLabels){const sign=placard(text,'ANNIVERSARY ARCADE',4,.8);sign.position.set(0,4.6,z);root.add(sign);const back=sign.clone();back.rotation.y=Math.PI;back.position.z+=.015;root.add(back);}
 const panelMap=makeCabinPanelMap();
 const upholstery=canvasTexture((c,w,h)=>{c.fillStyle='#aab4b7';c.fillRect(0,0,w,h);for(let i=0;i<16000;i++){c.fillStyle=i%2?'#9ea9ab':'#b7c0bf';c.fillRect((i*109+i*i*3)%w,(i*53+i*i*7)%h,1,1);}},256,256);upholstery.wrapS=upholstery.wrapT=THREE.RepeatWrapping;
 const woodMap=new THREE.TextureLoader().load('shop-plywood.png');woodMap.colorSpace=THREE.SRGBColorSpace;
 for(const [color,items]of batches){const mesh=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshStandardMaterial({color,roughness:.82,metalness:color===palette.gold?.35:.05}),items.length);
  if(color===palette.cream||color===palette.panel)finishCabinBatch(mesh.material,panelMap,1.65,1.35);
  if(color===palette.wood)mesh.material.map=woodMap;
  if(color===palette.navy||color===palette.blue)mesh.material.map=upholstery;
  items.forEach((p,i)=>{matrix.compose(v.set(p.x,p.y,p.z),q,new THREE.Vector3(p.w,p.h,p.d));mesh.setMatrixAt(i,matrix);});mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();root.add(mesh);}
 return root;
}
