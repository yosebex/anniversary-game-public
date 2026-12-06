import * as T from './vendor/three.module.js';

const liveries={
 practice:['#34585c','#87cdbb','#edb081'],
 harbor:['#123a59','#76e8ee','#ffae81'],
 orchard:['#254f45','#ffbe3b','#fff2ae'],
 workshop:['#41447d','#ffb0ba','#83e8eb'],
 glacier:['#265681','#c9f8ff','#87c6ff'],
 metro:['#292354','#ff82af','#77e9ff']
};

function makeSign(width,height,draw){
 const sheet=document.createElement('canvas');sheet.width=width;sheet.height=height;
 draw(sheet.getContext('2d'),width,height);
 const texture=new T.CanvasTexture(sheet);texture.colorSpace=T.SRGBColorSpace;
 texture.anisotropy=4;
 return new T.MeshBasicMaterial({map:texture,toneMapped:false});
}

// Far silhouettes move with the sky. Each course has a continuous landscape
// through all corners, without putting scenery meshes on the racing line.
function skyline(track){
 const alpine=track.id==='glacier',hill=track.id==='orchard',
   industrial=track.id==='harbor'||track.id==='metro'||track.id==='workshop';
 const palettes={
  practice:['#8ea797','#adbfaa','#ccdac1'],
  glacier:['#889ec9','#a8bfdc','#dbeafa'],orchard:['#8fa694','#acbba0','#d0d2aa'],
  harbor:['#3b5369','#4d6379','#6f8994'],metro:['#423f60','#535573','#6b7193'],
  workshop:['#9d8991','#b1a0a2','#c4b3b0']
 };
 const palette=palettes[track.id],vertices=[],colors=[],haze=new T.Color(track.horizon);
 const point=(angle,height,radius)=>[Math.cos(angle)*radius,height,Math.sin(angle)*radius];
 function face(a,b,c,tone){
  vertices.push(...a,...b,...c);
  const color=new T.Color();
  for(const vertex of [a,b,c]){
   const blend=Math.max(.25,Math.min(.98,.90-vertex[1]*.023));
   color.set(tone).lerp(haze,blend);colors.push(color.r,color.g,color.b);
  }
 }
 const count=industrial?95:51,far=205;
 for(let j=0;j<count;j++){
  const a=j/count*Math.PI*2,b=(j+1)/count*Math.PI*2;
  const ridge=t=>7+(alpine?26:13)*(.78+.50*Math.sin(t*5+.8)+.27*Math.cos(t*9)+.26*Math.sin(t*14+2))+(alpine?5:1.7)*Math.cos(t*38);
  const blockHeight=2+Math.abs(Math.sin(7.31*j)*Math.cos(j*.29))*(track.id==='metro'?34:12);
  const h1=industrial?blockHeight:ridge(a),h2=industrial?blockHeight:ridge(b);
  const baseA=point(a,-17,far),baseB=point(b,-17,far),peakA=point(a,h1,far),peakB=point(b,h2,far);
  if(industrial){
   face(baseA,baseB,peakA,palette[j%2]);face(peakA,baseB,peakB,palette[j%2]);
  }else{
   const shoulder=point((a+b)/2,(h1+h2)*(hill?.16:.29),far-8);
   face(baseA,baseB,shoulder,palette[0]);face(peakA,shoulder,baseA,palette[1]);
   face(peakB,baseB,shoulder,palette[0]);face(peakA,peakB,shoulder,palette[alpine?2:1]);
  }
 }
 const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
 const mesh=new T.Mesh(geometry,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,fog:false,depthWrite:false}));
 mesh.renderOrder=-10;return mesh;
}

export function cornerBoards(course){
 const boards=[];let last=-Infinity,lastDirection=0;
 for(let s=12;s<course.length;s+=9){
  const entry=course.sample(s+44),exit=course.sample(s+80);
  const turn=Math.atan2(Math.sin(exit.yaw-entry.yaw),Math.cos(exit.yaw-entry.yaw));
  const direction=Math.sign(turn);
  if(Math.abs(turn)<.32||s-last<(direction===lastDirection?115:44))continue;
  // A positive track yaw turns left in the driver's view. Put the board
  // outside the bend where its face remains visible on the approach.
  const p=course.sample(s,direction*(course.halfWidth+3.2));
  boards.push({s,direction,...p});last=s;lastDirection=direction;
 }
 return boards;
}

