// The valley: a heightfield with a river carved down its middle, snow on the
// high shoulders, a lake basin, and a flattened plateau for the runway.
// Heights and flat-shaded quad colours are baked once at load; the renderer
// only projects and fogs them.

import { WORLD } from './config.js';
import { makeRng, rngRange, makeNoise2d, fbm } from './random.js';

const N = WORLD.grid;
const HALF = WORLD.size / 2;
const CELL = WORLD.size / (N - 1);

// The river centreline wanders east-west as it runs north (toward -z).
export function riverX(z) {
  return Math.sin(z * 0.00085) * 520 + Math.sin(z * 0.0021 + 1.7) * 180;
}

function rawHeight(noise, ridge, x, z) {
  const distRiver = Math.abs(x - riverX(z));
  const valley = Math.min(1, Math.max(0, (distRiver - 150) / 1500));
  const edge = Math.min(1, Math.max(0, (Math.max(Math.abs(x), Math.abs(z)) - 1900) / 1300));
  const rolling = fbm(noise, x * 0.00045 + 9, z * 0.00045 + 3, 4);
  const crags = Math.pow(fbm(ridge, x * 0.0009 + 40, z * 0.0009 + 12, 4), 1.6);
  let h = 11 + rolling * 60 * valley + crags * 620 * Math.pow(valley, 1.7);
  h += edge * edge * 520;
  // Lake basin: a wide still reach of the river around z = -700.
  const lake = Math.exp(-Math.pow((z + 700) / 620, 2));
  h = h * (1 - lake * 0.55 * (1 - valley)) - lake * 3 * (1 - valley);
  // River channel itself dips below the waterline.
  const channel = Math.exp(-Math.pow(distRiver / 130, 2));
  h = h * (1 - channel * 0.9) - channel * 4;
  return h;
}

export class Terrain {
  constructor(seed = 20261219) {
    const noise = makeNoise2d(seed);
    const ridge = makeNoise2d(seed ^ 0x9e3779b9);
    this.heights = new Float32Array(N * N);
    for (let j = 0; j < N; j += 1) {
      for (let i = 0; i < N; i += 1) {
        const x = -HALF + i * CELL;
        const z = -HALF + j * CELL;
        this.heights[j * N + i] = rawHeight(noise, ridge, x, z);
      }
    }
    this.flattenRunwayPlateau();
    this.colours = new Uint8Array((N - 1) * (N - 1) * 3);
    this.bakeColours(noise);
    this.scatter = this.scatterProps(seed);
  }

  flattenRunwayPlateau() {
    const r = WORLD.runway;
    for (let j = 0; j < N; j += 1) {
      for (let i = 0; i < N; i += 1) {
        const x = -HALF + i * CELL;
        const z = -HALF + j * CELL;
        const dx = Math.abs(x - r.x);
        const dz = Math.abs(z - r.z);
        const inner = Math.max(dx / 190, dz / (r.length / 2 + 260));
        if (inner < 1.6) {
          const t = Math.min(1, Math.max(0, (1.6 - inner) / 0.9));
          const k = t * t * (3 - 2 * t);
          const idx = j * N + i;
          this.heights[idx] = this.heights[idx] * (1 - k) + r.elevation * k;
        }
        // Approach and departure corridors: cap the hills along the strip
        // centreline so final approach is a valley, not a mountainside.
        const along = z - r.z;
        if (Math.abs(along) > r.length / 2 && Math.abs(along) < 1500 && dx < 420) {
          const cap = r.elevation + (Math.abs(along) - r.length / 2) * 0.085;
          const lateral = Math.min(1, Math.max(0, (420 - dx) / 260));
          const k = lateral * lateral * (3 - 2 * lateral);
          const idx = j * N + i;
          if (this.heights[idx] > cap) {
            this.heights[idx] = this.heights[idx] * (1 - k) + cap * k;
          }
        }
      }
    }
  }

  heightAt(x, z) {
    const fx = Math.min(N - 1.001, Math.max(0, (x + HALF) / CELL));
    const fz = Math.min(N - 1.001, Math.max(0, (z + HALF) / CELL));
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    const u = fx - i;
    const v = fz - j;
    const h = this.heights;
    const a = h[j * N + i];
    const b = h[j * N + i + 1];
    const c = h[(j + 1) * N + i];
    const d = h[(j + 1) * N + i + 1];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }

  vertex(i, j) {
    return [-HALF + i * CELL, this.heights[j * N + i], -HALF + j * CELL];
  }

