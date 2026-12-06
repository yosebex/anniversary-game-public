export const VIEWER_CHARACTERS = Object.freeze({
  elder: '노신사',
  robot: '긴팔 정비 로봇',
  slime: '세로로 큰 슬라임',
  'pink-rider': '핑크 라이더',
  'long-cat': '늘어난 고양이',
  'mad-scientist': '매드 사이언티스트',
  'hidden-master': '무공을 숨긴 할머니',
  'plaza-pigeon': '광장 비둘기',
  'office-rookie': '덤벙대는 신입사원',
  schoolgirl: '교복 소녀',
  'gold-rapper': '금태양 래퍼',
  'supply-pilot': '보급 담당'
});

export function isViewerCharacter(id) {
  return typeof id === 'string' && Object.hasOwn(VIEWER_CHARACTERS, id);
}

// The host UUID is drawn once at room creation and is shared with all clients.
// Use it to deal the same portraits to bot seats even after a reload.
export function audienceBotPortraits(hostId) {
  const deck = Object.keys(VIEWER_CHARACTERS);
  let seed = Number.parseInt(hostId, 16) >>> 0;
  for (let end = deck.length - 1; end > 0; end--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const pick = Math.floor(seed / 4294967296 * (end + 1));
    [deck[end], deck[pick]] = [deck[pick], deck[end]];
  }
  return new Map(deck.map((character, index) => ['audience-bot-' + (index + 1), character]));
}
