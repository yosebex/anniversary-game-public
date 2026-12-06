import {addFlightObjects} from './fps-flight.js';
import * as T from './vendor/three.module.js';

// Hand-built stage scenery. Opaque instancing keeps the same props on mobile and desktop.
const palette={
  ivory:'#ded3b7',chalk:'#f0eadd',stone:'#d0c6af',base:'#aba699',slate:'#495a63',
  brass:'#b28a47',gold:'#eed290',bronze:'#6c5639',navy:'#293e56',aqua:'#85bfca',
  walnut:'#744c35',darkwood:'#49372c',ash:'#bc9668',leather:'#416255',oxblood:'#874248',
  paper:'#e6d9bb',pageEdge:'#d3c1a1',ink:'#243a51',green:'#536c50',leaf:'#79965b',
  hedge:'#4d7054',yellow:'#e7b35e',pink:'#bd7477',water:'#91c7c8',glass:'#c7e6e4',
  sky:'#bedfeb',light:'#faedbc',carpet:'#46596d',silk:'#497289',cloud:'#e9f0e9',
  petrol:'#376c70',tile:'#b4aea3',lawn:'#91a574',plum:'#755967',cream:'#e3d2ad',
  linen:'#f4efe1',chrome:'#b9c8c5'
};
function seeded(initial){
  let seed=initial;
  return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
}
function swatch(kind){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=256;
  const c=canvas.getContext('2d'),random=seeded(1977);
  c.fillStyle='#eeeeea';c.fillRect(0,0,256,256);
  if(kind==='grain'){
    for(let i=0;i<230;i++){
      const y=random()*256,p=random()*6.28;
      c.strokeStyle=i%5?'rgba(71,47,25,.16)':'rgba(255,248,219,.75)';
      c.lineWidth=.3+random()*1.75;c.beginPath();
      for(let x=0;x<=256;x+=8){
        const wave=y+Math.sin(x/256*Math.PI*2+p)*2.6+Math.sin(x/256*Math.PI*6+p)*.7;
        if(x)c.lineTo(x,wave);else c.moveTo(x,wave);
      }c.stroke();
    }
  }else if(kind==='fabric'){
    for(let i=0;i<256;i+=3){c.fillStyle=i%2?'#6a65523b':'#ffffff99';c.fillRect(i,0,1,256);c.fillRect(0,i,256,1);}
    for(let i=0;i<2700;i++){c.fillStyle=i%2?'#6a65521f':'#ffffff80';c.fillRect(random()*256,random()*256,1,2);}
  }else if(kind==='stone'){
    for(let i=0;i<5900;i++){
      c.fillStyle=i%3?'#75684f25':'#ffffffba';c.fillRect(random()*256,random()*256,.5+random()*2,.5+random()*2);
    }
    for(let n=0;n<7;n++){const y=random()*256;c.strokeStyle='#8c806c24';c.lineWidth=.75;c.beginPath();
      for(let x=0;x<=256;x+=8){const p=y+Math.sin(Math.PI*x/128+n)*6+Math.sin(x/256*Math.PI*8+n*2)*2;x?c.lineTo(x,p):c.moveTo(x,p);}c.stroke();}
  }else if(kind==='paving'){
    c.fillStyle='#acaaa1';c.fillRect(0,0,256,256);
    for(let row=0;row<4;row++)for(let col=-1;col<3;col++){
      const x=col*128+row%2*64,y=row*64,lum=Math.floor(213+random()*23);
      c.fillStyle='rgb('+lum+','+(lum-2)+','+(lum-7)+')';c.fillRect(x+1,y+1,126,62);
      c.fillStyle='#fff9';c.fillRect(x+1,y+1,126,1);
    }
    for(let i=0;i<3600;i++){c.fillStyle=i%2?'#494c4528':'#fffc';c.fillRect(random()*256,random()*256,1,1);}
  }else{
    for(let i=0;i<3900;i++){c.fillStyle=i%3?'#515f3730':'#fcffe877';c.fillRect(random()*256,random()*256,1,2.8);}
  }
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.wrapS=map.wrapT=T.RepeatWrapping;
  return map;
}
function stageBatch(root){
  const surfaces={},materials={},groups=new Map();
  function material(name){
    if(materials[name])return materials[name];
    const grain=['walnut','darkwood','ash'].includes(name);
    const fabric=['silk','leather','carpet','navy','plum','oxblood','linen'].includes(name);
    const stone=['stone','ivory','chalk','base'].includes(name);
    const plant=['leaf','hedge','lawn','green'].includes(name);
    const type=grain?'grain':fabric?'fabric':stone?'stone':plant?'leaf':name==='tile'?'paving':null;
    const metal=['bronze','brass','gold','chrome'].includes(name);
    const mat=new T.MeshStandardMaterial({color:palette[name],roughness:metal?.44:name==='water'?.22:.83,
      metalness:metal?.34:0, emissive:name==='light'?0xffe4a2:name==='glass'?0xbedbdd:0x000000,
      emissiveIntensity:name==='light'?.4:.11});
    if(type){
      const size=type==='paving'?3.3:grain?2.2:1.35;
      mat.map=surfaces[type]||(surfaces[type]=swatch(type));
      // The scaled instances need consistent grain and tile sizes in world space.
      mat.onBeforeCompile=shader=>{
        shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 stagePosition; varying vec3 stageAxis;')
          .replace('#include <begin_vertex>',`#include <begin_vertex>
            stagePosition=(instanceMatrix*vec4(position,1.0)).xyz;
            stageAxis=normalize(mat3(instanceMatrix)*normal);`);
        shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 stagePosition; varying vec3 stageAxis;')
          .replace('#include <map_fragment>',`vec3 n=abs(normalize(stageAxis));
            vec2 p=n.y>=n.x&&n.y>=n.z?stagePosition.xz:(n.z>=n.x?stagePosition.xy:stagePosition.zy);
            diffuseColor *= texture2D(map,p/${size.toFixed(2)});`);
      };
      mat.customProgramCacheKey=()=>type;
    }
    materials[name]=mat;return mat;
  }
  const geometry={box:new T.BoxGeometry(1,1,1),drum:new T.CylinderGeometry(.5,.5,1,24),
    thinDrum:new T.CylinderGeometry(.5,.5,1,12),sphere:new T.SphereGeometry(.5,12,8),
    crown:new T.IcosahedronGeometry(.5,1),cone:new T.ConeGeometry(.5,1,16),
    dome:new T.SphereGeometry(.5,24,8,0,Math.PI*2,0,Math.PI/2),
    ring:new T.TorusGeometry(.46,.04,6,40)};
  const matrix=new T.Matrix4(),rot=new T.Euler(),q=new T.Quaternion(),pos=new T.Vector3(),scale=new T.Vector3();
  function shape(geo,name,x,y,z,w,h,d,rx=0,ry=0,rz=0){
    const key=geo+':'+name;
    if(!groups.has(key))groups.set(key,{geo,name,items:[]});
    q.setFromEuler(rot.set(rx,ry,rz));matrix.compose(pos.set(x,y,z),q,scale.set(w,h,d));
    groups.get(key).items.push(matrix.clone());
  }
  const box=(...args)=>shape('box',...args);
  const cyl=(...args)=>shape('drum',...args);
  function flush(){
    const used=new Set();
    for(const {geo,name,items}of groups.values()){
      used.add(geo);
      const mesh=new T.InstancedMesh(geometry[geo],material(name),items.length);
      mesh.name=name+'-'+geo;items.forEach((m,i)=>mesh.setMatrixAt(i,m));
      mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();
      mesh.castShadow=name!=='water'&&name!=='glass'&&name!=='light';mesh.receiveShadow=true;root.add(mesh);
    }
    for(const key of Object.keys(geometry))if(!used.has(key))geometry[key].dispose();
  }
  return {root,box,cyl,shape,flush};
}
function border(b,x,z,w,d,y,t,mat){
  b.box(mat,x,y,z-d/2,w,.018,t);b.box(mat,x,y,z+d/2,w,.018,t);
  b.box(mat,x-w/2,y,z,t,.018,d-t);b.box(mat,x+w/2,y,z,t,.018,d-t);
}
function base(b,w,body,trim){
  b.box(body,w.x,w.h/2,w.z,w.w,w.h,w.d);
  b.box(trim,w.x,w.h-.06,w.z,w.w+.025,.12,w.d+.025);
}
function boardPanel(b,x,y,z,w,h,d,face,frame){
  b.box(frame,x,y,z,w,h,d);
  b.box(face,x,y,z,w-.18,h-.18,d+.024);
}
function bottomTrim(b,w,mat,h=.16){
  b.box(mat,w.x,h/2+.012,w.z,w.w+.035,h,w.d+.035);
}
function pillows(b,w,back,main,trim){
  const f=w.facing||1,bz=w.z-f*(w.d/2-.20);
  if(w.kind==='bench'){
    for(const side of [-1,1])b.box('slate',w.x+side*w.w*.32,.22,w.z,.16,.40,w.d*.72);
  }else b.box('darkwood',w.x,.23,w.z,w.w,.46,w.d);
  b.box(main,w.x,.61,w.z,w.w-.08,.4,w.d-.06);
  const n=Math.max(2,Math.round(w.w/1.38)),cw=(w.w-.32)/n;
  for(let i=0;i<n;i++){const x=w.x-w.w/2+.16+(i+.5)*cw;
    b.box(main,x,(w.h+.48)/2-.045,bz,cw-.08,w.h-.56,.29,-f*.08);
    b.shape('sphere',main,x,w.h-.19,bz,cw-.06,.42,.32);
    b.shape('sphere',back,x,w.h-.32,bz+f*.16,cw-.22,.49,.13);
    b.shape('sphere',trim,x,.790,w.z+f*.115,cw-.045,.145,w.d*.72);
    if(w.kind==='bench'){
      b.box('linen',x,w.h-.129,bz+f*.181,cw*.68,.19,.034,-f*.10);
      b.box('stone',x,.825,bz-f*.18,cw-.32,.31,.03);
      if(i<n-1)b.box('slate',x+cw*.5,.87,w.z,.11,.12,w.d*.83);
      b.box('brass',x,.91,bz-f*.203,.13,.032,.014);
    }else{
      b.shape('sphere',i%2?'cream':'silk',x+(i%2?.13:-.13),.99,bz+f*.26,.48,.47,.17,-f*.09,0,i%2?.12:-.14);
    }
  }
  for(const s of [-1,1]){b.box(main,w.x+s*(w.w/2-.084),.76,w.z,.168,.46,w.d);
    b.box(trim,w.x+s*(w.w/2-.08),.995,w.z,.16,.03,w.d-.04);}
}
function deckLight(scene,renderer,settings){
  scene.background=new T.Color(settings.sky);scene.fog=new T.Fog(settings.sky,35,85);
  const hemi=new T.HemisphereLight(settings.top,settings.bottom,settings.fill);scene.add(hemi);
  const sun=new T.DirectionalLight(settings.sun,settings.key);sun.position.set(...settings.pos);scene.add(sun);
  if(renderer?.shadowMap?.enabled){
    sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);
    Object.assign(sun.shadow.camera,{left:-36,right:36,top:38,bottom:-38,far:100});sun.shadow.camera.updateProjectionMatrix();sun.shadow.bias=-.00025;sun.shadow.normalBias=.055;
  }
}
function flag(b,x,y,z,w=2.8,h=1.42){
  const poleX=x-w/2-.07;b.cyl('brass',poleX,y-.47,z,.09,h+1.6,.09);
  b.shape('sphere','gold',poleX,y+h/2+.17,z,.16,.2,.16);
  const strips=13;
  for(let i=0;i<strips;i++)b.box(i%2?'chalk':'oxblood',x,y+h/2-h/strips*(i+.5),z,w,h/strips,.055);
  b.box('navy',x-w*.29,y+h*.23,z+.041,w*.42,h*.54,.035);
  for(let row=0;row<3;row++)for(let col=0;col<5;col++)
    b.box('chalk',x-w*.46+col*w*.075,y+h*.43-row*h*.15,z+.065,.041,.041,.009);
}
function windowFrame(b,x,y,z,w,h,side,frame,panes=3){
  const face=(mat,dx,dy,dz,width,height,depth)=>{
    if(side==='north'||side==='south'){const s=side==='north'?1:-1;b.box(mat,x+dx,y+dy,z+s*dz,width,height,depth);}
    else {const s=side==='west'?1:-1;b.box(mat,x+s*dz,y+dy,z+dx,depth,height,width);}
  };
  face(frame,0,0,0,w+.19,h+.23,.12);face('glass',0,0,.075,w,h,.045);
  for(let i=1;i<panes;i++)face(frame,w*(i/panes-.5),0,.124,.065,h,.048);
  face(frame,0,h*.02,.128,w,.065,.05);face(frame,0,-h*.5,.12,w+.28,.13,.25);
}
// A continuous view down the fuselage, sampled through individual window cutouts.
function cabinWindows(b,m){
  const shape=new T.Shape();
  shape.absellipse(0,0,.33,.46,0,Math.PI*2,false,0);
  const geometry=new T.ShapeGeometry(shape,24);
  const flight={value:0};
  const sky=new T.TextureLoader().load('market-cloud-sky.png');
  sky.wrapS=T.RepeatWrapping;
  const material=new T.ShaderMaterial({
    uniforms:{flight,sky:{value:sky}},
    vertexShader:`varying vec2 viewCoord;
      void main(){
        vec4 point=instanceMatrix*vec4(position,1.);
        viewCoord=point.zy;
        gl_Position=projectionMatrix*modelViewMatrix*point;
      }`,
    fragmentShader:`uniform sampler2D sky;
      uniform float flight;
      varying vec2 viewCoord;
      void main(){
        float altitude=smoothstep(3.,26.,flight)*(1.-smoothstep(275.,302.,flight));
        float roll=.055*sin(flight*2.1)*smoothstep(130.,136.,flight)*(1.-smoothstep(146.,152.,flight));
        float pitch=.12*(sin(3.14159*clamp((flight-3.)/26.,0.,1.))-sin(3.14159*clamp((flight-275.)/28.,0.,1.)));
        float y=viewCoord.y-1.58+altitude*.7+roll-viewCoord.x*pitch;
        float x=viewCoord.x*.015+flight*.007;
        vec3 color=texture2D(sky,vec2(fract(x),clamp(.53+y*.20,.16,.94))).rgb;
        float ground=1.-smoothstep(-.04,.035,y);
        float stripe=smoothstep(.21,.26,fract(x*8.+flight*.27))*(1.-smoothstep(.50,.56,fract(x*8.+flight*.27)));
        vec3 runway=mix(vec3(.27,.31,.33),vec3(.83,.84,.76),stripe*(1.-smoothstep(.018,.032,abs(y+.19))));
        gl_FragColor=vec4(mix(color,runway,ground),1.);
      }`
  });
  const windows=new T.InstancedMesh(geometry,material,42);
  const pose=new T.Object3D();let i=0;
  for(const side of [-1,1])for(let row=-10;row<=10;row++){
    pose.position.set(side*(m.width/2-.53),1.72,row*2.42);
    pose.rotation.y=-side*Math.PI/2;pose.updateMatrix();windows.setMatrixAt(i++,pose.matrix);
  }
  b.root.add(windows);
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const objects=addFlightObjects(b.root,m.flight);
  b.root.parent.userData.updateFlight=(time,charge=0,diving=false)=>{
    objects(time,charge,diving,reduced.matches);
    flight.value=reduced.matches?60:time/1000;
    const strip=b.root.getObjectByName('light-box');
    if(strip)strip.material.emissive.setHex(time>=130000&&time<152000?0xffaa37:0xffe4a2);
  };
}

