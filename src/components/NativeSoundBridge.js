import React, { useEffect, useRef } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { registerNativeSoundPlayer } from '../services/soundEffectsService';

const SOUND_BRIDGE_HTML = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8" /></head>
<body>
<script>
(function () {
  var audioCtx = null;
  var masterBus = null;
  var hallSend = null;
  var noiseBuffer = null;
  var MASTER_VOLUME = 0.85;

  function ensureAudioGraph() {
    var Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!audioCtx) {
      audioCtx = new Ctx();
      var sr = audioCtx.sampleRate;
      noiseBuffer = audioCtx.createBuffer(1, Math.floor(sr * 0.25), sr);
      var ch = noiseBuffer.getChannelData(0);
      for (var i = 0; i < ch.length; i += 1) {
        ch[i] = Math.random() * 2 - 1;
      }
      var comp = audioCtx.createDynamicsCompressor();
      comp.threshold.value = -15;
      comp.knee.value = 20;
      comp.ratio.value = 3.5;
      comp.attack.value = 0.004;
      comp.release.value = 0.16;

      var outGain = audioCtx.createGain();
      outGain.gain.value = 0.92;
      comp.connect(outGain);
      outGain.connect(audioCtx.destination);
      masterBus = comp;

      hallSend = audioCtx.createGain();
      hallSend.gain.value = 0.32;

      var d1 = audioCtx.createDelay(); d1.delayTime.value = 0.055;
      var d2 = audioCtx.createDelay(); d2.delayTime.value = 0.118;
      var d3 = audioCtx.createDelay(); d3.delayTime.value = 0.195;

      var lp = audioCtx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 3200;

      var fb = audioCtx.createGain();
      fb.gain.value = 0.28;

      hallSend.connect(d1);
      d1.connect(lp);
      lp.connect(d2);
      d2.connect(d3);
      d3.connect(fb);
      fb.connect(d1);

      var g1 = audioCtx.createGain(); g1.gain.value = 0.55;
      var g2 = audioCtx.createGain(); g2.gain.value = 0.35;
      var g3 = audioCtx.createGain(); g3.gain.value = 0.22;

      lp.connect(g1); g1.connect(masterBus);
      d2.connect(g2); g2.connect(masterBus);
      d3.connect(g3); g3.connect(masterBus);
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(function () {});
    }
    return audioCtx;
  }

  function playWarmBrass(freq, start, duration, gain) {
    var ctx = ensureAudioGraph();
    if (!ctx || !masterBus || !hallSend) return;
    var t = ctx.currentTime + start;
    var v = (gain || 0.16) * MASTER_VOLUME;
    [-5, 0, 5].forEach(function (detune) {
      var osc = ctx.createOscillator();
      var lp = ctx.createBiquadFilter();
      var env = ctx.createGain();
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

  function playHarpCrystal(freq, start, duration, gain) {
    var ctx = ensureAudioGraph();
    if (!ctx || !masterBus || !hallSend) return;
    var t = ctx.currentTime + start;
    var v = (gain || 0.2) * MASTER_VOLUME;
    var car = ctx.createOscillator();
    var mod = ctx.createOscillator();
    var modGain = ctx.createGain();
    var env = ctx.createGain();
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

  function playSoftThump(freq, start, gain) {
    var ctx = ensureAudioGraph();
    if (!ctx || !masterBus) return;
    var t = ctx.currentTime + start;
    var v = (gain || 0.25) * MASTER_VOLUME;
    var osc = ctx.createOscillator();
    var env = ctx.createGain();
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
    var ctx = ensureAudioGraph();
    if (!ctx || !masterBus) return;
    var t = ctx.currentTime + start;
    var v = (gain || 0.14) * MASTER_VOLUME;
    if (noiseBuffer) {
      var src = ctx.createBufferSource();
      src.buffer = noiseBuffer;
      var bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(noiseCenter, t);
      bp.Q.value = 1.6;
      var nEnv = ctx.createGain();
      nEnv.gain.setValueAtTime(0.0001, t);
      nEnv.gain.linearRampToValueAtTime(Math.max(0.0001, v * 0.9), t + 0.002);
      nEnv.gain.exponentialRampToValueAtTime(0.0001, t + 0.016);
      src.connect(bp);
      bp.connect(nEnv);
      nEnv.connect(masterBus);
      src.start(t);
      src.stop(t + 0.025);
    }
    var osc = ctx.createOscillator();
    var env = ctx.createGain();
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

  window.__playOlhoSound = function (effectId) {
    try {
      var ctx = ensureAudioGraph();
      if (!ctx) return;
      if (effectId === 'report_created') {
        playSoftThump(98, 0.0, 0.28);
        playWarmBrass(261.63, 0.0, 0.45, 0.16);
        playWarmBrass(329.63, 0.04, 0.45, 0.14);
        playWarmBrass(392.0, 0.08, 0.5, 0.16);
        playHarpCrystal(1046.5, 0.12, 0.45, 0.18);
      } else if (effectId === 'report_resolved') {
        playSoftThump(110, 0.0, 0.26);
        playWarmBrass(293.66, 0.0, 0.22, 0.16);
        playWarmBrass(369.99, 0.1, 0.22, 0.16);
        playSoftThump(146.8, 0.2, 0.3);
        playWarmBrass(293.66, 0.2, 0.62, 0.18);
        playWarmBrass(440.0, 0.2, 0.62, 0.16);
        playWarmBrass(587.33, 0.2, 0.62, 0.16);
        playHarpCrystal(1174.66, 0.24, 0.55, 0.18);
      } else if (effectId === 'level_up') {
        playSoftThump(98, 0.0, 0.26);
        playWarmBrass(392.0, 0.0, 0.16, 0.18);
        playWarmBrass(392.0, 0.14, 0.14, 0.18);
        playWarmBrass(493.88, 0.26, 0.18, 0.19);
        playSoftThump(130.8, 0.4, 0.34);
        playWarmBrass(261.63, 0.4, 0.8, 0.2);
        playWarmBrass(329.63, 0.4, 0.8, 0.17);
        playWarmBrass(392.0, 0.4, 0.8, 0.17);
        playWarmBrass(523.25, 0.4, 0.8, 0.2);
        [1046.5, 1318.51, 1567.98, 2093.0].forEach(function (f, i) {
          playHarpCrystal(f, 0.44 + i * 0.055, 0.55, 0.13);
        });
      } else if (effectId === 'notification') {
        playHarpCrystal(880.0, 0.0, 0.36, 0.2);
        playWarmBrass(440.0, 0.02, 0.28, 0.1);
        playHarpCrystal(1318.51, 0.1, 0.44, 0.2);
      } else if (effectId === 'open_ranking') {
        playSoftThump(110, 0.0, 0.2);
        playWarmBrass(293.66, 0.0, 0.65, 0.15);
        playWarmBrass(440.0, 0.06, 0.6, 0.14);
        [587.33, 739.99, 880.0, 1174.66].forEach(function (f, i) {
          playHarpCrystal(f, 0.04 + i * 0.06, 0.5, 0.15);
        });
      } else if (effectId === 'top_one') {
        playSoftThump(110, 0.0, 0.28);
        playWarmBrass(329.63, 0.0, 0.16, 0.18);
        playWarmBrass(440.0, 0.13, 0.16, 0.19);
        playWarmBrass(523.25, 0.26, 0.18, 0.2);
        playSoftThump(146.83, 0.4, 0.34);
        playWarmBrass(293.66, 0.4, 0.9, 0.2);
        playWarmBrass(369.99, 0.4, 0.9, 0.18);
        playWarmBrass(440.0, 0.4, 0.9, 0.18);
        playWarmBrass(587.33, 0.4, 0.9, 0.22);
        [1174.66, 1479.98, 1760.0, 2349.32, 2959.96].forEach(function (f, i) {
          playHarpCrystal(f, 0.43 + i * 0.05, 0.62, 0.14);
        });
      } else if (effectId === 'camera_shutter') {
        playShutterClick(0.0, 280, 130, 2500, 0.14);
        playShutterClick(0.042, 360, 150, 3100, 0.15);
      }
    } catch (e) {}
  };
})();
</script>
</body>
</html>`;

export function NativeSoundBridge() {
  const webViewRef = useRef(null);

  useEffect(() => {
    if (Platform.OS === 'web') return undefined;

    const unregister = registerNativeSoundPlayer((effectId) => {
      if (!webViewRef.current) return;
      const safeId = JSON.stringify(String(effectId || ''));
      webViewRef.current.injectJavaScript(
        `window.__playOlhoSound && window.__playOlhoSound(${safeId}); true;`
      );
    });

    return unregister;
  }, []);

  if (Platform.OS === 'web') {
    return null;
  }

  return (
    <View pointerEvents="none" style={styles.hiddenContainer}>
      <WebView
        ref={webViewRef}
        originWhitelist={['*']}
        source={{ html: SOUND_BRIDGE_HTML }}
        javaScriptEnabled
        domStorageEnabled={false}
        mediaPlaybackRequiresUserAction={false}
        allowsInlineMediaPlayback
        scrollEnabled={false}
        bounces={false}
        style={styles.hiddenWebView}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  hiddenContainer: {
    position: 'absolute',
    width: 1,
    height: 1,
    left: -10,
    top: -10,
    opacity: 0,
    overflow: 'hidden',
  },
  hiddenWebView: {
    width: 1,
    height: 1,
    backgroundColor: 'transparent',
  },
});

export default NativeSoundBridge;
