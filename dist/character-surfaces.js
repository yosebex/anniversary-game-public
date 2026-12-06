import * as THREE from './vendor/three.module.js';

const paintMaterials = new Map();

export function surface(columns,rows,sample,reverse=false) {
  const positions=[], indices=[];
  for(let j=0;j<=rows;j++) {
    for(let i=0;i<=columns;i++) {
      positions.push(...sample(i/columns,j/rows));
      if(i===columns || j===rows) continue;
      const a=j*(columns+1)+i, b=a+1, c=a+columns+1, d=c+1;
      indices.push(...(reverse?[a,c,b,b,c,d]:[a,b,c,b,d,c]));
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

// A row describes height, width, depth and forward offset. Angles allow open arcs for garments or full rings for a solid profile.
export function shell(part,parent,value,rings,start=0,end=Math.PI*2,hem=null) {
  const mid=(rings[0][0]+rings.at(-1)[0])/2;
  const geometry=surface(36,rings.length-1,(u,v)=>{
    const [y,w,d,z=0]=rings[Math.round(v*(rings.length-1))];
    const a=start+(end-start)*u;
    return [w*Math.sin(a),y-mid+(hem?hem(a,v):0),z+d*Math.cos(a)];
  },end<start);
  return part(parent,geometry,value,[0,mid,0],[1,1,1],false);
}
export function pigment(parent,geometry,value) {
  if(!paintMaterials.has(value)) paintMaterials.set(value,new THREE.MeshBasicMaterial({color:value,side:THREE.DoubleSide}));
  const mesh=new THREE.Mesh(geometry,paintMaterials.get(value));
  parent.add(mesh);
  return mesh;
}

export function radialProfile(rings,y) {
  let i=1;
  while(i<rings.length-1 && y>rings[i][0]) i++;
  const low=rings[i-1], high=rings[i];
  const k=THREE.MathUtils.clamp((y-low[0])/(high[0]-low[0]||1),0,1);
  return [1,2,3].map(n=>THREE.MathUtils.lerp(low[n],high[n],k));
}

// The upper and lower edges meet at each end. Subdividing along the eye keeps
// the sclera and lids flush with the cheek even when seen in profile.
export function faceBand(head,value,rows,lift,faceDepth) {
  pigment(head,surface((rows.length-1)*3,2,(u,v)=>{
    const t=u*(rows.length-1), i=Math.min(Math.floor(t),rows.length-2), f=t-i;
    const [x,top,bottom]=rows[i].map((n,j)=>THREE.MathUtils.lerp(n,rows[i+1][j],f));
    const y=THREE.MathUtils.lerp(bottom,top,v);
    return [x,y,faceDepth(x,y)+lift];
  }),value);
}
