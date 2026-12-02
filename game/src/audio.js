// Synthesised sound, no audio files: an engine hum that follows speed, countdown
// beeps, a boost whoosh, a scrape, an oil-spin slide, lap chimes and a finish
// fanfare. Everything runs through one master gain so M can mute it all.

/** Create the sound engine. Call ensure() from a user gesture first. */
export function createAudio() {
  let context = null;
  let master = null;
  let engineOscA = null;
  let engineOscB = null;
  let engineGain = null;
  let muted = false;
  let started = false;

  /** Build the AudioContext and the always-on engine voice (called on first gesture). */
  function ensure() {
    if (context) {
      if (context.state === 'suspended') context.resume();
      return;
    }
    try {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return;
      context = new Ctor();
      master = context.createGain();
      master.gain.value = muted ? 0 : 0.5;
      master.connect(context.destination);
      engineOscA = context.createOscillator();
      engineOscA.type = 'sawtooth';
      engineOscB = context.createOscillator();
      engineOscB.type = 'square';
      engineGain = context.createGain();
      engineGain.gain.value = 0;
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      engineOscA.connect(filter);
      engineOscB.connect(filter);
      filter.connect(engineGain);
      engineGain.connect(master);
      engineOscA.start();
      engineOscB.start();
    } catch {
      context = null;
    }
  }

  /** A short tone: frequency, seconds, shape and volume. */
  function tone(freq, seconds, type, volume, when = 0, slideTo = 0) {
    if (!context || !master) return;
    const start = context.currentTime + when;
    const osc = context.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), start + seconds);
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, start + seconds);
    osc.connect(gain);
    gain.connect(master);
    osc.start(start);
    osc.stop(start + seconds + 0.05);
  }

  /** Filtered noise for whooshes and scrapes. */
  function noise(seconds, volume, fromFreq, toFreq) {
    if (!context || !master) return;
    const start = context.currentTime;
    const length = Math.max(1, Math.floor(context.sampleRate * seconds));
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
    const source = context.createBufferSource();
    source.buffer = buffer;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(fromFreq, start);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, toFreq), start + seconds);
    const gain = context.createGain();
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + seconds);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    source.start(start);
    source.stop(start + seconds);
  }

  /** Engine note that follows the car's speed (0..1) and whether it is racing. */
  function engine(speedRatio, racing) {
    if (!context || !engineOscA || !engineGain) return;
    const target = racing ? 0.05 + speedRatio * 0.075 : 0;
    engineGain.gain.setTargetAtTime(target, context.currentTime, 0.08);
    const freq = 55 + speedRatio * 165;
    engineOscA.frequency.setTargetAtTime(freq, context.currentTime, 0.06);
    engineOscB.frequency.setTargetAtTime(freq * 1.5, context.currentTime, 0.06);
  }

  function beep() { tone(880, 0.12, 'sine', 0.25); }
  function go() { tone(1318, 0.35, 'sine', 0.3); tone(659, 0.35, 'triangle', 0.2, 0.02); }
  function boost() { noise(0.5, 0.35, 400, 3200); }
  function scrape() { noise(0.18, 0.3, 900, 300); }
  function spin() { tone(520, 0.5, 'sawtooth', 0.18, 0, 130); }
  function lap() { tone(1046, 0.12, 'triangle', 0.25); tone(1568, 0.2, 'triangle', 0.22, 0.1); }
  function gameOver() {
    [523, 659, 784, 1046].forEach((freq, i) => tone(freq, 0.28, 'triangle', 0.22, i * 0.14));
  }
  function start() {
    if (started) return;
    started = true;
    tone(392, 0.12, 'triangle', 0.2);
    tone(523, 0.12, 'triangle', 0.2, 0.1);
    tone(659, 0.2, 'triangle', 0.22, 0.2);
  }

  /** Toggle mute; returns the new muted state. */
  function toggleMute() {
    muted = !muted;
    if (master && context) master.gain.setTargetAtTime(muted ? 0 : 0.5, context.currentTime, 0.02);
    return muted;
  }

  return { ensure, engine, beep, go, boost, scrape, spin, lap, gameOver, start, toggleMute };
}
