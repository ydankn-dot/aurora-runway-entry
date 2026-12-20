// The sortie itself: flight model, gate threading, fuel and hull, the
// landing judgement and the score. Pure simulation, no drawing; the
// renderer and HUD read this state, the input module feeds it controls.

import { WORLD, PLANE, MISSIONS, RING_RADIUS } from './config.js';
import { Terrain } from './terrain.js';

export const EVENT_RING = 1;
export const EVENT_LANDED = 2;
export const EVENT_CRASHED = 4;
export const EVENT_STALL_WARN = 8;
export const EVENT_FUEL_WARN = 16;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;

export class World {
  constructor(seed = 20261219) {
    this.terrain = new Terrain(seed);
    this.missionIndex = 0;
    this.reset(0);
  }

  reset(missionIndex) {
    const mission = MISSIONS[missionIndex];
    this.missionIndex = missionIndex;
    this.mission = mission;
    this.time = 0;
    this.phase = 'flying';        // flying | landed | crashed
    this.score = 0;
    this.ringsPassed = 0;
    this.ringFlash = 0;           // seconds of green flash after a gate
    this.message = '';
    this.messageTime = 0;
    this.landing = null;          // filled in by judgeLanding
    this.crashReason = '';
    this.rings = mission.rings.map(([x, y, z], i) => ({
      x, y, z, index: i, passed: false, missed: false,
    }));
    // Start on final approach south of the strip, already flying, so the
    // first seconds are about the aeroplane and not a takeoff roll. The
    // first gate sits ahead over the river.
    const r = WORLD.runway;
    this.plane = {
      x: r.x, y: r.elevation + 190, z: r.z + 900,
      heading: 0,                 // radians, 0 = north, clockwise
      pitch: 0, bank: 0,
      speed: 46,                  // m/s
      vy: 0,
      throttle: PLANE.cruiseThrottle,
      fuel: mission.fuel,
      hull: PLANE.hull,
      boosting: false,
      stalled: false,
      onGround: false,
      propAngle: 0,
      gForce: 1,
    };
    this.windPhase = 0;
    this.warnedFuel = false;
    this.say(`${mission.name}: ${mission.brief}`, 6);
  }

  get nextRing() {
    return this.rings[this.ringsPassed] || null;
  }

  get allRingsDone() {
    return this.ringsPassed >= this.rings.length;
  }

  say(text, seconds = 3.5) {
    this.message = text;
    this.messageTime = seconds;
  }

