// audio.js — all sound is synthesised with WebAudio: engine hum, skid,
// boost whoosh and chimes. No audio files, no network. One job: sound.

export function createAudio() {
  let ctx = null, engineOsc = null, engineOsc2 = null, engineGain = null;
  let skidSrc = null, skidGain = null, skidFilter = null;
  let muted = false;
  let started = false;

  function ensure() {
    if (ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    // Engine: two detuned saws through a lowpass.
    engineOsc = ctx.createOscillator(); engineOsc.type = 'sawtooth';
    engineOsc2 = ctx.createOscillator(); engineOsc2.type = 'square';
    engineGain = ctx.createGain(); engineGain.gain.value = 0;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
    engineOsc.connect(lp); engineOsc2.connect(lp);
    lp.connect(engineGain); engineGain.connect(ctx.destination);
    engineOsc.start(); engineOsc2.start();
    // Skid: looped noise through a bandpass.
    const len = ctx.sampleRate * 1;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    skidSrc = ctx.createBufferSource(); skidSrc.buffer = buf; skidSrc.loop = true;
    skidFilter = ctx.createBiquadFilter(); skidFilter.type = 'bandpass'; skidFilter.frequency.value = 800; skidFilter.Q.value = 1.2;
    skidGain = ctx.createGain(); skidGain.gain.value = 0;
    skidSrc.connect(skidFilter); skidFilter.connect(skidGain); skidGain.connect(ctx.destination);
    skidSrc.start();
  }

  function beep(freq, dur, when = 0, type = 'sine', vol = 0.22) {
    if (!ctx || muted) return;
    const t = ctx.currentTime + when;
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(ctx.destination);
    o.start(t); o.stop(t + dur + 0.05);
  }

  return {
    // Call from a user gesture (the Start button).
    unlock() {
      ensure();
      if (ctx && ctx.state === 'suspended') ctx.resume();
      started = true;
    },
    setMuted(m) { muted = m; if (engineGain) engineGain.gain.value = 0; },
    get ready() { return started && !!ctx; },

    // Per-frame engine + skid levels. speedRatio 0..1, drifting bool, boosting bool.
    update(speedRatio, drifting, boosting, racing) {
      if (!ctx || muted) return;
      const t = ctx.currentTime;
      const base = 55 + speedRatio * 175;
      engineOsc.frequency.setTargetAtTime(base, t, 0.06);
      engineOsc2.frequency.setTargetAtTime(base * 1.494, t, 0.06);
      engineGain.gain.setTargetAtTime(racing ? 0.05 + speedRatio * 0.075 : 0, t, 0.1);
      skidGain.gain.setTargetAtTime(drifting ? 0.12 : 0, t, 0.08);
      if (boosting) skidFilter.frequency.setTargetAtTime(1600, t, 0.1);
      else skidFilter.frequency.setTargetAtTime(800, t, 0.1);
    },
    countdownBeep(final) {
      beep(final ? 880 : 440, final ? 0.5 : 0.18, 0, 'sine', 0.25);
    },
    lapChime() { beep(660, 0.14, 0, 'sine', 0.2); beep(990, 0.22, 0.12, 'sine', 0.2); },
    finishFanfare() {
      beep(523, 0.18, 0, 'triangle', 0.25); beep(659, 0.18, 0.16, 'triangle', 0.25);
      beep(784, 0.18, 0.32, 'triangle', 0.25); beep(1046, 0.4, 0.48, 'triangle', 0.28);
    },
    bump() { beep(110, 0.12, 0, 'sawtooth', 0.18); },
  };
}
