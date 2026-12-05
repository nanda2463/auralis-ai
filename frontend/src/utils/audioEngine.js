let audioCtx = null;
let masterGain = null;
let nodes = [];

const getCtx = () => {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  if (!masterGain) {
    masterGain = audioCtx.createGain();
    masterGain.gain.value = 0.7;
    masterGain.connect(audioCtx.destination);
  }
  return audioCtx;
};

export const setFocusVolume = (vol) => {
  const ctx = getCtx();
  if (masterGain) {
    masterGain.gain.setTargetAtTime(Math.max(0, Math.min(1, Number(vol) || 0)), ctx.currentTime, 0.05);
  }
};

const stopAll = () => {
  nodes.forEach((n) => {
    try {
      n.stop?.();
      n.disconnect?.();
    } catch {
      // Ignore already-stopped nodes
    }
  });
  nodes = [];
};

const addNoiseLayer = (ctx, { filterType = 'lowpass', cutoff = 400, gain = 0.04, brown = false, modulateHz = 0 }) => {
  const bufferSize = 2 * ctx.sampleRate;
  const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
  const output = noiseBuffer.getChannelData(0);
  let lastOut = 0;
  for (let i = 0; i < bufferSize; i++) {
    const white = Math.random() * 2 - 1;
    if (brown) {
      output[i] = (lastOut + 0.02 * white) / 1.02;
      lastOut = output[i];
      output[i] *= 3.2;
    } else {
      output[i] = white;
    }
  }
  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuffer;
  noise.loop = true;

  const filter = ctx.createBiquadFilter();
  filter.type = filterType;
  filter.frequency.value = cutoff;

  const g = ctx.createGain();
  g.gain.value = gain;

  if (modulateHz > 0) {
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = modulateHz;
    lfoGain.gain.value = gain * 0.5;
    lfo.connect(lfoGain);
    lfoGain.connect(g.gain);
    lfo.start();
    nodes.push(lfo, lfoGain);
  }

  noise.connect(filter);
  filter.connect(g);
  g.connect(masterGain);
  noise.start();
  nodes.push(noise, filter, g);
};

export const playFocusAudio = (mode, volume = 0.7) => {
  stopAll();
  const ctx = getCtx();
  if (ctx.state === 'suspended') ctx.resume();
  setFocusVolume(volume);

  const toneConfigs = {
    deep_focus: [
      { freq: 180, type: 'sine', gain: 0.07 },
      { freq: 194, type: 'sine', gain: 0.05 },
    ],
    calm_mind: [
      { freq: 174, type: 'sine', gain: 0.08 },
      { freq: 261.6, type: 'triangle', gain: 0.03 },
    ],
    stress_relief: [
      { freq: 136.1, type: 'sine', gain: 0.08 },
      { freq: 272.2, type: 'sine', gain: 0.025 },
    ],
    lofi: [
      { freq: 146.8, type: 'triangle', gain: 0.045 },
      { freq: 220, type: 'sine', gain: 0.035 },
      { freq: 293.6, type: 'sine', gain: 0.02 },
    ],
    sleep: [{ freq: 110, type: 'sine', gain: 0.06 }],
    breathing: [{ freq: 220, type: 'sine', gain: 0.05 }],
  };

  if (toneConfigs[mode]) {
    toneConfigs[mode].forEach(({ freq, type, gain }) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 720;
      osc.type = type;
      osc.frequency.value = freq;
      g.gain.value = gain;
      osc.connect(filter);
      filter.connect(g);
      g.connect(masterGain);
      osc.start();
      nodes.push(osc, g, filter);
    });
  }

  // Ambient acoustic noise layers
  if (mode === 'rain') {
    addNoiseLayer(ctx, { filterType: 'bandpass', cutoff: 900, gain: 0.055 });
    addNoiseLayer(ctx, { filterType: 'lowpass', cutoff: 320, gain: 0.04, brown: true });
  } else if (mode === 'ocean') {
    addNoiseLayer(ctx, { filterType: 'lowpass', cutoff: 480, gain: 0.065, brown: true, modulateHz: 0.14 });
  } else if (mode === 'forest') {
    addNoiseLayer(ctx, { filterType: 'bandpass', cutoff: 650, gain: 0.035, modulateHz: 0.25 });
  } else if (mode === 'white_noise') {
    addNoiseLayer(ctx, { filterType: 'lowpass', cutoff: 3200, gain: 0.035 });
  } else if (mode === 'brown_noise') {
    addNoiseLayer(ctx, { filterType: 'lowpass', cutoff: 360, gain: 0.075, brown: true });
  } else if (mode === 'cafe') {
    addNoiseLayer(ctx, { filterType: 'bandpass', cutoff: 550, gain: 0.045, brown: true, modulateHz: 0.35 });
  } else if (mode === 'lofi') {
    addNoiseLayer(ctx, { filterType: 'lowpass', cutoff: 500, gain: 0.02, brown: true });
  } else if (mode === 'stress_relief' || mode === 'sleep') {
    addNoiseLayer(ctx, { filterType: 'lowpass', cutoff: 380, gain: 0.025, brown: true });
  }
};

export const stopFocusAudio = () => {
  stopAll();
};

export const getAnalyser = () => {
  const ctx = getCtx();
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 256;
  return analyser;
};

let mixedNodes = [];
let mixedMasterGain = null;

export const stopMixedAmbientAudio = () => {
  mixedNodes.forEach((n) => {
    try {
      n.stop?.();
      n.disconnect?.();
    } catch {
      // Ignore
    }
  });
  mixedNodes = [];
};

/**
 * Plays multiple simultaneous ambient sound channels at individual mix levels (0.0 - 1.0).
 */
export const playMixedAmbientAudio = (soundMix = {}) => {
  stopMixedAmbientAudio();
  const entries = Object.entries(soundMix).filter(([, level]) => Number(level) > 0.02);
  if (entries.length === 0) return;

  const ctx = getCtx();
  if (ctx.state === 'suspended') ctx.resume();

  if (!mixedMasterGain) {
    mixedMasterGain = ctx.createGain();
    mixedMasterGain.gain.value = 0.85;
    mixedMasterGain.connect(ctx.destination);
  }

  entries.forEach(([channel, level]) => {
    const vol = Math.min(1, Math.max(0, Number(level))) * 0.08;
    const bufferSize = 2 * ctx.sampleRate;
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const out = noiseBuffer.getChannelData(0);
    let lastOut = 0;
    const useBrown = channel === 'brown_noise' || channel === 'ocean' || channel === 'cafe';

    for (let i = 0; i < bufferSize; i++) {
      const w = Math.random() * 2 - 1;
      if (useBrown) {
        out[i] = ((lastOut + 0.02 * w) / 1.02) * 3.0;
        lastOut = out[i] / 3.0;
      } else {
        out[i] = w;
      }
    }

    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = channel === 'rain' || channel === 'forest' || channel === 'cafe' ? 'bandpass' : 'lowpass';
    filter.frequency.value =
      channel === 'rain' ? 920 : channel === 'forest' ? 620 : channel === 'ocean' ? 460 : channel === 'cafe' ? 540 : 360;

    const g = ctx.createGain();
    g.gain.value = vol;

    src.connect(filter);
    filter.connect(g);
    g.connect(mixedMasterGain);
    src.start();
    mixedNodes.push(src, filter, g);

    if (channel === 'lofi') {
      const osc = ctx.createOscillator();
      const og = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 174.6;
      og.gain.value = vol * 0.55;
      osc.connect(og);
      og.connect(mixedMasterGain);
      osc.start();
      mixedNodes.push(osc, og);
    }
  });
};
