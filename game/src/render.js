// Rendering: a small painter's-algorithm 3D engine on canvas 2D. The valley
// is flat-shaded low-poly under a dusk sky with aurora ribbons; the
// aeroplane is a faceted model with lit nav lights and a spinning prop.
// Everything is drawn from the world state, nothing is loaded.

import { WORLD, PALETTE, RING_RADIUS } from './config.js';
import { GRID_N, GRID_CELL, GRID_HALF, riverX } from './terrain.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;

function fogMix(r, g, b, dist) {
  const t = clamp(1 - Math.exp(-dist / 1750), 0, 0.92);
  const f = PALETTE.fog;
  return `rgb(${Math.round(lerp(r, f[0], t))},${Math.round(lerp(g, f[1], t))},${Math.round(lerp(b, f[2], t))})`;
}

// Rotation helpers. Heading 0 is north (-z), clockwise seen from above.
export function forwardOf(heading, pitch) {
  const cp = Math.cos(pitch);
  return [Math.sin(heading) * cp, Math.sin(pitch), -Math.cos(heading) * cp];
}
function rightOf(heading, bank) {
  // Right wing direction, rolled by bank around the forward axis (level pitch).
  return [Math.cos(heading) * Math.cos(bank), -Math.sin(bank), Math.sin(heading) * Math.cos(bank)];
}
function upOf(heading, pitch, bank) {
  const f = forwardOf(heading, pitch);
  const r = rightOf(heading, bank);
  return [
    r[1] * f[2] - r[2] * f[1],
    r[2] * f[0] - r[0] * f[2],
    r[0] * f[1] - r[1] * f[0],
  ];
}

class Camera {
  constructor() {
    this.pos = [0, 300, 3200];
    this.heading = 0;
    this.pitch = -0.08;
    this.bank = 0;
    this.fov = 1.08; // radians, vertical
    this.snap = true;
  }

  follow(plane, mode, dt) {
    let wantPos;
    let wantHeading = plane.heading;
    let wantPitch;
    let wantBank;
    if (mode === 'cockpit') {
      const up = upOf(plane.heading, plane.pitch, plane.bank);
      wantPos = [plane.x + up[0] * 1.6, plane.y + up[1] * 1.6, plane.z + up[2] * 1.6];
      wantPitch = plane.pitch * 0.92;
      wantBank = plane.bank * 0.92;
    } else {
      const back = 36;
      const f = forwardOf(plane.heading, plane.pitch * 0.45);
      wantPos = [
        plane.x - f[0] * back,
        plane.y - f[1] * back + 10.5,
        plane.z - f[2] * back,
      ];
      wantPitch = plane.pitch * 0.55 - 0.055;
      wantBank = plane.bank * 0.5;
    }
    if (this.snap || dt === 0) {
      this.pos = wantPos;
      this.heading = wantHeading;
      this.pitch = wantPitch;
      this.bank = wantBank;
      this.snap = false;
      return;
    }
    const k = 1 - Math.exp(-dt * (mode === 'cockpit' ? 30 : 5.5));
    let dh = wantHeading - this.heading;
    dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    this.heading += dh * k;
    this.pitch = lerp(this.pitch, wantPitch, k);
    this.bank = lerp(this.bank, wantBank, k);
    this.pos = [
      lerp(this.pos[0], wantPos[0], k),
      lerp(this.pos[1], wantPos[1], k),
      lerp(this.pos[2], wantPos[2], k),
    ];
  }

  orbit(time) {
    const r = WORLD.runway;
    const a = time * 0.045;
    this.pos = [r.x + Math.sin(a) * 620, r.elevation + 210, r.z + Math.cos(a) * 620];
    const dx = (r.x - 260) - this.pos[0];
    const dz = (r.z - 500) - this.pos[2];
    this.heading = Math.atan2(dx, -dz);
    this.pitch = -0.16;
    this.bank = 0;
    this.snap = true;
  }