function cabin(b,m){
  const W=m.width,D=m.depth,C=m.ceiling;
  b.box('carpet',0,-.095,0,W,.19,D);
  b.box('navy',0,.009,0,1.82,.012,D-.4);
  for(const side of [-1,1]){
    const edge=side*(W/2-.06);
    b.box('cream',edge,C/2,0,.48,C,D);
    b.box('slate',edge-side*.25,.32,0,.10,.62,D);
    b.box('brass',side*.94,.02,0,.035,.015,D-.5);
    // Sloping window reveals and overhead lockers curve the wall into the crown.
    b.box('ivory',edge-side*.34,2.65,0,.18,1.60,D,0,0,side*.32);
    b.box('ivory',edge-side*1.48,C-.24,0,2.5,.17,D,0,0,side*.21);
    b.box('light',edge-side*2.69,C-.07,0,.09,.04,D-.4);
    for(let row=-10;row<=10;row++){
      const station=row*2.42;
      b.shape('sphere','base',edge-side*.29,1.72,station,.23,1.26,.98);
      b.shape('sphere','ivory',edge-side*.35,1.72,station,.21,1.16,.89);
      b.box('stone',edge-side*.79,2.91,station,1.18,.53,2.38,0,0,side*.13);
      b.box('ivory',edge-side*1.36,2.87,station,.11,.39,2.34,0,0,side*.13);
      b.box('bronze',edge-side*1.43,2.79,station,.035,.035,.27);
      b.box('light',edge-side*.76,2.60,station,.08,.035,2.30);
    }
    const end=side*(D/2-.04);
    b.box('ivory',0,C/2,end,W,C,.54);
    b.box('walnut',0,1.24,end-side*.325,2.05,2.48,.1);
    boardPanel(b,0,1.24,end-side*.40,1.66,2.27,.09,'ash','bronze');
    b.box('light',0,2.64,end-side*.41,1.94,.06,.10);
  }
  b.box('ivory',0,C+.08,0,W,.16,D);
  for(let z=-24;z<=24;z+=3){
    b.box('base',0,C-.012,z,W-.8,.025,.022);
    for(const side of [-1,1]){
      const x=side*2.7;
      b.box('stone',x,C-.05,z,1.1,.08,.57);
      b.cyl('slate',x-.20,C-.10,z,.18,.026,.18);
      b.cyl('light',x+.20,C-.10,z,.13,.027,.13);
    }
  }
  const lounge=m.flight.lounge;
  b.box('walnut',lounge.x,1.34,lounge.z+.71,1.26,1.37,.11);
  b.box('silk',lounge.x,1.59,lounge.z+.61,.98,.62,.13);
  b.box('linen',lounge.x,1.79,lounge.z+.53,.73,.22,.05);
  cabinWindows(b,m);
  for(const w of m.walls.slice(4)){
    if(w.kind==='bench'||w.kind==='sofa')pillows(b,w,w.kind==='bench'?'silk':'ash',w.kind==='bench'?'navy':'leather',w.kind==='bench'?'silk':'green');
    else if(w.kind==='pod'||w.kind==='divider'){base(b,w,'cream','brass');bottomTrim(b,w,'navy',.39);
      for(const sign of [-1,1]){const z=w.z+sign*(w.d/2+.026);
        b.box('walnut',w.x,w.h*.55,z,w.w-.24,.49,.035);
        b.box('brass',w.x,w.h*.65,z+sign*.022,w.w-.25,.026,.013);}
    }else{
      base(b,w,w.kind==='galley'?'slate':'walnut',w.kind==='galley'?'ivory':'cream');bottomTrim(b,w,'navy',.17);
      const n=Math.max(2,Math.floor(w.w/1.2)),cw=(w.w-.15)/n;
      for(const s of [-1,1])for(let i=0;i<n;i++){
        const x=w.x-w.w/2+.075+cw*(i+.5),z=w.z+s*(w.d/2+.035);
        boardPanel(b,x,w.h*.50,z,cw-.06,w.h-.35,.04,w.kind==='galley'?'stone':'ash','bronze');
        b.box('brass',x,w.h*.64,z+s*.045,.34,.055,.045);
      }
    }
  }
  for(const w of m.overhangs)b.box('cream',w.x,w.y+w.h/2,w.z,w.w,w.h,w.d);
}
function column(b,x,z,height,rise=0,r=.41){
  const at=(name,y,diameter,h)=>b.cyl(name,x,rise+y,z,diameter,h,diameter);
  b.box('stone',x,rise+.12,z,r*2.8,.24,r*2.8);
  at('ivory',.35,r*2.66,.23);at('chalk',.51,r*2.32,.12);
  at('ivory',height*.51,r*1.9,height-1.0);
  for(let n=0;n<10;n++){
    const a=n/10*Math.PI*2;
    b.shape('thinDrum','chalk',x+Math.cos(a)*r*.88,rise+height*.51,z+Math.sin(a)*r*.88,
      r*.20,height-1.18,r*.20);
  }
  at('chalk',height-.48,r*2.24,.12);at('ivory',height-.30,r*2.58,.22);
  b.box('chalk',x,rise+height-.085,z,r*2.77,.17,r*2.77);
}
function shrub(b,w,bloom){
  const random=seeded(Math.floor((w.x+54)*789+(w.z+58)*47));
  const xN=Math.max(1,Math.round(w.w/1.1)),zN=Math.max(1,Math.round(w.d/1.1));
  b.box('stone',w.x,.28,w.z,w.w,.56,w.d);
  b.box('ivory',w.x,.54,w.z,w.w+.045,.1,w.d+.045);
  b.box('hedge',w.x,(w.h+.32)/2,w.z,w.w-.30,w.h-.56,w.d-.30);
  for(let i=0;i<xN;i++)for(let j=0;j<zN;j++){
    const x=w.x-w.w/2+(i+.5)*w.w/xN,z=w.z-w.d/2+(j+.5)*w.d/zN;
    const l=Math.min(w.w/xN,w.d/zN),y=w.h-.19;
    b.shape('crown',random()>.53?'leaf':'green',x,y,z,l*1.14,.46,l*1.12,0,random()*3);
    if(bloom&&random()>.23)b.shape('crown',random()>.5?'pink':'paper',x+l*.18,w.h+.027,z-l*.17,.21,.18,.22);
  }
}
function cedar(b,x,z,height){
  b.shape('thinDrum','darkwood',x,height*.28,z,height*.065,height*.56,height*.065);
  for(let i=0;i<3;i++){
    const diameter=height*(.60-i*.115);
    b.shape('crown',i===2?'leaf':'green',x,height*(.48+i*.18),z,diameter,height*.48,diameter,0,i*.8);
  }
}
function arcadeFacade(b,m){
  const z=-m.depth/2-3.05,w=m.width-5;
  b.box('stone',0,.59,z,w+2,1.18,4.5);b.box('chalk',0,4.07,z,w,5.92,3.9);
  for(const y of [1.31,4.55,6.91])b.box('ivory',0,y,z,w+.35,.12,4.12);
  b.box('slate',0,7.24,z,w+.55,.40,4.20);b.box('ivory',0,7.51,z,w+.8,.19,4.32);
  for(const x of [-17.8,-14.7,-11.6,-8.5,8.5,11.6,14.7,17.8]){
    windowFrame(b,x,2.75,z+2,1.04,1.88,'north','stone',2);
    windowFrame(b,x,5.50,z+2,1.0,1.45,'north','stone',2);
  }
  const porticoZ=z+3.43;
  for(const x of [-5.1,-3.05,-1.02,1.02,3.05,5.1])column(b,x,porticoZ,5.52,1,.44);
  b.box('ivory',0,6.74,porticoZ,12.4,.48,3.9);
  const pediment=new T.Shape();pediment.moveTo(-6.5,0);pediment.lineTo(0,2.32);pediment.lineTo(6.5,0);pediment.closePath();
  const p=new T.Mesh(new T.ExtrudeGeometry(pediment,{depth:3.65,bevelEnabled:false}),
    new T.MeshStandardMaterial({color:palette.chalk,roughness:.8}));
  p.position.set(0,6.96,porticoZ-1.9);p.castShadow=true;b.root.add(p);
  for(const side of [-1,1])b.box('stone',side*3.28,8.13,porticoZ+.00,6.94,.14,3.85,0,0,-side*.345);
  b.cyl('bronze',0,7.57,porticoZ+1.82,.89,.14,.89,Math.PI/2);
  b.shape('ring','gold',0,7.57,porticoZ+1.92,.82,.82,.50);
  flag(b,.78,10.92,z,2.8,1.3);
}
function courtyard(b,m){
  const W=m.width,D=m.depth;
  b.box('tile',0,-.115,0,W,.23,D);
  for(const sz of [-1,1])for(const sx of [-1,1]){
    const x=sx*12,z=sz*8.2;b.box('lawn',x,.009,z,13,.017,8.7);
    border(b,x,z,13.05,8.72,.031,.14,'ivory');
  }
  for(const s of [-1,1]){
    const z=s*(D/2-.15),x=s*(W/2-.15);
    // Continuous solid boundary; the taller facade sits behind its northern wall.
    b.box('stone',0,1.53,z,W,3.06,.5);b.box('ivory',0,3.20,z,W,.30,.54);
    b.box('stone',x,1.53,0,.5,3.06,D);b.box('ivory',x,3.20,0,.54,.30,D);
    for(let i=-18;i<=18;i+=4){
      b.box('chalk',i,1.72,z-s*.26,.4,3.35,.26);b.box('ivory',i,3.45,z-s*.20,.60,.15,.56);
      b.box('base',i,.64,z-s*.27,3.45,.11,.08);
    }
    for(let i=-16;i<=16;i+=4){
      b.box('chalk',x-s*.27,1.72,i,.26,3.35,.40);b.box('ivory',x-s*.20,3.45,i,.56,.15,.60);
      b.box('base',x-s*.27,.64,i,.08,.11,3.45);
    }
    for(let i=-1;i<=1;i++){
      cedar(b,s*(W/2+2.4+i%2),i*11+.9,5.1+Math.abs(i)*.6);
      if(s>0)cedar(b,i*12,D/2+3.0,5.7+Math.abs(i)*.4);
    }
  }
  arcadeFacade(b,m);
  for(const w of m.walls.slice(4)){
    if(['hedge','rosebed','parterre'].includes(w.kind))shrub(b,w,w.kind==='rosebed');
    else if(w.kind==='pergola')column(b,w.x,w.z,w.h,0,.31);
    else if(w.kind==='plinth'){
      b.box('base',w.x,.16,w.z,w.w,.32,w.d);
      b.box('stone',w.x,.75,w.z,w.w*.84,.89,w.d*.84);
      b.box('ivory',w.x,1.21,w.z,w.w*.97,.12,w.d*.97);
      b.cyl('bronze',w.x,1.51,w.z,1.18,.44,1.18);
      b.shape('crown','bronze',w.x,2.04,w.z,1.02,1.10,1.03,0,.6);
      b.shape('sphere','brass',w.x,2.58,w.z,.45,.44,.45);
    }else if(w.kind==='gardenBench')pillows(b,w,'ash','walnut','ash');
    else if(w.kind==='fountain'){
      b.box('base',w.x,.18,w.z,w.w,.36,w.d);
      b.box('stone',w.x,.60,w.z,w.w-.16,.50,w.d-.16);
      b.box('water',w.x,.879,w.z,w.w-.45,.045,w.d-.45);
      for(const s of [-1,1]){b.box('ivory',w.x,.92,w.z+s*(w.d/2-.13),w.w,.23,.26);
        b.box('ivory',w.x+s*(w.w/2-.13),.92,w.z,.26,.23,w.d-.52);}
      for(const x of [-1.35,0,1.35])b.shape('ring','cloud',w.x+x,.914,w.z,.93,.93,.10,Math.PI/2);
    }
  }
  for(const w of m.overhangs){
    for(const s of [-1,1])b.box('ivory',w.x,w.y+w.h/2,w.z+s*(w.d/2-.10),w.w,w.h,.20);
    for(let i=0;i<10;i++){const x=w.x+w.w*((i+.5)/10-.5);
      b.box(i%3?'ash':'green',x,w.y+w.h*.54,w.z,.28,w.h*.89,w.d);}
  }
}

