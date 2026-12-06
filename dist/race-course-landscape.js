// Plan coordinates are scaled to the designed centre-line length before adding
// elevation. The neighbouring points on both sides of the start form the grid straight.
export const speedRoutes = {
  practice: {
    metres:1000, width:14, rise:0, floor:3, verge:'#b9bc9b',ground:'#98ac91', style:'넓은 직선 · 완만한 코너',
    knots:[[-30,-30],[0,-30],[32,-30],[51,-27],[66,-16],[71,0],[65,17],[50,27],[29,30],[-1,30],[-31,30],[-52,26],[-66,15],[-71,0],[-65,-17],[-52,-27],[-42,-30]]
  },
  harbor: {
    metres:2340, width:11.25, rise:2, floor:-1.8, verge:'#758491',ground:'#38677a', style:'긴 첫 직선 · 결승선 앞 가속',
    zones:[{from:.965,to:.993,speed:1.08,acceleration:1.35,color:'#5398ad',label:'가속 구간'}],
    knots:[[-22,-82],[30,-82],[87,-82],[111,-58],[105,-34],[74,-23],[46,-27],[25,-15],[32,5],[70,10],[103,34],[92,69],[49,82],[23,62],[-17,60],[-48,85],[-88,79],[-110,52],[-108,25],[-83,14],[-59,24],[-44,9],[-60,-8],[-95,-14],[-105,-43],[-86,-80],[-66,-82]]
  },
  orchard: {
    metres:2390, width:10.9, rise:23, floor:-16, verge:'#9bb36e',ground:'#9bae78', hills:true, style:'오르막 감속 · 내리막 가속',
    knots:[[-30,-76],[20,-76],[58,-68],[84,-38],[113,-23],[111,1],[87,16],[63,5],[38,-20],[22,-12],[25,12],[60,40],[72,70],[52,88],[24,86],[-6,65],[-39,60],[-64,73],[-89,50],[-75,18],[-89,0],[-113,-15],[-104,-44],[-82,-73],[-62,-76]]
  },
  workshop: {
    metres:2430, width:9.45, rise:4, floor:-3, verge:'#c7a184',ground:'#b58d73', style:'좁은 차로 · 연속 급커브',
    knots:[[-36,-82],[12,-82],[55,-82],[58,-63],[91,-59],[113,-34],[107,-8],[80,-1],[59,-15],[42,-2],[45,23],[100,28],[108,54],[84,74],[50,73],[29,48],[6,49],[-4,81],[-30,93],[-61,71],[-57,46],[-80,38],[-105,48],[-123,26],[-113,-3],[-72,-11],[-67,-32],[-93,-46],[-91,-75],[-72,-82]]
  },
  glacier: {
    metres:2470, width:11.25, rise:10, floor:-15, verge:'#adcfdf',ground:'#b2d5ed', style:'빙판 두 구간 · 낮은 접지력',
    zones:[{from:.095,to:.15,grip:.70,color:'#c6e5ff',label:'빙판'},{from:.665,to:.728,grip:.70,color:'#c6e5ff',label:'빙판'}],
    knots:[[-24,-82],[20,-82],[54,-93],[91,-90],[113,-68],[112,-43],[92,-21],[56,-19],[33,-3],[38,22],[77,44],[86,73],[59,95],[26,86],[4,57],[-16,48],[-39,62],[-70,84],[-101,65],[-110,37],[-85,7],[-60,-9],[-54,-31],[-73,-44],[-101,-41],[-118,-61],[-101,-81],[-68,-82]]
  },
  metro: {
    metres:2510, width:13, rise:6, floor:-7, verge:'#526076',ground:'#384356', style:'가장 넓은 차로 · 추월 공간',
    knots:[[-20,-80],[28,-80],[82,-80],[103,-73],[104,-49],[87,-37],[54,-37],[45,-17],[56,-3],[92,0],[107,13],[107,48],[91,70],[62,69],[43,46],[22,46],[5,70],[-21,78],[-50,67],[-79,69],[-102,54],[-107,21],[-96,5],[-60,1],[-34,-6],[-31,-26],[-51,-39],[-84,-36],[-103,-50],[-98,-75],[-68,-80]]
  }
};

const clamp=(x,min,max)=>Math.max(min,Math.min(max,x));
const lerp=(a,b,t)=>a+(b-a)*t;
const terrainEnd=40;

