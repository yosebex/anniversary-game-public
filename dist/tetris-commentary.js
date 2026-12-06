(() => {
  const lines = {
    hit: ['아프잖아!'],
    attack: ['자, 이 줄도 받아!', '거기 빈칸 보이네?', '선물 도착이야.'],
    danger: ['잠깐, 천장이 왜 이렇게 가까워?', '아직 한 칸 있어. 있거든?', '이거 치울 수 있어. 잠깐만.'],
    win: ['우리 팀은 아직 한 칸 더 놓을 수 있는데? 벌써 끝이야?', '빈칸을 남겨 뒀지. 우승 트로피 놓을 자리야.'],
    loss: ['잠깐, 긴 블록이 이제야 오면 어떡해! 한 판 더 해.', '이번 판은 너희가 잘 쌓았네. 딱 이번 판만이야.'],
    draw: ['동시에 천장이라니. 이건 한 판 더 하자는 거지?']
  };

  function create(dangerHeight, localPlayerId) {
    let nextLineAt = 5000, nextAttackAt = 0, dangerSpoken = false;
    const last = {attack: '', danger: ''};

    return function react(events, height, now) {
      // Require a real recovery before treating the same high stack as a new crisis.
      if (height <= dangerHeight - 3) dangerSpoken = false;
      if (now < nextLineAt) return;
      let kind;
      if (height >= dangerHeight && !dangerSpoken) {
        dangerSpoken = true;
        kind = 'danger';
      } else if (events.some(e => e.type === 'garbage' && e.target === 'ai' && e.lines > 0)) {
        kind = 'hit';
      } else if (height < dangerHeight && now >= nextAttackAt && events.some(e =>
        e.type === 'attack' && e.source === 'ai' && e.target === localPlayerId && e.lines > 0
      )) {
        kind = 'attack';
        nextAttackAt = now + 18000;
      } else return;

      nextLineAt = now + 6000;
      const options = lines[kind].length === 1 ? lines[kind] : lines[kind].filter(line => line !== last[kind]);
      const text = options[Math.floor(Math.random() * options.length)];
      last[kind] = text;
      return {kind, text};
    };
  }
  function forResult(winner, nariTeam) {
    const options = winner === 'draw' ? lines.draw : winner === nariTeam ? lines.win : lines.loss;
    return options[Math.floor(Math.random() * options.length)];
  }
  globalThis.TetrisCommentary = {lines, create, forResult};
})();
