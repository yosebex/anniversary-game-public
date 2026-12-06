import * as T from './vendor/three.module.js';
import {surface, paintStudioFloor, consoleArtwork} from './fps-studio-art.js?v=matte-1';
import {addStudioRig} from './fps-studio-rig.js?v=matte-1';
import {createCoverMaterials} from './fps-studio-cover.js';

const ink = '#203047', steel = '#41556b', silver = '#a5b3bc';
const cyan = '#68cfe4', coral = '#f29780', amber = '#f1c563', white = '#fcf1d8';

function floorArtwork(map) {
  const scale = 32;
  return surface(map.width * scale, map.depth * scale, c => {
    c.scale(scale, scale);
    c.translate(map.width / 2, map.depth / 2);
    paintStudioFloor(c,map);
    for (const [x,color] of [[-17,cyan], [17,coral]]) {
      c.strokeStyle = color; c.lineWidth = .11;
      c.beginPath(); c.moveTo(x,-15); c.lineTo(x,15); c.stroke();
      for (let z = -12; z <= 12; z += 3) {
        c.fillStyle = color; c.fillRect(x - .24,z,.48,.12);
      }
    }
    for (const s of [-1,1]) {
      c.fillStyle = s > 0 ? cyan : coral; c.fillRect(-18.8,s*14.75-.05,37.6,.1);
    }
    for (const [r,w,color] of [[7.1,.17,amber],[6.75,.045,white],[5.9,.045,'#82909b']]) {
      c.lineWidth = w; c.strokeStyle = color;
      c.beginPath(); c.arc(0,0,r,0,Math.PI*2); c.stroke();
    }
    c.fillStyle = white;
    for (let i = 0; i < 48; i++) {
      c.save(); c.rotate(i * Math.PI / 24);
      c.fillRect(-.035,6.27,.07,i%4 === 0 ? .36 : .13); c.restore();
    }
    for (const door of map.overhangs.filter(p=>p.kind==='shortcut')) {
      c.save(); c.translate(door.x,door.z);
      if (door.w > door.d) c.rotate(Math.PI/2);
      c.fillStyle = door.x < 0 ? cyan : coral;
      for (const sign of [-1,1]) for (let i=0;i<3;i++)
        c.fillRect(sign*(1.05+i*.37)-.08,-.42,.16,.84);
      c.restore();
    }
    for (const pad of map.jumpPads) {
      c.save(); c.translate(pad.x,pad.z);
      c.fillStyle = '#2e384a'; c.strokeStyle = amber; c.lineWidth = .13;
      c.beginPath(); c.arc(0,0,pad.r,0,2*Math.PI); c.fill(); c.stroke();
      for (const z of [-.22,.14]) {
        c.beginPath(); c.moveTo(-.38,z+.1); c.lineTo(0,z-.14); c.lineTo(.38,z+.1); c.stroke();
      }
      c.restore();
    }
    for (const p of map.walls.filter(p=>p.kind!=='shell')) {
      c.fillStyle = '#11182e38';
      for (const margin of [.34,.17,.05])
        c.fillRect(p.x-p.w/2-margin,p.z-p.d/2-margin,p.w+2*margin,p.d+2*margin);
    }
  });
}

function meterFace() {
  return surface(768,208,c => {
    c.fillStyle='#263139'; c.fillRect(0,0,768,208);
    for(const [cx,needleAngle] of [[204,-1.81],[564,-1.38]]) {
      c.save();
      c.fillStyle='#161e23'; c.fillRect(cx-165,19,330,170);
      c.fillStyle='#aaa58e'; c.fillRect(cx-159,25,318,158);
      c.beginPath(); c.rect(cx-159,25,318,158); c.clip();
      const cy=247, radius=189;
      c.lineWidth=2; c.strokeStyle='#52605e';
      c.beginPath(); c.arc(cx,cy,radius,-2.31,-.83); c.stroke();
      for(let i=0;i<=24;i++) {
        const angle=-2.31+i*1.48/24;
        const inner=radius-(i%4 ? 6 : 13);
        c.strokeStyle=i>19?'#975e53':'#4b5351';
        c.beginPath(); c.moveTo(cx+Math.cos(angle)*inner,cy+Math.sin(angle)*inner);
        c.lineTo(cx+Math.cos(angle)*radius,cy+Math.sin(angle)*radius); c.stroke();
      }
      c.strokeStyle='#363430'; c.lineWidth=4;
      c.beginPath(); c.moveTo(cx,cy);
      c.lineTo(cx+Math.cos(needleAngle)*radius,cy+Math.sin(needleAngle)*radius); c.stroke();
      c.restore();
    }
  });
}