function groundHeight(course,route,s,lane){
  const verge=Math.abs(lane)-course.halfWidth;
  const blend=clamp((verge-9)/(terrainEnd-9),0,1);
  return lerp(course.sample(s).y-.22,route.floor,blend);
}

function buildVerge(T,group,course,route){
  const base=new T.PlaneGeometry(2600,2600);base.rotateX(-Math.PI/2);
  const floor=new T.Mesh(base,new T.MeshStandardMaterial({color:route.ground,roughness:.9}));
  floor.position.y=route.floor-.04;group.add(floor);
  const positions=[],index=[],w=course.halfWidth,count=Math.ceil(course.length/5);
  for(const side of [-1,1]){
    const start=positions.length/3;
    for(let i=0;i<=count;i++){
      const s=i/count*course.length;
      for(const offset of [1.45,9,terrainEnd]){
        const lane=side*(w+offset),p=course.sample(s,lane);
        positions.push(p.x,groundHeight(course,route,s,lane),p.z);
      }
      if(i===count)continue;
      const n=start+i*3;
      for(let strip=0;strip<2;strip++){
        const a=n+strip;
        if(side>0)index.push(a,a+3,a+1,a+1,a+3,a+4);
        else index.push(a,a+1,a+3,a+1,a+4,a+3);
      }
    }
  }
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));geo.setIndex(index);geo.computeVertexNormals();
  group.add(new T.Mesh(geo,new T.MeshStandardMaterial({color:route.verge,roughness:1,side:T.DoubleSide})));
}

// Props use local coordinates, with +side to the driver's right and +along
// ahead. The base stays planted on the verge as the route changes elevation.
function at(course,route,b,s,lane){
  const p=course.sample(s,lane),y=groundHeight(course,route,s,lane);
  return (type,side,base,along,width,height,length,color,options={})=>{
    b.shape(type,p.x+p.rightX*side+p.tx*along,y+base+height/2,p.z+p.rightZ*side+p.tz*along,
      width,height,length,color,{...options,ry:p.yaw+(options.ry||0)});
  };
}

function harborProp(put,i,landmark,side){
  if(landmark){
    // Port cranes, their jibs point out over the water.
    for(const leg of [-1,1])put('box',leg*3.8,0,0,.8,14,1.1,'#d99865');
    put('box',side*3,13.4,0,15,.85,1.25,'#efb777');
    put('box',0,11.5,0,3,3,3.8,'#527280');
    put('box',side*9,7.9,0,.14,5.8,.14,'#354957');
    put('box',side*9,7,0,2,.9,1.2,'#ebbb78');return;
  }
  const colors=['#b97365','#729397','#5b7694','#d6ab6d'];
  for(let n=0;n<2+i%2;n++){
    const y=n*2.3;
    put('box',0,y,0,3,2.3,7.5,colors[(i+n)%4]);
    for(const z of [-2.4,0,2.4])put('box',0,y+.12,z,3.07,2.02,.13,'#6c6f79');
  }
}

function orchardProp(put,i,landmark){
  if(landmark){
    put('box',0,0,0,7,4.8,9,'#e6c596');
    put('cone',0,4.2,0,11,4.4,13,'#bc714e',{ry:Math.PI/4});
    put('box',0,.1,4.53,2.4,3,.1,'#775b4c');return;
  }
  for(const z of [-3.7,3.7]){
    put('round',0,0,z,.65,2.2,.65,'#926d53');
    put('leaf',0,1.6,z,4.7,4.6,4.7,i%2?'#6e965c':'#799c59');
    for(const a of [-1,1])put('leaf',a*1.3,2.6,z+.9,.9,.9,.9,'#ffac42');
  }
}

function workshopProp(put,i,landmark){
  const paints=['#dd8b8b','#79bec5','#e6bb73','#8f97c8'];
  if(landmark){
    // A clockwork winder, large enough to recognise on the approach.
    put('round',0,0,0,9,1,9,paints[i%4]);put('round',0,1,0,6.8,6,6.8,'#dfb581');
    put('round',0,7,0,9,1,9,paints[i%4]);put('round',0,8,0,1,3,1,'#675e77');
    put('box',0,10.2,0,7,.8,.8,'#e8cd94');
    for(const x of [-3,3])put('round',x,9.5,0,1.9,2.2,1.9,paints[(i+2)%4]);return;
  }
  put('box',0,0,0,4.2,4.2,4.2,paints[i%4],{ry:i*.34});
  put(i%2?'round':'box',.4,4.2,0,3.4,3.5,3.4,paints[(i+1)%4],{ry:.4+i*.34});
  if(i%3===0)put('cone',.4,7.7,0,4.1,3.1,4.1,paints[(i+2)%4]);
}