function ovalRug(b,x,z,rx,rz){
  b.cyl('navy',x,.013,z,rx*2,.022,rz*2);
  b.cyl('gold',x,.030,z,rx*1.91,.011,rz*1.91);
  b.cyl('silk',x,.043,z,rx*1.88,.011,rz*1.88);
  b.cyl('cream',x,.057,z,rx*1.62,.012,rz*1.62);
  b.cyl('carpet',x,.070,z,rx*1.59,.012,rz*1.59);
  for(let i=0;i<40;i++){
    const a=i*Math.PI*2/40;
    b.shape('sphere','paper',x+rx*.87*Math.cos(a),.056,z+rz*.87*Math.sin(a),
      .22,.024,.11,0,-a);
  }
  b.cyl('brass',x,.084,z,4.7,.012,3.4);b.cyl('navy',x,.097,z,4.45,.012,3.17);
  for(let i=0;i<14;i++){
    const a=i*Math.PI/7;b.shape('sphere','gold',x+1.85*Math.cos(a),.114,z+1.18*Math.sin(a),.15,.026,.12,0,-a);
  }
}
function shelves(b,w){
  b.box('darkwood',w.x,w.h/2,w.z,w.w,w.h,w.d);
  b.box('walnut',w.x,w.h-.08,w.z,w.w+.06,.16,w.d+.06);
  const random=seeded(Math.round((w.x+26)*137)),colors=['oxblood','petrol','navy','ash','leather','plum'];
  for(const sign of [-1,1]){
    const z=w.z+sign*(w.d/2+.011);
    for(let row=0;row<3;row++){
      const y=.28+row*(w.h-.49)/3;
      b.box('ash',w.x,y,z,w.w-.14,.095,.07);
      let x=w.x-w.w/2+.19;
      while(x<w.x+w.w/2-.33){
        const width=.12+.125*random(),h=.30+random()*.23,material=colors[Math.floor(random()*colors.length)];
        b.box(material,x+width/2,y+h/2+.053,z+sign*.041,width-.018,h,.071);
        b.box('brass',x+width/2,y+h*.65,z+sign*.084,width*.77,.023,.017);
        x+=width;
      }
    }
    for(const sx of [-1,1])b.box('walnut',w.x+sx*(w.w/2-.09),w.h/2,z,.18,w.h,.12);
  }
}
function landscape(b,x,y,z,w,h,facing){
  // Shallow scenic reliefs double as gallery art without text or logos.
  const sign=facing;
  b.box('brass',x,y,z,w,h,.075);
  b.box('paper',x,y,z+sign*.043,w-.13,h-.13,.028);
  b.box('sky',x,y,z+sign*.066,w-.28,h-.29,.023);
  b.shape('sphere','light',x+w*.22,y+h*.18,z+sign*.080,.31,.31,.028);
  for(let i=0;i<3;i++){
    b.shape('sphere',i===0?'silk':i===1?'green':'leaf',x+(i-1)*w*.17,y-h*.17-i*.037,z+sign*(.097+i*.009),
      w*(.51-i*.07),h*(.42-i*.04),.026);
  }
}
function lamp(b,x,y,z,s){
  b.cyl('brass',x,y+s*.036,z,s*.53,s*.07,s*.53);
  b.cyl('bronze',x,y+s*.31,z,s*.105,s*.55,s*.105);
  b.shape('sphere','brass',x,y+s*.26,z,s*.28,s*.36,s*.28);
  b.shape('cone','cream',x,y+s*.76,z,s*.68,s*.53,s*.68);
  b.cyl('light',x,y+s*.505,z,s*.67,s*.017,s*.67);
}
function palm(b,w){
  b.cyl('bronze',w.x,.38,w.z,w.w*.78,.76,w.d*.78);
  b.cyl('brass',w.x,.75,w.z,w.w*.90,.12,w.d*.90);
  b.shape('thinDrum','walnut',w.x,(w.h+.48)/2,w.z,.14,w.h-.65,.14);
  for(let j=0;j<2;j++)for(let i=0;i<8;i++){
    const a=(i+j*.43)*Math.PI/4,l=(j?.85:1)*w.w*.95;
    b.shape('sphere',i%3?'leaf':'green',w.x+l*.20*Math.cos(a),w.h-.27+j*.15,w.z+l*.20*Math.sin(a),
      l*.66,.10,.28,0,-a,(i%2?.21:-.18));
  }
}
function ovalOffice(b,m){
  const W=m.width,D=m.depth,C=m.ceiling;
  b.box('ash',0,-.105,0,W,.21,D);
  for(let x=-18;x<20;x+=2)b.box('walnut',x,.007,0,.037,.014,D-.6);
  ovalRug(b,0,0,12.8,9.7);
  const shell=(x,z,w,d)=>{
    b.box('ivory',x,C/2,z,w,C,d);
    b.box('base',x,.18,z,w+.07,.35,d+.07);
    b.box('cream',x,.76,z,w+.055,.72,d+.055);
    b.box('chalk',x,1.19,z,w+.11,.12,d+.11);
    b.box('stone',x,C-.32,z,w+.12,.22,d+.12);
    b.box('gold',x,C-.19,z,w+.15,.048,d+.15);
    b.box('chalk',x,C-.10,z,w+.22,.12,d+.22);
  };
  for(const s of [-1,1]){
    const z=s*(D/2-.02),x=s*(W/2-.02);
    shell(0,z,W,.58);shell(x,0,.58,D);
    for(const wx of [-10,-5,0,5,10]){
      if(s<0||Math.abs(wx)===10){
        windowFrame(b,wx,3.71,z-s*.34,3.4,3.77,s<0?'north':'south','chalk',3);
        b.box('brass',wx,5.91,z-s*.46,4.22,.1,.13);
        for(const sx of [-1,1]){
          for(let i=0;i<5;i++)b.shape('thinDrum',i%2?'silk':'navy',
            wx+sx*(1.72+i*.105),3.64,z-s*(.39+.045*Math.cos(i)),.22,4.1,.18);
          b.box('gold',wx+sx*1.93,3.17,z-s*.55,.55,.09,.05);
        }
      }else if(wx!==0)landscape(b,wx,3.77,z-s*.36,2.64,2.0,-s);
      else{
        boardPanel(b,wx,2.08,z-s*.30,3.16,4.08,.17,'walnut','cream');
        for(const sx of [-1,1]){
          boardPanel(b,sx*.71,2.51,z-s*.41,1.16,1.77,.065,'ash','brass');
          b.shape('sphere','gold',sx*.21,1.78,z-s*.47,.12,.12,.12);
        }
      }
    }
    for(const wz of [-7,0,7])windowFrame(b,x-s*.37,3.57,wz,3.35,2.65,s<0?'west':'east','chalk',3);
  }
  b.box('cream',0,C+.13,0,W,.26,D);
  for(const s of [-1,1]){b.box('chalk',s*15.7,C-.12,0,.55,.22,D-1);b.box('gold',0,C-.15,s*12.9,W-1,.17,.16);}
  for(const w of m.walls.slice(4)){
    if(w.kind==='alcove'){shell(w.x,w.z,w.w,w.d);}
    else if(w.kind==='case')shelves(b,w);
    else if(w.kind==='settee')pillows(b,w,'cream','leather','ash');
    else if(w.kind==='palm')palm(b,w);
    else if(w.kind==='screen'){
      base(b,w,'brass','walnut');
      for(const s of [-1,1])for(let i=0;i<3;i++){
        const z=w.z+(i-1)*w.d/3;
        b.box('plum',w.x+s*(w.w/2+.014),w.h*.52,z,.055,w.h-.28,w.d/3-.14);
        for(let j=0;j<3;j++)b.box('gold',w.x+s*(w.w/2+.046),.64+j*.47,z-.26+j*.22,.018,.038,.33,0,0,.2);
      }
    }else if(w.kind==='writingDesk'||w.kind==='console'){
      base(b,w,'walnut','darkwood');bottomTrim(b,w,'ash',.14);
      for(const sign of [-1,1])for(let i=-1;i<=1;i++){
        const x=w.x+i*w.w*.30,z=w.z+sign*(w.d/2+.025);
        boardPanel(b,x,w.h*.53,z,w.w*.265,w.h*.61,.04,'walnut','ash');
        b.shape('sphere','brass',x,w.h*.71,z+sign*.04,.10,.066,.045);
      }
      b.box('leather',w.x,w.h+.019,w.z,w.w*.68,.024,w.d*.70);
      b.box('paper',w.x+w.w*.12,w.h+.041,w.z,w.w*.26,.017,w.d*.58,0,.12);
    }
  }
  // Lighting and desk accessories sit behind the stage perimeter.
  for(const sx of [-1,1]){
    b.box('walnut',sx*15.6,2.48,-14.61,.68,.15,.42);
    lamp(b,sx*15.6,2.56,-14.61,1.18);
    flag(b,sx*14.93,4.37,-14.63,2.22,1.48);
  }
}
function bookPile(b,w){
  const count=3,t=w.h/count,colors=['oxblood','petrol','navy'];
  for(let i=0;i<count;i++){
    const ww=w.w-i*.18,dd=w.d-i*.095,y=t*i;
    const material=colors[(i+(w.x>0?1:0))%3];
    b.box(material,w.x,y+t*.065,w.z,ww,t*.13,dd);
    b.box('pageEdge',w.x,y+t*.50,w.z,ww-.12,t*.76,dd-.15);
    b.box(material,w.x,y+t*.94,w.z,ww,t*.12,dd);
    b.box(material,w.x,y+t*.50,w.z-dd/2+.055,ww,t,.11);
    for(const s of [-1,1])b.box('brass',w.x+s*ww*.35,y+t*.52,w.z-dd/2-.014,.11,t*.76,.038);
    for(let k=0;k<5;k++)b.box('ash',w.x,y+t*(.21+k*.13),w.z+dd/2-.063,ww-.17,.012,.028);
  }
  const lastW=w.w-.36,lastD=w.d-.19;border(b,w.x,w.z,lastW-.47,lastD-.42,w.h+.026,.026,'brass');
}
function inkwell(b,w){
  b.box('bronze',w.x,.14,w.z,w.w,.28,w.d);
  b.box('ink',w.x,w.h*.36,w.z,w.w*.95,w.h*.63,w.d*.94);
  b.box('petrol',w.x,w.h*.69,w.z,w.w*.88,w.h*.07,w.d*.87);
  b.cyl('navy',w.x,w.h*.78,w.z,w.w*.72,w.h*.15,w.d*.72);
  b.cyl('bronze',w.x,w.h*.91,w.z,w.w*.83,w.h*.18,w.d*.83);
  for(let i=0;i<24;i++){const a=i*Math.PI/12;
    b.shape('thinDrum','brass',w.x+w.w*.405*Math.cos(a),w.h*.914,w.z+w.d*.405*Math.sin(a),.043,w.h*.14,.043);}
  for(const s of [-1,1]){
    const z=w.z+s*(w.d*.47+.024);
    boardPanel(b,w.x,w.h*.40,z,w.w*.75,w.h*.35,.042,'paper','brass');
    b.shape('sphere','ink',w.x,w.h*.4,z+s*.034,.34,.34,.028);
  }
}
function stamp(b,w){
  b.box('bronze',w.x,.19,w.z,w.w,.38,w.d);
  b.box('darkwood',w.x,.52,w.z,w.w*.94,.31,w.d*.93);
  b.cyl('brass',w.x,.76,w.z,w.w*.58,.18,w.d*.59);
  b.cyl('walnut',w.x,1.13,w.z,w.w*.29,.59,w.d*.33);
  b.shape('sphere','oxblood',w.x,w.h-.49,w.z,w.w*.71,.98,w.d*.73);
  b.shape('sphere','ash',w.x-.15,w.h-.17,w.z+.16,w.w*.24,.10,w.d*.14);
}
function desktop(b,m){
  const W=m.width,D=m.depth;
  b.box('walnut',0,-.13,0,W,.26,D);
  for(const z of [-12,-8,8,12])b.box('darkwood',0,.014,z,W-.4,.014,.038);
  b.box('leather',0,.026,0,W*.62,.035,D*.63);border(b,0,0,W*.62-.25,D*.63-.25,.058,.037,'brass');
  for(const s of [-1,1]){
    const z=s*(D/2-.08),x=s*(W/2-.08);
    b.box('walnut',0,1.56,z,W,3.12,.5);b.box('ash',0,3.23,z,W,.23,.58);
    b.box('darkwood',x,1.56,0,.5,3.12,D);b.box('ash',x,3.23,0,.58,.23,D);
    for(let px=-16;px<=16;px+=4){
      boardPanel(b,px,1.42,z-s*.29,3.48,2.09,.085,'walnut','ash');
      b.shape('crown','bronze',px,1.44,z-s*.36,.88,.98,.13);
      b.shape('sphere','brass',px,1.43,z-s*.46,.16,.19,.065);
    }
    for(let pz=-12;pz<=12;pz+=4)b.box('ash',x-s*.30,1.49,pz,.11,2.62,.23);
  }
  // Giant desk lamp, chair and window silhouettes beyond the tabletop.
  const lampZ=-D/2-3.5;
  b.cyl('bronze',-10,1.01,lampZ,5.1,2.02,5.1);b.cyl('brass',-10,4.79,lampZ,.43,6,.43);
  b.shape('thinDrum','brass',-8.5,7.66,lampZ,.38,3.65,.38,0,0,-1.06);
  b.shape('dome','leather',-7.1,8.04,lampZ,6.1,3.5,3.8);
  b.shape('sphere','light',-7.1,8.04,lampZ,5.9,.085,3.55);
  for(const x of [2.0,8.0])b.box('walnut',x,3.37,lampZ,.58,6.74,.8);
  b.box('darkwood',5,6.12,lampZ,7.22,6.13,1);
  boardPanel(b,5,6.27,lampZ+.59,6.37,5.32,.38,'leather','ash');
  for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)b.shape('sphere','bronze',5+i*1.79,6.27+j*1.52,lampZ+.84,.15,.15,.07);
  b.box('ivory',0,8,-27,58,16,.7);
  for(const x of [-20,-13,-6,1,8,15,22])windowFrame(b,x,8.35,-26.52,5,7.6,'north','chalk',3);
  for(const w of m.walls.slice(4)){
    if(w.kind==='books')bookPile(b,w);
    else if(w.kind==='inkwell')inkwell(b,w);
    else if(w.kind==='stamp')stamp(b,w);
    else if(w.kind==='rule'){
      base(b,w,'ash','brass');
      for(let i=0;i<25;i++){
        const x=w.x+w.w*(i/26-.46),d=i%5?.22:.52;b.box('bronze',x,w.h+.022,w.z-w.d/2+d/2+.06,.036,.025,d);
      }
    }else if(w.kind==='fileBox'){
      base(b,w,'petrol','walnut');
      for(const s of [-1,1]){
        const z=w.z+s*(w.d/2+.02);b.box('leather',w.x,w.h*.48,z,w.w-.16,w.h*.81,.05);
        boardPanel(b,w.x,w.h*.46,z+s*.05,w.w*.39,.53,.041,'cream','brass');
        b.box('bronze',w.x,w.h*.72,z+s*.055,w.w*.24,.075,.055);
      }
      b.box('paper',w.x,w.h+.02,w.z,w.w*.80,.04,w.d*.78);
    }else if(w.kind==='letterStack'){
      b.box('pageEdge',w.x,w.h/2,w.z,w.w,w.h,w.d);
      for(let i=0;i<9;i++)b.box(i%3?'paper':'ash',w.x,(i+.7)*w.h/10,w.z,w.w+.03,.02,w.d+.03);
      b.box('paper',w.x,w.h-.035,w.z,w.w,.07,w.d);
      for(const s of [-1,1])b.box('ash',w.x+s*w.w*.18,w.h+.026,w.z-.10,w.w*.42,.015,.038,0,-s*.39);
      b.cyl('oxblood',w.x,w.h+.061,w.z+.24,.56,.08,.57);
    }else if(w.kind==='magnifierPost'){
      b.box('ash',w.x,.15,w.z,w.w,.3,w.d);b.cyl('bronze',w.x,w.h/2,w.z,w.w*.77,w.h,w.d*.72);
      b.cyl('brass',w.x,w.h-.15,w.z,w.w*.95,.22,w.d*.84);
    }
  }
  for(const o of m.overhangs){
    b.box('brass',o.x,o.y+o.h/2,o.z,o.w,o.h,o.d);
    b.shape('ring','brass',o.x,o.y+2.0,o.z,4.35,4.35,.62);
    const lens=new T.Mesh(new T.SphereGeometry(.5,24,12),new T.MeshBasicMaterial({
      color:0xa1d8dc,transparent:true,opacity:.25,depthWrite:false
    }));
    lens.scale.set(3.63,3.63,.09);lens.position.set(o.x,o.y+2.0,o.z);b.root.add(lens);
    b.shape('sphere','cloud',o.x-.69,o.y+2.65,o.z+.09,1.0,.14,.037,0,0,.65);
  }
}

