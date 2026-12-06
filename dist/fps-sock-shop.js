import * as T from './vendor/three.module.js';

// Diffuse materials: Poly Haven painted_metal_shutter, plywood, fabric_pattern_05 and asphalt_02 (CC0).
// The shelf plate is an original generated texture. Local +Z faces the east connecting lane.
export function buildSockShop(parent, stall, compact,awningTexture) {
 const room = new T.Group();
 room.position.set(stall.x, 0, stall.z);
 parent.add(room);
 const loader = new T.TextureLoader();
 function photo(file, repeat=1) {
  const t=loader.load(new URL(file,import.meta.url).href);
  t.colorSpace=T.SRGBColorSpace; t.wrapS=t.wrapT=T.RepeatWrapping; t.repeat.set(repeat,repeat);
  t.anisotropy=compact?2:4; return t;
 }
 const standard=(color,options={})=>new T.MeshStandardMaterial({color,roughness:.84,...options});
 const ply=standard(0xc2b193,{map:photo('shop-plywood.png')});
 const steel=standard(0x656660,{roughness:.45,metalness:.5});
 const cotton=photo('shop-cotton.png',2);
 const knit=[0xeadfcf,0x4b6072,0xd4a796,0x937364].map(color=>standard(color,{map:cotton}));
 const batches=new Map(), cube=new T.BoxGeometry(), unit=new T.Object3D();
 function part(material,x,y,z,w,h,d,tilt=0,geometry=cube) {
  if(!batches.has(material))batches.set(material,new Map());
  const groups=batches.get(material); if(!groups.has(geometry))groups.set(geometry,[]);
  unit.position.set(x,y,z);unit.rotation.set(0,0,tilt);unit.scale.set(w,h,d);unit.updateMatrix();
  groups.get(geometry).push(unit.matrix.clone());
 }
 function face(map,x,y,z,w,h,color=0xffffff) {
  const m=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map,color}));
  m.position.set(x,y,z);room.add(m);
 }
 face(photo(compact?'shop-shelves-512.png':'shop-shelves-1024.png'),0,1.42,-.88,4.72,2.82,0xb9b7ad);
 face(photo('yomang-shop-shutter.png'),-1.78,1.32,-.82,1.08,2.61,0x7c9890);
 // A recessed bay inside the counter footprint makes the display read from both approaches.
 const plaster=standard(0xaaa18e), interior=standard(0x56483c), trim=standard(0x595650);
 for(const x of [-2.36,2.36]){
  part(interior,x,1.47,-.48,.09,2.94,.84);
  part(plaster,x,1.47,-.045,.12,2.94,.055);
 }
 part(interior,0,2.92,-.47,4.80,.12,.91);
 part(plaster,0,3.31,-.70,4.84,.68,.38);
 const glass=standard(0x516767,{roughness:.32,metalness:.32});
 for(const x of [-1.56,0,1.56]){
  part(trim,x,4.00,-.81,1.50,.87,.13);
  part(glass,x,4.00,-.73,1.40,.75,.035);
  part(trim,x,3.99,-.70,.032,.75,.025);
 }
 part(steel,0,3.01,-.06,4.89,.12,.14);
 const stool=standard(0xa34938);
 part(stool,-1.86,.49,-.28,.39,.10,.37);
 for(const x of [-2,-1.72])for(const z of [-.40,-.16])part(stool,x,.23,z,.065,.46,.065);
 for(const x of [-2.30,-1.20,2.30])part(steel,x,1.4,-.74,.055,2.80,.08);
 for(const x of [-1.96,1.96])for(const z of [.05,.66])part(steel,x,.51,z,.055,1.02,.055);
 part(ply,0,1.055,.30,4.18,.095,1.06);
 const blue=standard(0x315c72);
 for(const x of [-1.30,.20]){
  part(blue,x,.08,.26,1.15,.12,.67);
  for(let i=0;i<4;i++)part(blue,x,.16+i*.10,.61,1.15,.045,.035);
  for(let i=0;i<8;i++)part(blue,x-.53+i*.15,.30,.63,.025,.42,.025);
 }
 const roll=new T.CapsuleGeometry(.5,.65,2,compact?6:10);
 const count=compact?14:24;
 for(let row=0;row<2;row++)for(let i=0;i<count;i++)
  part(knit[(Math.floor(i/4)+row)%4],-1.87+i*(3.74/(count-1)),1.18+row*.08,.19+row*.31,.17,.20,.25,.23,roll);
 part(steel,.55,2.40,-.11,2.75,.032,.035);
 for(let i=0;i<10;i++){
  const x=-.65+i*.26,y=2.10+.05*Math.cos(i*3),mat=knit[Math.floor(i/2)%4];
  part(mat,x,y,-.11,.17,.43,.065,.08,roll);
  part(mat,x+.053,y-.22,-.11,.20,.12,.07,-.33,roll);
  if(!compact)part(steel,x,2.36,-.11,.025,.11,.035);
 }
 const canvas=standard(0xc55a40,{map:awningTexture,side:T.DoubleSide,roughness:.96});
 function canopy(drop) {
  const g=new T.PlaneGeometry(1,1,compact?16:40,drop?1:6),pos=g.attributes.position;
  for(let i=0;i<pos.count;i++){
   const u=pos.getX(i)+.5,v=.5-pos.getY(i),dip=.10*Math.sin(Math.PI*u)+.032*Math.cos(12*Math.PI*u);
   pos.setXYZ(i,(u-.5)*4.98,drop?2.86-dip-v*(.23+.032*Math.sin(u*35)):3.15-v*(.29+dip),drop?1.05:-.92+1.97*v);
   g.attributes.uv.setXY(i,u*5,drop?v*.25:v*1.9);
  }
  g.computeVertexNormals();room.add(new T.Mesh(g,canvas));
 }
 canopy(false);canopy(true);
 for(const x of [-2.29,2.29])part(steel,x,1.39,.82,.047,2.78,.047);
 // Soft static shade follows the threshold under the awning.
 const c=document.createElement('canvas');c.width=64;c.height=64;
 const ctx=c.getContext('2d'),grad=ctx.createLinearGradient(0,0,0,64);
 grad.addColorStop(0,'rgba(34,29,27,.42)');grad.addColorStop(.6,'rgba(35,30,27,.23)');grad.addColorStop(1,'rgba(35,30,27,0)');
 ctx.fillStyle=grad;ctx.fillRect(0,0,64,64);
 const shade=new T.Mesh(new T.PlaneGeometry(4.82,2.95),new T.MeshBasicMaterial({map:new T.CanvasTexture(c),transparent:true,depthWrite:false}));
 shade.rotation.x=-Math.PI/2;shade.position.set(0,.002,.55);room.add(shade);
 for(const [material,groups] of batches)for(const [geom,matrices] of groups){
  const mesh=new T.InstancedMesh(geom,material,matrices.length);matrices.forEach((m,i)=>mesh.setMatrixAt(i,m));room.add(mesh);
 }
}
