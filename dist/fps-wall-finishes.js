import * as T from './vendor/three.module.js';

function tiledMap(texture) {
  texture.colorSpace = T.SRGBColorSpace;
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.anisotropy = 2;
  return texture;
}

export function loadWallMap(filename) {
  return tiledMap(new T.TextureLoader().load(new URL(filename, import.meta.url).href));
}

export function finishYardWall(mesh, texture) {
  const { position, normal, uv } = mesh.geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i) + mesh.position.x;
    const y = position.getY(i) + mesh.position.y;
    const z = position.getZ(i) + mesh.position.z;
    const top = Math.abs(normal.getY(i)) > .5;
    uv.setXY(i, (Math.abs(normal.getX(i)) > .5 ? z : x) / 3, (top ? z : y) / 3);
  }
  mesh.material.color.lerp(new T.Color(0xffffff), .65);
  mesh.material.map = texture;
  mesh.material.roughness = .95;
  mesh.material.metalness = 0;
}

export function makeMarketWalls(root, roofMap) {
  const facadeMap = loadWallMap('./market-building-front.png');
  facadeMap.wrapT = T.ClampToEdgeWrapping;
  const brickMap = loadWallMap('./market-alley-brick.png');
  const batches = [
    { map: facadeMap, color: 0xf3eede },
    { map: brickMap, color: 0xf0e5d8 },
    { map: roofMap, color: 0xbeb69f }
  ].map(surface => ({ ...surface, positions: [], normals: [], uvs: [] }));

  function quad(batch, corners, normal, uv) {
    for (const i of [0, 1, 2, 0, 2, 3]) {
      batch.positions.push(...corners[i]);
      batch.normals.push(...normal);
      batch.uvs.push(...uv(corners[i]));
    }
  }

  function box(x, y, z, width, height, depth, serviceBay = false) {
    const left = x - width / 2, right = x + width / 2;
    const front = z + depth / 2, back = z - depth / 2;
    const top = y + height / 2, base = y - height / 2;
    if (width <= 0 || height <= 0 || depth <= 0) return;
    const cap = [[left,top,front], [right,top,front], [right,top,back], [left,top,back]];
    quad(batches[2], cap, [0,1,0], ([px,,pz]) => [px*.48,pz*.48]);
    for (const side of [1,-1]) for (const axis of ['x','z']) {
      const alongX = axis === 'x';
      const at = alongX ? (side > 0 ? front : back) : (side > 0 ? right : left);
      // Opposing faces that share this plane also share their texture origin.
      const facade = top > 3 && !serviceBay && (alongX || Math.abs(at) > 31);
      const batchIndex = top < .5 ? 2 : facade ? 0 : 1;
      const u0 = alongX ? left : front, u1 = alongX ? right : back;
      const plane = (u,h) => alongX ? [u,h,at] : [at,h,u];
      const a = side > 0 ? u0 : u1, b = side > 0 ? u1 : u0;
      quad(batches[batchIndex],
        [plane(a,base), plane(b,base), plane(b,top), plane(a,top)],
        alongX ? [0,0,side] : [side,0,0],
        ([px,py,pz]) => {
          const u = (alongX ? px : -pz) * side;
          return facade ? [u / 9.6 + Math.sin(at * .6) * .4, py / 4.8] : [u / 3.4, py / 3.4];
        });
    }
    if (base > 0) {
      quad(batches[2], cap.map(([px,,pz])=>[px,base,pz]).reverse(), [0,-1,0], ([px,,pz])=>[px*.48,pz*.48]);
    }
  }
  function finish() {
    for (const batch of batches) {
      if (!batch.positions.length) continue;
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.Float32BufferAttribute(batch.positions,3));
      geo.setAttribute('normal', new T.Float32BufferAttribute(batch.normals,3));
      geo.setAttribute('uv', new T.Float32BufferAttribute(batch.uvs,2));
      const material = new T.MeshStandardMaterial({map:batch.map, color:batch.color, roughness:.89});
      root.add(new T.Mesh(geo,material));
    }
  }
  return { box, finish };
}

export function makeCabinPanelMap() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const paint = ctx.createLinearGradient(0, 0, 256, 8);
  paint.addColorStop(0, '#e4dfd3');
  paint.addColorStop(.04, '#f7f4ea');
  paint.addColorStop(.68, '#eeeae0');
  paint.addColorStop(1, '#e2ddd0');
  ctx.fillStyle = paint;
  ctx.fillRect(0, 0, 256, 256);
  // Matte molded wall liner with a recessed joint, countersunk fasteners and air return.
  ctx.fillStyle = '#b7b2a6';
  ctx.fillRect(0, 0, 2, 256);
  ctx.fillRect(0, 0, 256, 2);
  ctx.fillStyle = '#fffdf1';
  ctx.fillRect(2, 0, 2, 256);
  ctx.fillRect(0, 2, 256, 2);
  for (const x of [9, 247]) for (const y of [9, 247]) {
    ctx.fillStyle = '#b2b0a6';
    ctx.beginPath(); ctx.arc(x, y, 1.35, 0, Math.PI * 2); ctx.fill();
  }
  for (let slot = 0; slot < 9; slot++) {
    const x = 96 + slot * 8;
    ctx.fillStyle = '#c0bbae';
    ctx.fillRect(x, 214, 4, 14);
    ctx.fillStyle = '#fffaf0';
    ctx.fillRect(x + 4, 214, 1, 14);
  }
  return tiledMap(new T.CanvasTexture(canvas));
}

// Box instances use a shared unit cube. Project after the instance transform so
// the physical size of grain and panels is independent of each box's dimensions.
export function finishCabinBatch(material, map, metersWide, metersHigh) {
  material.map = map;
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
      vec3 cabinPoint = (instanceMatrix * vec4(position, 1.0)).xyz;
      vec2 cabinUV = abs(normal.y) > 0.5 ? cabinPoint.xz
        : vec2(abs(normal.x) > 0.5 ? cabinPoint.z : cabinPoint.x, cabinPoint.y);
      vMapUv = cabinUV / vec2(${metersWide.toFixed(3)}, ${metersHigh.toFixed(3)});
    `);
  };
  material.customProgramCacheKey = () => 'cabin-finish/' + metersWide + '/' + metersHigh;
}
