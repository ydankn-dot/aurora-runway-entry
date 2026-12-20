// Screenshot scenes behind ?shot=cover|cockpit|title|debrief. Each one puts
// the real simulation into a representative moment of a sortie — banked
// toward a gate, on final approach in the cockpit, the title over the
// valley, the debrief after a greaser — then steps the physics briefly so
// attitude, particles and instruments settle exactly as in play.

import { WORLD } from './config.js';

const NEUTRAL = { pitch: 0, roll: 0, throttleDelta: 0, boost: false };

function settle(world, seconds, controls = NEUTRAL) {
  const steps = Math.round(seconds * 60);
  for (let i = 0; i < steps; i += 1) world.step(1 / 60, controls);
}

export function stageShot(name, world, renderer) {
  if (name === 'cockpit') {
    world.reset(0);
    const p = world.plane;
    // All gates threaded, turning final for runway 36 in the last light.
    world.rings.forEach((ring) => { ring.passed = true; });
    world.ringsPassed = world.rings.length;
    world.score = 3420;
    world.time = 171;
    p.x = WORLD.runway.x + 26;
    p.y = WORLD.runway.elevation + 88;
    p.z = WORLD.runway.z + WORLD.runway.length / 2 + 470;
    p.heading = -0.045;
    p.bank = -0.14;
    p.pitch = -0.055;
    p.speed = 36;
    p.throttle = 0.34;
    p.fuel = 41;
    world.say('All gates threaded. Bring her home to runway 36.', 9);
    settle(world, 0.4, { ...NEUTRAL, roll: -0.12 });
    renderer.camera.snap = true;
    return { screen: 'flying', mode: 'cockpit', selected: 0 };
  }
  if (name === 'title') {
    world.reset(1);
    world.time = 138;
    // Park the tourer on the apron for the orbiting backdrop camera.
    const p = world.plane;
    p.x = WORLD.runway.x + 58;
    p.y = WORLD.runway.elevation + 2.2;
    p.z = WORLD.runway.z + 120;
    p.heading = 0.5;
    p.speed = 0;
    p.throttle = 0;
    return { screen: 'title', mode: 'chase', selected: 1 };
  }
  if (name === 'debrief') {
    world.reset(0);
    const p = world.plane;
    world.rings.forEach((ring) => { ring.passed = true; });
    world.ringsPassed = world.rings.length;
    world.score = 3560;
    world.time = 184;
    p.x = WORLD.runway.x;
    p.y = WORLD.runway.elevation + 2.2;
    p.z = WORLD.runway.z - 60;
    p.heading = 0;
    p.speed = 17;
    p.throttle = 0.08;
    p.fuel = 38;
    p.hull = 100;
    p.onGround = true;
    world.landing = { quality: 'Greaser!', sink: 1.1, speed: 33, damage: 0 };
    world.phase = 'landed';
    world.message = '';
    world.messageTime = 0;
    world.finishScore();
    renderer.camera.snap = true;
    return { screen: 'debrief', mode: 'chase', selected: 0 };
  }
  // Cover: chase view, banked toward the third amber gate over the river
  // bend, snow shoulders and aurora ahead, two gates already threaded.
  world.reset(0);
  const p = world.plane;
  world.time = 74;
  world.score = 1640;
  world.rings[0].passed = true;
  world.rings[1].passed = true;
  world.ringsPassed = 2;
  p.x = -150;
  p.y = 272;
  p.z = 560;
  p.heading = -0.72;
  p.bank = -0.46;
  p.pitch = 0.04;
  p.speed = 55;
  p.throttle = 0.82;
  p.fuel = 74;
  world.say('Gate 3 ahead — thread the amber ring.', 9);
  settle(world, 0.5, { ...NEUTRAL, roll: -0.38, pitch: 0.08 });
  // A short contrail so the frame has motion in it.
  for (let i = 0; i < 14; i += 1) {
    const back = 8 + i * 4.5;
    renderer.spawnParticle(
      [p.x - Math.sin(p.heading) * back, p.y - 1 - i * 0.5, p.z + Math.cos(p.heading) * back],
      [0, 0.4, 0], 1.9 - i * 0.07, '235,225,240', 0.4 + i * 0.05, -0.4,
    );
  }
  renderer.camera.snap = true;
  return { screen: 'flying', mode: 'chase', selected: 0 };
}
