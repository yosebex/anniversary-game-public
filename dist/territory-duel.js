(() => {
  const A=globalThis.ArenaLab;
  const DIR=[[1,0],[0,1],[-1,0],[0,-1]];
  class TerritoryDuel extends A.Match {
    constructor(options){
      super(options);
      this.id='territory';this.duration=60000;this.nextMove=160;
      const n=this.players.length;
      this.w=n===1?24:n===4?36:48;this.h=n===1?18:n===4?24:32;
      this.land=new Int8Array(this.w*this.h);
      this.agents=[];
      for(let team of [1,-1]){
        for(let i=0;i<n;i++){
          const rows=Math.ceil(n/2),x=3+(i%2)*6,y=Math.round((Math.floor(i/2)+1)*this.h/(rows+1));
          const home=this.cell(team===1?x:this.w-1-x,team===1?y:this.h-1-y);
          const actor={team,slot:i,home,pos:home,trail:new Set(),route:[],stun:0,captures:0,cuts:0,gained:0,
            tactic:'expand',target:-1,thinkAt:0};
          this.agents.push(actor);this.seedHome(actor);
        }
      }
      this.direction=null;this.totals=[0,0];this.countLand();
    }
    cell(x,y){return x+y*this.w;}
    xy(i){return [i%this.w,Math.floor(i/this.w)];}
    neighbor(pos,dx,dy){const [x,y]=this.xy(pos);return x+dx<0||x+dx>=this.w||y+dy<0||y+dy>=this.h?pos:this.cell(x+dx,y+dy);}
    seedHome(a){const [x,y]=this.xy(a.home);for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++)this.land[this.cell(x+i,y+j)]=a.team;}
    setDirection(x,y){if(Math.abs(x)+Math.abs(y)===1)this.direction=[x,y];else this.direction=null;}
    reachable(team,trail){
      const outside=new Uint8Array(this.land.length),queue=[];
      const push=i=>{if(!outside[i]&&this.land[i]!==team&&!trail?.has(i)){outside[i]=1;queue.push(i);}};
      for(let x=0;x<this.w;x++){push(x);push(this.cell(x,this.h-1));}
      for(let y=1;y<this.h-1;y++){push(this.cell(0,y));push(this.cell(this.w-1,y));}
      for(let n=0;n<queue.length;n++)for(const [dx,dy] of DIR)push(this.neighbor(queue[n],dx,dy));
      return outside;
    }
    enclose(a){
      const before=this.reachable(a.team),after=this.reachable(a.team,a.trail),cells=[];
      for(let i=0;i<this.land.length;i++)if(this.land[i]!==a.team && (a.trail.has(i)||(before[i]&&!after[i])))cells.push(i);
      return cells;
    }
    countLand(){
      let blue=0,red=0;for(const v of this.land){if(v===1)blue++;else if(v===-1)red++;}
      this.totals=[blue,red];
    }
    retreat(a){
      let best=-1,distance=Infinity;const [x,y]=this.xy(a.home);
      for(let i=0;i<this.land.length;i++)if(this.land[i]===a.team){const [cx,cy]=this.xy(i),d=Math.abs(cx-x)+Math.abs(cy-y);if(d<distance){distance=d;best=i;}}
      if(best<0){best=a.home;this.land[best]=a.team;}
      a.pos=best;a.trail.clear();a.route=[];a.stun=this.time+900;
      a.tactic='expand';a.target=-1;a.thinkAt=a.stun;
    }
    distance(from,to){
      return Math.abs(from%this.w-to%this.w)+Math.abs(Math.floor(from/this.w)-Math.floor(to/this.w));
    }
    nearestLand(pos,team){
      const [x,y]=this.xy(pos);
      for(let radius=0;radius<this.w+this.h;radius++){
        for(let cx=Math.max(0,x-radius);cx<=Math.min(this.w-1,x+radius);cx++){
          const dy=radius-Math.abs(cx-x),low=y-dy,high=y+dy;
          if(low>=0&&this.land[this.cell(cx,low)]===team)return this.cell(cx,low);
          if(high<this.h&&this.land[this.cell(cx,high)]===team)return this.cell(cx,high);
        }
      }
      return -1;
    }
    // Walk through connected home territory before starting the next loop.
    frontierRoute(a){
      const parent=new Int16Array(this.land.length).fill(-1),queue=[a.pos];
      parent[a.pos]=a.pos;
      const opposite=this.land.length-1-a.home;
      const rivals=this.agents.filter(b=>b.team!==a.team&&b.stun<=this.time);
      let best=a.pos,bestScore=-Infinity;
      for(let k=0;k<queue.length;k++){
        const p=queue[k];
        let frontier=false;
        for(const [dx,dy] of DIR){
          const next=this.neighbor(p,dx,dy);
          if(this.land[next]!==a.team){frontier=true;continue;}
          if(parent[next]===-1){parent[next]=p;queue.push(next);}
        }
        if(!frontier)continue;
        let clearance=this.w+this.h;
        for(const rival of rivals)clearance=Math.min(clearance,this.distance(p,rival.pos));
        const score=-.42*this.distance(p,opposite)-.23*clearance-.45*this.distance(p,a.pos)
          +.8*Math.min(7,clearance)+this.random()*4;
        if(score>bestScore){best=p;bestScore=score;}
      }
      const route=[];
      for(let p=best;p!==a.pos;p=parent[p])route.push(this.xy(p));
      return {start:best,route:route.reverse()};
    }
    plan(a){
      const {start,route}=this.frontierRoute(a),[x,y]=this.xy(start);
      const rivals=this.agents.filter(b=>b.team!==a.team&&b.stun<=this.time).map(b=>this.xy(b.pos));
      let best=[],bestScore=-Infinity;
      for(let k=0;k<14;k++){
        const horizontal=this.random()<.5,dx=(this.random()<.5?-1:1)*(2+Math.floor(this.random()*6));
        const dy=(this.random()<.5?-1:1)*(2+Math.floor(this.random()*5));
        const tx=x+dx,ty=y+dy;
        if(tx<0||tx>=this.w||ty<0||ty>=this.h)continue;
        const corners=horizontal?[[tx,y],[tx,ty],[x,ty],[x,y]]:[[x,ty],[tx,ty],[tx,y],[x,y]];
        const left=Math.min(x,tx),right=Math.max(x,tx),top=Math.min(y,ty),bottom=Math.max(y,ty);
        let score=this.random()*14;
        for(let j=top;j<=bottom;j++)for(let i=left;i<=right;i++){
          const v=this.land[this.cell(i,j)];score+=v===a.team?-.65:v===-a.team?1.6:1;
        }
        score/=Math.abs(dx)+Math.abs(dy);
        let clearance=5;
        for(const [rx,ry] of rivals){
          const distance=Math.max(0,left-rx,rx-right)+Math.max(0,top-ry,ry-bottom);
          clearance=Math.min(clearance,distance);
        }
        score-=(5-clearance)*1.15;
        if(score>bestScore){bestScore=score;best=corners;}
      }
      a.route=route.concat(best);
    }
    stepToward(a,target){
      const [x,y]=this.xy(a.pos),[tx,ty]=this.xy(target);
      const horizontal=this.neighbor(a.pos,Math.sign(tx-x),0),vertical=this.neighbor(a.pos,0,Math.sign(ty-y));
      if(x===tx)return vertical;
      if(y===ty)return horizontal;
      if(this.land[vertical]===a.team&&this.land[horizontal]!==a.team)return vertical;
      return horizontal;
    }
    chooseTactic(a){
      let cutTarget=-1,cutDistance=Infinity,threat=Infinity;
      for(const b of this.agents){
        if(b.team===a.team||b.stun>this.time)continue;
        for(const cell of a.trail)threat=Math.min(threat,this.distance(cell,b.pos));
        let nearest=-1,steps=Infinity;
        for(const cell of b.trail){
          const d=this.distance(a.pos,cell);
          if(d<steps){nearest=cell;steps=d;}
        }
        // Give a freshly respawned rival room to leave home instead of camping it.
        if(steps>5||steps>=cutDistance||(b.stun>0&&this.time<b.stun+1500))continue;
        // Compare the race to the visible line with the rival's shortest possible return.
        const refuge=this.nearestLand(b.pos,b.team);
        if(steps===1||refuge===-1||steps<=this.distance(b.pos,refuge)){
          cutTarget=nearest;cutDistance=steps;
        }
      }
      const refuge=a.trail.size?this.nearestLand(a.pos,a.team):-1;
      if(refuge!==-1&&a.trail.size>=3&&threat<=this.distance(a.pos,refuge)+1&&cutDistance>1){
        a.tactic='return';a.target=refuge;a.route=[];return;
      }
      if(cutTarget!==-1){
        a.tactic='intercept';a.target=cutTarget;a.route=[];return;
      }
      if(a.tactic==='intercept'&&refuge!==-1){
        a.tactic='return';a.target=refuge;return;
      }
      a.tactic='expand';a.target=-1;
    }
    nextPosition(a){
      if(a.stun>this.time)return a.pos;
      if(a.team===1&&a.slot===0&&!this.settings.autoHuman)return this.direction?this.neighbor(a.pos,...this.direction):a.pos;
      if(a.tactic==='return'){
        if(!a.trail.size||this.land[a.pos]===a.team)a.tactic='expand';
        else{
          if(this.land[a.target]!==a.team)a.target=this.nearestLand(a.pos,a.team);
          if(a.target!==-1)return this.stepToward(a,a.target);
          a.tactic='expand';
        }
      }
      if(a.tactic==='intercept'&&!this.agents.some(b=>b.team!==a.team&&b.trail.has(a.target)))a.thinkAt=0;
      if(this.time>=a.thinkAt){
        a.thinkAt=this.time+300+this.random()*300;this.chooseTactic(a);
      }
      if(a.tactic!=='expand')return this.stepToward(a,a.target);
      const [x,y]=this.xy(a.pos);
      while(a.route.length&&a.route[0][0]===x&&a.route[0][1]===y)a.route.shift();
      if(!a.route.length){
        // A teammate's lost border can strand this actor outside between excursions.
        if(this.land[a.pos]!==a.team){
          const refuge=this.nearestLand(a.pos,a.team);
          if(refuge!==-1){a.tactic='return';a.target=refuge;return this.stepToward(a,refuge);}
          return this.stepToward(a,a.home);
        }
        this.plan(a);
      }
      if(!a.route.length)return a.pos;
      const [tx,ty]=a.route[0];return this.neighbor(a.pos,Math.sign(tx-x),tx===x?Math.sign(ty-y):0);
    }
    move(){
      // A team without a single land cell has nowhere to close its next loop.
      for(const captain of [this.agents[0],this.agents[this.players.length]]){
        const side=captain.team===1?0:1;
        if(this.totals[side]===0)this.retreat(captain);
      }
      const next=this.agents.map(a=>this.nextPosition(a)),cut=new Set();
      // Resolve crossings from a common snapshot so either team can cut on the closing step.
      this.agents.forEach((a,i)=>{
        if(a.stun>this.time)return;
        this.agents.forEach((b,j)=>{
          if(a.team===b.team||b.stun>this.time||!b.trail.size)return;
          if(b.trail.has(next[i]) || (next[i]===next[j]&&this.land[next[j]]!==b.team)){
            if(!cut.has(b)){a.cuts++;this.emit('cut',{team:a.team,slot:a.slot,victim:b.slot});}
            cut.add(b);
          }
        });
      });
      const claims=new Map(), closures=new Map();
      this.agents.forEach((a,i)=>{
        if(cut.has(a)||a.stun>this.time||next[i]===a.pos)return;
        a.pos=next[i];
        if(this.land[a.pos]!==a.team){a.trail.add(a.pos);return;}
        if(!a.trail.size)return;
        const cells=this.enclose(a);
        for(const c of cells){if(!claims.has(c))claims.set(c,[]);claims.get(c).push(a);}
        a.trail.clear();a.captures++;
        closures.set(a,{team:a.team,slot:a.slot,cells:0,stolenCells:[]});
      });
      for(const [pos,actors] of claims){
        if(actors.some(a=>a.team!==actors[0].team))continue;
        const team=actors[0].team;
        // Teammates can share credit, but the board changes colour only once.
        if(this.land[pos]===-team)closures.get(actors[0]).stolenCells.push(pos);
        this.land[pos]=team;
        for(const a of actors){
          a.gained+=1/actors.length;
          closures.get(a).cells++;
        }
      }
      for(const event of closures.values())this.emit('close',event);
      for(const a of cut)this.retreat(a);
      this.countLand();
      for(const [i,p] of this.players.entries()){
        const a=this.agents[i];p.contribution=Math.round(a.gained);p.stats={closures:a.captures,cuts:a.cuts};
      }
    }
    step(){
      if(this.time<this.nextMove)return;
      // Judge AI reactions, respawns and both moves on the same board clock at every refresh rate.
      const frameTime=this.time;
      this.time=this.nextMove;
      this.nextMove+=150;
      this.move();
      this.time=frameTime;
    }
    timeout(){const [h,a]=this.totals;this.finish(h===a?'draw':h>a?'humans':'ai','final-territory');}
    exportState(){return {size:[this.w,this.h],land:Array.from(this.land),totals:this.totals,teams:[this.players.length,this.players.length],rules:{timeLimitSeconds:60,retake:true}};}
  }
  globalThis.TerritoryDuel=TerritoryDuel;
})();
