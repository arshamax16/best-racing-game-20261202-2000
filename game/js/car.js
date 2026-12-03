// car.js — the player car: its low-poly mesh and its arcade driving model.
// One job: how the player's car looks and how it moves.

// three.js is loaded as a classic script in index.html (vendored UMD build).
const THREE = window.THREE;
import { ROAD_HALF_WIDTH, nearestSample, onDirtShortcut, sampleAtDistance } from './track.js';

const TOP_SPEED = 60;          // m/s ≈ 216 km/h
const BOOST_TOP_SPEED = 74;    // m/s ≈ 266 km/h
const ACCEL = 26;
const BOOST_ACCEL = 36;
const BRAKE = 42;
const REVERSE_TOP = 12;
const GRASS_TOP = 22;
const DIRT_TOP = 30;
const WHEEL_BASE = 2.9;

// Build an original low-poly grand-tourer: long nose, cabin, rear wing.
export function buildCarMesh(bodyColor) {
  const car = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.32, metalness: 0.55 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x14141c, roughness: 0.6, metalness: 0.3 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x9fd8ff, roughness: 0.12, metalness: 0.7 });

  const body = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.55, 4.4), paint);
  body.position.y = 0.55; body.castShadow = true;
  car.add(body);

  const nose = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.34, 1.1), paint);
  nose.position.set(0, 0.42, 2.45); nose.castShadow = true;
  car.add(nose);

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.5, 1.9), glass);
  cabin.position.set(0, 1.02, -0.25); cabin.castShadow = true;
  car.add(cabin);

  const wing = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.08, 0.5), dark);
  wing.position.set(0, 1.18, -2.05); wing.castShadow = true;
  car.add(wing);
  for (const s of [-1, 1]) {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.42, 0.3), dark);
    strut.position.set(s * 0.7, 0.95, -2.05);
    car.add(strut);
  }

  const skirt = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.22, 3.6), dark);
  skirt.position.y = 0.28;
  car.add(skirt);

  // Headlights (emissive) and tail lights.
  const headMat = new THREE.MeshStandardMaterial({ color: 0xfff6c8, emissive: 0xffe9a0, emissiveIntensity: 0.9 });
  for (const s of [-1, 1]) {
    const h = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.08), headMat);
    h.position.set(s * 0.62, 0.55, 3.0);
    car.add(h);
  }
  const tailMat = new THREE.MeshStandardMaterial({ color: 0x550000, emissive: 0xff2222, emissiveIntensity: 1.4 });
  const tail = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.14, 0.08), tailMat);
  tail.position.set(0, 0.62, -2.21);
  car.add(tail);

  // Wheels.
  const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.3, 14);
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x0c0c0e, roughness: 0.9 });
  const hubGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.32, 10);
  const hubMat = new THREE.MeshStandardMaterial({ color: 0xb8bec8, roughness: 0.35, metalness: 0.8 });
  const wheels = [];
  for (const [wx, wz] of [[-0.95, 1.45], [0.95, 1.45], [-0.95, -1.45], [0.95, -1.45]]) {
    const w = new THREE.Group();
    const tyre = new THREE.Mesh(wheelGeo, wheelMat);
    tyre.rotation.z = Math.PI / 2; tyre.castShadow = true;
    const hub = new THREE.Mesh(hubGeo, hubMat);
    hub.rotation.z = Math.PI / 2;
    w.add(tyre); w.add(hub);
    w.position.set(wx, 0.36, wz);
    car.add(w); wheels.push(w);
  }

  // Headlight beams (switched on at night): a narrow cone floating just
  // above the road, so it reads as light in the air, not a white road.
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xfff2b0, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const beamGeo = new THREE.ConeGeometry(1.15, 11, 12, 1, true);
  beamGeo.rotateX(-Math.PI / 2); // cone points +Z (forward)
  beamGeo.translate(0, 0.35, 5.5);
  const beam = new THREE.Mesh(beamGeo, beamMat);
  car.add(beam);

  return { group: car, wheels, beamMat, headMat };
}

