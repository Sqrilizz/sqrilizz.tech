export const DITHER_PALETTE = [
  "#04120e",
  "#072019",
  "#0b352b",
  "#0b7a5e",
  "#169b73",
  "#2ecb91",
  "#8cf2b0",
  "#d9ffe8",
];

const BAYER = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

function hashString(value) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function cellNoise(x, y, seed) {
  let value = Math.imul(x + 1, 374761393) + Math.imul(y + 1, 668265263);
  value = (value ^ seed) >>> 0;
  value = Math.imul(value ^ (value >>> 13), 1274126177);
  return ((value ^ (value >>> 16)) >>> 0) / 4294967295;
}

export function ditherGrid(seedText, cols, rows) {
  const seed = hashString(seedText || "sqrilizz");
  const phase = (((seed % 6283) / 1000) % (Math.PI * 2)) + 0.4;
  const center = 0.34 + ((seed >>> 8) % 44) / 100;
  const tilt = 1.3 + ((seed >>> 16) % 70) / 100;
  const cells = new Uint8Array(cols * rows);

  for (let y = 0; y < rows; y += 1) {
    const v = rows > 1 ? y / (rows - 1) : 0;
    for (let x = 0; x < cols; x += 1) {
      const u = cols > 1 ? x / (cols - 1) : 0;
      const crestX = center + 0.12 * Math.sin(v * 3 + phase);
      const crest = Math.exp(-Math.pow((u - crestX) * 2.7, 2));
      const ridge = Math.sin((u * 2.2 + v * tilt + phase) * Math.PI);
      const ripple = Math.sin((u * 5.1 - v * 2.7 + phase * 1.6) * Math.PI);
      const bayer = (BAYER[y & 3][x & 3] + 0.5) / 16;
      const noise = cellNoise(x, y, seed);

      const glint = Math.max(
        0,
        Math.sin((u * 2.6 + v * 1.4 + phase) * Math.PI),
      );
      let value =
        -0.01 +
        0.48 * Math.pow(v, 1.9) +
        0.42 * crest * Math.pow(v, 0.85) +
        0.12 * ridge * (0.2 + 0.8 * v) +
        0.06 * ripple * v +
        0.09 * glint * (1 - 0.45 * v);
      value += (bayer - 0.5) * 0.36 + (noise - 0.5) * 0.1;
      value = Math.max(0, Math.min(0.999, value));

      cells[y * cols + x] = Math.floor(value * DITHER_PALETTE.length);
    }
  }

  return cells;
}
