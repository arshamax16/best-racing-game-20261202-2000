// main.js — boot, game loop and race state for Duskline Ridge GP.
// One job: tie the modules together and run the race.

// three.js is loaded as a classic script in index.html (vendored UMD build).
const THREE = window.THREE;
import { createTrack, TOTAL_LAPS, nearestSample, sampleAtDistance } from './track.js';
import { createPlayerCar } from './car.js';
import { createRivals } from './rivals.js';
import { createScenery, applyDayPhase } from './scenery.js';
import { createHud, formatTime } from './hud.js';
import { createAudio } from './audio.js';
import { createInput, wireButton } from './input.js';

const KMH = 3.6;
const COUNTDOWN_MS = 3000;

function buildRenderer() {
  // Antialias off and a 1024 shadow map: the game must also run well under
  // software rendering, where MSAA + a 2048 PCFSoft map cost several fps.
  const renderer = new THREE.WebGLRenderer({ antialias: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  document.getElementById('game-root').appendChild(renderer.domElement);
  return renderer;
}

function main() {
  const renderer = buildRenderer();
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xe8836b, 140, 780);
  const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 2000);

  const track = createTrack(scene);
  const scenery = createScenery(scene, track);
  const player = createPlayerCar(track, scene);
  const rivals = createRivals(track, scene);
  const hud = createHud();
  hud.initMinimap(track.samples, track.shortcut);
  const audio = createAudio();
  const input = createInput();

  const clock = new THREE.Clock();
  const camPos = new THREE.Vector3(0, 8, -14);
  const camLook = new THREE.Vector3();

  // --- Race state ---
  const race = {
    state: 'menu', // menu | countdown | racing | finished
    raceTime: 0, lapStartTime: 0, countdownLeft: 0, lastCount: 4,
    lap: 1, lapsCompleted: 0, gatesPassed: 0, crossedOnce: false,
    lapTimes: [], bestLap: null, lastLap: null,
    position: 4, dayPhase: 0, paused: false,
    finishTime: 0, finishPosition: 4,
  };
  let prevSpeed = 0;

  function placeGrid() {
    rivals.placeOnGrid();
    // Grid on the approach to the line, but aimed down the start straight.
    player.placeAtDistance(track.trackLength - 12.5, 1.5, 0);
    player.state.speed = 0;
    race.lap = 1; race.lapsCompleted = 0; race.gatesPassed = 0; race.crossedOnce = false;
    race.lapTimes = []; race.bestLap = null; race.lastLap = null;
    race.raceTime = 0; race.lapStartTime = 0; race.position = 4; race.dayPhase = 0;
    race.finishTime = 0;
    hud.setLap(1, TOTAL_LAPS);
    hud.setPosition(4, 4);
    hud.setTimes(null, null, 0);
    hud.setMessage('DUSKLINE RIDGE GP');
    hud.setWrongWay(false);
    applyDayPhase(scenery, 0, 0);
    scene.fog.color.setHex(0xe8836b);
    player.state.beamMat.opacity = 0;
  }

  function startRace() {
    audio.unlock();
    hud.hideMenu(); hud.hideResults(); hud.showHud();
    race.state = 'countdown';
    race.countdownLeft = COUNTDOWN_MS;
    race.lastCount = 4;
    placeGrid();
  }

  function finishRace() {
    race.state = 'finished';
    race.finishTime = race.raceTime;
    race.finishPosition = race.position;
    audio.finishFanfare();
    hud.setMessage('FINISH!');
    const title = `P${race.finishPosition} — FINISH`;
    const line = `Total ${formatTime(race.finishTime)}  ·  Best lap ${formatTime(race.bestLap)}  ·  ${race.lapTimes.length} laps on the ridge`;
    setTimeout(() => hud.showResults(title, line), 900);
  }

  function playerTotal() {
    const near = nearestSample(track.samples, track.trackLength, player.state.x, player.state.z, player.state.lastSample);
    return race.lapsCompleted * track.trackLength + near.sample.dist;
  }

  function updateLapLogic(dt) {
    const near = nearestSample(track.samples, track.trackLength, player.state.x, player.state.z, player.state.lastSample);
    const dist = near.sample.dist;
    const prev = updateLapLogic.prevDist ?? dist;
    updateLapLogic.prevDist = dist;

    // Gates must be crossed in order.
    if (race.gatesPassed < track.gates.length) {
      const gate = track.gates[race.gatesPassed];
      if (prev < gate && dist >= gate) {
        race.gatesPassed++;
        if (race.gatesPassed === track.gates.length) hud.setMessage('ALL GATES — PUSH!');
      }
    }
    // Start/finish line crossing (forward wrap).
    if (prev > track.trackLength * 0.9 && dist < track.trackLength * 0.1) {
      if (!race.crossedOnce) {
        race.crossedOnce = true;
        race.lapStartTime = race.raceTime;
        hud.setMessage('LAP 1 — GO!');
      } else if (race.gatesPassed === track.gates.length) {
        const lapTime = race.raceTime - race.lapStartTime;
        race.lapTimes.push(lapTime);
        race.lastLap = lapTime;
        if (race.bestLap === null || lapTime < race.bestLap) race.bestLap = lapTime;
        race.lapStartTime = race.raceTime;
        race.gatesPassed = 0;
        race.lapsCompleted++;
        audio.lapChime();
        if (race.lap >= TOTAL_LAPS) { finishRace(); return; }
        race.lap++;
        hud.setLap(race.lap, TOTAL_LAPS);
        hud.setMessage(race.lap === TOTAL_LAPS ? 'FINAL LAP — NIGHT FALLS' : `LAP ${race.lap}`);
      } else {
        race.gatesPassed = 0;
        hud.setMessage('MISSED A GATE — LAP NOT COUNTED');
      }
    }
  }

  function updatePosition() {
    const pTotal = playerTotal();
    const totals = rivals.rivals.map((r) => rivals.totalProgress(r));
    let pos = 1;
    for (const t of totals) if (t > pTotal) pos++;
    race.position = pos;
    hud.setPosition(pos, 4);
  }

  function updateCamera(dt) {
    const p = player.state;
    const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
    const speedRatio = Math.min(1, Math.abs(p.speed) / 60);
    const back = 12.5 + speedRatio * 3;
    const up = 3.4 + speedRatio * 0.7;
    const desired = new THREE.Vector3(p.x - fx * back, p.y + up, p.z - fz * back);
    camPos.lerp(desired, Math.min(1, dt * 5.5));
    // Look ahead into the corner: shift the look point with steering.
    const lookX = p.x + fx * 18 + -fz * p.steerVisual * 5;
    const lookZ = p.z + fz * 18 + fx * p.steerVisual * 5;
    camLook.lerp(new THREE.Vector3(lookX, p.y + 1.3, lookZ), Math.min(1, dt * 7));
    // Small shake off-track or boosting.
    if (p.offTrack || p.boosting) {
      const s = p.offTrack ? 0.14 : 0.06;
      camPos.x += (Math.random() - 0.5) * s;
      camPos.y += (Math.random() - 0.5) * s;
    }
    camera.position.copy(camPos);
    camera.lookAt(camLook);
    camera.fov += ((62 + speedRatio * 13) - camera.fov) * Math.min(1, dt * 3);
    camera.updateProjectionMatrix();
  }

  function updateDayPhase(dt) {
    const target = Math.min(TOTAL_LAPS - 1, race.lap - 1);
    race.dayPhase += Math.max(-dt * 0.25, Math.min(dt * 0.25, target - race.dayPhase));
    const beams = applyDayPhase(scenery, Math.floor(race.dayPhase), race.dayPhase - Math.floor(race.dayPhase));
    player.state.beamMat.opacity = beams;
    // Fog follows the horizon colour.
    scene.fog.color.copy(scenery.skyUniforms.horizonColor.value);
  }

  function tick() {
    requestAnimationFrame(tick);
    // Fixed-step simulation: split the real elapsed time into 1/60 s steps
    // (at most 30 per frame) so the car behaves the same at 60 fps on a GPU
    // and at a few fps under software rendering. The countdown runs on real
    // time so it always lasts 3 seconds.
    const rawDt = Math.min(clock.getDelta(), 0.5);
    const simDt = Math.min(rawDt, 0.5);
    const steps = Math.max(1, Math.round(simDt * 60));
    const sdt = simDt / steps;
    const time = clock.elapsedTime;

    if (input.take('KeyM')) audio.setMuted(input.toggleMute());
    if (input.take('Escape') && race.state === 'racing') {
      race.paused = !race.paused;
      hud.setMessage(race.paused ? 'PAUSED — ESC TO RESUME' : 'DUSKLINE RIDGE GP');
    }
    if (input.take('KeyR') && (race.state === 'racing' || race.state === 'countdown')) {
      player.resetToTrack();
    }
    if (input.take('Enter') && race.state === 'finished') startRace();

    if (race.state === 'countdown') {
      race.countdownLeft -= rawDt * 1000;
      const n = Math.ceil(race.countdownLeft / 1000);
      if (n !== race.lastCount && n > 0) {
        race.lastCount = n;
        hud.setCountdown(String(n));
        audio.countdownBeep(false);
      }
      if (race.countdownLeft <= 0) {
        race.state = 'racing';
        race.raceTime = 0; race.lapStartTime = 0;
        updateLapLogic.prevDist = undefined;
        hud.setCountdown('GO!');
        audio.countdownBeep(true);
        setTimeout(() => hud.setCountdown(null), 700);
        setTimeout(() => hud.setMessage('LAP 1 — GO!'), 700);
      }
      // Rev the engine on the grid.
      audio.update(input.throttle ? 0.25 : 0.08, false, false, true);
      hud.drawMinimap(player.state.x, player.state.z, rivals.rivals);
      updateCamera(rawDt);
      renderer.render(scene, camera);
      return;
    }

    if (race.state === 'racing' && !race.paused) {
      race.raceTime += simDt;
      for (let i = 0; i < steps; i++) {
        player.update(sdt, input, true);
        rivals.update(sdt, time, true, playerTotal());
      }
      updateLapLogic();
      updatePosition();
      updateDayPhase(rawDt);

      // Wall bump sound.
      if (Math.abs(player.state.speed) < Math.abs(prevSpeed) - 14) audio.bump();
      prevSpeed = player.state.speed;

      // HUD.
      hud.setSpeed(Math.abs(player.state.speed) * KMH);
      hud.setBoost(player.state.boostMeter);
      hud.setTimes(race.lastLap, race.bestLap, race.raceTime);
      hud.setWrongWay(player.state.wrongWay);
      hud.drawMinimap(player.state.x, player.state.z, rivals.rivals);
      const near = nearestSample(track.samples, track.trackLength, player.state.x, player.state.z, player.state.lastSample);
      const toLine = (track.trackLength - near.sample.dist) % track.trackLength;
      hud.setFinishDistance(toLine);
      if (race.crossedOnce && race.gatesPassed < track.gates.length) {
        hud.setMessage(race.lap === TOTAL_LAPS ? 'FINAL LAP' : `LAP ${race.lap}`);
      }
      audio.update(Math.min(1, Math.abs(player.state.speed) / 60), input.drift && Math.abs(player.state.speed) > 10, player.state.boosting, true);
    } else if (race.state === 'finished') {
      player.update(sdt, input, false);
      rivals.update(sdt, time, false, playerTotal());
      updateDayPhase(rawDt);
      audio.update(0, false, false, false);
    } else if (race.state === 'menu') {
      // Slow attract orbit around the start straight.
      const a = time * 0.08;
      camera.position.set(Math.sin(a) * 55, 26, Math.cos(a) * 55 - 10);
      camera.lookAt(60, 2, 40);
      renderer.render(scene, camera);
      return;
    }

    if (!race.paused) updateCamera(rawDt);
    renderer.render(scene, camera);
  }

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  wireButton('start-button', startRace);
  wireButton('restart-button', startRace);

  // Debug / screenshot-driver hook: live race state, read-only except start().
  window.__game = {
    get state() {
      const near = nearestSample(track.samples, track.trackLength, player.state.x, player.state.z, player.state.lastSample);
      return {
        phase: race.state, racing: race.state === 'racing', finished: race.state === 'finished',
        speedKmh: Math.abs(player.state.speed) * KMH, lap: race.lap, position: race.position,
        progressDist: near.sample.dist, progressFrac: near.sample.dist / track.trackLength,
        x: player.state.x, z: player.state.z, heading: player.state.heading,
        lateral: near.lateral, lateralTrue: player.state.lateralTrue, offTrack: player.state.offTrack, boost: player.state.boostMeter,
        raceTime: race.raceTime, gatesPassed: race.gatesPassed, lapTimes: [...race.lapTimes],
        trackLength: track.trackLength,
      };
    },
    start: startRace,
    // Freeze / resume the simulation without touching the HUD message, so
    // a screenshot can capture the exact frame a moment was reached at.
    freeze() { race.paused = true; },
    resume() { race.paused = false; },
    // Lookahead helpers for an external driver / playtest harness.
    aimAhead(meters) {
      const near = nearestSample(track.samples, track.trackLength, player.state.x, player.state.z, player.state.lastSample);
      const s = sampleAtDistance(track.samples, track.trackLength, near.sample.dist + meters);
      return { x: s.pos.x, z: s.pos.z };
    },
    turnAhead() {
      const near = nearestSample(track.samples, track.trackLength, player.state.x, player.state.z, player.state.lastSample);
      const a = sampleAtDistance(track.samples, track.trackLength, near.sample.dist + 20);
      const b = sampleAtDistance(track.samples, track.trackLength, near.sample.dist + 60);
      return Math.atan2(b.tan.x, b.tan.z) - Math.atan2(a.tan.x, a.tan.z);
    },
  };

  placeGrid();
  hud.showMenu();
  tick();
}

try {
  main();
} catch (err) {
  const menu = document.getElementById('menu');
  if (menu) {
    menu.innerHTML = '<div class="menu-card"><h1>WEBGL UNAVAILABLE</h1>' +
      '<p class="menu-sub">This game needs WebGL. Please open it in desktop Chrome.</p></div>';
  }
  console.error(err);
}
