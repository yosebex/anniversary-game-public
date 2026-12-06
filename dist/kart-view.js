import * as T from './vendor/three.module.js';
import {buildTrack,createKart} from './race-track-art.js';
export class CupView {
  constructor(canvas){
    this.canvas=canvas;
    this.renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
    this.renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.6));
    this.camera=new T.PerspectiveCamera(66,1,.1,330);this.lastRound=-1;
    this.boxGeometry=new T.BoxGeometry(1.2,1.2,1.2);
    this.boxMaterial=new T.MeshStandardMaterial({color:0xffcd62,emissive:0xb0570d,emissiveIntensity:.5,roughness:.45});
    this.markGeometry=new T.OctahedronGeometry(.33);
    this.markMaterial=new T.MeshBasicMaterial({color:0xe9fbff});
    this.cameraAim=new T.Vector3();this.cameraPos=new T.Vector3();
  }
  reset(g){
    if(this.art){this.art.dispose();for(const model of this.models)model.traverse(o=>{o.geometry?.dispose();if(Array.isArray(o.material))o.material.forEach(m=>m.dispose());else o.material?.dispose();});}
    this.art=buildTrack(T,g.round);this.scene=new T.Scene();this.scene.background=this.art.background;this.scene.fog=this.art.fog;this.scene.add(this.art.group);
    this.models=g.cars.map(c=>{
      const model=createKart(T,{color:c.side?c.slot?'#f39781':'#c78dff':c.slot?'#66c4d5':'#73c8ff',role:c.side?(c.slot?'enemy':'boss'):'player'});
      this.scene.add(model);return model;
    });
    this.boxes=g.boxes.map(b=>{
      const p=g.course.sample(b.s,b.lane),box=new T.Mesh(this.boxGeometry,this.boxMaterial);
      const mark=new T.Mesh(this.markGeometry,this.markMaterial);mark.position.y=.87;box.add(mark);
      box.position.set(p.x,p.y+1.3,p.z);this.scene.add(box);return box;
    });
    this.lastRound=g.round;this.match=g;
  }
  draw(g){
    if(this.match!==g||this.lastRound!==g.round)this.reset(g);
    const rect=this.canvas.getBoundingClientRect();
    if(rect.width<1||rect.height<1)return;
    if(this.width!==rect.width||this.height!==rect.height){this.width=rect.width;this.height=rect.height;this.renderer.setSize(rect.width,rect.height,false);this.camera.aspect=rect.width/rect.height;this.camera.updateProjectionMatrix();}
    for(const c of g.cars){
      const p=g.course.sample(c.distance,c.lane),m=this.models[c.id];m.position.set(p.x,p.y+.05,p.z);
      m.rotation.set(-p.slope,p.yaw-c.heading,Math.sin(c.heading)*.12,'YXZ');
      m.visible=c.slowed<=g.time||Math.floor(g.time/130)%2===0;
    }
    for(const box of this.boxes){box.rotation.y=g.time*.0013;box.rotation.z=.15;}
    const car=g.own,p=g.course.sample(car.distance,car.lane),ahead=g.course.sample(car.distance+6,car.lane*.82);
    this.cameraPos.set(p.x-p.tx*5.9,p.y+3.6,p.z-p.tz*5.9);
    this.camera.position.copy(this.cameraPos);this.cameraAim.set(ahead.x,ahead.y+.7,ahead.z);this.camera.lookAt(this.cameraAim);
    this.renderer.render(this.scene,this.camera);
  }
}

