import { Platform } from 'react-native';

let soundsEnabled = true;
let audioCtx = null;
let masterBus = null;
let hallSend = null;
let noiseBuffer = null;
let unlockBound = false;
let nativeSoundPlayer = null;

const MASTER_VOLUME = 0.78;

export function registerNativeSoundPlayer(playerFn) {
  nativeSoundPlayer = typeof playerFn === 'function' ? playerFn : null;
  return () => {
    if (nativeSoundPlayer === playerFn) {
      nativeSoundPlayer = null;
    }
  };
}

function getAudioContextConstructor() {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  return window.AudioContext || window.webkitAudioContext || null;
}

function ensureAudioGraph() {
  const Ctx = getAudioContextConstructor();
  if (!Ctx) return null;

  if (!audioCtx) {
    audioCtx = new Ctx();

    const sr = audioCtx.sampleRate;
    noiseBuffer = audioCtx.createBuffer(1, Math.floor(sr * 0.25), sr);
    const ch = noiseBuffer.getChannelData(0);
    for (let i = 0; i < ch.length; i += 1) {
      ch[i] = Math.random() * 2 - 1;
    }

    const comp = audioCtx.createDynamicsCompressor();
    comp.threshold.value = -15;
    comp.knee.value = 20;
    comp.ratio.value = 3.5;
    comp.attack.value = 0.004;
    comp.release.value = 0.16;

    const outGain = audioCtx.createGain();
    outGain.gain.value = 0.92;

    comp.connect(outGain);
    outGain.connect(audioCtx.destination);
    masterBus = comp;

    // Reverb suave de sala de concerto para os metais e harpa
    hallSend = audioCtx.createGain();
    hallSend.gain.value = 0.32;

    const d1 = audioCtx.createDelay();
    d1.delayTime.value = 0.055;
    const d2 = audioCtx.createDelay();
    d2.delayTime.value = 0.118;
    const d3 = audioCtx.createDelay();
    d3.delayTime.value = 0.195;

    const lp = audioCtx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 3200;

    const fb = audioCtx.createGain();
    fb.gain.value = 0.28;

    hallSend.connect(d1);
    d1.connect(lp);
    lp.connect(d2);
    d2.connect(d3);
    d3.connect(fb);
    fb.connect(d1);

    const g1 = audioCtx.createGain();
    g1.gain.value = 0.55;
    const g2 = audioCtx.createGain();
    g2.gain.value = 0.35;
    const g3 = audioCtx.createGain();
    g3.gain.value = 0.22;

    lp.connect(g1);
    g1.connect(masterBus);
    d2.connect(g2);
    g2.connect(masterBus);
    d3.connect(g3);
    g3.connect(masterBus);
  }

  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }

  return audioCtx;
}

function bindWebAudioUnlock() {
  if (unlockBound || Platform.OS !== 'web' || typeof window === 'undefined') return;
  unlockBound = true;

  const unlock = () => {
    try {
      const ctx = ensureAudioGraph();
      if (ctx && ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
    } catch {
      // Ignora bloqueio transitório de autoplay
    }
  };

  window.addEventListener('pointerdown', unlock, { passive: true, once: true });
  window.addEventListener('touchstart', unlock, { passive: true, once: true });
  window.addEventListener('keydown', unlock, { passive: true, once: true });
}

function playWarmBrass(freq, start, duration, gain = 0.16) {
  const ctx = ensureAudioGraph();
  if (!ctx || !masterBus || !hallSend) return;
  const t = ctx.currentTime + start;
  const v = gain * MASTER_VOLUME;

  [-5, 0, 5].forEach((detune) => {
    const osc = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const env = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, t);
    osc.detune.setValueAtTime(detune, t);

    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(380, t);
    lp.frequency.exponentialRampToValueAtTime(2200, t + 0.09);
    lp.frequency.exponentialRampToValueAtTime(900, t + duration);

    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(Math.max(0.0001, v * 0.38), t + 0.045);
    env.gain.exponentialRampToValueAtTime(0.0001, t + duration);

    osc.connect(lp);
    lp.connect(env);
    env.connect(masterBus);
    env.connect(hallSend);

    osc.start(t);
    osc.stop(t + duration + 0.04);
  });
}