  // controls: { pitch: -1..1 (positive climbs), roll: -1..1 (positive banks
  // right), throttleDelta: per second, boost: bool }
  step(dt, controls) {
    const p = this.plane;
    let events = 0;
    if (this.phase !== 'flying') {
      this.time += dt;
      p.propAngle += dt * (this.phase === 'landed' ? 14 : 0);
      if (this.messageTime > 0) this.messageTime -= dt;
      return events;
    }
    this.time += dt;
    if (this.messageTime > 0) this.messageTime -= dt;
    if (this.ringFlash > 0) this.ringFlash -= dt;
    this.windPhase += dt;

    // Throttle and fuel: boost is fast and thirsty, gliding is free.
    p.throttle = clamp(p.throttle + controls.throttleDelta * dt, 0, 1);
    p.boosting = controls.boost && p.fuel > 0;
    if (p.fuel > 0) {
      p.fuel = Math.max(0, p.fuel - (PLANE.fuelBurn * p.throttle
        + (p.boosting ? PLANE.boostBurn : 0)) * dt);
      if (p.fuel < 18 && !this.warnedFuel) {
        this.warnedFuel = true;
        events |= EVENT_FUEL_WARN;
        this.say('Low fuel. The runway is your friend now.', 4);
      }
    }
    const engine = p.fuel > 0 ? p.throttle : 0;

    // Attitude chases the stick; the wing answers slower when slow.
    const authority = clamp(p.speed / 40, 0.35, 1.15);
    const wantBank = controls.roll * PLANE.maxBank;
    const wantPitch = controls.pitch * PLANE.maxPitch;
    p.bank = lerp(p.bank, wantBank, 1 - Math.exp(-dt * 3.2 * authority));
    p.pitch = lerp(p.pitch, wantPitch, 1 - Math.exp(-dt * 2.6 * authority));

    // Speed: thrust against drag, gravity trades height for speed.
    const target = 14 + engine * (PLANE.maxSpeed - 14)
      + (p.boosting ? PLANE.boostThrust : 0);
    p.speed += (target - p.speed) * (1 - Math.exp(-dt * 0.55));
    p.speed -= Math.sin(p.pitch) * 13 * dt;
    p.speed = clamp(p.speed, 8, 104);

    // Stall: too slow and the nose drops whether you like it or not.
    const wasStalled = p.stalled;
    p.stalled = p.speed < PLANE.stallSpeed;
    if (p.stalled) {
      p.pitch = lerp(p.pitch, -0.34, 1 - Math.exp(-dt * 1.8));
      if (!wasStalled) {
        events |= EVENT_STALL_WARN;
        this.say('Stall! Nose down, throttle up.', 2.6);
      }
    }

    // Banked turn: heading rate grows with bank, eases off at speed.
    const turnRate = Math.sin(p.bank) * PLANE.turnGain
      * clamp(46 / Math.max(p.speed, 18), 0.55, 1.5);
    p.heading += turnRate * dt;
    p.gForce = 1 / Math.max(0.35, Math.cos(p.bank));

    // Vertical: pitch and speed make climb; a stalled wing just sinks.
    const lift = p.stalled ? -9 : Math.sin(p.pitch) * PLANE.climbGain
      * clamp(p.speed / 44, 0.3, 1.35);
    const sink = p.speed < 30 ? (30 - p.speed) * 0.32 : 0;
    p.vy = lerp(p.vy, lift - sink, 1 - Math.exp(-dt * 2.2));

    // Gusting crosswind on the harder sorties pushes the whole aeroplane.
    const gust = this.mission.wind
      * (Math.sin(this.windPhase * 0.7) + Math.sin(this.windPhase * 1.9 + 2) * 0.6);
    const windX = gust * 0.9;
    const windZ = gust * 0.35;

    const prevX = p.x;
    const prevY = p.y;
    const prevZ = p.z;
    p.x += (Math.sin(p.heading) * p.speed + windX) * dt;
    p.z += (-Math.cos(p.heading) * p.speed + windZ) * dt;
    p.y += p.vy * dt;
    p.propAngle += dt * (6 + engine * 46 + (p.boosting ? 18 : 0));

    // Soft world edge: a gentle push back toward the valley.
    const lim = WORLD.size / 2 - 110;
    if (Math.abs(p.x) > lim || Math.abs(p.z) > lim) {
      p.x = clamp(p.x, -lim, lim);
      p.z = clamp(p.z, -lim, lim);
      this.say('Turn back — the valley ends here.', 2);
    }
    p.y = Math.min(p.y, 1150);

    events |= this.checkRing(prevX, prevY, prevZ);
    events |= this.checkGround(dt);
    return events;
  }

  checkRing(prevX, prevY, prevZ) {
    const ring = this.nextRing;
    if (!ring) return 0;
    const p = this.plane;
    // The gate plane faces the previous gate (or the start), so threading
    // it either way through the hoop counts, flying past beside it does not.
    const from = this.ringsPassed === 0
      ? { x: WORLD.runway.x, z: WORLD.runway.z + 900 }
      : this.rings[this.ringsPassed - 1];
    let nx = ring.x - from.x;
    let nz = ring.z - from.z;
    const nl = Math.hypot(nx, nz) || 1;
    nx /= nl; nz /= nl;
    const before = (prevX - ring.x) * nx + (prevZ - ring.z) * nz;
    const after = (p.x - ring.x) * nx + (p.z - ring.z) * nz;
    if (before === 0 || Math.sign(before) === Math.sign(after)) return 0;
    const t = before / (before - after);
    const cx = prevX + (p.x - prevX) * t;
    const cy = prevY + (p.y - prevY) * t;
    const cz = prevZ + (p.z - prevZ) * t;
    const off = Math.hypot(cx - ring.x, cy - ring.y, cz - ring.z);
    if (off > RING_RADIUS) {
      if (!ring.missed) {
        ring.missed = true;
        this.say('Gate missed — circle back through the amber ring.', 3.5);
      }
      return 0;
    }
    ring.passed = true;
    this.ringsPassed += 1;
    this.ringFlash = 0.9;
    const centreBonus = Math.round(120 * (1 - off / RING_RADIUS));
    this.score += 400 + centreBonus;
    if (this.allRingsDone) {
      this.say('All gates threaded. Bring her home to runway 36.', 5);
    } else {
      this.say(`Gate ${this.ringsPassed}/${this.rings.length}  +${400 + centreBonus}`, 2.6);
    }
    return EVENT_RING;
  }

