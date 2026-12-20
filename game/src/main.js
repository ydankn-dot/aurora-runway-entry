// Aurora Runway boot and game loop: title over the orbiting valley, three
// sorties of gate-threading and landing judgement, pause and debrief.
// Fixed-step simulation, rendering every animation frame.

import { STEP, MISSIONS } from './config.js';
import { World, EVENT_RING, EVENT_LANDED, EVENT_CRASHED, EVENT_STALL_WARN, EVENT_FUEL_WARN } from './world.js';
import { Renderer } from './render.js';
import { Input } from './input.js';
import { SoundBank } from './audio.js';
import { drawHud, drawCockpitGauges, drawTitle, drawDebrief, drawPause } from './hud.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const renderer = new Renderer(canvas);
const input = new Input(canvas);
const sound = new SoundBank();
const world = new World();

let screen = 'title';       // title | flying | paused | debrief
let mode = 'chase';         // chase | cockpit
let selected = 0;
let best = loadBest();
let debriefAt = 0;

function loadBest() {
  try {
    const raw = window.localStorage.getItem('aurora-runway-best');
    if (raw) return JSON.parse(raw);
  } catch (err) { /* private mode: best scores simply do not persist */ }
  return [0, 0, 0];
}

function saveBest() {
  try {
    window.localStorage.setItem('aurora-runway-best', JSON.stringify(best));
  } catch (err) { /* see loadBest */ }
}

function announce(text) {
  status.textContent = text;
}

function startSortie(index) {
  selected = index;
  world.reset(index);
  renderer.particles = [];
  renderer.camera.snap = true;
  screen = 'flying';
  sound.ensure();
  announce(`${MISSIONS[index].name}. ${MISSIONS[index].brief}`);
}

function finishSortie() {
  screen = 'debrief';
  debriefAt = performance.now();
  world.message = '';
  world.messageTime = 0;
  if (world.score > (best[world.missionIndex] || 0)) {
    best[world.missionIndex] = world.score;
    saveBest();
  }
  announce(world.phase === 'landed'
    ? `Sortie complete. Score ${world.score}, grade ${world.grade}.`
    : `Aircraft lost. ${world.crashReason} Score ${world.score}.`);
}

function handleEvents(events) {
  const p = world.plane;
  if (events & EVENT_RING) {
    sound.gateChime(world.ringsPassed);
    const ring = world.rings[world.ringsPassed - 1];
    if (ring) renderer.burst([ring.x, ring.y, ring.z], 42, '140,255,180', 17, 1.15, 1.7);
    announce(world.message);
  }
  if (events & (EVENT_STALL_WARN | EVENT_FUEL_WARN)) sound.warning();
  if (events & EVENT_LANDED) {
    sound.touchdown(world.landing && world.landing.damage > 14);
    renderer.burst([p.x, p.y - 1, p.z], 30, '225,215,200', 8, 1.3, 2.1);
    finishSortie();
  }
  if (events & EVENT_CRASHED) {
    sound.crash();
    renderer.burst([p.x, p.y + 2, p.z], 90, '255,150,70', 24, 1.8, 3);
    renderer.burst([p.x, p.y + 2, p.z], 50, '90,86,96', 13, 2.6, 3.6);
    finishSortie();
  }
}