function playHarpCrystal(freq, start, duration, gain = 0.2) {
  const ctx = ensureAudioGraph();
  if (!ctx || !masterBus || !hallSend) return;
  const t = ctx.currentTime + start;
  const v = gain * MASTER_VOLUME;

  const car = ctx.createOscillator();
  const mod = ctx.createOscillator();
  const modGain = ctx.createGain();
  const env = ctx.createGain();

  car.type = 'sine';
  car.frequency.setValueAtTime(freq, t);

  mod.type = 'sine';
  mod.frequency.setValueAtTime(freq * 2, t);
  modGain.gain.setValueAtTime(freq * 0.9, t);
  modGain.gain.exponentialRampToValueAtTime(2, t + duration * 0.5);

  env.gain.setValueAtTime(0.0001, t);
  env.gain.linearRampToValueAtTime(Math.max(0.0001, v), t + 0.005);
  env.gain.exponentialRampToValueAtTime(0.0001, t + duration);

  mod.connect(modGain);
  modGain.connect(car.frequency);
  car.connect(env);
  env.connect(masterBus);
  env.connect(hallSend);

  car.start(t);
  mod.start(t);
  car.stop(t + duration + 0.04);
  mod.stop(t + duration + 0.04);
}

function playSoftThump(freq, start, gain = 0.25) {
  const ctx = ensureAudioGraph();
  if (!ctx || !masterBus) return;
  const t = ctx.currentTime + start;
  const v = gain * MASTER_VOLUME;

  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq * 1.6, t);
  osc.frequency.exponentialRampToValueAtTime(freq, t + 0.09);

  env.gain.setValueAtTime(0.0001, t);
  env.gain.linearRampToValueAtTime(Math.max(0.0001, v), t + 0.006);
  env.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);

  osc.connect(env);
  env.connect(masterBus);
  osc.start(t);
  osc.stop(t + 0.25);
}

function playShutterClick(start, freq, endFreq, noiseCenter, gain) {
  const ctx = ensureAudioGraph();
  if (!ctx || !masterBus) return;
  const t = ctx.currentTime + start;
  const v = gain * MASTER_VOLUME;

  if (noiseBuffer) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(noiseCenter, t);
    bp.Q.value = 1.6;
    const nEnv = ctx.createGain();
    nEnv.gain.setValueAtTime(0.0001, t);
    nEnv.gain.linearRampToValueAtTime(Math.max(0.0001, v * 0.9), t + 0.002);
    nEnv.gain.exponentialRampToValueAtTime(0.0001, t + 0.016);
    src.connect(bp);
    bp.connect(nEnv);
    nEnv.connect(masterBus);
    src.start(t);
    src.stop(t + 0.025);
  }

  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(freq, t);
  osc.frequency.exponentialRampToValueAtTime(endFreq, t + 0.022);
  env.gain.setValueAtTime(0.0001, t);
  env.gain.linearRampToValueAtTime(Math.max(0.0001, v), t + 0.002);
  env.gain.exponentialRampToValueAtTime(0.0001, t + 0.022);
  osc.connect(env);
  env.connect(masterBus);
  osc.start(t);
  osc.stop(t + 0.03);
}

export function setAppSoundsEnabled(enabled) {
  soundsEnabled = Boolean(enabled);
  if (soundsEnabled) {
    bindWebAudioUnlock();
  }
}

export function isAppSoundsEnabled() {
  return soundsEnabled;
}