function skylineMaterial() {
  const material = new T.MeshBasicMaterial({color:0x23303c});
  // Limit the LED wall's luminance to soft blue-grey; retain a little of the original sunset.
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
      #include <map_fragment>
      #ifdef USE_MAP
        float luminance = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
        vec3 night = mix(vec3(0.009, 0.015, 0.023), vec3(0.18, 0.215, 0.24), pow(luminance, 0.64));
        diffuseColor.rgb = night + (diffuseColor.rgb - vec3(luminance)) * 0.055;
      #endif
    `);
  };
  new T.TextureLoader().load(new URL('./studio-night.png',import.meta.url).href, texture => {
    texture.colorSpace = T.SRGBColorSpace;
    texture.anisotropy = 4;
    material.map = texture;
    material.color.setHex(0xffffff);
    material.needsUpdate = true;
  });
  return material;
}

export function buildStudioScene(scene,map) {
  scene.background = new T.Color('#22273c');
  scene.fog = new T.Fog('#38394d',38,84);
  scene.add(new T.HemisphereLight(0xffecd8,0xb6c9ee,1.65));
  const softbox = new T.DirectionalLight(0xffeee1,1.45);
  softbox.position.set(-9,18,4); scene.add(softbox);
  // Fixed theatrical washes illuminate the moving characters as they cross the set.
  for (const [x,z,color] of [[-8,4.6,0x86dbff],[8,-4.6,0xffb180]]) {
    const wash = new T.PointLight(color,95,23);
    wash.position.set(x,6.6,z); scene.add(wash);
  }
  const root = new T.Group(); root.name = map.id; scene.add(root);
  const panels = new Map(), pose = new T.Object3D();
  const cube = new T.BoxGeometry(), disk = new T.CylinderGeometry(.5,.5,1,20), quad = new T.PlaneGeometry();
  const solid = new T.MeshStandardMaterial({roughness:.8});
  const lit = new T.MeshBasicMaterial();
  function instance(geom,mat,color,x,y,z,w,h,d,rx=0,ry=0,rz=0) {
    let group = panels.get(geom);
    if (!group) panels.set(geom,group=new Map());
    let items = group.get(mat);
    if (!items) group.set(mat,items=[]);
    pose.position.set(x,y,z); pose.scale.set(w,h,d); pose.rotation.set(rx,ry,rz); pose.updateMatrix();
    items.push([pose.matrix.clone(),color]);
  }
  const box = (color,x,y,z,w,h,d,material=solid) => instance(cube,material,color,x,y,z,w,h,d);
  const faceMat = texture => new T.MeshBasicMaterial({map:texture});
  const artwork = (mat,x,y,z,w,h,ry=0) => instance(quad,mat,'#ffffff',x,y,z,w,h,1,0,ry);
  const screen = faceMat(meterFace());
  const mixer = faceMat(consoleArtwork());
  const skyline = skylineMaterial();
  const finishes = createCoverMaterials();
  const floor = new T.Mesh(quad,new T.MeshStandardMaterial({map:floorArtwork(map),roughness:.9}));
  floor.rotation.x = -Math.PI/2; floor.scale.set(map.width,map.depth,1); root.add(floor);
  // The floor graphic and ceiling sit outside the walkable volume.
  box('#232432',0,map.ceiling+.08,0,map.width,.16,map.depth);
  addStudioRig({map, box, instance, cube, disk, solid, lit});
  for (const s of [-1,1]) {
    const z = s*map.depth/2, x = s*map.width/2;
    const accent = s>0 ? cyan : coral;
    box('#312f42',0,4.25,z,map.width,8.5,.6);
    box(ink,x,4.25,0,.6,8.5,map.depth);
    box(accent,0,2.6,z-s*.31,map.width,.12,.04,lit);
    box(steel,0,.24,z-s*.31,map.width,.48,.1);
    // A continuous scenic LED backdrop, framed in timber with velvet wings.
    const facing = s>0 ? Math.PI : 0;
    box('#805941',0,4.65,z-s*.34,20.95,7.25,.13);
    box('#191c2a',0,4.65,z-s*.414,20.67,6.96,.04);
    artwork(skyline,0,4.65,z-s*.447,20.46,6.82,facing);
    for (const side of [-1,1]) {
      for (let i=0;i<18;i++) {
        const foldX = side*(10.65+i*.46);
        box(i%2?'#603951':'#774561',foldX,4.45,z-s*.35,.45,7.4,.12);
        box('#995870',foldX-side*.14,4.45,z-s*.425,.065,7.36,.06);
      }
    }
    const wingColor = s<0 ? cyan : coral;
    box(wingColor,x-s*.31,2.65,0,.06,.12,map.depth,lit);
    for (let p=-16; p<=16; p+=4) {
      box(s<0?'#304450':'#474254',x-s*.33,4.15,p,.1,6.4,3.84);
      box(steel,x-s*.41,.55,p,.09,.62,3.7);
      for(let i=0;i<4;i++)
        box(s<0?'#42606b':'#605365',x-s*.4,5.45+i*.19,p,.065,.055,2.8-i*.42);
    }
  }
  for (const wall of map.walls) {
    if (wall.kind === 'shell') continue;
    const {x,z,w,d,h,prop} = wall;
    const entry = !prop;
    const fabricTint = entry ? (z>0?'#71868d':'#8b7776') : '#69757c';
    const finish = prop==='desk' ? finishes.wood
      : prop==='flightcase'||prop==='monitor' ? finishes.metal : finishes.acoustic;
    const tint = finish===finishes.wood ? '#e0c4a9' : finish===finishes.metal ? '#87949e' : fabricTint;
    box(tint,x,h/2,z,w,h,d,finish);
    // Inset the trim vertically so its top never fights the collider-sized cabinet.
    box('#242a39',x,h-.10,z,w+.025,.12,d+.025);
    box(silver,x,.12,z,w+.02,.15,d+.02);
    const broad = w >= d;
    function trim(side,offset,y,l,height,color,mat=solid) {
      if (broad) box(color,x+offset,y,z+side*(d/2+.012),l,height,.02,mat);
      else box(color,x+side*(w/2+.012),y,z+offset,.02,height,l,mat);
    }
    const span = Math.max(w,d);
    for (const side of [-1,1]) {
      if (entry) {
        trim(side,0,.41,w-.08,.36,'#747d86',finishes.metal);
        for (let i=0;i<7;i++)
          trim(side,side*(1.76+i*.19),h*.56,.11,h*.60,'#d9bca5',finishes.wood);
      } else if (prop === 'speaker') {
        for (const y of [.72,1.78]) {
          // Speaker cones face the same way as the baffle they decorate.
          const cx=broad?x:x+side*(w/2+.025), cz=broad?z+side*(d/2+.025):z;
          const axisX=broad?0:side, axisZ=broad?side:0;
          for (const [r,depth,color] of [[1.17,0,steel],[1.06,.016,'#141b24'],[.84,.029,'#333d49'],[.36,.042,'#17202a']])
            instance(disk,solid,color,cx+axisX*depth,y,cz+axisZ*depth,r,.025,r,broad?Math.PI/2:0,0,broad?0:Math.PI/2);
        }
      } else if (prop === 'monitor' || prop === 'desk') {
        artwork(mixer,x,h*.52,z+side*(d/2+.03),w*.92,h*.68,side>0?0:Math.PI);
      } else if (prop === 'flightcase') {
        for (const offset of [-.31,0,.31]) trim(side,offset*span,h*.5,.11,h*.84,silver);
        for (const offset of [-.17,.17]) trim(side,offset*span,h*.59,.37,.14,ink);
      } else {
        for (let i=0;i<5;i++) trim(side,span*((i+.5)/5-.5),h*.48,span*.14,h*.66,i%2?'#707e83':'#59676d',finishes.acoustic);
      }
    }
    if(prop==='desk'||prop==='monitor')
      instance(quad,mixer,'#ffffff',x,h+.008,z,w*.94,d*.84,1,-Math.PI/2,0,0);
  }
  for (const door of map.overhangs.filter(p=>p.kind==='shortcut')) {
    const {x,y,z,w,h,d} = door;
    box('#849099',x,y+h/2,z,w,h,d,finishes.metal);
    // The jambs meet the short ends. Inlay only the two faces players see on approach.
    const trimColor = x<0 ? '#80a3aa' : '#b19991';
    for (const side of [-1,1]) {
      if (w>d) box(trimColor,x,y+h*.5,z+side*(d/2+.011),w-.18,.055,.022);
      else box(trimColor,x+side*(w/2+.011),y+h*.5,z,.022,.055,d-.18);
    }
  }
  const sign = map.overhangs[0], y = sign.y + sign.h/2;
  box(ink,sign.x,y,sign.z,sign.w,sign.h,sign.d);
  for (const s of [-1,1]) {
    artwork(screen,0,y,s*(sign.d/2+.012),sign.w-.15,sign.h-.18,s>0?0:Math.PI);
    for (let i=0;i<5;i++) box('#687681',s*(sign.w/2+.015),y,-.95+i*.48,.025,.60,.12,finishes.metal);
    box(steel,s*2.27,(sign.y+sign.h+map.ceiling)/2,0,.09,map.ceiling-sign.y-sign.h,.09);
  }
  for (const [geometry,materials] of panels) for (const [material,items] of materials) {
    const mesh = new T.InstancedMesh(geometry,material,items.length);
    items.forEach(([matrix,color],i) => { mesh.setMatrixAt(i,matrix); mesh.setColorAt(i,new T.Color(color)); });
    mesh.computeBoundingSphere(); root.add(mesh);
  }
}