  basis() {
    return {
      fwd: forwardOf(this.heading, this.pitch),
      right: rightOf(this.heading, this.bank),
      up: upOf(this.heading, this.pitch, this.bank),
    };
  }
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.camera = new Camera();
    this.width = 0;
    this.height = 0;
    this.focal = 600;
    this.particles = [];
    this.cloudSprites = [this.makeCloudSprite('#ffe4cc', '#c99bb8'), this.makeCloudSprite('#f2c9dc', '#9a7ab0')];
    this.resize();
  }

  resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.canvas.width = Math.round(this.width * dpr);
    this.canvas.height = Math.round(this.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.focal = (this.height / 2) / Math.tan(this.camera.fov / 2);
  }

  makeCloudSprite(lit, shade) {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    const g = c.getContext('2d');
    const puffs = [
      [62, 84, 46], [112, 72, 54], [164, 82, 48], [92, 94, 40], [142, 96, 42], [202, 94, 32], [34, 96, 30],
    ];
    for (const [x, y, r] of puffs) {
      const grad = g.createRadialGradient(x, y - r * 0.4, r * 0.08, x, y, r);
      grad.addColorStop(0, lit);
      grad.addColorStop(0.5, shade);
      grad.addColorStop(1, 'rgba(120,84,140,0)');
      g.fillStyle = grad;
      g.beginPath();
      g.ellipse(x, y, r * 1.25, r * 0.58, 0, 0, Math.PI * 2);
      g.fill();
    }
    return c;
  }

  // World point to camera space [right, up, forward].
  toCam(p, basis) {
    const dx = p[0] - this.camera.pos[0];
    const dy = p[1] - this.camera.pos[1];
    const dz = p[2] - this.camera.pos[2];
    return [
      dx * basis.right[0] + dy * basis.right[1] + dz * basis.right[2],
      dx * basis.up[0] + dy * basis.up[1] + dz * basis.up[2],
      dx * basis.fwd[0] + dy * basis.fwd[1] + dz * basis.fwd[2],
    ];
  }

  project(cam) {
    return [
      this.width / 2 + (cam[0] / cam[2]) * this.focal,
      this.height / 2 - (cam[1] / cam[2]) * this.focal,
    ];
  }

  // Clip a camera-space polygon against the near plane, return screen pts.
  clipProject(poly) {
    const near = 1.6;
    let pts = poly;
    const out = [];
    for (let i = 0; i < pts.length; i += 1) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const aIn = a[2] >= near;
      const bIn = b[2] >= near;
      if (aIn) out.push(a);
      if (aIn !== bIn) {
        const t = (near - a[2]) / (b[2] - a[2]);
        out.push([
          a[0] + (b[0] - a[0]) * t,
          a[1] + (b[1] - a[1]) * t,
          near,
        ]);
      }
    }
    if (out.length < 3) return null;
    return out.map((p) => this.project(p));
  }

  fillPoly(screenPts, style) {
    if (!screenPts) return;
    const ctx = this.ctx;
    ctx.fillStyle = style;
    ctx.beginPath();
    ctx.moveTo(screenPts[0][0], screenPts[0][1]);
    for (let i = 1; i < screenPts.length; i += 1) ctx.lineTo(screenPts[i][0], screenPts[i][1]);
    ctx.closePath();
    ctx.fill();
  }

  draw(world, mode, dt) {
    const ctx = this.ctx;
    const basis = this.camera.basis();
    this.drawSky(world, basis);
    const items = [];
    this.collectTerrain(world, basis, items);
    this.collectRunway(world, basis, items);
    this.collectProps(world, basis, items);
    this.collectRings(world, basis, items);
    if (mode !== 'cockpit') this.collectAircraft(world, basis, items);
    this.collectParticles(world, basis, items, dt);
    items.sort((a, b) => b.d - a.d);
    for (const item of items) item.draw();
    if (mode === 'cockpit') this.drawCockpitFrame(world);
    this.drawVignette();
  }

  drawSky(world, basis) {
    const ctx = this.ctx;
    const W = this.width;
    const H = this.height;
    // Horizon line moves with pitch and rolls with bank.
    const horizonY = H / 2 + Math.tan(this.camera.pitch) * this.focal;
    const grad = ctx.createLinearGradient(0, 0, 0, Math.max(H, horizonY + H * 0.3));
    grad.addColorStop(0, PALETTE.zenith);
    grad.addColorStop(0.42, PALETTE.midSky);
    grad.addColorStop(0.72, '#c65d7b');
    grad.addColorStop(0.92, PALETTE.horizon);
    grad.addColorStop(1, '#ffd9a0');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    ctx.translate(W / 2, horizonY);
    ctx.rotate(-this.camera.bank * 0.9);
    ctx.translate(-W / 2, -horizonY);

    // Stars fade in toward the zenith.
    const stars = world.terrain.scatter.stars;
    for (const s of stars) {
      const dir = [
        Math.sin(s.az) * Math.cos(s.el),
        Math.sin(s.el),
        -Math.cos(s.az) * Math.cos(s.el),
      ];
      const cam = [
        dir[0] * basis.right[0] + dir[1] * basis.right[1] + dir[2] * basis.right[2],
        dir[0] * basis.up[0] + dir[1] * basis.up[1] + dir[2] * basis.up[2],
        dir[0] * basis.fwd[0] + dir[1] * basis.fwd[1] + dir[2] * basis.fwd[2],
      ];
      if (cam[2] < 0.25) continue;
      const [sx, sy] = this.project([cam[0] * 100, cam[1] * 100, cam[2] * 100]);
      if (sx < -4 || sx > W + 4 || sy < -4 || sy > horizonY) continue;
      const tw = 0.55 + 0.45 * Math.sin(world.time * 2.4 + s.tw * 40);
      const alpha = clamp((s.el - 0.18) * 1.5, 0, 0.9) * tw;
      ctx.fillStyle = `rgba(230,238,255,${alpha.toFixed(3)})`;
      const r = s.tw > 0.92 ? 1.7 : 1.05;
      ctx.fillRect(sx - r / 2, sy - r / 2, r, r);
    }

    // Sun low in the west-northwest with a wide ember glow.
    const sunDir = [-0.78, 0.075, -0.45];
    const sunCam = [
      sunDir[0] * basis.right[0] + sunDir[1] * basis.right[1] + sunDir[2] * basis.right[2],
      sunDir[0] * basis.up[0] + sunDir[1] * basis.up[1] + sunDir[2] * basis.up[2],
      sunDir[0] * basis.fwd[0] + sunDir[1] * basis.fwd[1] + sunDir[2] * basis.fwd[2],
    ];
    if (sunCam[2] > 0.05) {
      const [sx, sy] = this.project([sunCam[0] * 100, sunCam[1] * 100, sunCam[2] * 100]);
      const glow = ctx.createRadialGradient(sx, sy, 4, sx, sy, H * 0.55);
      glow.addColorStop(0, 'rgba(255,214,150,0.95)');
      glow.addColorStop(0.12, 'rgba(255,166,88,0.55)');
      glow.addColorStop(0.45, 'rgba(230,110,90,0.18)');
      glow.addColorStop(1, 'rgba(230,110,90,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(sx - H * 0.55, sy - H * 0.55, H * 1.1, H * 1.1);
      ctx.fillStyle = '#ffbe6e';
      ctx.beginPath();
      ctx.arc(sx, sy, H * 0.036, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffe9c4';
      ctx.beginPath();
      ctx.arc(sx, sy, H * 0.026, 0, Math.PI * 2);
      ctx.fill();
    }

    this.drawAurora(world, horizonY);
    this.drawFarRidges(horizonY);
    ctx.restore();
  }

  // Two silhouette ranges beyond the heightfield so the horizon never shows
  // bare sky below the terrain edge. Ridge height is a fixed function of
  // azimuth, so the ranges stay put as the pilot turns.
  drawFarRidges(horizonY) {
    const ctx = this.ctx;
    const W = this.width;
    const H = this.height;
    const layers = [
      { base: 0.055, amp: 0.075, colour: 'rgba(122,84,128,0.75)', seed: 3.1 },
      { base: 0.02, amp: 0.05, colour: 'rgba(84,62,102,0.9)', seed: 7.7 },
    ];
    for (const layer of layers) {
      ctx.fillStyle = layer.colour;
      ctx.beginPath();
      ctx.moveTo(-60, horizonY + H * 0.12);
      const steps = 72;
      for (let i = 0; i <= steps; i += 1) {
        const u = i / steps;
        const az = this.camera.heading + (u - 0.5) * 2.3;
        const ridge = layer.base
          + layer.amp * (0.55 + 0.45 * Math.sin(az * 5 + layer.seed))
          * (0.6 + 0.4 * Math.sin(az * 13 + layer.seed * 2.3));
        const x = -60 + u * (W + 120);
        const y = horizonY - ridge * H;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(W + 60, horizonY + H * 0.12);
      ctx.closePath();
      ctx.fill();
    }
  }

  drawAurora(world, horizonY) {
    const ctx = this.ctx;
    const W = this.width;
    const H = this.height;
    // Ribbons hang over the northern sky; parallax against heading sells it.
    let north = -this.camera.heading;
    north = Math.atan2(Math.sin(north), Math.cos(north));
    if (Math.abs(north) > 1.9) return;
    const cx = W / 2 + (north / 1.9) * W * 0.85;
    const top = horizonY - H * 0.6;
    const ribbons = [
      { amp: 26, len: 0.66, hue: '110,255,190', alpha: 0.3, speed: 0.24, yOff: 0 },
      { amp: 38, len: 0.54, hue: '90,220,255', alpha: 0.22, speed: 0.17, yOff: H * 0.07 },
      { amp: 18, len: 0.76, hue: '170,255,170', alpha: 0.18, speed: 0.31, yOff: -H * 0.05 },
    ];
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const rib of ribbons) {
      const grad = ctx.createLinearGradient(0, top + rib.yOff, 0, top + rib.yOff + H * 0.34);
      grad.addColorStop(0, `rgba(${rib.hue},0)`);
      grad.addColorStop(0.35, `rgba(${rib.hue},${rib.alpha})`);
      grad.addColorStop(1, `rgba(${rib.hue},0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      const span = W * rib.len;
      const steps = 42;
      for (let i = 0; i <= steps; i += 1) {
        const u = i / steps;
        const x = cx - span / 2 + u * span;
        const y = top + rib.yOff + Math.sin(u * 5.2 + world.time * rib.speed) * rib.amp
          + Math.sin(u * 11 + world.time * rib.speed * 1.7) * rib.amp * 0.35
          + Math.pow(Math.abs(u - 0.5) * 2, 2) * H * 0.06;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      for (let i = steps; i >= 0; i -= 1) {
        const u = i / steps;
        const x = cx - span / 2 + u * span;
        const y = top + rib.yOff + H * 0.3
          + Math.sin(u * 5.2 + world.time * rib.speed + 0.5) * rib.amp * 1.25
          + Math.pow(Math.abs(u - 0.5) * 2, 2) * H * 0.06;
        ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  collectTerrain(world, basis, items) {
    const terrain = world.terrain;
    const cam = this.camera.pos;
    const heights = terrain.heights;
    const colours = terrain.colours;
    const nearR = 1350;
    const farR = 2700;
    const ci = Math.round((cam[0] + GRID_HALF) / GRID_CELL);
    const cj = Math.round((cam[2] + GRID_HALF) / GRID_CELL);
    const farCells = Math.ceil(farR / GRID_CELL);
    const i0 = Math.max(0, ci - farCells);
    const i1 = Math.min(GRID_N - 2, ci + farCells);
    const j0 = Math.max(0, cj - farCells);
    const j1 = Math.min(GRID_N - 2, cj + farCells);
    for (let j = j0; j <= j1; j += 1) {
      for (let i = i0; i <= i1; i += 1) {
        const cx = -GRID_HALF + (i + 0.5) * GRID_CELL;
        const cz = -GRID_HALF + (j + 0.5) * GRID_CELL;
        const dx = cx - cam[0];
        const dz = cz - cam[2];
        const dist = Math.hypot(dx, dz);
        if (dist > farR) continue;
        const stride = dist > nearR ? 2 : 1;
        if (stride === 2 && ((i & 1) === 1 || (j & 1) === 1)) continue;
        const i2 = Math.min(GRID_N - 1, i + stride);
        const j2 = Math.min(GRID_N - 1, j + stride);
        const x0 = -GRID_HALF + i * GRID_CELL;
        const x1 = -GRID_HALF + i2 * GRID_CELL;
        const z0 = -GRID_HALF + j * GRID_CELL;
        const z1 = -GRID_HALF + j2 * GRID_CELL;
        const h00 = heights[j * GRID_N + i];
        const h10 = heights[j * GRID_N + i2];
        const h01 = heights[j2 * GRID_N + i];
        const h11 = heights[j2 * GRID_N + i2];
        const quad = [
          this.toCam([x0, h00, z0], basis),
          this.toCam([x1, h10, z0], basis),
          this.toCam([x1, h11, z1], basis),
          this.toCam([x0, h01, z1], basis),
        ];
        if (quad.every((p) => p[2] < 1.6)) continue;
        const depth = Math.max(quad[0][2], quad[1][2], quad[2][2], quad[3][2]);
        const cIdx = (j * (GRID_N - 1) + i) * 3;
        const style = fogMix(colours[cIdx], colours[cIdx + 1], colours[cIdx + 2], dist);
        const screen = this.clipProject(quad);
        if (screen) items.push({ d: depth, draw: () => this.fillPoly(screen, style) });
        // Water sheet where the bed dips below the river surface.
        if (Math.min(h00, h10, h01, h11) < WORLD.waterLevel) {
          const wq = [
            this.toCam([x0, WORLD.waterLevel, z0], basis),
            this.toCam([x1, WORLD.waterLevel, z0], basis),
            this.toCam([x1, WORLD.waterLevel, z1], basis),
            this.toCam([x0, WORLD.waterLevel, z1], basis),
          ];
          const wScreen = this.clipProject(wq);
          if (wScreen) {
            const shimmer = 0.5 + 0.5 * Math.sin(world.time * 1.7 + (i * 7 + j * 13) * 0.6);
            const wStyle = fogMix(
              34 + shimmer * 26, 104 + shimmer * 34, 120 + shimmer * 30, dist,
            );
            items.push({ d: depth - 2, draw: () => this.fillPoly(wScreen, wStyle) });
          }
        }
      }
    }
  }

  // A flat ground quad given centre, size and yaw, lifted by `lift`.
  groundQuad(basis, cx, cy, cz, w, l, yaw, lift) {
    const s = Math.sin(yaw);
    const c = Math.cos(yaw);
    const corners = [[-w / 2, -l / 2], [w / 2, -l / 2], [w / 2, l / 2], [-w / 2, l / 2]];
    return corners.map(([lx, lz]) => this.toCam([
      cx + lx * c + lz * s,
      cy + lift,
      cz - lx * s + lz * c,
    ], basis));
  }

  collectRunway(world, basis, items) {
    const r = WORLD.runway;
    const cam = this.camera.pos;
    const distC = Math.hypot(r.x - cam[0], r.z - cam[2]);
    if (distC > 3200) return;
    const push = (quad, style, depthBias = 0) => {
      const screen = this.clipProject(quad);
      if (!screen) return;
      const depth = Math.max(...quad.map((p) => p[2])) + depthBias;
      items.push({ d: depth, draw: () => this.fillPoly(screen, style) });
    };
    const y = r.elevation;
    // Apron and strip.
    push(this.groundQuad(basis, r.x, y, r.z, r.width + 90, r.length + 190, 0, 0.25),
      fogMix(88, 92, 84, distC));
    push(this.groundQuad(basis, r.x, y, r.z, r.width, r.length, 0, 0.5),
      fogMix(46, 48, 58, distC));
    // Edge lines and centreline dashes.
    for (const side of [-1, 1]) {
      push(this.groundQuad(basis, r.x + side * (r.width / 2 - 1.6), y, r.z, 1.4, r.length - 8, 0, 0.65),
        fogMix(232, 230, 220, distC), -1);
    }
    for (let k = 0; k < 11; k += 1) {
      const z = r.z - r.length / 2 + 70 + k * 58;
      push(this.groundQuad(basis, r.x, y, z, 1.8, 30, 0, 0.65),
        fogMix(240, 238, 228, distC), -1);
    }
    // Threshold piano keys at both ends.
    for (const end of [-1, 1]) {
      for (let k = 0; k < 6; k += 1) {
        const x = r.x - r.width / 2 + 6 + k * ((r.width - 12) / 5);
        push(this.groundQuad(basis, x, y, r.z + end * (r.length / 2 - 26), 3.4, 42, 0, 0.65),
          fogMix(240, 238, 228, distC), -1);
      }
    }
    // Edge lights, threshold greens, far-end reds, approach string.
    const light = (x, ly, z, colour, size) => {
      const camP = this.toCam([x, ly, z], basis);
      if (camP[2] < 2) return;
      const [sx, sy] = this.project(camP);
      const rad = clamp((size / camP[2]) * this.focal, 1.1, 7);
      items.push({
        d: camP[2] - 3,
        draw: () => {
          const ctx = this.ctx;
          const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, rad * 3.2);
          g.addColorStop(0, colour);
          g.addColorStop(0.35, colour.replace('1)', '0.45)'));
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(sx, sy, rad * 3.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#fff6e0';
          ctx.beginPath();
          ctx.arc(sx, sy, rad * 0.55, 0, Math.PI * 2);
          ctx.fill();
        },
      });
    };
    for (let k = 0; k <= 12; k += 1) {
      const z = r.z - r.length / 2 + (k * r.length) / 12;
      light(r.x - r.width / 2 - 3, y + 1, z, 'rgba(255,196,110,1)', 1.5);
      light(r.x + r.width / 2 + 3, y + 1, z, 'rgba(255,196,110,1)', 1.5);
    }
    for (let k = 0; k < 5; k += 1) {
      const x = r.x - r.width / 2 + (k * r.width) / 4;
      light(x, y + 1, r.z + r.length / 2 + 4, 'rgba(110,255,160,1)', 1.7);
      light(x, y + 1, r.z - r.length / 2 - 4, 'rgba(255,90,90,1)', 1.7);
    }
    for (let k = 1; k <= 6; k += 1) {
      light(r.x, y + 1.2, r.z + r.length / 2 + 40 + k * 55, 'rgba(255,240,200,1)', 1.6);
    }
    // PAPI boxes beside the near threshold: two white, two red on glidepath.
    const glide = world.plane.y - y;
    const papi = glide > 130 ? [1, 1, 1, 0] : glide > 70 ? [1, 1, 0, 0] : [1, 0, 0, 0];
    papi.forEach((white, k) => {
      light(r.x - r.width / 2 - 14 - k * 7, y + 1.4, r.z + r.length / 2 - 150,
        white ? 'rgba(255,250,235,1)' : 'rgba(255,70,70,1)', 1.9);
    });
  }

  collectProps(world, basis, items) {
    const cam = this.camera.pos;
    const { trees, houses, clouds } = world.terrain.scatter;
    for (const tree of trees) {
      const dx = tree.x - cam[0];
      const dz = tree.z - cam[2];
      const dist = Math.hypot(dx, dz);
      if (dist > 1650) continue;
      const h = 23 * tree.s;
      const w = 8.5 * tree.s;
      const base = this.toCam([tree.x, tree.y, tree.z], basis);
      if (base[2] < 3) continue;
      const top = this.toCam([tree.x, tree.y + h, tree.z], basis);
      const mid = this.toCam([tree.x, tree.y + h * 0.45, tree.z], basis);
      const [bx, by] = this.project(base);
      const [tx, ty] = this.project(top);
      const [mx, my] = this.project(mid);
      const halfW = (w / base[2]) * this.focal;
      const tone = tree.tone;
      const dark = fogMix(26 + tone * 16, 66 + tone * 26, 44 + tone * 14, dist);
      const lightC = fogMix(44 + tone * 20, 96 + tone * 30, 58 + tone * 16, dist);
      items.push({
        d: base[2],
        draw: () => {
          const ctx = this.ctx;
          ctx.fillStyle = dark;
          ctx.beginPath();
          ctx.moveTo(bx - halfW, by);
          ctx.lineTo(mx, my);
          ctx.lineTo(bx + halfW, by);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = lightC;
          ctx.beginPath();
          ctx.moveTo(bx - halfW * 0.68, my + (by - my) * 0.25);
          ctx.lineTo(tx, ty);
          ctx.lineTo(bx + halfW * 0.68, my + (by - my) * 0.25);
          ctx.closePath();
          ctx.fill();
        },
      });
    }
    for (const house of houses) {
      const dist = Math.hypot(house.x - cam[0], house.z - cam[2]);
      if (dist > 2100) continue;
      this.collectHouse(world, basis, items, house, dist);
    }
    this.collectTower(world, basis, items);
    for (const cloud of clouds) {
      const drift = (world.time * 7) % (WORLD.size + 800);
      let cx = cloud.x + drift;
      if (cx > WORLD.size / 2 + 400) cx -= WORLD.size + 800;
      const camP = this.toCam([cx, cloud.y, cloud.z], basis);
      if (camP[2] < 60) continue;
      const [sx, sy] = this.project(camP);
      const w = (cloud.s / camP[2]) * this.focal;
      if (sx < -w || sx > this.width + w || sy < -w * 0.6 || sy > this.height) continue;
      const sprite = this.cloudSprites[cloud.tone > 0.5 ? 0 : 1];
      const alpha = clamp(1.05 - camP[2] / 4200, 0.2, 0.72);
      items.push({
        d: camP[2] + 400,
        draw: () => {
          const ctx = this.ctx;
          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.drawImage(sprite, sx - w / 2, sy - w / 4, w, w / 2);
          ctx.restore();
        },
      });
    }
  }

  collectHouse(world, basis, items, house, dist) {
    const { x, y, z, w, d, h, rot } = house;
    const s = Math.sin(rot);
    const c = Math.cos(rot);
    const corner = (lx, ly, lz) => [x + lx * c + lz * s, y + ly, z - lx * s + lz * c];
    const wall = fogMix(214, 186, 158, dist);
    const wallShade = fogMix(168, 140, 122, dist);
    const roofC = house.roof > 0.5 ? fogMix(146, 74, 62, dist) : fogMix(92, 84, 104, dist);
    const faces = [
      { pts: [corner(-w / 2, 0, d / 2), corner(w / 2, 0, d / 2), corner(w / 2, h, d / 2), corner(-w / 2, h, d / 2)], style: wall },
      { pts: [corner(w / 2, 0, -d / 2), corner(-w / 2, 0, -d / 2), corner(-w / 2, h, -d / 2), corner(w / 2, h, -d / 2)], style: wallShade },
      { pts: [corner(w / 2, 0, d / 2), corner(w / 2, 0, -d / 2), corner(w / 2, h, -d / 2), corner(w / 2, h, d / 2)], style: wallShade },
      { pts: [corner(-w / 2, 0, -d / 2), corner(-w / 2, 0, d / 2), corner(-w / 2, h, d / 2), corner(-w / 2, h, -d / 2)], style: wall },
      { pts: [corner(-w / 2 - 1.5, h, d / 2 + 1.5), corner(w / 2 + 1.5, h, d / 2 + 1.5), corner(w / 2 + 1.5, h + h * 0.55, 0), corner(-w / 2 - 1.5, h + h * 0.55, 0)], style: roofC },
      { pts: [corner(w / 2 + 1.5, h, -d / 2 - 1.5), corner(-w / 2 - 1.5, h, -d / 2 - 1.5), corner(-w / 2 - 1.5, h + h * 0.55, 0), corner(w / 2 + 1.5, h + h * 0.55, 0)], style: roofC },
    ];
    for (const face of faces) {
      const quad = face.pts.map((p) => this.toCam(p, basis));
      if (quad.every((p) => p[2] < 1.6)) continue;
      const screen = this.clipProject(quad);
      if (!screen) continue;
      const depth = Math.max(...quad.map((p) => p[2]));
      items.push({ d: depth, draw: () => this.fillPoly(screen, face.style) });
    }
    // Lit windows: warm dots on the south wall.
    for (let k = 0; k < 3; k += 1) {
      const wp = corner(-w / 4 + k * w / 4, h * 0.55, d / 2 + 0.3);
      const camP = this.toCam(wp, basis);
      if (camP[2] < 3 || camP[2] > 1500) continue;
      const [sx, sy] = this.project(camP);
      const rad = clamp((1.6 / camP[2]) * this.focal, 0.8, 4);
      items.push({
        d: camP[2] - 1,
        draw: () => {
          const ctx = this.ctx;
          ctx.fillStyle = 'rgba(255,205,120,0.95)';
          ctx.fillRect(sx - rad, sy - rad, rad * 2, rad * 2);
        },
      });
    }
  }

  collectTower(world, basis, items) {
    const r = WORLD.runway;
    const x = r.x + 120;
    const z = r.z + 60;
    const y = world.terrain.heightAt(x, z);
    const dist = Math.hypot(x - this.camera.pos[0], z - this.camera.pos[2]);
    if (dist > 2600) return;
    const shaft = [
      this.toCam([x - 7, y, z - 7], basis), this.toCam([x + 7, y, z - 7], basis),
      this.toCam([x + 5, y + 44, z - 5], basis), this.toCam([x - 5, y + 44, z - 5], basis),
    ];
    const cab = [
      this.toCam([x - 11, y + 44, z - 11], basis), this.toCam([x + 11, y + 44, z - 11], basis),
      this.toCam([x + 11, y + 56, z - 11], basis), this.toCam([x - 11, y + 56, z - 11], basis),
    ];
    const shaftScreen = this.clipProject(shaft);
    const cabScreen = this.clipProject(cab);
    const depth = Math.max(...shaft.map((p) => p[2]));
    if (shaftScreen) {
      items.push({ d: depth, draw: () => this.fillPoly(shaftScreen, fogMix(226, 214, 196, dist)) });
    }
    if (cabScreen) {
      items.push({ d: depth - 1, draw: () => this.fillPoly(cabScreen, fogMix(70, 130, 150, dist)) });
    }
    const beacon = this.toCam([x, y + 60, z], basis);
    if (beacon[2] > 3 && Math.sin(world.time * 2.6) > 0.2) {
      const [sx, sy] = this.project(beacon);
      items.push({
        d: beacon[2] - 2,
        draw: () => {
          const ctx = this.ctx;
          const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, 16);
          g.addColorStop(0, 'rgba(140,255,190,0.95)');
          g.addColorStop(1, 'rgba(140,255,190,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(sx, sy, 16, 0, Math.PI * 2);
          ctx.fill();
        },
      });
    }
  }

  collectRings(world, basis, items) {
    const next = world.nextRing;
    for (const ring of world.rings) {
      if (ring.passed) continue;
      const isNext = ring === next;
      const from = ring.index === 0
        ? { x: WORLD.runway.x, z: WORLD.runway.z + 900 }
        : world.rings[ring.index - 1];
      let nx = ring.x - from.x;
      let nz = ring.z - from.z;
      const nl = Math.hypot(nx, nz) || 1;
      nx /= nl; nz /= nl;
      // Ring plane axes: u horizontal across the approach, v up the hoop.
      const u = [-nz, 0, nx];
      const v = [0, 1, 0];
      const centreCam = this.toCam([ring.x, ring.y, ring.z], basis);
      if (centreCam[2] < -RING_RADIUS * 2) continue;
      const dist = Math.hypot(ring.x - this.camera.pos[0], ring.z - this.camera.pos[2]);
      const pulse = isNext ? 0.75 + 0.25 * Math.sin(world.time * 4.2) : 1;
      const segs = 30;
      const pts = [];
      for (let k = 0; k <= segs; k += 1) {
        const a = (k / segs) * Math.PI * 2;
        const px = ring.x + (u[0] * Math.cos(a) + v[0] * Math.sin(a)) * RING_RADIUS;
        const py = ring.y + (u[1] * Math.cos(a) + v[1] * Math.sin(a)) * RING_RADIUS;
        const pz = ring.z + (u[2] * Math.cos(a) + v[2] * Math.sin(a)) * RING_RADIUS;
        const camP = this.toCam([px, py, pz], basis);
        pts.push(camP[2] > 1.6 ? this.project(camP) : null);
      }
      const flash = world.ringFlash > 0 && ring.index === world.ringsPassed - 1;
      const core = flash ? 'rgba(140,255,170,1)'
        : isNext ? `rgba(255,${Math.round(176 * pulse + 40)},64,1)`
          : 'rgba(96,220,230,0.85)';
      const glow = isNext ? 'rgba(255,150,50,0.34)' : 'rgba(70,190,210,0.20)';
      const width = clamp((2.6 / Math.max(centreCam[2], 20)) * this.focal, 2, 13);
      items.push({
        d: centreCam[2],
        draw: () => {
          const ctx = this.ctx;
          for (const [w, style] of [[width * 3.1, glow], [width, core]]) {
            ctx.strokeStyle = style;
            ctx.lineWidth = w;
            ctx.lineJoin = 'round';
            ctx.beginPath();
            let pen = false;
            for (const p of pts) {
              if (!p) { pen = false; continue; }
              if (!pen) { ctx.moveTo(p[0], p[1]); pen = true; }
              else ctx.lineTo(p[0], p[1]);
            }
            ctx.stroke();
          }
          // Chevron markers at the top of the next gate.
          if (isNext && pts[7] && pts[8]) {
            ctx.fillStyle = core;
            const [cx, cy] = pts[7];
            const s = clamp(width * 1.5, 5, 16);
            ctx.beginPath();
            ctx.moveTo(cx - s, cy - s * 1.7);
            ctx.lineTo(cx + s, cy - s * 1.7);
            ctx.lineTo(cx, cy - s * 0.4);
            ctx.closePath();
            ctx.fill();
          }
        },
      });
      // Light pillar under the next gate so it reads from across the valley.
      if (isNext && dist > 240) {
        const groundY = Math.max(world.terrain.heightAt(ring.x, ring.z), WORLD.waterLevel);
        const pillar = [
          this.toCam([ring.x - 3, groundY, ring.z], basis),
          this.toCam([ring.x + 3, groundY, ring.z], basis),
          this.toCam([ring.x + 3, ring.y, ring.z], basis),
          this.toCam([ring.x - 3, ring.y, ring.z], basis),
        ];
        const screen = this.clipProject(pillar);
        if (screen) {
          items.push({
            d: centreCam[2] + 6,
            draw: () => this.fillPoly(screen, 'rgba(255,170,80,0.13)'),
          });
        }
      }
    }
  }

  collectAircraft(world, basis, items) {
    const p = world.plane;
    const faces = aircraftFaces();
    const fwd = forwardOf(p.heading, p.pitch);
    const right = rightOf(p.heading, p.bank);
    const up = upOf(p.heading, p.pitch, p.bank);
    // Local axes: x right, y up, z backward (nose is -z).
    const toWorld = ([lx, ly, lz]) => [
      p.x + right[0] * lx + up[0] * ly - fwd[0] * lz,
      p.y + right[1] * lx + up[1] * ly - fwd[1] * lz,
      p.z + right[2] * lx + up[2] * ly - fwd[2] * lz,
    ];
    const sun = [-0.72, 0.34, -0.42];
    for (const face of faces) {
      const worldPts = face.pts.map(toWorld);
      const quad = worldPts.map((pt) => this.toCam(pt, basis));
      if (quad.every((q) => q[2] < 1.2)) continue;
      const screen = this.clipProject(quad);
      if (!screen) continue;
      // Face normal for dusk shading.
      const a = worldPts[0];
      const b = worldPts[1];
      const c = worldPts[2];
      const ux = b[0] - a[0]; const uy = b[1] - a[1]; const uz = b[2] - a[2];
      const vx = c[0] - a[0]; const vy = c[1] - a[1]; const vz = c[2] - a[2];
      let nx = uy * vz - uz * vy;
      let ny = uz * vx - ux * vz;
      let nz = ux * vy - uy * vx;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl; ny /= nl; nz /= nl;
      const lit = Math.abs(nx * sun[0] + ny * sun[1] + nz * sun[2]) / 0.92;
      const shade = 0.55 + lit * 0.62;
      const [r, g, bl] = face.colour;
      const style = `rgb(${Math.min(255, Math.round(r * shade + lit * 18))},${Math.min(255, Math.round(g * shade + lit * 8))},${Math.min(255, Math.round(bl * shade))})`;
      // Centre depth, not farthest vertex, biased by which way the face
      // points: wing tops must paint over wing undersides from above.
      const depth = quad.reduce((sum, q) => sum + q[2], 0) / quad.length - ny * 0.3;
      items.push({ d: depth, draw: () => this.fillPoly(screen, style) });
    }
    // Propeller: blurred disc plus two blades at the spinner.
    const nose = toWorld([0, 0.1, -6.4]);
    const noseCam = this.toCam(nose, basis);
    if (noseCam[2] > 1.2) {
      const [sx, sy] = this.project(noseCam);
      const rad = (3.1 / noseCam[2]) * this.focal;
      const angle = p.propAngle;
      items.push({
        d: noseCam[2] - 0.5,
        draw: () => {
          const ctx = this.ctx;
          ctx.save();
          ctx.translate(sx, sy);
          ctx.fillStyle = 'rgba(30,32,40,0.17)';
          ctx.beginPath();
          ctx.arc(0, 0, rad, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = 'rgba(210,215,225,0.20)';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(0, 0, rad, 0, Math.PI * 2);
          ctx.stroke();
          ctx.rotate(angle);
          ctx.fillStyle = 'rgba(24,26,34,0.85)';
          for (const dir of [0, Math.PI]) {
            ctx.save();
            ctx.rotate(dir);
            ctx.beginPath();
            ctx.moveTo(-rad * 0.09, 0);
            ctx.lineTo(rad * 0.09, 0);
            ctx.lineTo(rad * 0.05, -rad);
            ctx.lineTo(-rad * 0.05, -rad);
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = 'rgba(255,190,80,0.9)';
            ctx.fillRect(-rad * 0.05, -rad, rad * 0.1, rad * 0.14);
            ctx.restore();
          }
          ctx.restore();
        },
      });
    }
    // Nav lights: red port, green starboard, white tail, blinking strobe.
    const lights = [
      { at: [-10.6, 0.55, 0.4], colour: 'rgba(255,70,70,1)' },
      { at: [10.6, 0.55, 0.4], colour: 'rgba(90,255,140,1)' },
      { at: [0, 2.6, 5.6], colour: 'rgba(255,255,240,1)' },
    ];
    if (Math.sin(world.time * 5.2) > 0.86) {
      lights.push({ at: [0, -0.6, 5.8], colour: 'rgba(255,255,255,1)' });
    }
    for (const l of lights) {
      const camP = this.toCam(toWorld(l.at), basis);
      if (camP[2] < 1.2) continue;
      const [sx, sy] = this.project(camP);
      items.push({
        d: camP[2] - 0.4,
        draw: () => {
          const ctx = this.ctx;
          const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, 13);
          g.addColorStop(0, l.colour);
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(sx, sy, 13, 0, Math.PI * 2);
          ctx.fill();
        },
      });
    }
    // Boost flame and exhaust shimmer behind the cowling.
    if (p.boosting && world.phase === 'flying') {
      const tail = toWorld([0, -0.2, 6.2]);
      this.spawnParticle(tail, [-fwd[0] * 26, -fwd[1] * 26 - 2, -fwd[2] * 26],
        0.5, '255,170,80', 2.6, -1);
    }
  }

  spawnParticle(pos, vel, life, rgb, size, gravity = 0) {
    if (this.particles.length > 420) this.particles.shift();
    this.particles.push({
      x: pos[0], y: pos[1], z: pos[2],
      vx: vel[0], vy: vel[1], vz: vel[2],
      life, maxLife: life, rgb, size, gravity,
    });
  }

  burst(pos, count, rgb, speed, life, size) {
    for (let i = 0; i < count; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const e = (Math.random() - 0.5) * Math.PI;
      const s = speed * (0.35 + Math.random() * 0.85);
      this.spawnParticle(pos, [
        Math.cos(a) * Math.cos(e) * s,
        Math.sin(e) * s + speed * 0.25,
        Math.sin(a) * Math.cos(e) * s,
      ], life * (0.6 + Math.random() * 0.7), rgb, size * (0.6 + Math.random() * 0.8), 5);
    }
  }

  collectParticles(world, basis, items, dt) {
    const alive = [];
    for (const pt of this.particles) {
      pt.life -= dt;
      if (pt.life <= 0) continue;
      pt.vy -= pt.gravity * dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.z += pt.vz * dt;
      alive.push(pt);
      const camP = this.toCam([pt.x, pt.y, pt.z], basis);
      if (camP[2] < 1.4) continue;
      const [sx, sy] = this.project(camP);
      const rad = clamp((pt.size / camP[2]) * this.focal, 0.8, 26);
      const alpha = clamp(pt.life / pt.maxLife, 0, 1) * 0.5;
      items.push({
        d: camP[2],
        draw: () => {
          const ctx = this.ctx;
          ctx.fillStyle = `rgba(${pt.rgb},${alpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(sx, sy, rad, 0, Math.PI * 2);
          ctx.fill();
        },
      });
    }
    this.particles = alive;
  }

  drawCockpitFrame(world) {
    const ctx = this.ctx;
    const W = this.width;
    const H = this.height;
    const p = world.plane;
    // Nose and prop disc low in the windscreen.
    const noseY = H * 0.86;
    const grad = ctx.createLinearGradient(0, noseY - H * 0.1, 0, H);
    grad.addColorStop(0, '#3d7f8c');
    grad.addColorStop(1, '#17323c');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(W * 0.36, H);
    ctx.quadraticCurveTo(W * 0.44, noseY, W * 0.5, noseY - H * 0.015);
    ctx.quadraticCurveTo(W * 0.56, noseY, W * 0.64, H);
    ctx.closePath();
    ctx.fill();
    ctx.save();
    ctx.translate(W / 2, noseY - H * 0.01);
    const rad = H * 0.21;
    ctx.fillStyle = 'rgba(26,28,36,0.26)';
    ctx.beginPath();
    ctx.arc(0, 0, rad, 0, Math.PI * 2);
    ctx.fill();
    ctx.rotate(p.propAngle);
    ctx.fillStyle = 'rgba(20,22,30,0.8)';
    for (const dir of [0, Math.PI]) {
      ctx.save();
      ctx.rotate(dir);
      ctx.fillRect(-rad * 0.045, -rad, rad * 0.09, rad);
      ctx.fillStyle = 'rgba(255,190,80,0.9)';
      ctx.fillRect(-rad * 0.045, -rad, rad * 0.09, rad * 0.13);
      ctx.restore();
    }
    ctx.restore();
    // Windscreen pillars and glareshield; the HUD paints gauges over this.
    ctx.fillStyle = '#10151f';
    ctx.beginPath();
    ctx.moveTo(0, H);
    ctx.lineTo(0, H * 0.34);
    ctx.lineTo(W * 0.055, H * 0.3);
    ctx.lineTo(W * 0.13, H);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(W, H);
    ctx.lineTo(W, H * 0.34);
    ctx.lineTo(W * 0.945, H * 0.3);
    ctx.lineTo(W * 0.87, H);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, H);
    ctx.lineTo(0, H * 0.8);
    ctx.quadraticCurveTo(W * 0.5, H * 0.72, W, H * 0.8);
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,180,84,0.16)';
    ctx.fillRect(0, H * 0.795, W, 2);
  }

  drawVignette() {
    const ctx = this.ctx;
    const W = this.width;
    const H = this.height;
    const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.42, W / 2, H / 2, Math.max(W, H) * 0.78);
    g.addColorStop(0, 'rgba(8,6,20,0)');
    g.addColorStop(1, 'rgba(8,6,20,0.42)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
}