export function createPlayerCar(track, scene) {
  const { group, wheels, beamMat, headMat } = buildCarMesh(0xff6a1a);
  scene.add(group);

  const state = {
    group, wheels, beamMat, headMat,
    x: 0, z: 0, y: 0, heading: 0, speed: 0,
    steerVisual: 0, driftAmount: 0,
    boostMeter: 1, boosting: false,
    lastSample: 0, lateral: 0, lateralTrue: 0, offTrack: false, onDirt: false,
    wrongWay: false, spin: 0,
  };

  function placeAtDistance(dist, lane, alignDist) {
    const wrapped = ((dist % track.trackLength) + track.trackLength) % track.trackLength;
    const idx = Math.floor((wrapped / track.trackLength) * track.samples.length) % track.samples.length;
    const s = track.samples[idx];
    const nx = -s.tan.z, nz = s.tan.x;
    state.x = s.pos.x + nx * lane;
    state.z = s.pos.z + nz * lane;
    state.y = s.pos.y;
    // Heading usually follows the local tangent; pass alignDist to aim the
    // car at another point's tangent instead (the grid lines the cars up
    // with the start straight, not with the approach curve behind the line).
    const a = alignDist === undefined ? s : sampleAtDistance(track.samples, track.trackLength, alignDist);
    state.heading = Math.atan2(a.tan.x, a.tan.z);
    state.speed = 0;
    state.lastSample = idx;
    state.lateral = lane;
    syncMesh();
  }

  function syncMesh() {
    group.position.set(state.x, state.y + 0.02, state.z);
    group.rotation.y = state.heading + state.driftAmount;
    // Body lean: roll into corners, pitch under accel/brake.
    group.rotation.z = -state.steerVisual * 0.05;
    group.rotation.x = 0;
    const spin = state.speed * 0.016;
    for (const w of wheels) {
      w.children[0].rotation.x += spin;
      w.children[1].rotation.x += spin;
    }
  }

  function update(dt, input, racing) {
    if (!racing) { syncMesh(); return; }
    const near = nearestSample(track.samples, track.trackLength, state.x, state.z, state.lastSample);
    state.lastSample = near.index;
    state.lateral = near.lateral;
    state.onDirt = onDirtShortcut(track, state.x, state.z);
    state.offTrack = !state.onDirt && Math.abs(near.lateral) > ROAD_HALF_WIDTH - 0.4;

    const speedRatio = Math.min(1, Math.abs(state.speed) / TOP_SPEED);
    const grip = state.offTrack ? 0.5 : state.onDirt ? 0.65 : 1;

    // Boost: Shift drains the meter, refills slowly; costs handling.
    const wantBoost = input.boost && state.boostMeter > 0.05 && state.speed > 8;
    state.boosting = wantBoost;
    if (wantBoost) state.boostMeter = Math.max(0, state.boostMeter - dt * 0.45);
    else state.boostMeter = Math.min(1, state.boostMeter + dt * 0.06);

    const topSpeed = state.offTrack ? GRASS_TOP : state.onDirt ? DIRT_TOP : wantBoost ? BOOST_TOP_SPEED : TOP_SPEED;
    const accel = wantBoost ? BOOST_ACCEL : ACCEL;

    if (input.throttle) {
      state.speed += accel * dt * (1 - Math.max(0, state.speed) / topSpeed);
    } else if (input.brake) {
      if (state.speed > 0.5) state.speed -= BRAKE * dt;
      else state.speed = Math.max(-REVERSE_TOP, state.speed - ACCEL * 0.5 * dt);
    } else {
      // Coast + drag.
      state.speed -= state.speed * 0.35 * dt;
      if (Math.abs(state.speed) < 0.2) state.speed = 0;
    }
    if (state.speed > topSpeed) state.speed = Math.max(topSpeed, state.speed - 30 * dt);
    if (state.speed < -REVERSE_TOP) state.speed = -REVERSE_TOP;

    // Steering: the angle shrinks hard with speed — a full-lock turn at
    // 50 m/s would spin the car, so the wheel only asks for the angle the
    // track's corners actually need (turning radius ~40 m at top speed).
    // Drifting asks for a little more angle; boosting a little less.
    const drifting = input.drift && Math.abs(state.speed) > 10;
    const maxSteer = (0.5 / (1 + Math.abs(state.speed) * 0.12)) * (drifting ? 1.3 : 1) * (wantBoost ? 0.85 : 1);
    const steerTarget = input.steer * maxSteer;
    state.steerVisual += (steerTarget - state.steerVisual) * Math.min(1, dt * 8);
    const turnRate = (state.steerVisual / Math.max(0.35, WHEEL_BASE)) * state.speed * grip * (drifting ? 0.75 : 1);
    // FIX (3 Dec): steering was inverted — positive steer (D / ArrowRight)
    // INCREASED the heading, but with forward = (sin h, cos h) and the
    // chase camera behind the car, increasing the heading swings the nose
    // toward screen LEFT. D must DECREASE the heading to turn right
    // (the camera look-ahead and body roll already assumed D = right).
    state.heading -= turnRate * dt;
    if (drifting) {
      state.speed -= Math.abs(state.speed) * 0.25 * dt;
      // Drift yaw mirrors the heading fix: steering right (steerVisual > 0)
      // must yaw the nose right of the velocity, i.e. a NEGATIVE offset.
      state.driftAmount += (-state.steerVisual * 0.55 - state.driftAmount) * Math.min(1, dt * 6);
    } else {
      state.driftAmount *= Math.max(0, 1 - dt * 6);
    }

    const fx = Math.sin(state.heading), fz = Math.cos(state.heading);
    state.x += fx * state.speed * dt;
    state.z += fz * state.speed * dt;

    // Walls: a CONTINUOUS lateral constraint, not a suggestion. The old
    // clamp sat at ROAD_HALF_WIDTH + 2.4 — past the wall's inner face
    // (wall centreline +2.6, half-thickness 0.25) — so the car centre could
    // sit on the wall line, straddle the 0.9 m wall and grind along its top
    // at 0–5 km/h while speed *= 0.7 fired every substep. The car now stops
    // with its outer edge flush to the wall's inner face and can never get
    // on top of it or past it:
    //   limit = 7 (road) + 2.6 (wall centreline) - 0.25 (wall half-thick)
    //         - 0.95 (car half-width) - 0.1 (margin) = 8.3.
    // FIX (3 Dec, round 2): the round-1 clamp still leaked at the dirt
    // shortcut, two ways. (1) The old chord ran within ~11 m of the
    // centreline for ~26 m at each end, so the dirt capsule swallowed the
    // wall line over both stretches and the blanket on-dirt skip let a car
    // scraping the wall straight through onto the grass. The chord ends
    // now sit on the road (track.js) so the dirt only meets the wall at two
    // ~6 m gates. A car that slips through a gate lands on the dirt strip
    // (a designed surface, never the grass) and can drive the shortcut or
    // steer back to the road; the gates are the price of an enterable
    // shortcut — a truly continuous wall would make the strip unreachable.
    // (2) The clamp decided on the windowed nearest sample, whose lateral
    // reads far too small off-track inside a tight curve — so a car that
    // did get out could sit on the grass with the clamp never firing. The
    // clamp now decides on the TRUE lateral from a full scan; lastSample
    // stays windowed so lap logic keeps its continuity.
    const WALL_LATERAL = ROAD_HALF_WIDTH + 1.3; // 8.3 m from centreline
    const after = nearestSample(track.samples, track.trackLength, state.x, state.z, state.lastSample);
    state.lastSample = after.index;
    const afterFull = nearestSample(track.samples, track.trackLength, state.x, state.z, state.lastSample, true);
    state.lateralTrue = afterFull.lateral;
    // The dirt shortcut is the ONE gap in the wall: the dirt strip crosses
    // the wall line at its two ends (see track.js), and a car on the strip
    // passes through there onto the dirt, as designed. Everywhere else the
    // wall holds. The gap is only ~6 m of track at each end now (the old
    // chord left ~26 m open at each end), and a car that leaves the strip
    // is clamped back the moment it touches grass — the full-scan lateral
    // above makes that hold even off-track inside a tight curve.
    // Recompute onDirt AFTER the move: the value above is from the
    // pre-move position, and a car that steps off the dirt mid-substep
    // would otherwise get one free substep past the wall (lat 8.4-9.0)
    // before the clamp notices. With the fresh value the clamp fires the
    // instant the car leaves the strip.
    state.onDirt = onDirtShortcut(track, state.x, state.z);
    if (!state.onDirt && Math.abs(afterFull.lateral) > WALL_LATERAL) {
      const s = afterFull.sample;
      const nx = -s.tan.z, nz = s.tan.x;
      const side = Math.sign(afterFull.lateral);
      state.x = s.pos.x + nx * side * WALL_LATERAL + s.tan.x * afterFull.along;
      state.z = s.pos.z + nz * side * WALL_LATERAL + s.tan.z * afterFull.along;
      // Outward speed across the wall (signed lateral velocity).
      const fx = Math.sin(state.heading), fz = Math.cos(state.heading);
      const outward = (fx * nx + fz * nz) * side * state.speed;
      const tangentHeading = Math.atan2(s.tan.x, s.tan.z);
      if (outward > 1.5) {
        // Bounce: reflect the heading across the track tangent so the car
        // comes off the wall instead of grinding along it, and keep most of
        // its speed (one hit costs ~38%, not 30% per substep).
        state.heading = 2 * tangentHeading - state.heading;
        state.speed *= 0.62;
      } else {
        // Sliding along the wall: ease the heading toward the tangent.
        let dh = tangentHeading - state.heading;
        while (dh > Math.PI) dh -= 2 * Math.PI;
        while (dh < -Math.PI) dh += 2 * Math.PI;
        state.heading += dh * 0.05;
      }
    }

    // Wrong way: moving against the track direction.
    const sNow = track.samples[state.lastSample];
    const forwardDot = Math.sin(state.heading) * sNow.tan.x + Math.cos(state.heading) * sNow.tan.z;
    state.wrongWay = state.speed > 6 && forwardDot < -0.25;
    state.y = sNow.pos.y;
    syncMesh();
  }

  function resetToTrack() {
    const s = track.samples[state.lastSample];
    const nx = -s.tan.z, nz = s.tan.x;
    state.x = s.pos.x; state.z = s.pos.z; state.y = s.pos.y;
    state.heading = Math.atan2(s.tan.x, s.tan.z);
    state.speed = 0; state.driftAmount = 0; state.steerVisual = 0;
    syncMesh();
  }

  return { state, placeAtDistance, update, resetToTrack, syncMesh };
}