  checkGround(dt) {
    const p = this.plane;
    const ground = Math.max(this.terrain.heightAt(p.x, p.z), WORLD.waterLevel);
    const r = WORLD.runway;
    const onStrip = Math.abs(p.x - r.x) < r.width / 2 + 6
      && Math.abs(p.z - r.z) < r.length / 2;
    const floor = onStrip ? r.elevation : ground;
    if (p.y > floor + 2.2) return 0;

    // Touchdown judgement: sink rate, speed, bank and alignment decide
    // between a greaser, a firm arrival, bent metal and a fireball.
    const headingErr = Math.abs(Math.atan2(Math.sin(p.heading), Math.cos(p.heading)));
    const aligned = headingErr < 0.32 || headingErr > Math.PI - 0.32;
    const sink = -p.vy;
    if (onStrip && aligned && Math.abs(p.bank) < 0.3) {
      if (sink > 9 || p.speed > 62) return this.crash('Slammed into the runway too hard.');
      p.y = r.elevation + 2.2;
      p.onGround = true;
      const quality = sink < 1.6 && p.speed < 40 ? 'Greaser!'
        : sink < 3.4 ? 'Smooth touchdown'
          : sink < 6 ? 'Firm arrival' : 'Heavy landing — the gear held';
      const damage = sink < 3.4 ? 0 : Math.round((sink - 3.4) * 7);
      p.hull = Math.max(1, p.hull - damage);
      this.landing = { quality, sink, speed: p.speed, damage };
      this.phase = 'landed';
      this.finishScore();
      return EVENT_LANDED;
    }
    if (sink > 7 || p.speed > 55 || Math.abs(p.bank) > 0.55) {
      return this.crash(onStrip
        ? 'Came in sideways and cartwheeled.'
        : 'Flew into the terrain.');
    }
    // A gentle forced landing in a field: survivable, no landing bonus.
    p.y = floor + 2.2;
    p.onGround = true;
    p.hull = Math.max(1, p.hull - 18);
    this.landing = { quality: 'Forced landing in a field', sink, speed: p.speed, damage: 18 };
    this.phase = 'landed';
    this.finishScore();
    return EVENT_LANDED;
  }

  crash(reason) {
    this.phase = 'crashed';
    this.crashReason = reason;
    this.plane.hull = 0;
    this.finishScore();
    return EVENT_CRASHED;
  }

  finishScore() {
    const p = this.plane;
    let bonus = 0;
    if (this.phase === 'landed') {
      bonus += 600;
      if (this.landing && this.landing.quality === 'Greaser!') bonus += 500;
      else if (this.landing && this.landing.quality === 'Smooth touchdown') bonus += 300;
      bonus += Math.round(p.fuel * 4);
      bonus += Math.round(p.hull * 3);
      if (this.allRingsDone) {
        const spare = Math.max(0, this.mission.parTime - this.time);
        bonus += Math.round(spare * 6);
      }
    }
    this.score += bonus;
    this.finalBonus = bonus;
    const s = this.score;
    this.grade = this.phase !== 'landed' ? '—'
      : s >= 5200 ? 'S' : s >= 4200 ? 'A' : s >= 3200 ? 'B' : s >= 2000 ? 'C' : 'D';
  }

  // Bearing and distance to whatever the pilot should aim at next.
  targetInfo() {
    const p = this.plane;
    const ring = this.nextRing;
    const tx = ring ? ring.x : WORLD.runway.x;
    const ty = ring ? ring.y : WORLD.runway.elevation + 60;
    const tz = ring ? ring.z : WORLD.runway.z - WORLD.runway.length / 2 + 120;
    const dx = tx - p.x;
    const dz = tz - p.z;
    const bearing = Math.atan2(dx, -dz);
    let rel = bearing - p.heading;
    rel = Math.atan2(Math.sin(rel), Math.cos(rel));
    return {
      x: tx, y: ty, z: tz,
      distance: Math.hypot(dx, ty - p.y, dz),
      relativeBearing: rel,
      isRunway: !ring,
    };
  }
}
