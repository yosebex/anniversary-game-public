// Invented arcade sets. The wall and overhang lists drive both collision and the scenery.
(() => {
  'use strict';
  const block = (kind, x, z, w, d, h, details = {}) => ({kind, x, z, w, d, h, ...details});
  const raised = (kind, x, z, w, d, y, h, details = {}) => ({kind, x, z, w, d, y, h, ...details});
  function mirrored(blocks) {
    return blocks.flatMap(b => [b, {...b, x:-b.x, z:-b.z, ...(b.facing ? {facing:-b.facing} : {})}]);
  }
  function set({key,id,name,width,depth,ceiling,starts,walls,overhangs=[],extraSpawns=[],zones}) {
    const shellHeight = ceiling || 3.35;
    const perimeter = [
      block('shell',0,-depth/2,width,.6,shellHeight),block('shell',0,depth/2,width,.6,shellHeight),
      block('shell',-width/2,0,.6,depth,shellHeight),block('shell',width/2,0,.6,depth,shellHeight)
    ];
    const allWalls = perimeter.concat(walls);
    const spawns = [...starts,...starts.map(([x,z])=>[-x,-z]),...extraSpawns];
    return {
      id,name,theme:key,width,depth,ceiling,starts,previewZ:starts[0][1],walls:allWalls,overhangs,
      spawns:spawns.filter(([x,z])=>!allWalls.some(b=>Math.abs(x-b.x)<b.w/2+.55 && Math.abs(z-b.z)<b.d/2+.55)),zones
    };
  }
  const zone = (id,name,color,extent={})=>({id,name,color,...extent});

  const airforce = set({
    key:'airforce',id:'airforce-arcade-v3',name:'에어포스원',width:10.8,depth:54,ceiling:3.55,
    starts:[[0,23],[-2,23],[2,23],[-4,23],[4,23],[0,25],[-2,25],[2,25],[-4,25],[4,25]],
    walls:mirrored([
      ...[-19,-16,-13,-10].flatMap(z=>[-2.53,2.53].map(x=>block('bench',x,z,2.90,1.35,1.33,{facing:1}))),
      block('galley',-3.65,-6.7,2.5,1.4,2.36),
      block('divider',3.65,-6.7,2.5,.42,2.36),
      block('sofa',-2.85,-2.9,2.05,1.35,1.36,{facing:-1}),
      block('service',2.85,-2.9,1.85,.96,1.03)
    ]),
    extraSpawns:[[-4.35,-4.8],[4.35,4.8],[0,-8],[0,8],[-2.8,0],[2.8,0]],
    zones:[zone('forward','앞쪽 객실','#afdbec',{maxZ:-9}),zone('aft','뒤쪽 객실','#ffce83',{minZ:9}),
      zone('left-window','왼쪽 창가','#a8dada',{maxX:-3}),zone('right-window','오른쪽 창가','#c9d9ef',{minX:3}),
      zone('lounge','중앙 라운지','#f0dfca')]
  });

  airforce.flight = {
    hatch:{x:4.95,y:.10,z:0,w:.22,h:2.45,d:2.15}, charges:6,
    lounge:{x:-2.85,z:-2.9}, supplyDelay:45000,
    sky:{x:90,z:0,halfWidth:15,halfDepth:18,minY:5,maxY:17}
  };

  const whitehouse = set({
    key:'whitehouse',id:'whitehouse-arcade-v1',name:'백악관',width:48,depth:40,
    starts:[[0,17],[-4,17],[4,17],[-8,17],[8,17],[-12,17],[12,17],[-16,17],[16,17],[20,17]],
    walls:[
      ...mirrored([
        block('rosebed',-14,-11,7,2.75,1.31),block('pergola',-6.6,-10,.9,.9,3.2),
        block('pergola',-6.6,-5,.9,.9,3.2),block('pergola',-14,-5,.9,.9,3.2),
        block('parterre',4.3,-10,5.5,2.3,1.05),block('plinth',14,-7.8,2.45,2.45,2.8),
        block('hedge',8.6,-3.9,1.65,4.9,2.0),block('gardenBench',19,-2.8,3.15,1.4,1.2,{facing:1}),
        block('rosebed',-17,1.3,3,5.2,1.31)
      ]),
      block('fountain',0,0,6.4,4.2,1.04)
    ],
    overhangs:mirrored([raised('trellis',-10.3,-6.9,8.4,6.6,3.13,.31)]),
    extraSpawns:[[-19,-4],[19,4],[-10,-1],[10,1],[-3,-5],[3,5],[-16,12],[16,-12],[-19,-14],[19,14]],
    zones:[zone('portico','흰 기둥 무대','#e3dbba',{maxZ:-9}),zone('roses','장미 정원','#f0b8a8',{minZ:9}),
      zone('pergola','등나무 회랑','#abcbbc',{maxX:-8}),zone('walk','석상 산책길','#e0c39c',{minX:8}),
      zone('fountain','분수 광장','#addce9')]
  });

  const oval = set({
    key:'oval',id:'oval-arcade-v1',name:'대통령 집무실',width:40,depth:34,ceiling:6.6,
    starts:[[0,14],[-3,14],[3,14],[-6,14],[6,14],[-9,14],[9,14],[-12,14],[12,14],[0,11]],
    walls:[
      ...[-1,1].flatMap(sx=>[-1,1].flatMap(sz=>[
        block('alcove',sx*16.9,sz*15.85,6.2,2.3,6.6),
        block('alcove',sx*18.75,sz*12.15,2.5,5.1,6.6)
      ])),
      ...mirrored([
        block('case',-13,-8.5,4.8,1.8,2.6),
        block('settee',-4.3,-7.65,5.9,1.7,1.42,{facing:1}),
        block('console',6.5,-9.15,3.7,1.8,1.18),
        block('screen',11.1,-4.3,.75,4.3,2.3),
        block('palm',15.3,-1.0,1.8,1.8,2.75),
        block('settee',-5.5,1.5,3.7,1.7,1.42,{facing:-1})
      ]),
      block('writingDesk',0,0,3.85,2.0,1.32)
    ],
    extraSpawns:[[-15,-4],[15,4],[-9,0],[9,0],[-4,-3.3],[4,3.3],[-2,-10],[2,10],[-13,12],[13,-12]],
    zones:[zone('windows','커튼 회랑','#adcce6',{maxZ:-7}),zone('books','서가 회랑','#d7aa85',{minZ:7}),
      zone('gallery','초상화 갤러리','#bfcacf',{maxX:-7}),zone('screen','병풍 앞','#cfb5bb',{minX:7}),
      zone('rug','타원 카펫','#d3cb9d')]
  });

  const desk = set({
    key:'desk',id:'desk-arcade-v1',name:'결단의 책상',width:40,depth:30,
    starts:[[0,12.5],[-3,12.5],[3,12.5],[-6,12.5],[6,12.5],[-9,12.5],[9,12.5],[-12,12.5],[12,12.5],[15,12.5]],
    walls:[
      block('books',-10,-7.2,7.8,3.5,2.55),block('stamp',2.2,-8,3.1,2.45,2.35),
      block('inkwell',10.3,-7.7,3.1,3.15,2.83),block('rule',-3.3,-3.8,5.5,1.35,1.13),
      block('fileBox',13.9,-1.15,4.5,2.25,2.18),block('fileBox',-15,2.3,3.8,2.1,1.6),
      block('magnifierPost',-5,1.4,1.0,1.4,3.76),block('magnifierPost',-.2,1.4,1.0,1.4,3.76),
      block('letterStack',5.3,.8,4.6,2.3,1.13),block('inkwell',-9.4,7,2.65,2.7,2.83),
      block('stamp',.7,7.5,2.7,2.05,2.35),block('books',10.6,7,6.3,3.25,2.15)
    ],
    overhangs:[raised('lensBridge',-2.6,1.4,5.9,1.4,3.65,.55)],
    extraSpawns:[[-16,-5],[16,4],[-10,-1],[9,1],[1,-4],[-2,5],[-12,10],[12,-11],[-17,-12],[17,11]],
    zones:[zone('ink','잉크 보관대','#a3c4d6',{maxZ:-6}),zone('seal','봉인대','#d2958c',{minZ:6}),
      zone('folio','양장본 더미','#c3c49f',{maxX:-7}),zone('mail','편지함','#e6cb97',{minX:7}),
      zone('lens','돋보기 아래','#a7cfc3')]
  });

  globalThis.ArenaAnniversaryMaps = Object.freeze({airforce,whitehouse,oval,desk});
})();
