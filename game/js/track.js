// track.js — the Duskline Ridge circuit: spline, road ribbon, kerbs,
// start/finish gantry, gates, the dirt shortcut, and progress lookup.
// One job: everything about WHERE the race happens.

// three.js is loaded as a classic script in index.html (vendored UMD build);
// the modules below read it off the window global.
const THREE = window.THREE;

export const ROAD_HALF_WIDTH = 7;
export const SAMPLE_COUNT = 900;
export const TOTAL_LAPS = 3;

// Closed ridge loop: a start straight, a hairpin bulge, S-curves and a climb
// to the ridge top, then a downhill sweep back to the straight.
const CONTROL_POINTS = [
  [0, 0, 0], [140, 0, 0], [230, 30, 4], [270, 100, 9], [230, 170, 13],
  [150, 190, 10], [60, 160, 7], [20, 210, 12], [-60, 230, 22], [-150, 200, 19],
  [-210, 130, 12], [-200, 40, 6], [-140, -30, 2], [-60, -40, 0],
];

const GATE_FRACTIONS = [0.35, 0.60, 0.85]; // must be crossed in order for a lap to count

// The dirt shortcut chord across the hairpin: from the road edge at the
// hairpin entry to the centreline at the exit after it. It saves distance
// but the dirt is slow and the tyre stacks bite. It rejoins ~23 m before
// the first gate, so laps still count.
// FIX (3 Dec, round 2): the old chord endpoints sat ~11 m off the
// centreline, so the chord ran within ~11 m of the centreline for ~26 m at
// each end — and the dirt capsule (3.6 m) swallowed the wall line (8.3 m)
// over both stretches, so the wall clamp (skipped on dirt) let the car
// straight through the wall. Both ends now sit ON the road and the chord
// crosses the wall line steeply, so the dirt only meets the wall at two
// ~6 m gates: the designed shortcut entries.
const SHORTCUT_A = new THREE.Vector3(217.2, 0, 29.1); // road edge, hairpin entry (dist ~225)
const SHORTCUT_B = new THREE.Vector3(214.8, 0, 178.9); // centreline, hairpin exit (dist ~420)

function makeCheckerTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 32;
  const g = c.getContext('2d');
  for (let y = 0; y < 2; y++) for (let x = 0; x < 8; x++) {
    g.fillStyle = (x + y) % 2 ? '#111' : '#fff';
    g.fillRect(x * 16, y * 16, 16, 16);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeBannerTexture() {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#160a2e'; g.fillRect(0, 0, 1024, 128);
  g.fillStyle = '#ff7a1a'; g.fillRect(0, 0, 1024, 10); g.fillRect(0, 118, 1024, 10);
  // FIX (3 Dec, round 2): the 64px text measured 961px on the 1024px
  // canvas — it fits, but it spans 12.7 m of the 13.5 m banner, so the
  // "DU" sits 0.4 m from the banner's left edge and the left post (seen at
  // an angle from the grid) covers it. At 48px the text is 721px / 9.5 m,
  // centred with ~2 m of banner clear on each side, so the full
  // "DUSKLINE RIDGE GP • FINISH" reads from the grid.
  g.fillStyle = '#ffd24d'; g.font = '900 48px Arial, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('DUSKLINE RIDGE GP  •  FINISH', 512, 66);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function makeAsphaltTexture() {
  // Dark near-black asphalt with lighter/darker speckle and two faint
  // darker tyre bands, so the road reads as tarmac, not flat colour.
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#232529'; g.fillRect(0, 0, 128, 128);
  // Tyre bands (darker, along the driving direction = canvas Y).
  g.fillStyle = 'rgba(0,0,0,0.22)';
  g.fillRect(28, 0, 22, 128); g.fillRect(78, 0, 22, 128);
  for (let i = 0; i < 900; i++) {
    const v = Math.random();
    g.fillStyle = v < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.28)';
    g.fillRect(Math.random() * 128, Math.random() * 128, 1.6, 1.6);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeDashTexture() {
  const c = document.createElement('canvas');
  c.width = 16; c.height = 64;
  const g = c.getContext('2d');
  // Transparent background: only the white dash is drawn.
  g.clearRect(0, 0, 16, 64);
  g.fillStyle = '#fff'; g.fillRect(0, 0, 16, 34);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping;
  return t;
}

function ribbonGeometry(curve, samples, halfWidth, vRepeat) {
  const pos = new Float32Array((samples + 1) * 2 * 3);
  const uv = new Float32Array((samples + 1) * 2 * 2);
  const idx = [];
  const p = new THREE.Vector3(); const tan = new THREE.Vector3();
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    curve.getPointAt(t, p); curve.getTangentAt(t, tan);
    const nx = -tan.z, nz = tan.x; // left normal in XZ
    const o = i * 6;
    pos[o] = p.x + nx * halfWidth; pos[o + 1] = p.y + 0.02; pos[o + 2] = p.z + nz * halfWidth;
    pos[o + 3] = p.x - nx * halfWidth; pos[o + 4] = p.y + 0.02; pos[o + 5] = p.z - nz * halfWidth;
    const uvo = i * 4;
    uv[uvo] = 0; uv[uvo + 1] = t * vRepeat; uv[uvo + 2] = 1; uv[uvo + 3] = t * vRepeat;
    if (i < samples) {
      const a = i * 2;
      // FIX (3 Dec): the old winding (a, a+1, a+2 / a+1, a+3, a+2) faced
      // DOWN — the ribbon was backface-culled from above, so the road was
      // invisible and the green ground plane showed through instead. This
      // order faces UP.
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

export function createTrack(scene) {
  const pts = CONTROL_POINTS.map(([x, z, y]) => new THREE.Vector3(x, y, z));
  const curve = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.5);

  // Dense samples for ribbon, kerbs, lookup and length.
  const samples = [];
  let trackLength = 0;
  const p = new THREE.Vector3(); const tan = new THREE.Vector3();
  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const t = i / SAMPLE_COUNT;
    curve.getPointAt(t, p); curve.getTangentAt(t, tan);
    const prev = samples[i - 1];
    if (prev) trackLength += p.distanceTo(prev.pos);
    samples.push({ pos: p.clone(), tan: tan.clone(), dist: trackLength });
  }
  trackLength += samples[0].pos.distanceTo(samples[SAMPLE_COUNT - 1].pos);
  for (const s of samples) s.frac = s.dist / trackLength;

  // --- Road ribbon: dark asphalt, unmistakably not grass ---
  // FIX (3 Dec): the ribbon winding faced down (see ribbonGeometry), so the
  // road mesh was culled and the green ground showed through — the road
  // LOOKED green. With the winding fixed the road is visible again; it is
  // also darkened to near-black asphalt with a speckle texture so it reads
  // as tarmac against the green grass at a glance.
  const roadMat = new THREE.MeshStandardMaterial({ map: makeAsphaltTexture(), roughness: 0.94, metalness: 0.02 });
  const road = new THREE.Mesh(ribbonGeometry(curve, 600, ROAD_HALF_WIDTH, 160), roadMat);
  road.receiveShadow = true;
  scene.add(road);

  // --- Centre dashed line ---
  const dashMat = new THREE.MeshBasicMaterial({ map: makeDashTexture(), transparent: true });
  const dashGeo = ribbonGeometry(curve, 600, 0.35, 90);
  const dash = new THREE.Mesh(dashGeo, dashMat);
  dash.position.y = 0.03;
  scene.add(dash);

  // --- Edge lines ---
  for (const side of [-1, 1]) {
    const edge = new THREE.Mesh(edgeRibbon(curve, side),
      new THREE.MeshBasicMaterial({ color: 0xf5f0e6 }));
    edge.position.y = 0.02;
    scene.add(edge);
  }

  // --- Kerbs: instanced red/white blocks along both edges ---
  const kerbGeo = new THREE.BoxGeometry(1.1, 0.22, 3.2);
  const kerbMat = new THREE.MeshStandardMaterial({ roughness: 0.8 });
  const kerbCount = Math.floor(trackLength / 6.4) * 2;
  const kerbs = new THREE.InstancedMesh(kerbGeo, kerbMat, kerbCount);
  const m4 = new THREE.Matrix4(); const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0); const col = new THREE.Color();
  let ki = 0;
  for (let d = 0; d < trackLength; d += 6.4) {
    for (const side of [-1, 1]) {
      const s = sampleAtDistance(samples, trackLength, d);
      const nx = -s.tan.z, nz = s.tan.x;
      const px = s.pos.x + nx * side * (ROAD_HALF_WIDTH + 0.55);
      const pz = s.pos.z + nz * side * (ROAD_HALF_WIDTH + 0.55);
      q.setFromAxisAngle(up, Math.atan2(s.tan.x, s.tan.z));
      m4.compose(new THREE.Vector3(px, s.pos.y + 0.1, pz), q, new THREE.Vector3(1, 1, 1));
      kerbs.setMatrixAt(ki, m4);
      col.setHex(Math.floor(d / 6.4) % 2 ? 0xd92626 : 0xf2ede2);
      kerbs.setColorAt(ki, col);
      ki++;
    }
  }
  kerbs.count = ki;
  kerbs.instanceMatrix.needsUpdate = true;
  if (kerbs.instanceColor) kerbs.instanceColor.needsUpdate = true;
  scene.add(kerbs);

  // --- Start / finish line + gantry ---
  const s0 = samples[0];
  const nx0 = -s0.tan.z, nz0 = s0.tan.x;
  const lineGeo = new THREE.PlaneGeometry(ROAD_HALF_WIDTH * 2, 2.4);
  const line = new THREE.Mesh(lineGeo, new THREE.MeshBasicMaterial({ map: makeCheckerTexture() }));
  line.rotation.x = -Math.PI / 2;
  line.rotation.z = Math.atan2(s0.tan.x, s0.tan.z);
  line.position.set(s0.pos.x, s0.pos.y + 0.06, s0.pos.z);
  scene.add(line);

  // FIX (3 Dec, round 2): the posts stood at lateral +/-8.6 m — between the
  // road edge (7 m) and the wall (9.6 m) — so the left post blocked the
  // driving line at the finish line and covered the banner text, and the
  // car (clamped to 8.3 m, half-width 0.95 m) clipped its base. The posts
  // now stand OUTSIDE the wall (wall centreline 9.6 m, outer face 9.85 m),
  // so nothing stands on the road and the full banner is visible.
  // NOTE the frame: the posts are children of the gantry GROUP, whose
  // rotation aligns local +z with the tangent — so in the group's local
  // frame the lateral axis is local X, and a post belongs at
  // (side * GANTRY_HALF, 3.75, 0). The old code set the local position
  // from the WORLD normal (nx0, nz0), which at the line (tangent ~+x)
  // is (0, 1) — so the posts landed at local (0, 3.75, +/-8.6), i.e. 8.6 m
  // FORE and AFT of the line on the CENTRELINE, standing on the road.
  // That is the pillar the playtest hit; moving the number to 11.0 alone
  // only pushed it further along the road.
  const GANTRY_HALF = ROAD_HALF_WIDTH + 4.0; // 11.0 m from the centreline
  const gantry = new THREE.Group();
  const postMat = new THREE.MeshStandardMaterial({ color: 0x241a3d, roughness: 0.6, metalness: 0.4 });
  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.9, 7.5, 0.9), postMat);
    post.position.set(side * GANTRY_HALF, 3.75, 0);
    post.castShadow = true;
    gantry.add(post);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(GANTRY_HALF * 2 + 0.9, 1.1, 1.0), postMat);
  beam.position.y = 7.2; beam.castShadow = true;
  gantry.add(beam);
  const banner = new THREE.Mesh(new THREE.PlaneGeometry(13.5, 1.7),
    new THREE.MeshBasicMaterial({ map: makeBannerTexture() }));
  banner.position.set(0, 5.9, 0.55);
  gantry.add(banner);
  const bannerBack = banner.clone();
  bannerBack.rotation.y = Math.PI; bannerBack.position.z = -0.55;
  gantry.add(bannerBack);
  // Countdown lights on the gantry beam.
  const lightGeo = new THREE.SphereGeometry(0.34, 12, 10);
  const gantryLights = [];
  for (let i = -1; i <= 1; i++) {
    const lm = new THREE.MeshStandardMaterial({ color: 0x330000, emissive: 0x550000, emissiveIntensity: 1 });
    const l = new THREE.Mesh(lightGeo, lm);
    l.position.set(i * 1.3, 6.6, 0.6);
    gantry.add(l); gantryLights.push(lm);
  }
  gantry.position.set(s0.pos.x, s0.pos.y, s0.pos.z);
  gantry.rotation.y = Math.atan2(s0.tan.x, s0.tan.z);
  scene.add(gantry);

  // --- Dirt shortcut strip: a ribbon along the chord, following the
  // elevation of the track at each end so it sits on the terrain. ---
  const yAt = (x, z) => {
    let best = samples[0], bestD = Infinity;
    for (let i = 0; i < samples.length; i += 2) {
      const s = samples[i];
      const d = (s.pos.x - x) ** 2 + (s.pos.z - z) ** 2;
      if (d < bestD) { bestD = d; best = s; }
    }
    return best.pos.y;
  };
  const yA = yAt(SHORTCUT_A.x, SHORTCUT_A.z), yB = yAt(SHORTCUT_B.x, SHORTCUT_B.z);
  const dirtGeo = (() => {
    const segs = 24;
    const pos = new Float32Array((segs + 1) * 2 * 3);
    const idx = [];
    const dx = SHORTCUT_B.x - SHORTCUT_A.x, dz = SHORTCUT_B.z - SHORTCUT_A.z;
    const len = Math.hypot(dx, dz);
    const nx = -dz / len, nz = dx / len; // across the chord
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const cx = SHORTCUT_A.x + dx * t, cz = SHORTCUT_A.z + dz * t;
      const cy = yA + (yB - yA) * t + 0.06;
      const o = i * 6;
      pos[o] = cx + nx * 3.5; pos[o + 1] = cy; pos[o + 2] = cz + nz * 3.5;
      pos[o + 3] = cx - nx * 3.5; pos[o + 4] = cy; pos[o + 5] = cz - nz * 3.5;
      if (i < segs) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } // faces UP (see ribbonGeometry fix)
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  })();
  const dirt = new THREE.Mesh(dirtGeo, new THREE.MeshStandardMaterial({ color: 0x8a6a42, roughness: 1 }));
  dirt.receiveShadow = true;
  scene.add(dirt);
  const tyreGeo = new THREE.CylinderGeometry(0.55, 0.55, 0.5, 12);
  const tyreMat = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.95 });
  const tyreSpots = [
    [SHORTCUT_A.x - 3.5, SHORTCUT_A.z + 2, yA], [SHORTCUT_A.x + 3.5, SHORTCUT_A.z - 1, yA],
    [SHORTCUT_B.x - 3.5, SHORTCUT_B.z - 2, yB], [SHORTCUT_B.x + 3.5, SHORTCUT_B.z + 1, yB],
  ];
  for (const [tx, tz, ty] of tyreSpots) {
    const stack = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const t = new THREE.Mesh(tyreGeo, tyreMat);
      t.position.y = 0.25 + i * 0.5; t.castShadow = true;
      stack.add(t);
    }
    stack.position.set(tx, ty, tz);
    scene.add(stack);
  }

  // --- Barriers: low walls just outside the kerbs ---
  // FIX (3 Dec): segments were 3.2 m long on a 3.2 m pitch, so on curves
  // the straight boxes left wedge gaps the car could slip into; they are
  // now 3.6 m long (overlapping on straights, gap-free on curves) and
  // 1.1 m tall so the barrier reads as a wall the car cannot climb.
  const wallGeo = new THREE.BoxGeometry(0.5, 1.1, 3.6);
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x8f96a8, roughness: 0.7, metalness: 0.2 });
  const wallCount = Math.floor(trackLength / 3.2) * 2;
  const walls = new THREE.InstancedMesh(wallGeo, wallMat, wallCount);
  let wi = 0;
  for (let d = 0; d < trackLength; d += 3.2) {
    for (const side of [-1, 1]) {
      const s = sampleAtDistance(samples, trackLength, d);
      const nx = -s.tan.z, nz = s.tan.x;
      q.setFromAxisAngle(up, Math.atan2(s.tan.x, s.tan.z));
      m4.compose(
        new THREE.Vector3(s.pos.x + nx * side * (ROAD_HALF_WIDTH + 2.6), s.pos.y + 0.55, s.pos.z + nz * side * (ROAD_HALF_WIDTH + 2.6)),
        q, new THREE.Vector3(1, 1, 1));
      walls.setMatrixAt(wi++, m4);
    }
  }
  walls.count = wi;
  walls.instanceMatrix.needsUpdate = true;
  scene.add(walls);

  return {
    curve, samples, trackLength, gantryLights,
    gates: GATE_FRACTIONS.map((f) => f * trackLength),
    shortcut: { a: SHORTCUT_A, b: SHORTCUT_B },
  };
}

