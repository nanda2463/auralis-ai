import fs from 'fs';

export const analyzeVoiceBuffer = async (filePath) => {
  let buffer;
  try {
    buffer = fs.readFileSync(filePath);
  } catch {
    return defaultScores();
  }

  const size = buffer.length;
  const sampleWindow = Math.min(size, 8000);
  let sum = 0;
  let peaks = 0;
  let variance = 0;
  const samples = [];

  for (let i = 44; i < sampleWindow; i += 2) {
    const val = buffer[i] / 255;
    samples.push(val);
    sum += val;
  }

  const mean = samples.length ? sum / samples.length : 0.5;
  samples.forEach((v) => {
    variance += Math.pow(v - mean, 2);
    if (v > mean + 0.15) peaks++;
  });
  variance = samples.length ? variance / samples.length : 0;

  const energy = Math.min(1, peaks / Math.max(samples.length * 0.1, 1));
  const calmness = Math.min(1, 1 - variance * 4);
  const stress = Math.min(1, variance * 3 + energy * 0.3);
  const sadness = Math.min(1, (1 - energy) * 0.6 + (mean < 0.4 ? 0.3 : 0));

  const scores = {
    stress: round(stress),
    sadness: round(sadness),
    calmness: round(calmness),
    energy: round(energy),
  };

  const entries = Object.entries(scores);
  const top = entries.sort((a, b) => b[1] - a[1])[0];
  const emotion = top[0] === 'energy' ? 'energy' : top[0];
  const confidence = round(top[1]);

  return { emotion, confidence, scores };
};

const round = (n) => Math.round(n * 100) / 100;

const defaultScores = () => ({
  emotion: 'calmness',
  confidence: 0.5,
  scores: { stress: 0.3, sadness: 0.2, calmness: 0.6, energy: 0.4 },
});
