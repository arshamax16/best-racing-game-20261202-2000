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
  };
}