function edgeRibbon(curve, side) {
  const samples = 600;
  const pos = new Float32Array((samples + 1) * 2 * 3);
  const idx = [];
  const p = new THREE.Vector3(); const tan = new THREE.Vector3();
  const off = ROAD_HALF_WIDTH - 0.35; const w = 0.35;
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    curve.getPointAt(t, p); curve.getTangentAt(t, tan);
    const nx = -tan.z, nz = tan.x;
    const o = i * 6;
    pos[o] = p.x + nx * side * (off - w); pos[o + 1] = p.y + 0.04; pos[o + 2] = p.z + nz * side * (off - w);
    pos[o + 3] = p.x + nx * side * (off + w); pos[o + 4] = p.y + 0.04; pos[o + 5] = p.z + nz * side * (off + w);
    if (i < samples) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } // faces UP (see ribbonGeometry fix)
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

// Sample (position + tangent) at an arc-length distance along the track.
export function sampleAtDistance(samples, trackLength, dist) {
  const d = ((dist % trackLength) + trackLength) % trackLength;
  const approx = Math.floor((d / trackLength) * samples.length);
  let best = approx, bestD = Infinity;
  for (let i = approx - 3; i <= approx + 3; i++) {
    const j = ((i % samples.length) + samples.length) % samples.length;
    const dd = Math.abs(samples[j].dist - d);
    if (dd < bestD) { bestD = dd; best = j; }
  }
  return { ...samples[best], index: best };
}