  bakeColours(noise) {
    // Sun sits low in the west-northwest; slopes facing it catch ember light.
    const sun = [-0.72, 0.34, -0.42];
    const sunLen = Math.hypot(sun[0], sun[1], sun[2]);
    for (let j = 0; j < N - 1; j += 1) {
      for (let i = 0; i < N - 1; i += 1) {
        const x = -HALF + (i + 0.5) * CELL;
        const z = -HALF + (j + 0.5) * CELL;
        const h00 = this.heights[j * N + i];
        const h10 = this.heights[j * N + i + 1];
        const h01 = this.heights[(j + 1) * N + i];
        const h11 = this.heights[(j + 1) * N + i + 1];
        const h = (h00 + h10 + h01 + h11) / 4;
        const dhx = (h10 + h11 - h00 - h01) / (2 * CELL);
        const dhz = (h01 + h11 - h00 - h10) / (2 * CELL);
        const slope = Math.min(1, Math.hypot(dhx, dhz) * 1.15);
        // Face normal of the heightfield, for the dusk light.
        let nx = -dhx;
        let ny = 1;
        let nz = -dhz;
        const nl = Math.hypot(nx, ny, nz);
        nx /= nl; ny /= nl; nz /= nl;
        const lit = Math.max(0, (nx * sun[0] + ny * sun[1] + nz * sun[2]) / sunLen);
        const shade = 0.52 + lit * 0.75;

        const forest = fbm(noise, x * 0.0016 + 70, z * 0.0016 + 21, 3);
        let r; let g; let b;
        if (h < WORLD.waterLevel + 1.5) {
          r = 196; g = 164; b = 116;                       // wet sand shore
        } else if (h < 90) {
          const dry = Math.min(1, h / 90);
          r = 62 + dry * 58; g = 136 - dry * 16; b = 60;   // valley grass
          if (forest > 0.54) { r = 34; g = 98; b = 56; }   // pine stands
        } else if (h < 260) {
          const t = (h - 90) / 170;
          r = 96 + t * 42; g = 120 - t * 24; b = 68 + t * 20;
          if (forest > 0.58 && slope < 0.5) { r = 40; g = 94; b = 60; }
        } else if (h < 430) {
          const t = (h - 260) / 170;
          r = 128 + t * 34; g = 104 + t * 30; b = 96 + t * 40;  // bare rock
        } else {
          const t = Math.min(1, (h - 430) / 180);
          r = 196 + t * 52; g = 200 + t * 46; b = 214 + t * 40; // snowfields
        }
        if (slope > 0.62 && h < 430) {                     // cliff faces
          const t = Math.min(1, (slope - 0.62) * 2.4);
          r = r * (1 - t) + 112 * t;
          g = g * (1 - t) + 92 * t;
          b = b * (1 - t) + 88 * t;
        }
        // Warm dusk grade: lift reds where the sun touches, cool the shade.
        const warm = lit * 26;
        const idx = (j * (N - 1) + i) * 3;
        this.colours[idx] = Math.min(255, r * shade + warm);
        this.colours[idx + 1] = Math.min(255, g * shade + warm * 0.45);
        this.colours[idx + 2] = Math.min(255, b * shade + (1 - lit) * 22);
      }
    }
  }

  // Trees, village houses and clouds, placed once with the same seed.
  scatterProps(seed) {
    const rng = makeRng(seed ^ 0x51ab);
    const trees = [];
    for (let tries = 0; tries < 9000 && trees.length < 850; tries += 1) {
      const x = rngRange(rng, -HALF + 200, HALF - 200);
      const z = rngRange(rng, -HALF + 200, HALF - 200);
      const h = this.heightAt(x, z);
      if (h < WORLD.waterLevel + 3 || h > 240) continue;
      const r = WORLD.runway;
      if (Math.abs(x - r.x) < 150 && Math.abs(z - r.z) < r.length / 2 + 200) continue;
      trees.push({ x, z, y: h, s: rngRange(rng, 0.75, 1.5), tone: rng() });
    }
    const houses = [];
    // A little lit village west of the runway threshold.
    for (let k = 0; k < 26; k += 1) {
      const x = WORLD.runway.x - rngRange(rng, 150, 430);
      const z = WORLD.runway.z + rngRange(rng, -420, 420);
      houses.push({
        x, z, y: this.heightAt(x, z),
        w: rngRange(rng, 16, 30), d: rngRange(rng, 14, 26),
        h: rngRange(rng, 9, 17), rot: rngRange(rng, -0.4, 0.4),
        roof: rng(),
      });
    }
    const clouds = [];
    for (let k = 0; k < 46; k += 1) {
      clouds.push({
        x: rngRange(rng, -HALF, HALF),
        y: rngRange(rng, 520, 860),
        z: rngRange(rng, -HALF, HALF),
        s: rngRange(rng, 260, 620),
        tone: rng(),
      });
    }
    const stars = [];
    for (let k = 0; k < 340; k += 1) {
      const az = rng() * Math.PI * 2;
      const el = Math.asin(rngRange(rng, 0.12, 1));
      stars.push({ az, el, tw: rng() });
    }
    return { trees, houses, clouds, stars };
  }
}

export const GRID_N = N;
export const GRID_CELL = CELL;
export const GRID_HALF = HALF;
