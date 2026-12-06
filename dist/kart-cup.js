import {createCourse} from './race-track-art.js';
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
export const itemNames={boost:'부스터',bubble:'물방울',shield:'보호막'};
const angle=n=>Math.atan2(Math.sin(n),Math.cos(n));
export class KartCup extends globalThis.ArenaLab.Match {
  constructor(cfg){
    super(cfg);this.id='racing';this.duration=450000;this.results=[];this.points=[0,0];this.round=0;
    this.controls={};this.nextRound();this.nextStep=40;
  }
  nextRound(){
    this.course=createCourse(this.round);this.stageStart=this.time;this.firstFinish=null;
    this.boxes=[.13,.36,.61,.84].flatMap(f=>[-.62,0,.62].map(l=>({s:f*this.course.length,lane:l*this.course.halfWidth})));
    const size=this.players.length;
    this.cars=Array.from({length:size*2},(_,id)=>{
      const side=id%2,slot=Math.floor(id/2);
      return {id,side,slot,name:side?(slot?'적군 '+slot:'개나리'):this.players[slot].name,
        distance:-Math.floor(id/4)*3.8,speed:0,lane:(id%4-1.5)*2,heading:0,item:null,nextUse:0,
        boosted:0,shielded:0,slowed:0,finished:null,cups:0,hits:0,boxes:0,botLane:0,botAimAt:0};
    });
    this.notice='';this.noticeUntil=0;this.emit('round',{round:this.round+1,track:this.course.track.id});
  }
  get own(){return this.cars[0];}
  get finishLine(){return this.course.length*3;}
  standings(){return [...this.cars].sort((a,b)=>(a.finished??Infinity)-(b.finished??Infinity)||b.distance-a.distance||a.id-b.id);}
  use(car=this.own){
    if(this.status!=='running'||this.time<this.stageStart+2200||car.finished!==null||!car.item)return false;
    const item=car.item;let target=null;
    if(item==='bubble'){
      target=this.cars.filter(o=>o.side!==car.side&&o.finished===null&&o.distance>=car.distance&&o.distance-car.distance<65).sort((a,b)=>a.distance-b.distance)[0];
      if(!target)return false;
      if(target.shielded>this.time)target.shielded=0;
      else{target.slowed=this.time+1350;car.hits++;}
    }else if(item==='shield')car.shielded=this.time+5500;
    else car.boosted=this.time+2000;
    car.item=null;this.emit('item',{round:this.round+1,user:car.id,item,target:target?.id});
    if(!car.id||target?.id===0){this.notice=!car.id?itemNames[item]+' 사용':car.name+'의 물방울';this.noticeUntil=this.time+1500;}
    return true;
  }
  drive(car,dt){
    if(car.finished!==null)return;
    const {course,time}=this;
    const p=course.sample(car.distance),q=course.sample(car.distance+4);
    const curve=angle(q.yaw-p.yaw)/4;
    let gas=true,brake=false,steer=0;
    if(car.id===0&&!this.settings.autoHuman){
      gas=!!this.controls.gas;brake=!!this.controls.brake;steer=this.controls.steer||0;
    }else{
      if(time>=car.botAimAt){
        const s=((car.distance%course.length)+course.length)%course.length;
        const group=this.boxes.filter(b=>b.s>s+2&&b.s<s+38);
        car.botLane=group.length&&!car.item?group.reduce((best,b)=>Math.abs(b.lane-car.lane)<Math.abs(best.lane-car.lane)?b:best).lane:
          clamp(Math.sin(time/1700+car.id*2)*2.6,-4,4);
        car.botAimAt=time+360+this.random()*300;
      }
      steer=clamp((car.botLane-car.lane)*.65-car.heading*2.6-curve*car.speed*.65,-1,1);
      brake=Math.abs(curve)*car.speed>(this.settings.difficulty==='hard'?1.45:1.2);
      if(time>=car.nextUse&&car.item){this.use(car);car.nextUse=time+600+this.random()*750;}
    }
    const slowed=car.slowed>time,boost=car.boosted>time,off=Math.abs(car.lane)>course.halfWidth-.25;
    const top=slowed?8:off?12:boost?35:26;
    car.speed=clamp(car.speed+dt*((gas?12:-3)-(brake?22:0)-(car.speed>top?19:0)),0,boost?35:29);
    car.heading=clamp(car.heading+dt*(steer*1.55-car.heading*2.8+curve*car.speed),-.72,.72);
    const prev=car.distance;
    car.lane=clamp(car.lane+Math.sin(car.heading)*car.speed*dt,-course.halfWidth-1,course.halfWidth+1);
    car.distance+=car.speed*Math.cos(car.heading)*dt;
    if(!car.item){
      for(const b of this.boxes){
        const at=Math.floor((prev-b.s)/course.length+1)*course.length+b.s;
        if(at>prev&&at<=car.distance&&Math.abs(b.lane-car.lane)<1.7){
          const items=['boost','bubble','shield'];car.item=items[Math.floor(this.random()*items.length)];car.boxes++;break;
        }
      }
    }
    if(car.distance>=this.finishLine){car.distance=this.finishLine;car.finished=time;this.firstFinish??=time;}
  }
  finishRound(){
    const order=this.standings(),rows=order.map((c,i)=>({id:c.id,team:c.side,rank:i+1,name:c.name,laps:Math.max(0,Math.floor(c.distance/this.course.length)),finished:c.finished!==null,points:order.length-i,items:c.boxes,hits:c.hits}));
    for(const r of rows){this.points[r.team]+=r.points;if(r.team===0){const p=this.players[this.cars[r.id].slot];p.contribution+=r.points;p.stats={points:p.contribution};}}
    this.results.push({track:this.course.track.id,rows});this.emit('round-end',{round:this.round+1,points:[...this.points]});
    if(this.round===2){this.finish(this.points[0]===this.points[1]?'draw':this.points[0]>this.points[1]?'humans':'ai','cup-points');return;}
    this.round++;this.nextRound();
  }
  step(){
    if(this.time<this.nextStep)return;
    this.nextStep+=40;
    if(this.time-this.stageStart<2200)return;
    for(const car of this.cars)this.drive(car,.04);
    if(this.cars.every(c=>c.finished!==null)||(this.firstFinish!==null&&this.time-this.firstFinish>12000)||this.time-this.stageStart>=140000)this.finishRound();
  }
  exportState(){return {round:this.round+1,lapsPerRound:3,points:this.points,rounds:this.results,current:this.standings().map(c=>({id:c.id,distance:c.distance,lane:c.lane,item:c.item,finished:c.finished})),teamSize:this.players.length};}
}