function update(dt) {
  if (input.wasPressed('m')) {
    sound.setMuted(!sound.muted);
    world.say(sound.muted ? 'Sound off.' : 'Sound on.', 1.6);
  }
  if (input.wasPressed('i')) {
    input.invertPitch = !input.invertPitch;
    world.say(input.invertPitch ? 'Pitch inverted (stick style).' : 'Pitch normal (arcade style).', 2);
  }
  if (screen === 'title') {
    world.time += dt;
    if (input.wasPressed('1')) selected = 0;
    if (input.wasPressed('2')) selected = 1;
    if (input.wasPressed('3')) selected = 2;
    if (input.clicked) {
      const cardY = window.innerHeight * 0.36;
      if (input.clicked.y > cardY && input.clicked.y < cardY + 168) {
        const cardW = Math.min(330, window.innerWidth * 0.29);
        const totalW = cardW * 3 + 44;
        const startX = window.innerWidth / 2 - totalW / 2;
        const idx = Math.floor((input.clicked.x - startX) / (cardW + 22));
        if (idx >= 0 && idx < 3) {
          if (idx === selected) startSortie(idx);
          else selected = idx;
        }
      } else {
        startSortie(selected);
      }
    }
    if (input.wasPressed('enter')) startSortie(selected);
    renderer.camera.orbit(world.time);
    sound.update(world.plane, false);
    return;
  }
  if (screen === 'paused') {
    if (input.wasPressed('p', 'escape')) screen = 'flying';
    if (input.wasPressed('r')) startSortie(selected);
    sound.update(world.plane, false);
    return;
  }
  if (screen === 'debrief') {
    world.step(dt, { pitch: 0, roll: 0, throttleDelta: 0, boost: false });
    if (performance.now() - debriefAt > 500) {
      if (input.wasPressed('enter', 'r')) startSortie(selected);
      if (input.wasPressed('escape')) {
        screen = 'title';
        world.reset(selected);
      }
    }
    renderer.camera.follow(world.plane, 'chase', dt);
    sound.update(world.plane, false);
    return;
  }
  // Flying.
  if (input.wasPressed('p')) {
    screen = 'paused';
    return;
  }
  if (input.wasPressed('escape')) {
    screen = 'title';
    world.reset(selected);
    return;
  }
  if (input.wasPressed('r')) {
    startSortie(selected);
    return;
  }
  if (input.wasPressed('c')) {
    mode = mode === 'chase' ? 'cockpit' : 'chase';
    renderer.camera.snap = true;
    world.say(mode === 'cockpit' ? 'Cockpit view.' : 'Chase view.', 1.6);
  }
  const controls = input.controls();
  let remaining = dt;
  while (remaining > 0 && screen === 'flying') {
    const step = Math.min(STEP, remaining);
    handleEvents(world.step(step, controls));
    remaining -= step;
  }
  // Wingtip vapour in hard turns, exhaust haze at full throttle.
  const p = world.plane;
  if (Math.abs(p.bank) > 0.72 && p.speed > 42) {
    const side = p.bank > 0 ? -1 : 1;
    renderer.spawnParticle(
      [p.x + Math.cos(p.heading) * side * 10, p.y + 0.4, p.z + Math.sin(p.heading) * side * 10],
      [0, -0.5, 0], 0.85, '240,238,248', 1.15, -0.3,
    );
  }
  renderer.camera.follow(p, mode, dt);
  sound.update(p, true);
}

function draw(dt) {
  const ctx = renderer.ctx;
  const W = renderer.width;
  const H = renderer.height;
  renderer.draw(world, screen === 'title' ? 'chase' : mode, dt);
  if (screen === 'title') {
    drawTitle(ctx, W, H, selected, best);
  } else {
    drawHud(ctx, W, H, world, mode);
    if (mode === 'cockpit') drawCockpitGauges(ctx, W, H, world);
    if (screen === 'paused') drawPause(ctx, W, H);
    if (screen === 'debrief') drawDebrief(ctx, W, H, world, best[world.missionIndex]);
  }
}

// Screenshot scenes: stage one representative frame and hold it.
const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
if (shot) {
  const staged = stageShot(shot, world, renderer);
  screen = staged.screen;
  mode = staged.mode;
  selected = staged.selected;
  if (screen === 'title') renderer.camera.orbit(world.time);
  else renderer.camera.follow(world.plane, mode, 0);
  if (screen === 'debrief') debriefAt = performance.now();
  draw(0);
  window.__shotReady = true;
} else {
  world.reset(0);
  announce('Aurora Runway. Choose a sortie and press Enter to fly.');
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!shot) update(dt);
  draw(shot ? 0 : dt);
  input.endFrame();
  // A staged screenshot frame is held still: one render, no loop, so a
  // headless browser can capture it and exit.
  if (!shot) requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

window.addEventListener('resize', () => renderer.resize());
canvas.addEventListener('pointerdown', () => sound.ensure());
window.addEventListener('keydown', () => sound.ensure());