// The aeroplane: a low-wing tourer built from flat faces. Local axes:
// x right, y up, z backward; nose at z = -6.4, span 21.2 m.
let cachedFaces = null;
function aircraftFaces() {
  if (cachedFaces) return cachedFaces;
  const cream = [238, 226, 198];
  const teal = [46, 128, 140];
  const tealDark = [32, 92, 104];
  const orange = [240, 128, 52];
  const canopy = [38, 64, 92];
  const dark = [40, 42, 52];
  const faces = [];
  const quad = (pts, colour) => faces.push({ pts, colour });
  // Fuselage: octagonal sections from spinner to tail.
  const sections = [
    { z: -6.2, w: 0.55, h: 0.62, y: 0.05 },
    { z: -4.6, w: 1.05, h: 1.05, y: 0.1 },
    { z: -2.2, w: 1.25, h: 1.3, y: 0.22 },
    { z: 0.6, w: 1.2, h: 1.25, y: 0.28 },
    { z: 3.2, w: 0.82, h: 0.95, y: 0.42 },
    { z: 5.6, w: 0.34, h: 0.55, y: 0.62 },
  ];
  const ring = (s) => [
    [s.w, s.y, s.z], [s.w * 0.72, s.y + s.h * 0.72, s.z],
    [0, s.y + s.h, s.z], [-s.w * 0.72, s.y + s.h * 0.72, s.z],
    [-s.w, s.y, s.z], [-s.w * 0.72, s.y - s.h * 0.72, s.z],
    [0, s.y - s.h, s.z], [s.w * 0.72, s.y - s.h * 0.72, s.z],
  ];
  for (let i = 0; i < sections.length - 1; i += 1) {
    const a = ring(sections[i]);
    const b = ring(sections[i + 1]);
    for (let k = 0; k < 8; k += 1) {
      const k2 = (k + 1) % 8;
      const colour = k === 0 || k === 4 ? teal : k >= 5 ? tealDark : cream;
      quad([a[k], b[k], b[k2], a[k2]], colour);
    }
  }
  // Canopy bubble over the cabin.
  quad([[0.78, 1.28, -1.9], [0.82, 1.34, 0.9], [0, 1.98, 0.7], [0, 1.95, -1.6]], canopy);
  quad([[-0.78, 1.28, -1.9], [0, 1.95, -1.6], [0, 1.98, 0.7], [-0.82, 1.34, 0.9]], canopy);
  quad([[0.78, 1.28, -1.9], [0, 1.95, -1.6], [-0.78, 1.28, -1.9]], canopy);
  // Main wing with orange tips, slight dihedral.
  for (const side of [1, -1]) {
    const root = [side * 0.9, -0.28, -1.15];
    const rootBack = [side * 0.9, -0.28, 1.05];
    const tip = [side * 10.6, 0.55, -0.55];
    const tipBack = [side * 10.6, 0.55, 0.75];
    const mid = [side * 8.2, 0.36, -0.72];
    const midBack = [side * 8.2, 0.36, 0.86];
    quad([root, mid, midBack, rootBack], cream);
    quad([mid, tip, tipBack, midBack], orange);
    quad([rootBack, midBack, mid, root], tealDark);
    quad([midBack, tipBack, tip, mid], orange);
    quad([tip, tipBack, [side * 10.6, 0.32, 0.75], [side * 10.6, 0.32, -0.55]], orange);
  }
  // Tailplane and fin.
  for (const side of [1, -1]) {
    quad([[side * 0.3, 0.78, 4.5], [side * 3.6, 1.0, 4.95], [side * 3.6, 1.0, 5.9], [side * 0.3, 0.78, 5.85]], cream);
    quad([[side * 0.3, 0.78, 5.85], [side * 3.6, 1.0, 5.9], [side * 3.6, 1.0, 4.95], [side * 0.3, 0.78, 4.5]], tealDark);
  }
  quad([[0.09, 0.9, 3.9], [0.09, 2.75, 5.1], [0.09, 2.75, 5.95], [0.09, 0.95, 5.9]], orange);
  quad([[-0.09, 0.9, 3.9], [-0.09, 0.95, 5.9], [-0.09, 2.75, 5.95], [-0.09, 2.75, 5.1]], orange);
  quad([[0.09, 2.75, 5.1], [-0.09, 2.75, 5.1], [-0.09, 2.75, 5.95], [0.09, 2.75, 5.95]], orange);
  // Wheel spats.
  for (const side of [1, -1]) {
    quad([[side * 1.7, -0.7, -0.7], [side * 1.95, -0.7, -0.7], [side * 1.95, -1.85, 0.1], [side * 1.7, -1.85, 0.1]], dark);
    quad([[side * 1.7, -1.85, 0.1], [side * 1.95, -1.85, 0.1], [side * 1.95, -0.7, 0.7], [side * 1.7, -0.7, 0.7]], dark);
  }
  cachedFaces = faces;
  return faces;
}
