/**
 * Zero-dependency Web Audio synthesizer for ultra-crisp, zero-latency tactical headshot hit/miss/phase audio feedback.
 */
let audioCtx: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;
let masterVolume = 0.85;

export function setSoundVolume(vol: number): void {
  masterVolume = Math.max(0.1, Math.min(1, vol));
}

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (Ctor) audioCtx = new Ctor();
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noiseBuffer) return noiseBuffer;
  const len = Math.floor(ctx.sampleRate * 0.025);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.28));
  }
  noiseBuffer = buf;
  return buf;
}

/**
 * Crisp 3-layer tactical hit sound:
 * 1) High-passed 12ms mechanical snap transient
 * 2) Bright glassy/metallic dual-harmonic ping (scales pitch subtly with streak)
 * 3) Tight 24ms punch body
 */
export function playHitSound(streak: number, enabled: boolean, isFirstShot = true): void {
  if (!enabled) return;
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  const v = masterVolume;

  // Layer 1: Razor-sharp mechanical snap (high-pass noise transient)
  const noise = ctx.createBufferSource();
  noise.buffer = getNoiseBuffer(ctx);
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.setValueAtTime(3600, now);
  const nGain = ctx.createGain();
  nGain.gain.setValueAtTime(0.24 * v, now);
  nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.018);
  noise.connect(hp);
  hp.connect(nGain);
  nGain.connect(ctx.destination);
  noise.start(now);

  // Layer 2: Bright glassy headshot ping (fundamental + crisp harmonic)
  const stepSemi = Math.min(streak, 10) * 0.65;
  const pitchMult = Math.pow(2, stepSemi / 12);
  const f1 = (isFirstShot ? 1680 : 1420) * pitchMult;

  const osc1 = ctx.createOscillator();
  const g1 = ctx.createGain();
  osc1.type = 'sine';
  osc1.frequency.setValueAtTime(f1, now);
  osc1.frequency.exponentialRampToValueAtTime(f1 * 1.18, now + 0.028);
  g1.gain.setValueAtTime(0.18 * v, now);
  g1.gain.exponentialRampToValueAtTime(0.001, now + 0.068);
  osc1.connect(g1);
  g1.connect(ctx.destination);
  osc1.start(now);
  osc1.stop(now + 0.072);

  if (isFirstShot) {
    const osc2 = ctx.createOscillator();
    const g2 = ctx.createGain();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(f1 * 2.02, now);
    g2.gain.setValueAtTime(0.08 * v, now);
    g2.gain.exponentialRampToValueAtTime(0.001, now + 0.042);
    osc2.connect(g2);
    g2.connect(ctx.destination);
    osc2.start(now);
    osc2.stop(now + 0.046);
  }

  // Layer 3: Tight low-mid tactile confirmation body
  const body = ctx.createOscillator();
  const gBody = ctx.createGain();
  body.type = 'triangle';
  body.frequency.setValueAtTime(340, now);
  body.frequency.exponentialRampToValueAtTime(115, now + 0.024);
  gBody.gain.setValueAtTime(0.14 * v, now);
  gBody.gain.exponentialRampToValueAtTime(0.001, now + 0.028);
  body.connect(gBody);
  gBody.connect(ctx.destination);
  body.start(now);
  body.stop(now + 0.032);
}

export function playMissSound(enabled: boolean): void {
  if (!enabled) return;
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  const v = masterVolume;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(165, now);
  osc.frequency.exponentialRampToValueAtTime(88, now + 0.06);

  gain.gain.setValueAtTime(0.085 * v, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.07);
}

export function playTrackingTick(enabled: boolean): void {
  if (!enabled) return;
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  const v = masterVolume;

  // Unmistakable, crisp KovaaK's / FPS hitmarker-style rapid tracking tick (~34ms)
  const osc1 = ctx.createOscillator();
  const gain1 = ctx.createGain();
  osc1.type = 'triangle';
  osc1.frequency.setValueAtTime(1320, now);
  osc1.frequency.exponentialRampToValueAtTime(1640, now + 0.026);
  gain1.gain.setValueAtTime(0.19 * v, now);
  gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.036);
  osc1.connect(gain1);
  gain1.connect(ctx.destination);
  osc1.start(now);
  osc1.stop(now + 0.04);

  const osc2 = ctx.createOscillator();
  const gain2 = ctx.createGain();
  osc2.type = 'sine';
  osc2.frequency.setValueAtTime(2200, now);
  gain2.gain.setValueAtTime(0.085 * v, now);
  gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.022);
  osc2.connect(gain2);
  gain2.connect(ctx.destination);
  osc2.start(now);
  osc2.stop(now + 0.026);
}

export function playPhaseSound(enabled: boolean): void {
  if (!enabled) return;
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  const v = masterVolume;
  [620, 930].forEach((freq, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now + i * 0.07);
    gain.gain.setValueAtTime(0.11 * v, now + i * 0.07);
    gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.07 + 0.12);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + i * 0.07);
    osc.stop(now + i * 0.07 + 0.13);
  });
}
