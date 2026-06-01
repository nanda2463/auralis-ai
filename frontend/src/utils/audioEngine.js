let audioCtx = null;
let nodes = [];

const getCtx = () => {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  return audioCtx;
};

const stopAll = () => {
  nodes.forEach((n) => {
    try {
      n.stop?.();
      n.disconnect?.();
    } catch {}
  });
  nodes = [];
};

export const playFocusAudio = (mode) => {
  stopAll();
  const ctx = getCtx();
  if (ctx.state === 'suspended') ctx.resume();

  const configs = {
    deep_focus: [
      { freq: 200, type: 'sine', gain: 0.08 },
      { freq: 210, type: 'sine', gain: 0.06 },
    ],
    calm_mind: [
      { freq: 174, type: 'sine', gain: 0.1 },
      { freq: 285, type: 'triangle', gain: 0.04 },
    ],
    stress_relief: [
      { freq: 136, type: 'sine', gain: 0.09 },
      { freq: 396, type: 'sine', gain: 0.03 },
    ],
    rain: [{ freq: 80, type: 'sawtooth', gain: 0.02 }],
    sleep: [{ freq: 110, type: 'sine', gain: 0.06 }],
    breathing: [{ freq: 220, type: 'sine', gain: 0.05 }],
  };

  const preset = configs[mode] || configs.calm_mind;

  preset.forEach(({ freq, type, gain }) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 800;
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.value = gain;
    osc.connect(filter);
    filter.connect(g);
    g.connect(ctx.destination);
    osc.start();
    nodes.push(osc, g, filter);
  });

  if (mode === 'stress_relief' || mode === 'rain' || mode === 'sleep') {
    const bufferSize = 2 * ctx.sampleRate;
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const output = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) output[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    noise.loop = true;
    const noiseGain = ctx.createGain();
    noiseGain.gain.value = mode === 'rain' ? 0.04 : 0.02;
    const noiseFilter = ctx.createBiquadFilter();
    noiseFilter.type = 'lowpass';
    noiseFilter.frequency.value = 400;
    noise.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(ctx.destination);
    noise.start();
    nodes.push(noise, noiseGain, noiseFilter);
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