const themes={
  airforce:{build:cabin,sky:0xbcd6dc,top:0xf2f1e8,bottom:0x677886,sun:0xffe1af,fill:1.9,key:1.65,pos:[-13,5,11]},
  whitehouse:{build:courtyard,sky:0xc7dedf,top:0xe6f3ff,bottom:0x8f9071,sun:0xffddac,fill:1.5,key:2.35,pos:[-19,34,15]},
  oval:{build:ovalOffice,sky:0xe0d8c8,top:0xe6edff,bottom:0x8e725d,sun:0xffe3b5,fill:1.8,key:1.55,pos:[-13,5,-11]},
  desk:{build:desktop,sky:0xd0d8cc,top:0xe4edf2,bottom:0x7f6853,sun:0xffdaa0,fill:1.60,key:2.05,pos:[-14,22,-15]}
};
export function buildAnniversaryScene(scene,map,renderer){
  const theme=themes[map.theme];
  if(!theme)throw Error('Unknown arcade map: '+map.id);
  const root=new T.Group();root.name=map.id;scene.add(root);
  deckLight(scene,renderer,theme);
  if(map.ceiling){
    scene.add(new T.AmbientLight(0xf3e8da,.46));
    const bounce=new T.DirectionalLight(0xd1efff,.82);
    bounce.position.set(0,.9,-map.depth*.54);scene.add(bounce);
  }
  const batch=stageBatch(root);theme.build(batch,map);batch.flush();
  return root;
}
