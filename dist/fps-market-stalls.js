import * as T from './vendor/three.module.js';

// Collect the canvas for all ordinary stalls into one mesh. The hem and pitched
// panels follow the long side, including stands rotated across a lane.
export function buildStallAwnings(parent,stalls,texture,compact){
 const positions=[],uv=[],colors=[];
 const palettes=[
  [0xa95743,0xe0c79c],[0x527763,0xcecb9f],
  [0x526f83,0xc1c8bc],[0xb5854e,0xe0cda7]
 ];
 for(const {x,z,w,d,shop} of stalls){
  const alongX=w>=d,length=Math.max(w,d)+.36,depth=Math.min(w,d)+.36;
  const stripes=Math.max(4,Math.round(length/.55));
  const palette=palettes[shop%4];
  function point(u,v,hem){
   const a=(u-.5)*length,b=(v-.5)*depth;
   const y=3.04-.22*Math.abs(2*v-1)-.045*Math.sin(u*Math.PI)
    -.025*Math.sin(u*Math.PI*stripes*2)-(hem?.12+.045*Math.sin((u*stripes%1)*Math.PI):0);
   return alongX?[x+a,y,z+b]:[x+b,y,z+a];
  }
  function panel(u0,u1,v0,v1,hem,tint){
   for(const [right,end] of [[0,0],[0,1],[1,0],[1,0],[0,1],[1,1]]){
    const u=right?u1:u0,v=end?v1:v0;
    positions.push(...point(u,v,hem&&end));uv.push(u*length,v*depth+(hem&&end?.16:0));
    colors.push(tint.r,tint.g,tint.b);
   }
  }
  const steps=compact?2:4;
  for(let stripe=0;stripe<stripes;stripe++){
   const tint=new T.Color(palette[stripe%3===1?1:0]);
   for(let n=0;n<steps;n++){
    const u=(stripe+n/steps)/stripes,next=(stripe+(n+1)/steps)/stripes;
    panel(u,next,0,.5,false,tint);panel(u,next,.5,1,false,tint);
    panel(u,next,0,0,true,tint);panel(u,next,1,1,true,tint);
   }
  }
 }
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
 g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
 g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
 g.computeVertexNormals();
 parent.add(new T.Mesh(g,new T.MeshStandardMaterial({map:texture,vertexColors:true,roughness:.94,side:T.DoubleSide})));
}

// Mount shutters on actual building faces behind stalls. Limit their width to
// the supporting wall so a display never appears to close a neighbouring lane.
export function buildShopFronts(parent,stalls,walls){
 const metal=new T.TextureLoader().load(new URL('./yomang-shop-shutter.png',import.meta.url).href);
 metal.colorSpace=T.SRGBColorSpace;
 const panels=[],frames=[],pose=new T.Object3D();
 for(const stall of stalls){
  const alongX=stall.w>=stall.d,center=alongX?stall.x:stall.z,across=alongX?stall.z:stall.x;
  const length=alongX?stall.w:stall.d,depth=alongX?stall.d:stall.w;
  let best=null;
  for(const wall of walls){
   if(wall.kind!=='building'||wall.h<3.3)continue;
   const axis=alongX?wall.x:wall.z,normal=alongX?wall.z:wall.x;
   const span=alongX?wall.w:wall.d,thickness=alongX?wall.d:wall.w;
   const side=Math.sign(across-normal),face=normal+side*thickness/2;
   const gap=side*(across-face)-depth/2;
   if(!side||gap<-.12||gap>1.15)continue;
   const left=Math.max(axis-span/2+.04,center-length/2),right=Math.min(axis+span/2-.04,center+length/2);
   const width=right-left,score=width-gap;
   if(width>1.1&&(!best||score>best.score))best={face,side,left,right,width,score};
  }
  if(!best)continue;
  const {face,side,left,right,width}=best,normal=face+side*.024;
  const rotation=alongX?(side>0?0:Math.PI):side*Math.PI/2;
  const sections=Math.max(1,Math.round(width/2.55));
  function mount(u,y,offset,w,h,d){
   pose.position.set(alongX?u:normal+side*offset,y,alongX?normal+side*offset:u);
   pose.rotation.set(0,rotation,0);pose.scale.set(w,h,d);pose.updateMatrix();
   return pose.matrix.clone();
  }
  for(let i=0;i<sections;i++){
   const u=left+width*(i+.5)/sections;
   panels.push([mount(u,1.44,0,width/sections-.042,2.78,1),[0x92a095,0xa9a39a,0x9dacae][(stall.shop+i)%3]]);
  }
  frames.push(mount((left+right)/2,2.90,.058,width,.14,.12));
  for(let i=0;i<=sections;i++)frames.push(mount(left+width*i/sections,1.44,.031,.041,2.82,.069));
 }
 if(!panels.length){metal.dispose();return;}
 const shutters=new T.InstancedMesh(new T.PlaneGeometry(1,1),new T.MeshStandardMaterial({map:metal,roughness:.6,metalness:.15}),panels.length);
 panels.forEach(([m,c],i)=>{shutters.setMatrixAt(i,m);shutters.setColorAt(i,new T.Color(c));});
 parent.add(shutters);
 const trim=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshStandardMaterial({color:0x686c61,roughness:.75}),frames.length);
 frames.forEach((m,i)=>trim.setMatrixAt(i,m));parent.add(trim);
}