// Nearest sample to a world position; searches around the last index first.
// FIX (3 Dec, round 2): the +/-30-sample window can return a sample tens of
// metres away when the car is off the track inside a tight curve (the true
// closest point sits outside the window), and the lateral projected onto
// that sample's normal then reads far too small — so a car that did get off
// the track could sit on the grass with the wall clamp never firing. Pass
// full=true to search every sample: the lateral is then the true distance
// to the centreline. The car physics uses the full scan for the wall clamp;
// lap logic keeps the windowed search (its continuity matters there).
export function nearestSample(samples, trackLength, x, z, lastIndex, full = false) {
  const total = samples.length;
  const search = (from, span) => {
    let best = from, bestD = Infinity;
    for (let k = -span; k <= span; k++) {
      const j = ((from + k) % total + total) % total;
      const s = samples[j];
      const dx = s.pos.x - x, dz = s.pos.z - z;
      const dd = dx * dx + dz * dz;
      if (dd < bestD) { bestD = dd; best = j; }
    }
    return { index: best, distSq: bestD };
  };
  let r;
  if (full) {
    // True nearest sample: a straight scan of all 900 samples.
    let best = 0, bestD = Infinity;
    for (let j = 0; j < total; j++) {
      const s = samples[j];
      const dx = s.pos.x - x, dz = s.pos.z - z;
      const dd = dx * dx + dz * dz;
      if (dd < bestD) { bestD = dd; best = j; }
    }
    r = { index: best, distSq: bestD };
  } else {
    r = search(lastIndex, 30);
    if (r.distSq > 900) r = search(lastIndex, total / 2); // lost: full scan
  }
  const s = samples[r.index];
  const dx = x - s.pos.x, dz = z - s.pos.z;
  const lateral = dx * -s.tan.z + dz * s.tan.x; // signed: + is left of travel
  const along = dx * s.tan.x + dz * s.tan.z;
  return { index: r.index, sample: s, lateral, along, dist: Math.sqrt(r.distSq) };
}

// Distance from a world point to the dirt-shortcut chord (segment A-B).
// FIX (3 Dec, round 2): the wall clamp's shortcut gap needs this directly —
// the car turning onto the dirt needs a little more room than the 3.6 m
// driving tube where the chord meets the road (the road curves away from
// the chord, so the car is ~4.5 m from the chord by the time it reaches the
// wall line), while mid-chord the car must be clamped the moment it leaves
// the tube, so it can never roam onto the grass.
export function distToDirtChord(track, x, z) {
  const { a, b } = track.shortcut;
  const abx = b.x - a.x, abz = b.z - a.z;
  const lenSq = abx * abx + abz * abz;
  let t = ((x - a.x) * abx + (z - a.z) * abz) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const cx = a.x + abx * t, cz = a.z + abz * t;
  const dx = x - cx, dz = z - cz;
  return Math.sqrt(dx * dx + dz * dz);
}

// Is a world point on the dirt shortcut strip? (point-to-segment test)
export function onDirtShortcut(track, x, z) {
  return distToDirtChord(track, x, z) < 3.6;
}
