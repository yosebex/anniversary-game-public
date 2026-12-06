(() => {
  const lines = {
    win: ['거기서 막혔어? 허-접-♡', '그 글자 하나에 멈췄어? 귀여워라.', '방금 조용해진 거, 다 들었어♡', '준비 버튼은 누를 수 있지?', '사전도 너희 차례엔 숨을 참나 봐.', '한 판 더 줄게. 이번엔 좀 오래 버텨 봐♡'],
    loss: ['이번 판은 인정. 딱 이번만이야.', '우리 팀 작전 회의 좀 할게.', '방금 그 글자, 누가 사전에 밑줄 좀 쳐 줘.', '다음엔 내가 먼저 웃을 거야.'],
    self: ['아, 이제 생각났는데! 한 박자만 일찍 떠오르지.', '내 머릿속 사전, 하필 지금 책장이 붙네.', '단어가 혀끝까지 왔는데 종이 울렸어.', '좋아, 그 글자는 오늘 집에 가서 외운다.'],
    watching: ['오, 거기서 끊겼네. 나도 사전 좀 볼까?', '나도 입으로만 따라 하다 방금 막혔어.', '방금 그 끝 글자, 다들 기억했지?', '마지막 판이네. 나도 숨 좀 고를게.'],
    finalWin: ['점수판 봤지? 크게 띄워 줘. 허-접-♡'],
    finalLoss: ['졌네. 오늘 점수판은 너희가 보관해. 다음엔 내 거니까.'],
    finalDraw: ['딱 동점이야? 이러면 다음에 한 판 더 해야지.'],
    finalBlue: ['요망 팀이 가져갔네. 마지막까지 잘 버텼어.'],
    finalRed: ['나리 팀 승리! 내 이름 달고 해낸 거야?']
  };

  function forResult(round, players, loser, scores, roundLimit = 5) {
    const nari = players.find(player => player.kind === 'boss');
    if (round === roundLimit) {
      if (scores.blue === scores.red) return lines.finalDraw[0];
      const winner = scores.blue > scores.red ? 'blue' : 'red';
      if (!nari) return (winner === 'blue' ? lines.finalBlue : lines.finalRed)[0];
      return (nari.team === winner ? lines.finalWin : lines.finalLoss)[0];
    }
    let choices = lines.watching;
    if (nari === loser) choices = lines.self;
    else if (nari) choices = nari.team === loser.team ? lines.loss : lines.win;
    return choices[(round - 1) % choices.length];
  }
  globalThis.WordCommentary = {lines, forResult, recordingFor:()=>undefined};
})();
