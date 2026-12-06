// Fictional five-round example in survival order.
export const externalTetrisSeriesId = 'demo:tetris:external';

const rounds = [
  [['샘플 A', 2, 8, 4], ['요망', 1, 7, 9], ['샘플 B', 0, 3, 5], ['샘플 C', 0, 1, 7]],
  [['요망', 1, 11, 5], ['샘플 C', 2, 6, 4], ['샘플 A', 0, 5, 8], ['샘플 B', 0, 2, 7]],
  [['샘플 B', 2, 14, 3], ['샘플 A', 1, 10, 6], ['샘플 C', 0, 4, 7], ['요망', 0, 3, 11]],
  [['요망', 2, 12, 4], ['샘플 A', 1, 8, 5], ['샘플 B', 0, 4, 7], ['샘플 C', 0, 2, 10]],
  [['샘플 A', 2, 13, 5], ['샘플 B', 1, 9, 6], ['요망', 0, 4, 8], ['샘플 C', 0, 3, 9]]
];
export const externalTetrisRounds = rounds.map((round, index) =>
  round.map(([name, ko, sent, received], place) => ({
    name, ko, sent, received,
    survival: place === 0 ? null : '2:' + (54 + index - place * 12) + '.000'
  })));

const placementPoints = [12, 10, 8, 6, 4, 2];
export function externalTetrisRoundPoints(row, zeroBasedPlace) {
  return placementPoints[zeroBasedPlace] + Math.min(row.sent / 4, 5) + Math.min(row.ko, 3);
}
