// hud.js — the DOM heads-up display: lap, position, speed, boost, timing.
// One job: everything the player reads while driving.

export function formatTime(seconds) {
  if (seconds === null || seconds === undefined || !isFinite(seconds)) return '--:--.---';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}

export function createHud() {
  const el = (id) => document.getElementById(id);
  const lapNow = el('lap-now'), posNow = el('pos-now'), speedNow = el('speed-now');
  const boostFill = el('boost-fill'), message = el('race-message');
  const timeLast = el('time-last'), timeBest = el('time-best'), timeTotal = el('time-total');
  const finishChip = el('finish-chip'), finishDist = el('finish-dist');
  const countdownEl = el('countdown'), wrongWayEl = el('wrong-way');
  const hud = el('hud'), menu = el('menu'), results = el('results');

  // --- Minimap (canvas, bottom-right of the HUD) ---
  // Pre-renders the track polyline + dirt shortcut to an offscreen canvas
  // once; drawMinimap blits it and plots the four cars each frame.
  const minimapCanvas = el('minimap');
  const mmCtx = minimapCanvas ? minimapCanvas.getContext('2d') : null;
  let mmBase = null, mmToXY = null;

  function initMinimap(samples, shortcut) {
    if (!mmCtx) return;
    const W = minimapCanvas.width, H = minimapCanvas.height, pad = 8;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const s of samples) {
      if (s.pos.x < minX) minX = s.pos.x;
      if (s.pos.x > maxX) maxX = s.pos.x;
      if (s.pos.z < minZ) minZ = s.pos.z;
      if (s.pos.z > maxZ) maxZ = s.pos.z;
    }
    if (shortcut) {
      for (const p of [shortcut.a, shortcut.b]) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.z < minZ) minZ = p.z;
        if (p.z > maxZ) maxZ = p.z;
      }
    }
    const scale = Math.min((W - pad * 2) / (maxX - minX), (H - pad * 2) / (maxZ - minZ));
    const offX = pad + ((W - pad * 2) - (maxX - minX) * scale) / 2;
    const offY = pad + ((H - pad * 2) - (maxZ - minZ) * scale) / 2;
    mmToXY = (x, z) => [offX + (x - minX) * scale, offY + (maxZ - z) * scale];
    mmBase = document.createElement('canvas');
    mmBase.width = W; mmBase.height = H;
    const c = mmBase.getContext('2d');
    // Dirt shortcut first (under the road), brown dashed.
    if (shortcut) {
      const [ax, ay] = mmToXY(shortcut.a.x, shortcut.a.z);
      const [bx, by] = mmToXY(shortcut.b.x, shortcut.b.z);
      c.strokeStyle = '#b07a3a'; c.lineWidth = 3; c.setLineDash([5, 4]);
      c.beginPath(); c.moveTo(ax, ay); c.lineTo(bx, by); c.stroke();
      c.setLineDash([]);
    }
    // Road: dark outline, then a light asphalt line.
    const trace = (width, style) => {
      c.strokeStyle = style; c.lineWidth = width; c.lineJoin = 'round'; c.lineCap = 'round';
      c.beginPath();
      samples.forEach((s, i) => {
        const [x, y] = mmToXY(s.pos.x, s.pos.z);
        if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
      });
      c.closePath(); c.stroke();
    };
    trace(7, '#12081f');
    trace(5, '#c9c9d6');
    // Start/finish tick at sample 0.
    const [sx, sy] = mmToXY(samples[0].pos.x, samples[0].pos.z);
    c.fillStyle = '#ffffff';
    c.fillRect(sx - 2, sy - 5, 4, 10);
  }

  function drawMinimap(playerX, playerZ, rivals) {
    if (!mmCtx || !mmBase) return;
    const W = minimapCanvas.width, H = minimapCanvas.height;
    mmCtx.clearRect(0, 0, W, H);
    mmCtx.drawImage(mmBase, 0, 0);
    const dot = (x, z, r, fill, ring) => {
      const [cx, cy] = mmToXY(x, z);
      mmCtx.beginPath(); mmCtx.arc(cx, cy, r, 0, Math.PI * 2);
      mmCtx.fillStyle = fill; mmCtx.fill();
      if (ring) { mmCtx.lineWidth = 1.5; mmCtx.strokeStyle = ring; mmCtx.stroke(); }
    };
    for (const r of rivals || []) {
      const hex = `#${r.color.toString(16).padStart(6, '0')}`;
      dot(r.group.position.x, r.group.position.z, 3.5, hex, '#ffffff');
    }
    dot(playerX, playerZ, 5, '#ff7a1a', '#ffffff');
  }

  let lastMessage = '';

  return {
    showHud() { hud.classList.remove('hidden'); },
    hideHud() { hud.classList.add('hidden'); },
    showMenu() { menu.classList.remove('hidden'); results.classList.add('hidden'); },
    hideMenu() { menu.classList.add('hidden'); },
    showResults(title, line) {
      el('results-title').textContent = title;
      el('results-line').textContent = line;
      results.classList.remove('hidden');
    },
    hideResults() { results.classList.add('hidden'); },

    setLap(lap, total) { lapNow.textContent = String(Math.min(lap, total)); },
    setPosition(pos, total) { posNow.textContent = `P${pos}`; },
    setSpeed(kmh) { speedNow.textContent = String(Math.round(kmh)); },
    setBoost(frac) { boostFill.style.width = `${Math.round(frac * 100)}%`; },
    setTimes(last, best, total) {
      timeLast.textContent = formatTime(last);
      timeBest.textContent = formatTime(best);
      timeTotal.textContent = formatTime(total);
    },
    setMessage(text) {
      if (text === lastMessage) return;
      lastMessage = text;
      message.textContent = text;
    },
    setFinishDistance(meters) {
      if (meters === null || meters > 300) { finishChip.classList.add('hidden'); return; }
      finishChip.classList.remove('hidden');
      finishDist.textContent = `${Math.round(meters)}m`;
    },
    setCountdown(text) {
      if (text === null) { countdownEl.classList.add('hidden'); return; }
      countdownEl.classList.remove('hidden');
      countdownEl.textContent = text;
    },
    setWrongWay(on) { wrongWayEl.classList.toggle('hidden', !on); },
    initMinimap,
    drawMinimap,
  };
}