export function playSoundEffect(effectId, { bypassGlobalMute = false } = {}) {
  if (!soundsEnabled && !bypassGlobalMute) return;
  try {
    if (Platform.OS !== 'web') {
      if (nativeSoundPlayer) {
        nativeSoundPlayer(effectId);
      }
      return;
    }
    bindWebAudioUnlock();
    const ctx = ensureAudioGraph();
    if (!ctx) return;

    switch (effectId) {
      case 'report_created':
        playSoftThump(98, 0.0, 0.28);
        playWarmBrass(261.63, 0.0, 0.45, 0.16);
        playWarmBrass(329.63, 0.04, 0.45, 0.14);
        playWarmBrass(392.0, 0.08, 0.5, 0.16);
        playHarpCrystal(1046.5, 0.12, 0.45, 0.18);
        break;

      case 'report_resolved':
        playSoftThump(110, 0.0, 0.26);
        playWarmBrass(293.66, 0.0, 0.22, 0.16);
        playWarmBrass(369.99, 0.1, 0.22, 0.16);
        playSoftThump(146.8, 0.2, 0.3);
        playWarmBrass(293.66, 0.2, 0.62, 0.18);
        playWarmBrass(440.0, 0.2, 0.62, 0.16);
        playWarmBrass(587.33, 0.2, 0.62, 0.16);
        playHarpCrystal(1174.66, 0.24, 0.55, 0.18);
        break;

      case 'level_up':
        playSoftThump(98, 0.0, 0.26);
        playWarmBrass(392.0, 0.0, 0.16, 0.18);
        playWarmBrass(392.0, 0.14, 0.14, 0.18);
        playWarmBrass(493.88, 0.26, 0.18, 0.19);
        playSoftThump(130.8, 0.4, 0.34);
        playWarmBrass(261.63, 0.4, 0.8, 0.2);
        playWarmBrass(329.63, 0.4, 0.8, 0.17);
        playWarmBrass(392.0, 0.4, 0.8, 0.17);
        playWarmBrass(523.25, 0.4, 0.8, 0.2);
        [1046.5, 1318.51, 1567.98, 2093.0].forEach((f, i) => {
          playHarpCrystal(f, 0.44 + i * 0.055, 0.55, 0.13);
        });
        break;

      case 'notification':
        playHarpCrystal(880.0, 0.0, 0.36, 0.2);
        playWarmBrass(440.0, 0.02, 0.28, 0.1);
        playHarpCrystal(1318.51, 0.1, 0.44, 0.2);
        break;

      case 'open_ranking':
        playSoftThump(110, 0.0, 0.2);
        playWarmBrass(293.66, 0.0, 0.65, 0.15);
        playWarmBrass(440.0, 0.06, 0.6, 0.14);
        [587.33, 739.99, 880.0, 1174.66].forEach((f, i) => {
          playHarpCrystal(f, 0.04 + i * 0.06, 0.5, 0.15);
        });
        break;

      case 'top_one':
        // Clímax dourado exclusivo ao atingir o 1º lugar (Top 1)
        playSoftThump(110, 0.0, 0.28);
        playWarmBrass(329.63, 0.0, 0.16, 0.18);
        playWarmBrass(440.0, 0.13, 0.16, 0.19);
        playWarmBrass(523.25, 0.26, 0.18, 0.2);
        playSoftThump(146.83, 0.4, 0.34);
        playWarmBrass(293.66, 0.4, 0.9, 0.2);
        playWarmBrass(369.99, 0.4, 0.9, 0.18);
        playWarmBrass(440.0, 0.4, 0.9, 0.18);
        playWarmBrass(587.33, 0.4, 0.9, 0.22);
        [1174.66, 1479.98, 1760.0, 2349.32, 2959.96].forEach((f, i) => {
          playHarpCrystal(f, 0.43 + i * 0.05, 0.62, 0.14);
        });
        break;

      case 'camera_shutter':
        // Lâmina Mecânica: duplo micro-clique discreto e padronizado
        playShutterClick(0.0, 280, 130, 2500, 0.14);
        playShutterClick(0.042, 360, 150, 3100, 0.15);
        break;

      default:
        break;
    }
  } catch {
    // Nunca interrompe fluxos da UI por falha de áudio
  }
}

export const playReportCreatedSound = () => playSoundEffect('report_created');
export const playReportResolvedSound = () => playSoundEffect('report_resolved');
export const playLevelUpSound = () => playSoundEffect('level_up');
export const playTopOneSound = () => playSoundEffect('top_one');
export const playNotificationSound = () => playSoundEffect('notification');
export const playOpenRankingSound = () => playSoundEffect('open_ranking');
export const playCameraShutterSound = (options) => playSoundEffect('camera_shutter', options);
