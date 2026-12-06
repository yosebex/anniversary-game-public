import * as T from './vendor/three.module.js';

// All display coordinates are local to a stall, with +Z towards its customers.
export function buildMarketWares(parent, stalls, compact,awningTexture) {
 const cube = new T.BoxGeometry();
 const wood = new T.TextureLoader().load(new URL('shop-plywood.png', import.meta.url).href);
 wood.colorSpace = T.SRGBColorSpace;
 const matte = new T.MeshStandardMaterial({roughness:.88, side:T.DoubleSide});
 const timber = new T.MeshStandardMaterial({map:wood, roughness:.89});
 const enamel = new T.MeshStandardMaterial({metalness:.23, roughness:.36, side:T.DoubleSide});
 const segments = compact ? 12 : 24;
 function turned(profile) {
  return new T.LatheGeometry(profile.map(([r,y]) => new T.Vector2(r,y)),segments);
 }
 const pot = turned([[.01,0],[.29,0],[.35,.06],[.37,.26],[.385,.28],[.385,.30],[.35,.30],[.33,.08],[.02,.06]]);
 const lid = turned([[.01,.10],[.10,.10],[.31,.045],[.39,.022],[.39,0],[.02,0]]);
 const basin = turned([[.01,0],[.19,0],[.25,.045],[.355,.23],[.38,.245],[.38,.265],[.35,.265],[.23,.065],[.19,.028],[.01,.028]]);
 const loop = new T.TorusGeometry(1,.105,5,compact?12:24);
 const rod = new T.CylinderGeometry(1,1,1,8);
 const basket = turned([[.01,0],[.28,0],[.34,.07],[.40,.48],[.385,.48],[.325,.09],[.27,.035],[.01,.035]]);
 const vesselColors = [0x345e60,0xd8c9a3,0x95503c,0x536c78];
 const caneColors = [0xc89250,0xd5ac70,0xa87746];

 for (const stall of stalls) {
  const kitchen = stall.shop === 9;
  const width = Math.max(stall.w,stall.d), depth = Math.min(stall.w,stall.d);
  const room = new T.Group();
  room.name = kitchen ? 'enamelware-stall' : 'basket-stall';
  room.position.set(stall.x,0,stall.z);
  room.rotation.y = kitchen ? Math.PI : Math.PI / 2;
  parent.add(room);
  const batches = new Map(), transform = new T.Object3D();
  function add(geo,mat,color,x,y,z,w,h,d,rx=0,ry=0,rz=0) {
   if (!batches.has(mat)) batches.set(mat,new Map());
   const shapes = batches.get(mat);
   if (!shapes.has(geo)) shapes.set(geo,[]);
   transform.position.set(x,y,z); transform.rotation.set(rx,ry,rz); transform.scale.set(w,h,d); transform.updateMatrix();
   shapes.get(geo).push([transform.matrix.clone(),color]);
  }
  const back = -.46*depth, front = .43*depth;
  const post = 0x59584d;
  add(cube,timber,0xc3a378,0,1.12,.03,width-.15,.12,depth-.19);
  add(cube,timber,0x86715b,0,.15,.01,width-.38,.09,depth-.35);
  for (const x of [-width/2+.14,width/2-.14]) for (const z of [back,front])
   add(cube,matte,post,x,1.42,z,.075,2.84,.075);
  add(cube,matte,0x685e51,0,1.49,back,width-.08,2.95,.10);
  const shelfZ = back+.28;
  for (const height of [1.57,2.19]) {
   add(cube,timber,0xb49670,0,height,shelfZ,width-.22,.075,.47);
   for (const x of [-width*.32,0,width*.32])
    add(cube,matte,post,x,height-.11,shelfZ-.04,.04,.19,.27);
  }
  for (const x of [-width*.29,width*.08,width*.36]) {
   const length=width*.19;
   for (let slat=0;slat<3;slat++) add(cube,timber,0xb79a71,x,.27+slat*.13,front-.08,length,.10,.05);
   for (const end of [-1,1]) add(cube,timber,0xa0845c,x+end*length*.47,.42,front-.13,.06,.5,.08);
  }
  // Supplies tucked under each counter sit behind the slats, within the existing footprint.
  if (kitchen) {
   for (let i=0;i<5;i++) {
    const size=1.42+i*.025;
    add(basin,matte,i%2?0xa84235:0xb34e3d,-width*.24,.21+i*.082,front-.61,size,1.15,size);
   }
   const stoolX=width*.20, stoolZ=front-.38;
   add(cube,matte,0xad402e,stoolX,.57,stoolZ,.51,.095,.39);
   for(const dx of [-1,1]) for(const dz of [-1,1])
    add(cube,matte,0xac432f,stoolX+dx*.20,.35,stoolZ+dz*.14,.077,.38,.069,0,0,dx*.08);
  } else {
   for(const [x,y,w,h,d] of [[-.97,.37,.74,.36,.54],[-.91,.70,.67,.29,.47],[.69,.41,.93,.43,.57]]){
    const z=front-.48;
    add(cube,matte,0xb29365,x,y,z,w,h,d);
    add(cube,matte,0xcbac7b,x+.07,y+.004,z,.082,h+.012,d+.009);
   }
  }
  function cookware(x,y,z,scale,index,isPot) {
   const color = vesselColors[index%vesselColors.length];
   if (isPot) {
    add(pot,enamel,color,x,y,z,scale,scale,scale);
    add(lid,enamel,color,x,y+.30*scale,z,scale,scale,scale);
    add(rod,matte,0x393830,x,y+.43*scale,z,.063*scale,.065*scale,.063*scale);
    for(const side of [-1,1]) add(loop,enamel,0x413c36,x+side*.38*scale,y+.22*scale,z,.10*scale,.065*scale,.08*scale,Math.PI/2);
   } else {
    for(let layer=0;layer<3;layer++)
     add(basin,enamel,layer===1?0xe2d5b5:color,x,y+layer*.065*scale,z,scale,scale,scale);
   }
  }
  function wicker(x,y,z,scale,index,handle) {
   const color = caneColors[index%caneColors.length];
   add(basket,matte,color,x,y,z,scale,scale,scale);
   const bands=compact?4:7;
   for(let i=0;i<bands;i++){
    const t=i/(bands-1),r=(.344+t*.057)*scale;
    add(loop,matte,i===bands-1?0x906341:0xbe905d,x,y+(.085+t*.397)*scale,z,r,r,.13*scale,Math.PI/2);
   }
   const ribs=compact?8:16;
   for(let i=0;i<ribs;i++){
    const a=i*2*Math.PI/ribs;
    add(rod,matte,0xdbb782,x+.374*scale*Math.sin(a),y+.283*scale,z+.374*scale*Math.cos(a),.011*scale,.40*scale,.011*scale,.145*Math.cos(a),0,-.145*Math.sin(a));
   }
   if(handle) add(loop,matte,0x9e7449,x,y+.47*scale,z,.385*scale,.41*scale,.23*scale);
  }
  for (const [row,height,z] of [[0,1.184,front-.31],[1,1.612,shelfZ],[2,2.232,shelfZ]]) {
   const count=kitchen?(row?7:5):(row?5:4);
   for(let i=0;i<count;i++){
    const x=((i+.5)/count-.5)*(width-.32);
    const scale=(row?.67:1.03)*(1+.07*Math.cos(i*2+row));
    if(kitchen) cookware(x,height,z,scale,i+row,(i+row)%3!==1);
    else if ((i+row)%3===1) {
     for(let n=0;n<(row?2:3);n++)
      add(basin,matte,caneColors[(i+n)%3],x,height+n*.057*scale,z,1.19*scale,.62*scale,1.19*scale);
    } else wicker(x,height,z,scale,i+row,(i+row)%2===0);
   }
  }
  if(kitchen) {
   const railX=width*.30, railZ=front-.12;
   add(cube,matte,post,railX,2.62,railZ,width*.33,.035,.045);
   for(const end of [-1,1]) add(rod,matte,post,railX+end*width*.15,2.74,railZ,.014,.24,.014);
   for(let i=0;i<5;i++){
    const x=railX+(i-2)*.33, y=2.18+.055*Math.cos(i*2);
    add(loop,enamel,0x8c8980,x,2.60,railZ,.026,.054,.026);
    add(rod,enamel,0xb2aea1,x,(2.56+y)/2,railZ,.017,2.56-y,.017);
    add(basin,enamel,0xbcb8ac,x,y-.085,railZ,.29,.28,.29,-1.08,.12*Math.sin(i),0);
   }
  }
  // Alternating woven panels follow one continuous sagging canopy.
  const cloth=kitchen?[0x466f70,0xd3cbaf]:[0xad8147,0xd6bd8d];
  const panels=kitchen?12:9;
  const vertices=[],colors=[],uv=[];
  for(let i=0;i<panels;i++){
   const left=(i/panels-.5)*(width+.36),right=((i+1)/panels-.5)*(width+.36);
   const hem=x=>2.83-.07*Math.cos(x/width*Math.PI)-.024*Math.cos(x*4);
   const rear=-depth/2-.18, edge=depth/2+.18;
   const corners=[[left,3.04,rear],[right,3.04,rear],[left,hem(left),edge],[right,hem(right),edge],[left,hem(left)-.17,edge+.018],[right,hem(right)-.17,edge+.018]];
   const color = new T.Color(cloth[i%2]);
   for (const corner of [0,2,1,1,2,3,2,4,3,3,4,5]) {
    vertices.push(...corners[corner]);
    colors.push(color.r,color.g,color.b);
    uv.push(corners[corner][0],corner<2?0:corner<4?depth:depth+.17);
   }
  }
  const roof=new T.BufferGeometry();
  roof.setAttribute('position',new T.Float32BufferAttribute(vertices,3));roof.setAttribute('color',new T.Float32BufferAttribute(colors,3));roof.computeVertexNormals();
  roof.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  room.add(new T.Mesh(roof,new T.MeshStandardMaterial({map:awningTexture,vertexColors:true,side:T.DoubleSide,roughness:.95})));
  for(const [material,shapes] of batches) for(const [geo,parts] of shapes){
   const mesh=new T.InstancedMesh(geo,material,parts.length);
   parts.forEach(([matrix,color],i)=>{mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,new T.Color(color));});
   room.add(mesh);
  }
 }
}
