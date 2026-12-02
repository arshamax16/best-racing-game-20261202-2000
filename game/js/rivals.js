// rivals.js — the three rival cars: they follow the racing line, brake for
// corners, and rubber-band gently so the field stays close all race.
// One job: the AI field the player races against.

import { sampleAtDistance } from './track.js';
import { buildCarMesh } from './car.js';

const RIVAL_DEFS = [
  { name: 'VEX', color: 0x19c2b8, lane: -3.4, skill: 0.97, wobble: 0.9 },
  { name: 'NOVA', color: 0x9b5cff, lane: 0.4, skill: 0.93, wobble: 1.3 },
  { name: 'JOLT', color: 0xa8e10c, lane: 3.6, skill: 0.89, wobble: 1.7 },
];

const RIVAL_TOP_SPEED = 56; // m/s — a touch under the player's top speed

export function createRivals(track, scene) {
  const rivals = RIVAL_DEFS.map((def, i) => {
    const { group } = buildCarMesh(def.color);
    scene.add(group);
    return {
      ...def, group,
      dist: 0, speed: 0, laneNow: def.lane,
      lap: 0, finished: false, finishTime: 0,
    };
  });

  // Grid slots just ahead of the player (player starts P4).
  function placeOnGrid() {
    rivals.forEach((r, i) => {
      r.dist = track.trackLength - 2 - i * 3.5;
      r.speed = 0; r.lap = 0; r.finished = false; r.finishTime = 0;
      r.laneNow = r.lane;
      syncRival(track, r, 0);
    });
  }

  function syncRival(track, r, time) {
    const s = sampleAtDistance(track.samples, track.trackLength, r.dist);
    const wob = Math.sin(time * r.wobble + r.lane * 7) * 0.7;
    const lane = r.laneNow + wob;
    const nx = -s.tan.z, nz = s.tan.x;
    r.group.position.set(
      s.pos.x + nx * lane,
      s.pos.y + 0.02,
      s.pos.z + nz * lane);
    r.group.rotation.y = Math.atan2(s.tan.x, s.tan.z);
  }

  // Corner speed from the curvature a little ahead of the car.
  function cornerTargetSpeed(track, r) {
    const ahead = sampleAtDistance(track.samples, track.trackLength, r.dist + 26);
    const further = sampleAtDistance(track.samples, track.trackLength, r.dist + 52);
    const turn = Math.abs(
      Math.atan2(ahead.tan.x, ahead.tan.z) - Math.atan2(further.tan.x, further.tan.z));
    const curve = Math.min(0.5, turn);
    return Math.max(20, RIVAL_TOP_SPEED * r.skill * (1 - curve * 1.6));
  }

  function update(dt, time, racing, playerTotal) {
    for (const r of rivals) {
      // Finished rivals cruise the cool-down lap at half pace (see target below).
      const target = racing ? cornerTargetSpeed(track, r) * (r.lap >= 3 ? 0.5 : 1) : 0;
      // Rubber-band: stay within ~90 m of the player so the field stays close.
      const gap = playerTotal - (r.lap * track.trackLength + r.dist);
      const band = gap > 90 ? 1.09 : gap < -90 ? 0.93 : 1;
      const want = target * band;
      r.speed += Math.max(-34 * dt, Math.min(24 * dt, want - r.speed));
      const prev = r.dist;
      r.dist += r.speed * dt;
      if (r.dist >= track.trackLength) {
        r.dist -= track.trackLength;
        r.lap += 1;
      }
      if (prev < track.trackLength && r.dist < prev) {
        // wrapped past the line — lap counted above via r.lap
      }
      r.laneNow += (r.lane - r.laneNow) * Math.min(1, dt * 0.8);
      syncRival(track, r, time);
    }
  }

  // Total race progress (m) for position ranking.
  function totalProgress(r) {
    return r.lap * track.trackLength + r.dist;
  }

  return { rivals, placeOnGrid, update, totalProgress };
}
