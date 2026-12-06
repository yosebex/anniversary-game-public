// Version 1 of the official course. Saved races keep their original seed and course version.
export const courseLength = 176;
export const courseHalfWidth = 5.3;
export const stepMs = 50;
export const sampleMs = 150;
export const countdownMs = 3000;
const limitX = courseHalfWidth - .38;
export const gates = Array.from({length: 12}, (_, i) => ({
  distance: 15 + i * 13,
  pillars: i % 2 ? [-3.6, -.5, 2.8] : [-2.6, .65, 4]
}));
export function roadCenter(s) { return 2.6 * Math.sin(s * .052) + .8 * Math.sin(s * .11); }
export function roadLevel(s) { return -s * .078 + .52 * Math.sin(s * .075); }

function randomSource(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let word = Math.imul(state ^ state >>> 15, state | 1);
    word ^= word + Math.imul(word ^ word >>> 7, word | 61);
    return ((word ^ word >>> 14) >>> 0) / 4294967296;
  };
}

// Starting places and initial rolling directions are seeded. Every marble uses
// the same gravity, drag and bumper response. No player input affects a heat.
export function simulateHeat(ids, seed, keepFrames = false) {
  const random = randomSource(seed), slots = Array.from(ids);
  for (let i = slots.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [slots[i], slots[j]] = [slots[j], slots[i]];
  }
  return slots.map((id, slot) => {
    const startX = ((slot + .5) / slots.length * 2 - 1) * (limitX - .18);
    let x = startX, d = 0, speed = 2.8, dx = (random() - .5) * 4;
    let lift = 0, up = 0, gate = 0, finishMs = 0;
    const frames = keepFrames ? [[d, x, lift]] : null;
    for (let tick = 1; d < courseLength; tick++) {
      const prev = d;
      speed += (11.7 - speed) * .027;
      dx += (1.1 * Math.cos(d * .075) - .34 * Math.sin(d * .12) - .27 * dx) * .05;
      d += speed * .05;
      x += dx * .05;
      if (Math.abs(x) > limitX) {
        x = Math.sign(x) * limitX;
        dx *= -.83;
        speed *= .94;
      }
      const section = gates[gate];
      if (section && d >= section.distance) {
        for (const post of section.pillars) {
          const gap = x - post;
          if (Math.abs(gap) >= .78) continue;
          const side = Math.sign(gap) || 1;
          dx = side * (2.8 + (1 - Math.abs(gap) / .78) * 2.6);
          x = post + side * .79;
          speed *= .71 + .12 * Math.abs(gap);
          up = 2.8;
          break;
        }
        gate++;
      }
      up -= .05 * 12;
      lift = Math.max(0, lift + up * .05);
      if (!lift) up = 0;
      if (d >= courseLength) finishMs = Math.round((tick - 1 + (courseLength - prev) / (d - prev)) * stepMs);
      if (frames && (tick % (sampleMs / stepMs) === 0 || finishMs)) frames.push([Math.min(d, courseLength), x, lift]);
    }
    return {id, slot, finishMs, frames};
  });
}

export function positionAt(row, time) {
  if (time >= row.finishMs) {
    const last = row.frames.at(-1);
    return [courseLength + 2.5 * (1 - Math.exp(-(time - row.finishMs) / 500)), last[1], 0];
  }
  const t = Math.max(0, time);
  const index = Math.min(Math.floor(t / sampleMs), row.frames.length - 2);
  const duration = Math.min(sampleMs, row.finishMs - index * sampleMs);
  const mix = (t - index * sampleMs) / Math.max(1, duration);
  return row.frames[index].map((start, i) => start + (row.frames[index + 1][i] - start) * mix);
}
