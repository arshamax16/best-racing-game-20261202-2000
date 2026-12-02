// scenery.js — the world around the circuit: terrain, pines, ridge mountains,
// the start straight grandstand, floodlights, and the sky that dies from
// golden hour into night as the laps pass. One job: the look of the place.

// three.js is loaded as a classic script in index.html (vendored UMD build).
const THREE = window.THREE;

// Deterministic pseudo-random so the world is identical every run.
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createScenery(scene, track) {
  const rand = mulberry32(20261202);

  // --- Terrain: a big rolling ground plane, flattened into a shelf just
  // below the road wherever it runs near the circuit. ---
  const groundGeo = new THREE.PlaneGeometry(900, 700, 48, 36);
  groundGeo.rotateX(-Math.PI / 2);
  const gp = groundGeo.attributes.position;
  const trackYAt = (x, z) => {
    let best = track.samples[0], bestD = Infinity;
    for (let i = 0; i < track.samples.length; i += 3) {
      const s = track.samples[i];
      const d = (s.pos.x - x) ** 2 + (s.pos.z - z) ** 2;
      if (d < bestD) { bestD = d; best = s; }
    }
    return { dist: Math.sqrt(bestD), y: best.pos.y };
  };
  for (let i = 0; i < gp.count; i++) {
    const x = gp.getX(i), z = gp.getZ(i) + 60;
    let lift = Math.sin(x * 0.012) * 3.2 + Math.cos(z * 0.017) * 2.6 + Math.sin((x + z) * 0.008) * 2.0;
    lift = lift * 0.55 - 0.75;
    const near = trackYAt(x, z);
    if (near.dist < 28) {
      // Blend the rolling hills down to a shelf 0.7 m below the road.
      const t = Math.max(0, (near.dist - 12) / 16);
      const shelf = near.y - 0.7;
      lift = shelf + (lift - shelf) * t * t * (3 - 2 * t);
    }
    gp.setY(i, lift);
  }
  groundGeo.computeVertexNormals();
  const ground = new THREE.Mesh(groundGeo,
    new THREE.MeshStandardMaterial({ color: 0x4a6b35, roughness: 1 }));
  ground.position.set(0, -0.35, 60);
  ground.receiveShadow = true;
  scene.add(ground);

  // --- Pines: instanced cones + trunks scattered outside the road ---
  const pineCount = 150;
  const trunkGeo = new THREE.CylinderGeometry(0.22, 0.34, 1.6, 6);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5a3d24, roughness: 1 });
  const coneGeo = new THREE.ConeGeometry(1.7, 4.6, 8);
  const coneMat = new THREE.MeshStandardMaterial({ color: 0x1e4d2a, roughness: 1 });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, pineCount);
  const cones = new THREE.InstancedMesh(coneGeo, coneMat, pineCount);
  const m4 = new THREE.Matrix4(); const q = new THREE.Quaternion(); const up = new THREE.Vector3(0, 1, 0);
  const s0 = new THREE.Vector3();
  let placed = 0, guard = 0;
  while (placed < pineCount && guard++ < 4000) {
    const x = (rand() - 0.5) * 760;
    const z = (rand() - 0.5) * 600 + 60;
    // Keep clear of the road and the flattened shelf: at least 28 m out.
    const near = nearestSampleDist(track, x, z);
    if (near < 28) continue;
    const scale = 0.8 + rand() * 1.1;
    const y = Math.sin(x * 0.012) * 3.2 * 0.55 + Math.cos(z * 0.017) * 2.6 * 0.55 - 0.75;
    q.setFromAxisAngle(up, rand() * Math.PI * 2);
    m4.compose(s0.set(x, y + 0.8 * scale, z), q, new THREE.Vector3(scale, scale, scale));
    trunks.setMatrixAt(placed, m4);
    m4.compose(s0.set(x, y + (1.6 + 2.0) * scale, z), q, new THREE.Vector3(scale, scale, scale));
    cones.setMatrixAt(placed, m4);
    placed++;
  }
  trunks.count = placed; cones.count = placed;
  trunks.instanceMatrix.needsUpdate = true; cones.instanceMatrix.needsUpdate = true;
  trunks.castShadow = true; cones.castShadow = true;
  scene.add(trunks); scene.add(cones);

  // --- Ridge mountains on the horizon ---
  const mountainMat = new THREE.MeshStandardMaterial({ color: 0x5d4a7a, roughness: 1, flatShading: true });
  const mountains = new THREE.Group();
  const peaks = [[-380, -260, 150, 120], [380, -240, 170, 130], [-420, 320, 140, 110], [420, 330, 160, 125], [0, -380, 190, 140], [-60, 420, 150, 115]];
  for (const [mx, mz, h, r] of peaks) {
    const peak = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), mountainMat);
    peak.position.set(mx, h / 2 - 6, mz);
    mountains.add(peak);
  }
  scene.add(mountains);

  // --- Grandstand beside the start straight ---
  const stand = new THREE.Group();
  const standMat = new THREE.MeshStandardMaterial({ color: 0x8a7fb8, roughness: 0.85 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(46, 2.5, 12), standMat);
  base.position.y = 1.25; base.castShadow = true;
  stand.add(base);
  for (let row = 0; row < 4; row++) {
    const bench = new THREE.Mesh(new THREE.BoxGeometry(46, 0.9, 1.8),
      new THREE.MeshStandardMaterial({ color: row % 2 ? 0xff7a1a : 0x2a1a4d, roughness: 0.8 }));
    bench.position.set(0, 3.2 + row * 1.1, -3.6 + row * 1.6);
    bench.castShadow = true;
    stand.add(bench);
  }
  const roof = new THREE.Mesh(new THREE.BoxGeometry(48, 0.5, 13),
    new THREE.MeshStandardMaterial({ color: 0x2a1a4d, roughness: 0.7, metalness: 0.3 }));
  roof.position.set(0, 8.6, 0);
  stand.add(roof);
  // Crowd dots.
  const crowdGeo = new THREE.SphereGeometry(0.32, 6, 5);
  const crowdMat = new THREE.MeshStandardMaterial({ color: 0xffd24d, roughness: 0.9 });
  const crowd = new THREE.InstancedMesh(crowdGeo, crowdMat, 90);
  const cc = new THREE.Color();
  let ci = 0;
  for (let row = 0; row < 4 && ci < 90; row++) {
    for (let k = 0; k < 24 && ci < 90; k++) {
      if (rand() < 0.25) continue;
      m4.compose(s0.set(-21 + k * 1.85, 3.9 + row * 1.1, -3.6 + row * 1.6), q.identity(), new THREE.Vector3(1, 1, 1));
      crowd.setMatrixAt(ci, m4);
      cc.setHSL(rand(), 0.75, 0.6);
      crowd.setColorAt(ci, cc);
      ci++;
    }
  }
  crowd.count = ci;
  crowd.instanceMatrix.needsUpdate = true;
  if (crowd.instanceColor) crowd.instanceColor.needsUpdate = true;
  stand.add(crowd);
  stand.position.set(6, 0, -26);
  stand.rotation.y = 0;
  scene.add(stand);

  // --- Floodlight poles along the start straight ---
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x3a3f4a, roughness: 0.6, metalness: 0.5 });
  const lampMat = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xffe9a0, emissiveIntensity: 0.15 });
  const floodLamps = [];
  for (const [fx, fz] of [[-40, -20], [80, -20], [170, -20], [-40, 20], [80, 20], [170, 20]]) {
    const pole = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.26, 11, 8), poleMat);
    shaft.position.y = 5.5; shaft.castShadow = true;
    pole.add(shaft);
    const head = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.8, 0.6), lampMat.clone());
    head.position.y = 11;
    pole.add(head);
    floodLamps.push(head.material);
    pole.position.set(fx, 0, fz);
    scene.add(pole);
  }

  // --- Sky dome (gradient shader), sun disc, stars ---
  const skyUniforms = {
    topColor: { value: new THREE.Color(0x3d348b) },
    horizonColor: { value: new THREE.Color(0xff8c42) },
    offset: { value: 12 },
    exponent: { value: 0.8 },
  };
  const skyMat = new THREE.ShaderMaterial({
    uniforms: skyUniforms,
    side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: `varying vec3 vWorldPosition;
      void main() { vec4 wp = modelMatrix * vec4(position, 1.0); vWorldPosition = wp.xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec3 topColor; uniform vec3 horizonColor; uniform float offset; uniform float exponent;
      varying vec3 vWorldPosition;
      void main() { float h = normalize(vWorldPosition + vec3(0.0, offset, 0.0)).y;
        gl_FragColor = vec4(mix(horizonColor, topColor, pow(max(h, 0.0), exponent)), 1.0); }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(850, 24, 16), skyMat);
  scene.add(sky);

  const sunMat = new THREE.MeshBasicMaterial({ color: 0xffd24d, fog: false });
  const sun = new THREE.Mesh(new THREE.CircleGeometry(26, 24), sunMat);
  sun.position.set(-420, 150, -520);
  sun.lookAt(0, 60, 0);
  scene.add(sun);

  // Stars (visible at night).
  const starGeo = new THREE.BufferGeometry();
  const starPos = new Float32Array(420 * 3);
  for (let i = 0; i < 420; i++) {
    const a = rand() * Math.PI * 2, e = rand() * Math.PI * 0.45 + 0.08;
    const r = 800;
    starPos[i * 3] = Math.cos(a) * Math.cos(e) * r;
    starPos[i * 3 + 1] = Math.sin(e) * r;
    starPos[i * 3 + 2] = Math.sin(a) * Math.cos(e) * r;
  }
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, transparent: true, opacity: 0, fog: false, sizeAttenuation: false });
  const stars = new THREE.Points(starGeo, starMat);
  scene.add(stars);

  // --- Lights ---
  const hemi = new THREE.HemisphereLight(0xffd9b0, 0x2e4a2a, 0.85);
  scene.add(hemi);
  const sunLight = new THREE.DirectionalLight(0xffb36b, 1.6);
  sunLight.position.set(-180, 190, -260);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(1024, 1024);
  sunLight.shadow.camera.left = -160; sunLight.shadow.camera.right = 160;
  sunLight.shadow.camera.top = 160; sunLight.shadow.camera.bottom = -160;
  sunLight.shadow.camera.far = 800;
  scene.add(sunLight);

  return { hemi, sunLight, skyUniforms, sun, sunMat, stars, starMat, floodLamps };
}

function nearestSampleDist(track, x, z) {
  let best = Infinity;
  for (let i = 0; i < track.samples.length; i += 4) {
    const s = track.samples[i];
    const dx = s.pos.x - x, dz = s.pos.z - z;
    const d = dx * dx + dz * dz;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

// Time-of-day palettes: golden hour (lap 1) -> deep dusk (lap 2) -> night (lap 3).
export const DAY_PHASES = [
  {
    top: 0x3d348b, horizon: 0xff8c42, fog: 0xe8836b, sun: 0xffd24d,
    hemiSky: 0xffd9b0, hemiGround: 0x2e4a2a, hemiInt: 0.85, sunInt: 1.6, sunColor: 0xffb36b,
    stars: 0, lamps: 0.15, beams: 0,
  },
  {
    top: 0x241a4d, horizon: 0xe85d3d, fog: 0x9c5a72, sun: 0xff9a3d,
    hemiSky: 0xc98a9a, hemiGround: 0x1e2e22, hemiInt: 0.6, sunInt: 0.9, sunColor: 0xff8a4d,
    stars: 0.25, lamps: 0.7, beams: 0,
  },
  {
    top: 0x070a1e, horizon: 0x1c1440, fog: 0x141233, sun: 0x8a7fb8,
    hemiSky: 0x4a5588, hemiGround: 0x0e1420, hemiInt: 0.5, sunInt: 0.25, sunColor: 0x8a9ac8,
    stars: 1, lamps: 2.2, beams: 0.22,
  },
];

export function applyDayPhase(scenery, phase, t) {
  const a = DAY_PHASES[Math.min(phase, 2)];
  const b = DAY_PHASES[Math.min(phase + 1, 2)];
  const mix = (ca, cb) => new THREE.Color(ca).lerp(new THREE.Color(cb), t);
  scenery.skyUniforms.topColor.value.copy(mix(a.top, b.top));
  scenery.skyUniforms.horizonColor.value.copy(mix(a.horizon, b.horizon));
  scenery.sunMat.color.copy(mix(a.sun, b.sun));
  scenery.hemi.color.copy(mix(a.hemiSky, b.hemiSky));
  scenery.hemi.groundColor.copy(mix(a.hemiGround, b.hemiGround));
  scenery.hemi.intensity = a.hemiInt + (b.hemiInt - a.hemiInt) * t;
  scenery.sunLight.intensity = a.sunInt + (b.sunInt - a.sunInt) * t;
  scenery.sunLight.color.copy(mix(a.sunColor, b.sunColor));
  scenery.starMat.opacity = a.stars + (b.stars - a.stars) * t;
  const lampInt = a.lamps + (b.lamps - a.lamps) * t;
  for (const lm of scenery.floodLamps) lm.emissiveIntensity = lampInt;
  return a.beams + (b.beams - a.beams) * t;
}
