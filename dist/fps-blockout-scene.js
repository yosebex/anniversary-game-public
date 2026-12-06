import * as THREE from './vendor/three.module.js';
import {buildStudioScene} from './fps-studio-scene.js?v=studio-matte-1';

// Every solid comes straight from the collision map. The floor grid and the
// colored ends provide scale and orientation while testing different layouts.
export function buildBlockoutScene(scene, map) {
  if (map.theme === 'studio') return buildStudioScene(scene,map);
  scene.background = new THREE.Color(0xd4dde2);
  scene.add(new THREE.HemisphereLight(0xf6f9ff, 0x87929b, 1.65));
  const sun = new THREE.DirectionalLight(0xfff1db, 1.75);
  sun.position.set(-16, 28, -11);
  scene.add(sun);

  const tile = document.createElement('canvas');
  tile.width = tile.height = 256;
  const ctx = tile.getContext('2d');
  ctx.fillStyle = '#89959a';
  ctx.fillRect(0, 0, tile.width, tile.height);
  ctx.fillStyle = '#768589';
  ctx.fillRect(0, 0, 3, tile.height);
  ctx.fillRect(0, 0, tile.width, 3);
  ctx.fillStyle = '#bac3c5';
  ctx.fillRect(120, 127, 16, 2);
  ctx.fillRect(127, 120, 2, 16);
  const grid = new THREE.CanvasTexture(tile);
  grid.colorSpace = THREE.SRGBColorSpace;
  grid.wrapS = grid.wrapT = THREE.RepeatWrapping;
  grid.repeat.set(map.width / 4, map.depth / 4);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(map.width, map.depth),
    new THREE.MeshLambertMaterial({map: grid}));
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);

  const solids = new THREE.InstancedMesh(new THREE.BoxGeometry(),
    new THREE.MeshLambertMaterial(), map.walls.length);
  const pose = new THREE.Object3D();
  const color = new THREE.Color();
  map.walls.forEach((wall, index) => {
    pose.position.set(wall.x, wall.h / 2, wall.z);
    pose.scale.set(wall.w, wall.h, wall.d);
    pose.updateMatrix();
    solids.setMatrixAt(index, pose.matrix);
    let tone = wall.kind === 'shell' ? 0x667882 : wall.kind === 'cover' ? 0xb6aaa0 : 0xa9b5bc;
    if (Math.abs(wall.z) > map.depth * .29) tone = wall.z > 0 ? 0x7095a6 : 0xb18a7c;
    solids.setColorAt(index, color.setHex(tone));
  });
  scene.add(solids);
}
