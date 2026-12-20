// Instruments and screens: compass tape, speed and altitude tapes, the
// artificial horizon, fuel and hull gauges, a valley minimap, plus the
// title, pause and debrief overlays. Lit amber-on-glass, sized to stay
// readable when a screenshot is shrunk to a thumbnail.

import { WORLD, PALETTE, KT, FT, MISSIONS } from './config.js';
import { riverX } from './terrain.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const DEG = 180 / Math.PI;

function panel(ctx, x, y, w, h, radius = 10) {
  ctx.fillStyle = PALETTE.panel;
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fill();
  ctx.stroke();
}

function text(ctx, str, x, y, size, colour, align = 'center', weight = 700) {
  ctx.fillStyle = colour;
  ctx.font = `${weight} ${size}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

export function headingDeg(plane) {
  return ((plane.heading * DEG) % 360 + 360) % 360;
}

function compassTape(ctx, W, plane) {
  const w = Math.min(560, W * 0.52);
  const x = W / 2 - w / 2;
  const y = 14;
  panel(ctx, x, y, w, 52, 10);
  const hdg = headingDeg(plane);
  const pxPerDeg = w / 110;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + 3, y + 3, w - 6, 46, 8);
  ctx.clip();
  const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  for (let d = -60; d <= 60; d += 5) {
    const deg = ((Math.round(hdg / 5) * 5 + d) % 360 + 360) % 360;
    const offset = ((deg - hdg + 540) % 360) - 180;
    const sx = W / 2 + offset * pxPerDeg;
    if (sx < x + 6 || sx > x + w - 6) continue;
    const major = deg % 45 === 0;
    ctx.strokeStyle = major ? PALETTE.hudAmber : 'rgba(255,220,180,0.55)';
    ctx.lineWidth = major ? 2.2 : 1.2;
    ctx.beginPath();
    ctx.moveTo(sx, y + 34);
    ctx.lineTo(sx, y + (major ? 20 : 27));
    ctx.stroke();
    if (major) text(ctx, names[deg], sx, y + 13, 15, '#ffe2b8');
    else if (deg % 30 === 0) text(ctx, String(deg / 10).padStart(2, '0'), sx, y + 13, 12, 'rgba(255,226,184,0.75)', 'center', 600);
  }
  ctx.restore();
  // Lubber line and digital heading.
  ctx.fillStyle = PALETTE.hudGreen;
  ctx.beginPath();
  ctx.moveTo(W / 2 - 7, y + 50);
  ctx.lineTo(W / 2 + 7, y + 50);
  ctx.lineTo(W / 2, y + 40);
  ctx.closePath();
  ctx.fill();
  panel(ctx, W / 2 - 44, y + 54, 88, 34, 8);
  text(ctx, `${String(Math.round(hdg)).padStart(3, '0')}°`, W / 2, y + 72, 22, PALETTE.hudGreen);
}

function tape(ctx, x, y, h, value, step, label, unit, colour) {
  const w = 104;
  panel(ctx, x, y, w, h, 10);
  const pxPerUnit = h / (step * 6);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + 3, y + 3, w - 6, h - 6, 8);
  ctx.clip();
  const base = Math.round(value / step) * step;
  for (let k = -4; k <= 4; k += 1) {
    const v = base + k * step;
    if (v < 0) continue;
    const sy = y + h / 2 - (v - value) * pxPerUnit;
    ctx.strokeStyle = 'rgba(255,220,180,0.6)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x + w - 18, sy);
    ctx.lineTo(x + w - 6, sy);
    ctx.stroke();
    // The digital box covers the centre tick; skip its label.
    if (Math.abs(v - value) > step * 0.85 && sy > y + 30) {
      text(ctx, String(v), x + w - 26, sy, 16, '#ffe2b8', 'right', 600);
    }
  }
  ctx.restore();
  ctx.fillStyle = 'rgba(10,16,28,0.85)';
  ctx.beginPath();
  ctx.roundRect(x + 8, y + 6, w - 16, 22, 6);
  ctx.fill();
  text(ctx, label, x + w / 2, y + 17, 13, 'rgba(255,226,184,0.95)', 'center', 700);
  // Digital readout in a lit box at the centre.
  panel(ctx, x + 8, y + h / 2 - 21, w - 16, 42, 8);
  text(ctx, `${Math.round(value)}`, x + w / 2 - 8, y + h / 2, 27, colour);
  text(ctx, unit, x + w - 20, y + h / 2 + 2, 13, colour, 'left', 700);
}

function artificialHorizon(ctx, cx, cy, r, plane) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-plane.bank);
  const pitchPx = clamp(plane.pitch, -0.7, 0.7) * r * 1.15;
  ctx.translate(0, pitchPx);
  const sky = ctx.createLinearGradient(0, -r * 2, 0, 0);
  sky.addColorStop(0, '#3a6ea8');
  sky.addColorStop(1, '#9fd0e8');
  ctx.fillStyle = sky;
  ctx.fillRect(-r * 2, -r * 2, r * 4, r * 2);
  const gnd = ctx.createLinearGradient(0, 0, 0, r * 2);
  gnd.addColorStop(0, '#a8703c');
  gnd.addColorStop(1, '#5e3d22');
  ctx.fillStyle = gnd;
  ctx.fillRect(-r * 2, 0, r * 4, r * 2);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-r * 2, 0);
  ctx.lineTo(r * 2, 0);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 1.6;
  for (const deg of [-20, -10, 10, 20]) {
    const yy = -deg * r * 0.02;
    const len = deg % 20 === 0 ? r * 0.42 : r * 0.26;
    ctx.beginPath();
    ctx.moveTo(-len, yy);
    ctx.lineTo(len, yy);
    ctx.stroke();
  }
  ctx.restore();
  // Fixed aircraft symbol and bezel.
  ctx.strokeStyle = PALETTE.hudAmber;
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.62, cy);
  ctx.lineTo(cx - r * 0.2, cy);
  ctx.lineTo(cx - r * 0.2, cy + r * 0.14);
  ctx.moveTo(cx + r * 0.62, cy);
  ctx.lineTo(cx + r * 0.2, cy);
  ctx.lineTo(cx + r * 0.2, cy + r * 0.14);
  ctx.stroke();
  ctx.fillStyle = PALETTE.hudAmber;
  ctx.beginPath();
  ctx.arc(cx, cy, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,180,84,0.8)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  // Bank pointer.
  const bx = cx + Math.sin(plane.bank) * r;
  const by = cy - Math.cos(plane.bank) * r;
  ctx.fillStyle = PALETTE.hudGreen;
  ctx.beginPath();
  ctx.moveTo(bx, by);
  ctx.lineTo(bx - 6, by - 9);
  ctx.lineTo(bx + 6, by - 9);
  ctx.closePath();
  ctx.fill();
}

function bar(ctx, x, y, w, frac, colour, label, valueText) {
  text(ctx, label, x, y - 11, 13, 'rgba(255,226,184,0.9)', 'left', 700);
  if (valueText) text(ctx, valueText, x + w, y - 11, 13, colour, 'right', 700);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, 13, 6);
  ctx.fill();
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.roundRect(x, y, Math.max(10, w * clamp(frac, 0, 1)), 13, 6);
  ctx.fill();
}

let minimapGround = null;
function minimap(ctx, world, x, y, size) {
  panel(ctx, x, y, size, size, 12);
  const scale = size / WORLD.size;
  const mx = (wx) => x + (wx + WORLD.size / 2) * scale;
  const my = (wz) => y + (wz + WORLD.size / 2) * scale;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + 3, y + 3, size - 6, size - 6, 10);
  ctx.clip();
  // Terrain tint baked once from the heightfield: valley floor to snow.
  if (!minimapGround) {
    minimapGround = document.createElement('canvas');
    minimapGround.width = 90;
    minimapGround.height = 90;
    const g = minimapGround.getContext('2d');
    for (let j = 0; j < 90; j += 1) {
      for (let i = 0; i < 90; i += 1) {
        const wx = -WORLD.size / 2 + (i / 89) * WORLD.size;
        const wz = -WORLD.size / 2 + (j / 89) * WORLD.size;
        const h = world.terrain.heightAt(wx, wz);
        g.fillStyle = h < WORLD.waterLevel ? '#2a6e7c'
          : h < 90 ? '#3d6b46' : h < 260 ? '#6b7050' : h < 430 ? '#7d6a63' : '#cfd4de';
        g.fillRect(i, j, 1, 1);
      }
    }
  }
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(minimapGround, x, y, size, size);
  ctx.fillStyle = 'rgba(16,24,44,0.34)';
  ctx.fillRect(x, y, size, size);
  // River ribbon.
  ctx.strokeStyle = 'rgba(96,200,220,0.8)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  for (let z = -WORLD.size / 2; z <= WORLD.size / 2; z += 160) {
    const sx = mx(riverX(z));
    const sy = my(z);
    if (z === -WORLD.size / 2) ctx.moveTo(sx, sy);
    else ctx.lineTo(sx, sy);
  }
  ctx.stroke();
  // Runway.
  const r = WORLD.runway;
  ctx.fillStyle = '#e8e4da';
  ctx.fillRect(mx(r.x) - 2.5, my(r.z - r.length / 2), 5, r.length * scale);
  // Gates.
  world.rings.forEach((ring, i) => {
    ctx.fillStyle = ring.passed ? 'rgba(125,255,176,0.9)'
      : i === world.ringsPassed ? '#ffb454' : 'rgba(120,220,230,0.75)';
    ctx.beginPath();
    ctx.arc(mx(ring.x), my(ring.z), i === world.ringsPassed ? 6 : 4.2, 0, Math.PI * 2);
    ctx.fill();
    text(ctx, String(i + 1), mx(ring.x), my(ring.z), 9, '#10202c');
  });
  // Aeroplane arrow.
  const p = world.plane;
  ctx.save();
  ctx.translate(mx(p.x), my(p.z));
  ctx.rotate(p.heading);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(0, -9);
  ctx.lineTo(6, 7);
  ctx.lineTo(0, 3.4);
  ctx.lineTo(-6, 7);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.restore();
  text(ctx, 'N', x + size / 2, y + 13, 14, '#ffe2b8');
}

export function drawHud(ctx, W, H, world, mode) {
  const p = world.plane;
  compassTape(ctx, W, p);
  const tapeH = Math.min(300, H * 0.44);
  const tapeY = H / 2 - tapeH / 2;
  tape(ctx, 16, tapeY, tapeH, p.speed * KT, 20, 'AIRSPEED', 'kt',
    p.stalled ? PALETTE.hudRed : PALETTE.hudGreen);
  tape(ctx, W - 120, tapeY, tapeH, Math.max(0, p.y * FT), 200, 'ALTITUDE', 'ft', PALETTE.hudGreen);
  // Vertical speed under the altimeter.
  const vs = Math.round(p.vy * FT * 60 / 100) * 100;
  panel(ctx, W - 120, tapeY + tapeH + 10, 104, 40, 8);
  text(ctx, `${vs >= 0 ? '+' : ''}${vs} fpm`, W - 68, tapeY + tapeH + 30, 16,
    vs < -700 ? PALETTE.hudRed : '#ffe2b8');

  if (mode !== 'cockpit') {
    artificialHorizon(ctx, 92, H - 108, 66, p);
  }

  // Throttle, fuel, hull cluster bottom centre-left. In the cockpit the
  // round gauges carry these, so the bars stand down.
  if (mode !== 'cockpit') {
    const bx = 186;
    const by = H - 64;
    panel(ctx, bx - 14, by - 40, 300, 96, 12);
    bar(ctx, bx, by - 16, 272, p.throttle, p.boosting ? '#ff8a4d' : PALETTE.hudAmber,
      'THROTTLE', `${Math.round(p.throttle * 100)}%${p.boosting ? ' BOOST' : ''}`);
    bar(ctx, bx, by + 18, 128, p.fuel / 100, p.fuel < 18 ? PALETTE.hudRed : PALETTE.hudGreen,
      'FUEL', `${Math.round(p.fuel)}`);
    bar(ctx, bx + 144, by + 18, 128, p.hull / 100, p.hull < 35 ? PALETTE.hudRed : '#8fd0ff',
      'HULL', `${Math.round(p.hull)}`);
  }

  // Score block top-left.
  panel(ctx, 16, 14, 236, 104, 12);
  text(ctx, world.mission.name.toUpperCase(), 32, 36, 17, PALETTE.hudAmber, 'left');
  text(ctx, `SCORE ${world.score}`, 32, 64, 25, '#ffffff', 'left');
  const mins = Math.floor(world.time / 60);
  const secs = Math.floor(world.time % 60);
  text(ctx, `GATES ${world.ringsPassed}/${world.rings.length}   ${mins}:${String(secs).padStart(2, '0')}`,
    32, 94, 17, '#ffe2b8', 'left', 600);

  minimap(ctx, world, W - 196, 14, 180);

  // Target guidance: arrow + distance under the compass.
  const target = world.targetInfo();
  const label = target.isRunway ? 'RUNWAY 36' : `GATE ${world.ringsPassed + 1}`;
  panel(ctx, W / 2 - 128, 128, 256, 44, 10);
  ctx.save();
  ctx.translate(W / 2 - 92, 150);
  ctx.rotate(target.relativeBearing);
  ctx.fillStyle = target.isRunway ? PALETTE.hudGreen : PALETTE.hudAmber;
  ctx.beginPath();
  ctx.moveTo(0, -13);
  ctx.lineTo(9, 10);
  ctx.lineTo(0, 4);
  ctx.lineTo(-9, 10);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  text(ctx, `${label}  ${(target.distance / 1000).toFixed(1)} km`, W / 2 + 26, 151, 19, '#ffffff');

  // Centre reticle with flight-path marker.
  ctx.strokeStyle = 'rgba(125,255,176,0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(W / 2, H / 2, 15, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(W / 2 - 30, H / 2);
  ctx.lineTo(W / 2 - 18, H / 2);
  ctx.moveTo(W / 2 + 18, H / 2);
  ctx.lineTo(W / 2 + 30, H / 2);
  ctx.stroke();

  // Warnings.
  const ground = world.terrain.heightAt(p.x, p.z);
  const warnings = [];
  if (p.stalled) warnings.push(['STALL', PALETTE.hudRed]);
  else if (p.y - ground < 55 && p.vy < -4) warnings.push(['TERRAIN', PALETTE.hudRed]);
  if (p.fuel <= 0) warnings.push(['ENGINE OUT — GLIDE!', PALETTE.hudRed]);
  else if (p.fuel < 18) warnings.push(['LOW FUEL', PALETTE.hudAmber]);
  warnings.forEach(([msg, colour], i) => {
    if (Math.sin(world.time * 7) > -0.35) {
      text(ctx, msg, W / 2, H * 0.3 + i * 40, 34, colour);
    }
  });

  if (world.messageTime > 0 && world.message) {
    const alpha = clamp(world.messageTime / 0.8, 0, 1);
    ctx.save();
    ctx.globalAlpha = alpha;
    const w = Math.min(W * 0.8, 30 + world.message.length * 10.5);
    const my = mode === 'cockpit' ? H * 0.68 : H - 176;
    panel(ctx, W / 2 - w / 2, my, w, 46, 12);
    text(ctx, world.message, W / 2, my + 24, 21, '#fff3da');
    ctx.restore();
  }
}

// Round gauges painted onto the cockpit glareshield.
export function drawCockpitGauges(ctx, W, H, world) {
  const p = world.plane;
  const cy = H * 0.905;
  artificialHorizon(ctx, W / 2, cy, H * 0.082, p);
  gauge(ctx, W / 2 - H * 0.21, cy, H * 0.072, p.speed * KT, 0, 180, 'KT', 20);
  gauge(ctx, W / 2 + H * 0.21, cy, H * 0.072, Math.max(0, p.y * FT) / 100, 0, 40, 'ALT x100', 5);
  gauge(ctx, W / 2 - H * 0.36, cy, H * 0.058, p.throttle * 100, 0, 100, 'THR %', 20);
  gauge(ctx, W / 2 + H * 0.36, cy, H * 0.058, p.fuel, 0, 100, 'FUEL', 20);
  // Radio stack with the mission and gate count lit up.
  panel(ctx, W * 0.5 - 118, H * 0.775, 236, 40, 8);
  text(ctx, `${world.mission.name} · Gates ${world.ringsPassed}/${world.rings.length}`,
    W / 2, H * 0.775 + 21, 17, PALETTE.hudGreen);
}

function gauge(ctx, cx, cy, r, value, lo, hi, label, step) {
  ctx.fillStyle = '#0b1220';
  ctx.strokeStyle = 'rgba(255,180,84,0.75)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  const a0 = Math.PI * 0.75;
  const a1 = Math.PI * 2.25;
  for (let v = lo; v <= hi; v += step) {
    const a = a0 + ((v - lo) / (hi - lo)) * (a1 - a0);
    const major = (v / step) % 2 === 0;
    ctx.strokeStyle = major ? '#ffe2b8' : 'rgba(255,226,184,0.5)';
    ctx.lineWidth = major ? 2 : 1.2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r * 0.82, cy + Math.sin(a) * r * 0.82);
    ctx.lineTo(cx + Math.cos(a) * r * 0.94, cy + Math.sin(a) * r * 0.94);
    ctx.stroke();
    if (major) {
      text(ctx, String(v), cx + Math.cos(a) * r * 0.64, cy + Math.sin(a) * r * 0.64,
        Math.max(10, r * 0.2), '#ffe2b8', 'center', 600);
    }
  }
  const frac = clamp((value - lo) / (hi - lo), 0, 1);
  const na = a0 + frac * (a1 - a0);
  ctx.strokeStyle = PALETTE.hudAmber;
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(na) * r * 0.16, cy - Math.sin(na) * r * 0.16);
  ctx.lineTo(cx + Math.cos(na) * r * 0.8, cy + Math.sin(na) * r * 0.8);
  ctx.stroke();
  ctx.fillStyle = '#e8e4da';
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.09, 0, Math.PI * 2);
  ctx.fill();
  text(ctx, label, cx, cy - r * 0.44, Math.max(10, r * 0.19), PALETTE.hudGreen, 'center', 700);
}

export function drawTitle(ctx, W, H, selected, best) {
  ctx.fillStyle = 'rgba(10,10,28,0.34)';
  ctx.fillRect(0, 0, W, H);
  text(ctx, 'AURORA RUNWAY', W / 2, H * 0.16, Math.min(84, W * 0.072), '#fff3da');
  text(ctx, 'Thread the gates over the dusk valley. Bring her home before the fuel does.',
    W / 2, H * 0.16 + 58, 21, '#ffd9a0', 'center', 600);
  const cardW = Math.min(330, W * 0.29);
  const cardH = 168;
  const gap = 22;
  const totalW = cardW * 3 + gap * 2;
  const startX = W / 2 - totalW / 2;
  const y = H * 0.36;
  MISSIONS.forEach((mission, i) => {
    const x = startX + i * (cardW + gap);
    const active = i === selected;
    ctx.fillStyle = active ? 'rgba(38,44,74,0.92)' : 'rgba(14,18,36,0.82)';
    ctx.strokeStyle = active ? PALETTE.hudAmber : 'rgba(255,220,180,0.35)';
    ctx.lineWidth = active ? 3 : 1.6;
    ctx.beginPath();
    ctx.roundRect(x, y, cardW, cardH, 16);
    ctx.fill();
    ctx.stroke();
    text(ctx, `${i + 1}`, x + 30, y + 34, 26, active ? PALETTE.hudAmber : '#9fb4cc');
    text(ctx, mission.name, x + 58, y + 35, 25, '#ffffff', 'left');
    wrapText(ctx, mission.brief, x + 24, y + 76, cardW - 48, 19, '#d8e2f0');
    text(ctx, `${mission.rings.length} gates · fuel ${mission.fuel} · par ${mission.parTime}s`,
      x + 24, y + cardH - 26, 16, PALETTE.hudGreen, 'left', 600);
    if (best[i]) {
      text(ctx, `best ${best[i]}`, x + cardW - 24, y + cardH - 26, 16, PALETTE.hudAmber, 'right', 600);
    }
  });
  const cy = y + cardH + 64;
  text(ctx, 'ENTER  fly the selected sortie      1 / 2 / 3  choose mission',
    W / 2, cy, 22, '#ffffff');
  text(ctx, 'W/S or ↑/↓ pitch · A/D or ←/→ bank · Shift/Ctrl throttle · Space boost · mouse steers',
    W / 2, cy + 38, 18, '#ffd9a0', 'center', 600);
  text(ctx, 'C camera (chase / cockpit) · P pause · R restart · M mute · I invert pitch',
    W / 2, cy + 68, 18, '#ffd9a0', 'center', 600);
}

function wrapText(ctx, str, x, y, maxWidth, size, colour) {
  ctx.font = `600 ${size}px "Segoe UI", system-ui, sans-serif`;
  const words = str.split(' ');
  let line = '';
  let ly = y;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      text(ctx, line, x, ly, size, colour, 'left', 600);
      line = word;
      ly += size + 7;
    } else {
      line = trial;
    }
  }
  if (line) text(ctx, line, x, ly, size, colour, 'left', 600);
}

export function drawDebrief(ctx, W, H, world, best) {
  ctx.fillStyle = 'rgba(8,8,24,0.45)';
  ctx.fillRect(0, 0, W, H);
  const w = Math.min(560, W * 0.86);
  const h = 470;
  const x = W / 2 - w / 2;
  const y = H / 2 - h / 2;
  panel(ctx, x, y, w, h, 20);
  const landed = world.phase === 'landed';
  text(ctx, landed ? 'SORTIE COMPLETE' : 'AIRCRAFT LOST', W / 2, y + 52, 38,
    landed ? PALETTE.hudGreen : PALETTE.hudRed);
  text(ctx, landed ? world.landing.quality : world.crashReason, W / 2, y + 94, 20, '#ffd9a0', 'center', 600);
  const rows = [
    ['Mission', world.mission.name],
    ['Gates threaded', `${world.ringsPassed} / ${world.rings.length}`],
    ['Flight time', `${Math.floor(world.time / 60)}:${String(Math.floor(world.time % 60)).padStart(2, '0')}`],
    ['Fuel remaining', `${Math.round(world.plane.fuel)} L`],
    ['Hull', `${Math.round(world.plane.hull)}%`],
    ['Landing + bonuses', `+${world.finalBonus || 0}`],
  ];
  rows.forEach(([label, value], i) => {
    const ry = y + 140 + i * 38;
    text(ctx, label, x + 44, ry, 19, '#b9c8dc', 'left', 600);
    text(ctx, value, x + w - 44, ry, 19, '#ffffff', 'right');
  });
  text(ctx, `SCORE ${world.score}`, W / 2, y + h - 108, 40, '#ffffff');
  if (landed) {
    text(ctx, `GRADE ${world.grade}`, W / 2, y + h - 64, 26, PALETTE.hudAmber);
  }
  if (best) {
    text(ctx, `best on this sortie: ${best}`, W / 2, y + h - 36, 16, '#9fb4cc', 'center', 600);
  }
  text(ctx, 'ENTER fly again · ESC title', W / 2, y + h + 36, 20, '#ffd9a0');
}

export function drawPause(ctx, W, H) {
  ctx.fillStyle = 'rgba(8,8,24,0.5)';
  ctx.fillRect(0, 0, W, H);
  text(ctx, 'PAUSED', W / 2, H / 2 - 30, 52, '#ffffff');
  text(ctx, 'P resume · R restart · ESC title', W / 2, H / 2 + 26, 21, '#ffd9a0', 'center', 600);
}
