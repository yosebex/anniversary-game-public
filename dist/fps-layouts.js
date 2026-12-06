// Weapon-specific multiplayer blockouts. Dimensions are shared by the physics, bots and renderer.
(() => {
  'use strict';

  const barrier = (x, z, w, d, h = 3.6) => ({kind: 'barrier', x, z, w, d, h});
  const cover = (x, z, w, d, h = 1.14) => ({kind: 'cover', x, z, w, d, h});
  const oppositePoint = ([x, z]) => [-x, -z];
  const paired = (...blocks) => blocks.flatMap(block => [
    block, {...block, x: -block.x, z: -block.z}
  ]);

  function layout(weapon, name, width, depth, wing, interior, rally, frontStarts) {
    const half = depth / 2;
    const shell = (x, z, w, d) => ({kind: 'shell', x, z, w, d, h: 4.2});
    const columns = [0, -wing, wing];
    const front = half - 4;
    const back = half - 2;
    // Six starting positions distributed across three exits. Four spare points
    // keep saved practice configurations with larger rosters loadable.
    const starts = [
      ...(frontStarts || columns.map(x => [x, front])), ...columns.map(x => [x, back]),
      [-wing - 1.8, front], [wing + 1.8, front], [-1.8, front], [1.8, front]
    ];
    const reserves = columns.map(x => [x + 1.45, (front + back) / 2]);
    const bank = [...starts, ...reserves];
    const outerExit = (wing + 3.2 + width / 2 - .6) / 2;
    const exits = [-outerExit, -wing / 2, wing / 2, outerExit].map(x => [x, half - 6.5]);
    const zones = [
      {id: 'home', name: '요망 팀 출발 구역', minZ: half - 7.1, color: '#a2c8ed'},
      {id: 'away', name: '나리 팀 출발 구역', maxZ: -half + 7.1, color: '#efb694'},
      {id: 'west', name: '서쪽 통로', maxX: -width / 6, color: '#ced8da'},
      {id: 'east', name: '동쪽 통로', minX: width / 6, color: '#ced8da'},
      {id: 'mid', name: '중앙', color: '#eadbbf'}
    ];
    return {
      id: weapon + '-6v6-v1', name, graybox: true, width, depth, previewZ: half - 4.8,
      starts, reserves, spawns: [...bank, ...bank.map(oppositePoint)], exits, rally, zones, overhangs: [],
      walls: [
        shell(0, -half, width, .6), shell(0, half, width, .6),
        shell(-width / 2, 0, .6, depth), shell(width / 2, 0, .6, depth),
        ...paired(...columns.map(x => barrier(x, half - 6.5, 6.4, 1.1))),
        ...interior
      ]
    };
  }

  // Four offset corners force short choices between adjoining spaces.
  const pistol = layout('pistol', '교차로', 36, 36, 10.5, [
    ...paired(
      barrier(-10, -5.9, 2, 4.6), barrier(-7.4, -7.45, 3.2, 1.5),
      barrier(6.1, -4.6, 5, 2), cover(-4.6, -2.7, 2.4, 1.5),
      barrier(-16.15, 1.8, 3.1, 2.2)
    ),
    barrier(0, 0, 3.2, 3.2)
  ], [[-12, 0], [-3, 1], [3, -1], [12, 0]]);

  // Two interrupted dividers make three medium-range lanes, with a pair
  // of full cross-lane junctions between their segments.
  const rifle = layout('rifle', '삼중 통로', 48, 52, 14, [
    ...[-7.5, 7.5].flatMap(x => [
      barrier(x, -12.5, 1.6, 8), barrier(x, 0, 1.6, 6), barrier(x, 12.5, 1.6, 8)
    ]),
    ...paired(
      barrier(-1.6, -11.4, 4.8, 2.1), barrier(-16.5, -10.5, 5.4, 2.5),
      cover(15.8, -7.2, 3.8, 1.9), barrier(-20.2, -.8, 3.4, 4),
      cover(-3.1, 1.4, 2.6, 1.8)
    )
  ], [[-14, 0], [0, 0], [14, 0]]);

  // A post is the standing space immediately behind its low screen. Mirroring
  // the pair puts the same rooflines and sightlines on both halves of the map.
  const sniperPosts = [[-14, 18], [12, 20], [-9, 12], [12, 11], [-17, 6], [18, 7], [8, 18]];
  const sniper = layout('sniper', '평행선', 46, 62, 14, [
    ...[-5.4, 5.4].flatMap(x => [
      barrier(x, -13.5, 1.8, 16), barrier(x, 13.5, 1.8, 16)
    ]),
    barrier(0, -2.8, 14.5, 1.6), barrier(0, 2.8, 14.5, 1.6),
    ...paired(...sniperPosts.map(([x, z]) => cover(x, z - 1.6, 3.8, 1.3, 1.2))),
    ...[-20, -7, 7, 20].flatMap(x => paired(barrier(x, 21.5, 4.4, 1))),
    ...paired(
      barrier(-18.1, -15, 4.4, 2.6),
      barrier(-20.3, 2, 3, 5.4), cover(2, -17.6, 3, 2)
    )
  ], [[-11, 0], [0, 0], [11, 0]]);
  sniper.sniperPosts = sniperPosts;

  // An interrupted cross splits the open floor into four large pockets. Each
  // opens both to its neighbor and to an outer return route.
  const grenade = layout('grenade', '분할 광장', 48, 44, 14, [
    ...paired(
      barrier(10.2, 0, 11, 1.6), barrier(0, 8.7, 1.6, 8),
      barrier(-15.7, -9.6, 3.8, 3.4), cover(9.3, -9.2, 5, 2.4),
      barrier(-21, 5.2, 4.6, 2.8)
    ),
    cover(0, 0, 2.8, 2.8)
  ], [[-18, 0], [-3, 3], [3, -3], [18, 0]]);

  // Two hooked islands form linked running loops. Their open ends face in
  // opposite directions, with a short transfer through the middle.
  const knife = layout('knife', '쌍고리', 32, 32, 9.4, [
    ...paired(
      barrier(-6.1, 0, 2.8, 7.6), barrier(-9.25, -2.75, 3.5, 2.1),
      barrier(-14.45, 3.6, 2.5, 2.6), barrier(-.8, -5.8, 3.2, 1.8)
    )
  ], [[-10, 1], [0, 0], [10, -1]]);
  // The outer loops sweep behind both entrances. The inner ones split the
  // rest of the team between the two islands before reaching the far side.
  knife.patrolLoops = [
    [[12, 8], [12, -5], [13, -12], [2, -13], [-10, -13], [-12, -5]],
    [[-12, 8], [-12, 0], [-13, -12], [-2, -13], [10, -13], [12, -5]],
    [[4, 7], [2, 0], [4, -7], [5, -12], [-4, -12], [-3, -3]],
    [[-4, 7], [-2, 0], [-4, -7], [-5, -12], [4, -12], [3, -3]],
    [[8, 6], [9, -2], [8, -6], [13, -12], [5, -13], [3, -4]],
    [[-8, 6], [-9, 2], [-8, -6], [-13, -12], [-5, -13], [-3, -4]]
  ];
  knife.outerLoopCount = 2;

  // The control-room wing stays on the same side in both halves of the set.
  // Reflecting across z gives both entrances the same walk to each landmark.
  const reflectEnds = props => props.flatMap(p => [p, {...p, z: -p.z}]);
  const studio = layout('studio', '온에어 스튜디오', 38, 42, 10.5, [
    ...reflectEnds([
      {...barrier(-7.7, 6.7, 1.1, 1.4), prop: 'baffle'},
      {...barrier(-7.7, 10.5, 1.1, 1.4), prop: 'baffle'},
      {...cover(-14.8, 8.9, 4.2, 1.5, 1.03), prop: 'flightcase'},
      {...barrier(.1, 8.8, 4.6, 1.5, 2.1), prop: 'monitor'},
      {...barrier(7.1, 7.9, 1.9, 1.25, 2.6), prop: 'baffle'},
      {...barrier(10.9, 7.9, 1.9, 1.25, 2.6), prop: 'baffle'},
      {...barrier(11.2, 5.8, 1.3, 2.95, 2.6), prop: 'baffle'},
      {...cover(3.9, 3.8, 2.8, 1.5, 1.07), prop: 'desk'}
    ]),
    {...barrier(-8.4, 0, 2.9, 3.1, 2.65), prop: 'speaker'},
    {...cover(-.8, 0, 4.1, 1.8, 1.12), prop: 'desk'},
    {...barrier(15.8, 0, 3.2, 3.5, 2.65), prop: 'speaker'}
  ], [[-13, 0], [2, 0], [10, 0]], [[-4.6,18.5],[3,19],[10.5,17]]);
  studio.id = studio.theme = 'studio';
  studio.ceiling = 8.5;
  for (const wall of studio.walls) if (wall.kind === 'shell') wall.h = studio.ceiling;
  studio.overhangs = [
    {kind: 'marquee', x: 0, z: 0, w: 6, d: 3, y: 4.45, h: 1.7},
    ...reflectEnds([
      {kind: 'shortcut', x: -7.7, z: 8.6, w: 1.1, d: 2.4, y: 2.75, h: .85},
      {kind: 'shortcut', x: 9, z: 7.9, w: 1.9, d: 1.25, y: 2.6, h: .2}
    ])
  ];
  studio.jumpPads = [{x:-5, z:0, r:1.15}, {x:5, z:0, r:1.15}];
  studio.zones = [
    {id:'a', name:'A 대기석', minZ:14.75, color:'#88d6ee'},
    {id:'b', name:'B 대기석', maxZ:-14.75, color:'#f0a68e'},
    {id:'gallery', name:'신호 회랑', maxX:-8, color:'#78ced8'},
    {id:'edit', name:'편집실', minX:8, color:'#efae84'},
    {id:'stage', name:'메인 무대', color:'#eec96f'}
  ];

  globalThis.ArenaFPSLayouts = Object.freeze({pistol, rifle, sniper, grenade, knife, studio});
})();