function glacierProp(put,i,landmark){
  if(landmark){
    for(const x of [-6,6])put('leaf',x,-2,0,9,20,10,'#86b7cd',{rz:x*.02});
    put('leaf',0,11,0,20,7.5,9,'#c2e6f4');return;
  }
  for(const x of [-2.2,1.3]){
    const h=5+((i*7+(x>0?4:0))%9);
    put('cone',x,-1,0,3.6,h,3.1,i%2?'#7eb9cd':'#9ad6e4',{rz:x*.075});
    put('cone',x+.4,h*.55,0,1.65,h*.30,1.5,'#d8f1f7',{rz:x*.075});
  }
}

function metroProp(put,i,landmark){
  const h=landmark?35:8+(i*7)%15,w=landmark?10:6+(i%3)*1.5,trim=i%2?'#81d4d9':'#dd95bc';
  put('box',0,0,0,w,h,9,i%2?'#52617c':'#5a5977');
  put('box',0,h,0,w*.83,2,7,'#626981');
  for(let y=2;y<h-1;y+=4){
    put('box',0,y,0,w+.04,.32,9.04,trim,{glow:true});
  }
  if(landmark){put('box',0,h+2,0,.35,6,.35,trim,{glow:true});}
}

function practiceProp(put,i,landmark){
  if(landmark){
    for(const x of [-3.8,3.8])for(const z of [-2.8,2.8])put('box',x,0,z,.3,3.4,.3,'#52696d');
    put('box',0,3.4,0,9,.45,7,'#397d81');
    put('box',0,0,2.6,7.8,1.3,.55,'#ecddbd');
  }else{
    for(const z of [-2,2]){
      put('box',0,0,z,1.4,.12,1.4,'#373f44');
      put('cone',0,.12,z,1.05,1.5,1.05,'#db7545');
    }
  }
}
const scenery={practice:practiceProp,harbor:harborProp,orchard:orchardProp,workshop:workshopProp,glacier:glacierProp,metro:metroProp};

export function buildCourseLandscape(T,course,group,b){
  const {track,length,halfWidth:w}=course,route=speedRoutes[track.id],decorate=scenery[track.id];
  buildVerge(T,group,course,route);
  const ring=Array.from({length:Math.ceil(length/7)},(_,i)=>course.sample(length*i/Math.ceil(length/7)));
  const count=Math.ceil(length/32);
  for(let i=0;i<count;i++){
    const s=length*(i+.45)/count,side=i%2?1:-1,landmark=i%9===2;
    const lane=side*(w+(landmark?22:12)+(i*13%12)),p=course.sample(s,lane);
    if(!ring.some(q=>(q.x-p.x)**2+(q.z-p.z)**2<(w+(landmark?11:7))**2)){
      decorate(at(course,route,b,s,lane),i,landmark,side);
    }
    if(track.id==='orchard'){
      orchardProp(at(course,route,b,s+14,-side*(w+7)),i,false);
    }else if(track.id==='harbor'&&i%3===1){
      const put=at(course,route,b,s,-side*(w+3.2));
      put('round',0,0,0,.28,5.8,.28,'#607889');
      put('box',-side*.46,5.65,0,1.1,.17,.38,'#a4bbbd');
      put('box',-side*.70,5.54,0,.63,.13,.35,'#ffdb93',{glow:true});
    }else if(track.id==='metro'&&i%3===1){
      for(const edge of [-1,1]){
        const put=at(course,route,b,s,edge*(w+3.5));
        put('box',0,0,0,.44,5,.8,'#42485e');put('box',0,1.6,0,.48,2.95,.4,edge<0?'#74dee5':'#e9a5cf',{glow:true});
      }
    }
    // Short pairs of roadside markers establish speed without a wall of signs.
    for(const edge of [-1,1]){
      const put=at(course,route,b,s,edge*(w+2));
      put('box',0,0,0,.21,1.13,.26,track.shoulder);
      put('box',0,.81,0,.24,.25,.29,track.ink,{glow:true});
    }
  }
}
