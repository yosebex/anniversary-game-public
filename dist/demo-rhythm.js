// Original synthetic cues. Each lane plays a different pitch in the generated mix.
(() => {
  const songs = [
    ['intro', '첫 박자', 500, 8, 0],
    ['sul-dambae', '유리 계단', 520, 16, 1],
    ['agg', '새벽 회로', 480, 16, 2],
    ['inbusaeng', '파란 파동', 560, 16, 3],
    ['haengs', '별빛 교차로', 440, 16, 4],
    ['outro', '마지막 신호', 460, 16, 5]
  ].map(([id, title, beat, bars, variation], index) => {
    const charts = {easy: [], normal: [], hard: [], ex: []};
    const pattern = [0, 2, 1, 3, 2, 0, 3, 1];
    const offset = 1500;
    for (let step = 0; step < bars * 4; step++) {
      const at = offset + step * beat;
      const lane = (pattern[step % pattern.length] + variation) % 4;
      const hold = step % 16 === 12 ? [at, lane, at + beat * 1.5] : [at, lane];
      if (step % 2 === 0) charts.easy.push([at, lane]);
      if (step % 16 !== 13) {
        charts.normal.push(hold);
        charts.hard.push(hold);
        charts.ex.push(hold);
      }
      if (step % 4 === 1 || step % 4 === 3) {
        const offbeat = [at + beat / 2, (lane + 1) % 4];
        charts.hard.push(offbeat);
        charts.ex.push(offbeat);
      }
      if (step % 4 === 2) charts.ex.push([at + beat / 2, (lane + 2) % 4]);
    }
    return {id, title, audio: 'audio/demo-' + id + '.wav', durationMs: offset + bars * 4 * beat + 500,
      charts, ...(index === 0 ? {practice: true} : {})};
  });
  const earlierSet = songs.filter(song => !song.practice && song.id !== 'outro');
  globalThis.ArenaRhythmSongs = earlierSet;
  globalThis.ArenaRhythmSong = songs.find(song => song.id === 'agg');
  globalThis.ArenaRhythmRecharts = earlierSet;
  for (let version = 3; version <= 8; version++) globalThis['ArenaRhythmRechartsV' + version] = version >= 7 ? songs : earlierSet;
})();
