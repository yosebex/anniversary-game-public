import {buildEastArcade,fabricBay} from './fps-market-arcade.js?v=market-light';
import {buildMarketWares} from './fps-market-wares.js?v=market-light';
import {buildSockShop} from './fps-sock-shop.js?v=market-light';
import {marketSurfaces} from './fps-market-materials.js?v=market-wide';
import {makeMarketWalls} from './fps-wall-finishes.js';
import {buildStallAwnings,buildShopFronts} from './fps-market-stalls.js';
import * as THREE from './vendor/three.module.js';

// The playable market is fictional; the distant gate is a three-dimensional landmark.
export function buildNamdaemunMarket(scene,map,renderer){
 const root=new THREE.Group();root.name='namdaemun-arcade-market';scene.add(root);
 scene.background=new THREE.Color(0xbad9e7);scene.fog=new THREE.Fog(0xcbdce4,52,130);
 new THREE.TextureLoader().load(new URL('./market-cloud-sky.png',import.meta.url).href,texture=>{
  texture.colorSpace=THREE.SRGBColorSpace;texture.mapping=THREE.EquirectangularReflectionMapping;
  scene.background=texture;scene.backgroundRotation.y=1.35;
 });
 scene.add(new THREE.HemisphereLight(0xd6e8ff,0xb29d90,1.55));
 scene.add(new THREE.AmbientLight(0xf6eddd,.38));
 const sun=new THREE.DirectionalLight(0xffdfaf,2.85);
 sun.position.set(-21,35,6);scene.add(sun);
 const batches=new Map(),matrix=new THREE.Matrix4(),rotation=new THREE.Quaternion();
 const add=(shape,color,x,y,z,w,h,d)=>{const key=shape+':'+color;if(!batches.has(key))batches.set(key,{shape,color,items:[]});batches.get(key).items.push({x,y,z,w,h,d});};
 const box=(x,y,z,w,h,d,c)=>add('box',c,x,y,z,w,h,d),ball=(x,y,z,r,c)=>add('ball',c,x,y,z,r,r,r);
 const compact=globalThis.matchMedia?.('(pointer:coarse)').matches??false;
 const surfaces=marketSurfaces();
 const buildingShell=makeMarketWalls(root,surfaces.plaster);
 if(renderer){
  renderer.shadowMap.enabled=true;sun.castShadow=true;
  const shadow=sun.shadow;
  shadow.mapSize.setScalar(compact?1024:2048);
  Object.assign(shadow.camera,{left:-45,right:45,top:45,bottom:-45,near:.5,far:115});
  shadow.camera.updateProjectionMatrix();shadow.normalBias=.033;shadow.bias=-.00018;
  shadow.autoUpdate=false;shadow.needsUpdate=true;
 }
 const paving=new THREE.TextureLoader().load(new URL('./shop-asphalt_02.png',import.meta.url).href);
 paving.colorSpace=THREE.SRGBColorSpace;paving.wrapS=paving.wrapT=THREE.RepeatWrapping;paving.repeat.set(64,64);paving.anisotropy=compact?2:4;
 const ground=new THREE.Mesh(new THREE.PlaneGeometry(306,306),new THREE.MeshStandardMaterial({map:paving,color:0xdee1e3,roughness:.93,...(compact?{}:{bumpMap:paving,bumpScale:.026})}));
 ground.rotation.x=-Math.PI/2;ground.position.set(0,-.015,-8);root.add(ground);
 const canvasColors=[0xa95d48,0x547969,0x526f83,0xa37246];
 const wares=map.walls.filter(w=>w.kind==="stall" && (w.shop===9 || w.shop===10));
 const ordinary=map.walls.filter(w=>w.kind==='stall' && w.shop!==8 && !wares.includes(w));
 buildStallAwnings(root,ordinary,surfaces.awning,compact);
 buildShopFronts(root,ordinary,map.walls);
 const plywood=new THREE.TextureLoader().load(new URL('./shop-plywood.png',import.meta.url).href);
 plywood.colorSpace=THREE.SRGBColorSpace;plywood.wrapS=plywood.wrapT=THREE.RepeatWrapping;
 buildMarketWares(root,wares,compact,surfaces.awning);
 buildEastArcade(root,surfaces.roof,compact);
 for(const wall of map.walls){
  const {x,z,w,d,h,kind,shop}=wall;
  if(kind==='building'){
   if(x===17.45 && z===-5.55){
    const left=x-w/2,right=x+w/2,a=fabricBay.x-fabricBay.width/2,b=fabricBay.x+fabricBay.width/2;
    buildingShell.box((left+a)/2,h/2,z,a-left,h,d);
    buildingShell.box((right+b)/2,h/2,z,right-b,h,d);
    buildingShell.box(fabricBay.x,(h+fabricBay.opening)/2,z,fabricBay.width,h-fabricBay.opening,d);
    buildingShell.box(fabricBay.x,fabricBay.opening/2,z-fabricBay.depth/2,fabricBay.width,fabricBay.opening,d-fabricBay.depth,true);
   }else buildingShell.box(x,h/2,z,w,h,d);
   continue;
  }
  if(shop===8){buildSockShop(root,wall,compact,surfaces.awning);continue;}
  if(wares.includes(wall))continue;
  const color=canvasColors[shop%4];
  box(x,1.10,z,w,.16,d,0xb3956d);
  for(const dx of [-1,1])for(const dz of [-1,1])
   box(x+dx*(w/2-.12),1.4,z+dz*(d/2-.12),.075,2.8,.075,0x705c46);
  const alongX=w>d;
  const length=Math.max(w,d),depth=Math.min(w,d);
  function slat(u,y,v,span,height,thickness,tint){
   box(x+(alongX?u:v),y,z+(alongX?v:u),alongX?span:thickness,height,alongX?thickness:span,tint);
  }
  for(const offset of [-.24,.24]){
   const span=length*.38;
   slat(offset*length,.078,0,span-.025,.065,depth*.56,0x435e59);
   for(const side of [-1,1]){
    for(let row=0;row<3;row++)slat(offset*length,.15+row*.145,side*depth*.28,span,.105,.045,0x597974);
    for(const end of [-1,1])slat(offset*length+end*(span/2-.045),.30,side*(depth*.28-.048),.085,.49,.06,0x435e59);
    for(let row=0;row<3;row++)slat(offset*length+side*(span/2-.03),.15+row*.145,0,.042,.10,depth*.56-.065,0x52716e);
   }
  }
  // Rails and cloth cast shadows on the stock from the same sun as the arcade.
  for(const side of [-1,1])slat(0,2.78,side*(depth/2-.12),length-.19,.06,.055,0x65584a);
  for(let i=-1;i<=1;i++)for(const side of [-1,1]){
   const px=x+(alongX?i*w*.28:side*w*.21),pz=z+(alongX?side*d*.22:i*d*.28);
   if(shop%3===1){
    box(px,1.217,pz,.73,.066,.52,0xac9167);
    for(let fruit=0;fruit<6;fruit++){
     ball(px+(fruit%3-1)*.19,1.345,pz+(Math.floor(fruit/3)-.5)*.20,.117,fruit%4===0?0xbab865:0xd5a24c);
    }
    ball(px+.042,1.49,pz,.113,0xd5a24c);
   }else{
    const tiers=3+(shop+i+3)%3;
    for(let n=0;n<tiers;n++){
     const tint=[0xc8b293,color,0x8c7371,0xb7ab90,0x778e89][n];
     const span=w*(.19-.004*n);
     box(px+.014*Math.sin(n+i),1.217+n*.079,pz,span,.074,d*(.22-.004*n),tint);
    }
    box(px+w*.043,1.218+(tiers-1)*.079+.04,pz,.04,.009,d*(.22-.004*(tiers-1)),0xdbc9ab);
   }
  }
  if(shop%4===0){
   for(let i=-2;i<=2;i++){
    const px=x+(alongX?i*w*.14:0),pz=z+(alongX?0:i*d*.14);
    box(px,2.4,pz,.05,.7,.05,0x877562);
    box(px,1.98,pz,.17,.34,.09,0xe5d4bb);
    box(px+.06,1.82,pz,.27,.09,.10,0x526878);
   }
  }
 }
 buildingShell.finish();
 // Three-dimensional gate, built from stone, beams and two curved tile roofs.
 const gateZ=-40,red=0x8d4b3a,green=0x3f695a;
 const shape=new THREE.Shape();shape.moveTo(-8.5,0);shape.lineTo(-1.8,0);shape.lineTo(-1.8,2.1);shape.bezierCurveTo(-1.8,4.1,1.8,4.1,1.8,2.1);shape.lineTo(1.8,0);shape.lineTo(8.5,0);shape.lineTo(8.5,4.7);shape.lineTo(-8.5,4.7);shape.closePath();const archGeo=new THREE.ExtrudeGeometry(shape,{depth:6,bevelEnabled:false});archGeo.translate(0,0,-3);const arch=new THREE.Mesh(archGeo,new THREE.MeshStandardMaterial({color:0xd4d0bd,map:surfaces.stone,roughness:.95}));arch.name='sungnyemun-structure';arch.position.z=gateZ;root.add(arch);
 // A recessed entrance gives the stone arch a visible interior.
 box(0,1.7,gateZ-2.8,3.45,3.4,.16,0x282a25);
 box(0,4.8,gateZ,18,.2,7,0xc6c1ad);box(0,5.13,gateZ,15.5,.48,5.7,green);
 for(const x of [-6.5,-3.25,0,3.25,6.5])for(const z of [-2.45,2.45]){box(x,6.35,gateZ+z,.34,2.5,.34,red);box(x,7.42,gateZ+z,.65,.23,.55,green);}
 box(0,7.65,gateZ,15,.32,5.8,green);box(0,8.85,gateZ,11,1.5,4.2,red);
 // Painted railings and a hanging sign add depth under the eaves.
 for(const side of [-1,1]){
  const z=gateZ+side*2.48;
  box(0,5.72,z,13.5,.09,.12,0xb39b64);
  box(0,6.45,z,13.5,.10,.12,green);
  for(let x=-6;x<=6;x+=.5)box(x,6.08,z,.06,.7,.08,red);
  box(0,9.02,gateZ+side*2.12,2.0,.72,.10,0x26332c);
  box(0,9.42,gateZ+side*2.12,2.2,.08,.16,0xb99b66);
 }
 function roof(y,width,depth,rise){
  const positions=[],uv=[],rings=[[.5,.5,0],[.40,.38,.32],[.25,.12,rise]];
  const corners=[[-1,-1],[1,-1],[1,1],[-1,1]];
  for(let side=0;side<4;side++)for(let ring=0;ring<2;ring++)for(let i=0;i<8;i++){
   for(const [inward,next] of [[0,0],[1,0],[0,1],[0,1],[1,0],[1,1]]){
    const t=(i+next)/8, level=ring+inward, [rx,rz,lift]=rings[level];
    const a=corners[side],b=corners[(side+1)%4];
    const curl=(.12+.32*Math.pow(Math.abs(2*t-1),3))*(1-level/2);
    positions.push((a[0]+(b[0]-a[0])*t)*width*rx,y+lift+curl,gateZ+(a[1]+(b[1]-a[1])*t)*depth*rz);
    uv.push(t*(side%2?depth:width)*.78,level*.72);
   }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.computeVertexNormals();
  root.add(new THREE.Mesh(geo,new THREE.MeshStandardMaterial({map:surfaces.tiles,color:0x64777a,roughness:.7,side:THREE.DoubleSide})));
  box(0,y+rise+.10,gateZ,width*.52,.18,depth*.24,0x647268);
 }
 roof(7.7,21,9,1.5);roof(10.0,17,7.4,1.5);
 // Contrasting painted beam ends catch the light beneath both tiers of eaves.
 for(const [y,width,depth] of [[7.43,16.8,6.1],[9.72,13.5,4.8]]){
  for(const side of [-1,1]){
   box(0,y-.09,gateZ+side*depth/2,width,.16,.27,0x537869);
   for(let i=-6;i<=6;i++){
    const x=i*width/14;
    box(x,y+.04,gateZ+side*(depth/2+.10),.20,.14,.58,0x996348);
    box(x,y+.13,gateZ+side*(depth/2+.18),.26,.055,.57,0x789781);
   }
  }
 }

 // A shallow band of distant hills joins the ground to the panoramic horizon.
 const ridge=new THREE.Shape();ridge.moveTo(-130,-2);ridge.lineTo(-130,3);
 for(let x=-130;x<=130;x+=2){
  const rise=3.8+2.1*Math.sin(x*.047)+1.2*Math.cos(x*.094)+.45*Math.sin(x*.23);
  ridge.lineTo(x,rise);
 }
 ridge.lineTo(130,-2);ridge.closePath();
 const hills=new THREE.Mesh(new THREE.ShapeGeometry(ridge),new THREE.MeshBasicMaterial({color:0x9dabb0}));
 hills.position.z=-86;scene.add(hills);
 for(const group of batches.values()){const geo=group.shape==='ball'?new THREE.SphereGeometry(1,8,6):new THREE.BoxGeometry(1,1,1),mesh=new THREE.InstancedMesh(geo,new THREE.MeshStandardMaterial({color:group.color,roughness:.9}),group.items.length);group.items.forEach((p,i)=>{matrix.compose(new THREE.Vector3(p.x,p.y,p.z),rotation,new THREE.Vector3(p.w,p.h,p.d));mesh.setMatrixAt(i,matrix);});mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();root.add(mesh);}
 root.traverse(mesh=>{
  if(!mesh.isMesh)return;
  const m=mesh.material;
  mesh.castShadow=!m.transparent && mesh!==ground && !mesh.userData.skylight;
  mesh.receiveShadow=!m.transparent;
  const tint=m.color.getHex();
  if(mesh.isInstancedMesh && (tint===0xb3956d || tint===0xac9167)){
   m.map=plywood;
   // Use wall-space metres for texels so a long wall and a thin jamb have the same grain.
   m.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace('#include <uv_vertex>',`#include <uv_vertex>
     vec3 wallPos=(instanceMatrix*vec4(position,1.)).xyz;
     vMapUv=abs(normal.y)>.5?wallPos.xz*.48:vec2(abs(normal.x)>.5?wallPos.z:wallPos.x,wallPos.y)*.48;`);
   };
  }
 });
 return root;
}