export function addCircuitSigns(scene,course){
 const group=new T.Group(),materials=new Set(),geometry=new Set();
 scene.add(group);
 const [ink,accent,trim]=liveries[course.track.id],track=course.track;
 function mesh(shape,material){
  const model=new T.Mesh(shape,material);group.add(model);geometry.add(shape);materials.add(material);return model;
 }
 // Distant silhouettes leave the track and its driving line unobstructed.
 const orb=new T.SphereGeometry(1,14,9);
 const sky=new T.Group();group.add(sky);
 const backdrop=skyline(track);sky.add(backdrop);geometry.add(backdrop.geometry);materials.add(backdrop.material);
 if(track.id==='harbor'||track.id==='glacier'){
  const moonMat=new T.MeshBasicMaterial({color:track.id==='harbor'?'#ffeabf':'#e0fff8',fog:false});
  const moon=mesh(orb,moonMat);sky.add(moon);moon.scale.setScalar(5);moon.position.set(115,47,65);
  const starGeo=new T.OctahedronGeometry(1),starMat=new T.MeshBasicMaterial({color:'#d4e7fc',fog:false});
  for(let i=0;i<28;i++){
   const angle=i*2.39996,star=mesh(starGeo,starMat),radius=140+9*Math.sin(i);
   sky.add(star);star.position.set(Math.cos(angle)*radius,28+((i*23)%67),Math.sin(angle)*radius);
   const size=.15+(i%3)*.08;star.scale.set(size,1.6*size,size);
  }
 }else if(track.id==='orchard'||track.id==='workshop'){
  const cloudMat=new T.MeshBasicMaterial({color:track.id==='orchard'?'#fff5d9':'#f6e8df'});
  for(let i=0;i<8;i++){
   const angle=i*.79+.4,x=Math.sin(angle)*122,z=Math.cos(angle)*122,y=25+i%3*6;
   for(let j=-1;j<=1;j++){
    const puff=mesh(orb,cloudMat);sky.add(puff);puff.position.set(x+j*6,y+Math.abs(j)*-1.6,z);
    puff.scale.set(9,4.4-Math.abs(j)*1.6,4);
   }
  }
 }
 const arrowMat=flips=>makeSign(256,76,(c,x,y)=>{
  c.fillStyle=ink;c.fillRect(0,0,x,y);c.strokeStyle=accent;c.lineWidth=4;c.strokeRect(2,2,x-4,y-4);
  if(flips){c.translate(x,0);c.scale(-1,1);}
  c.fillStyle='#fff8de';for(let i=0;i<4;i++){
   const left=13+i*60;c.beginPath();c.moveTo(left,12);c.lineTo(left+22,12);c.lineTo(left+44,38);c.lineTo(left+22,64);
   c.lineTo(left,64);c.lineTo(left+21,38);c.closePath();c.fill();
  }
 });
 const arrows=[arrowMat(false),arrowMat(true)],board=new T.PlaneGeometry(4.6,1.32);
 materials.add(arrows[0]);materials.add(arrows[1]);
 const dark=new T.MeshStandardMaterial({color:ink}),post=new T.CylinderGeometry(.06,.11,1.5,7);
 const cloth=[accent,trim,'#fff5d7'].map(color=>new T.MeshBasicMaterial({color,side:T.DoubleSide}));
 const triangle=new T.BufferGeometry();
 triangle.setAttribute('position',new T.Float32BufferAttribute([0,.2,0,0,1.6,0,0,1.12,-1.62],3));
 // One warning on the approach to each significant change of direction,
 // including both halves of a chicane. Space repeated boards on long bends.
 for(const q of cornerBoards(course)){
  const panel=mesh(board,arrows[q.direction>0?1:0]);
  panel.position.set(q.x,q.y+1.68,q.z);panel.rotation.y=q.yaw+Math.PI;
  const foot=mesh(post,dark);foot.position.set(q.x,q.y+.71,q.z);
 }
 for(const side of [-1,1])for(let i=0;i<5;i++){
  const q=course.sample(i*3.4-9,side*(course.halfWidth+2.1));
  const pole=mesh(post,dark);pole.scale.y=2;pole.position.set(q.x,q.y+1.5,q.z);
  const flag=mesh(triangle,cloth[i%3]);flag.position.set(q.x,q.y+1.43,q.z);flag.rotation.y=q.yaw-.33*side;
 }
 return {update(camera){sky.position.copy(camera.position);},dispose(){
  group.removeFromParent();
  for(const mat of materials){mat.map?.dispose();mat.dispose();}
  for(const geo of geometry)geo.dispose();
 }};
}
