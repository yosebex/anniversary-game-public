import * as T from './vendor/three.module.js';
import {createLoungeGuest} from './character-models.js';

export function addFlightObjects(cabin,flight){
 const scene=cabin.parent,guest=createLoungeGuest();
 guest.position.set(flight.lounge.x,0,flight.lounge.z);
 guest.rotation.y=Math.PI;cabin.add(guest);
 const gate=new T.Group(),frame=new T.MeshStandardMaterial({color:0x214f56,metalness:.4,roughness:.4});
 const {x,z,h,d}=flight.hatch;
 gate.position.set(x,0,z);cabin.add(gate);
 function box(w,height,depth,y,z,mat){
  const mesh=new T.Mesh(new T.BoxGeometry(w,height,depth),mat);
  mesh.position.set(0,y,z);gate.add(mesh);return mesh;
 }
 for(const side of [-1,1])box(.20,h,.10,h/2,side*d/2,frame);
 box(.2,.12,d,h,0,frame);
 const panel=box(.16,h-.14,d-.12,h/2,0,new T.MeshStandardMaterial({color:0x28445c,emissive:0x122540}));
 const lights=[];
 for(let i=0;i<flight.charges;i++){
  const mat=new T.MeshBasicMaterial({color:0x566b77});
  const light=box(.025,.33,.16,1.48,(i-(flight.charges-1)/2)*.27,mat);
  light.position.x=-.11;lights.push(light);
 }
 const atmosphere=new T.Group();scene.add(atmosphere);
 const clouds=new T.InstancedMesh(new T.SphereGeometry(1,12,8),new T.MeshBasicMaterial({color:0xf1f8ff,fog:true}),90);
 const pose=new T.Object3D(),sky=flight.sky,cloudHeights=[];
 for(let i=0;i<clouds.count;i++){
  const angle=i*2.4,r=22+(i%5)*2.3;
  pose.position.set(sky.x+Math.cos(angle)*r,(i%15)*3-15,Math.sin(angle)*r);
  cloudHeights.push(pose.position.y);
  pose.scale.set(4+i%6,1+i%3,4+i%4);pose.updateMatrix();clouds.setMatrixAt(i,pose.matrix);
 }
 atmosphere.add(clouds);atmosphere.visible=false;
 const panorama=new T.TextureLoader().load('market-cloud-sky.png');
 panorama.colorSpace=T.SRGBColorSpace;panorama.mapping=T.EquirectangularReflectionMapping;
 const opening=box(.03,h-.12,d-.12,h/2,0,new T.MeshBasicMaterial({map:new T.TextureLoader().load('market-cloud-sky.png')}));
 opening.position.x=.085;
 const cabinBackground=scene.background;
 return (time,charge,diving,reduced)=>{
  cabin.visible=!diving;atmosphere.visible=!!diving;scene.background=diving?panorama:cabinBackground;
  const open=charge>=flight.charges;
  panel.scale.y=open?.04:1;panel.position.y=open?h-.12:h/2;
  lights.forEach((lamp,i)=>{lamp.visible=!open;lamp.material.color.setHex(i<charge?0xffcf68:0x77d4df);});
  guest.userData.read(reduced?0:time);
  opening.visible=open;
  if(diving){
   const matrix=pose.matrix;
   for(let i=0;i<clouds.count;i++){
    clouds.getMatrixAt(i,matrix);
    matrix.elements[13]=((cloudHeights[i]+30+(reduced?0:time*.004))%60)-30;
    clouds.setMatrixAt(i,matrix);
   }
   clouds.instanceMatrix.needsUpdate=true;clouds.frustumCulled=false;
  }
 };
}

export function flightHint(map,actor,time,charge){
 const f=map.flight;if(!f||!actor||actor.hp<=0)return '';
 if(actor.diving)return '자유낙하 · 시선을 위아래로 움직여 고도 조절';
 if(Math.hypot(actor.x-f.lounge.x,actor.z-f.lounge.z)<=2.55){
  const left=Math.ceil(((actor.supplyUntil||0)-time)/1000);
  if(left>0)return '보급 담당 · 다음 보급 '+left+'초';
  return '보급 담당 · E 보급';
 }
 if(Math.hypot(actor.x-f.hatch.x,actor.z-f.hatch.z)<7)return charge>=f.charges?'탈출 게이트 열림 · 안으로 이동':'탈출 게이트 · 빛나는 패널 명중 '+charge+'/'+f.charges;
 return time<29000?'이륙 · 앞쪽 오르막':time>=275000?'착륙 · 앞쪽 내리막':time>=130000&&time<=152000?'난기류':'';
}
