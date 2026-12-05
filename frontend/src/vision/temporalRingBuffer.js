/**
 * Sliding temporal ring buffer for consecutive-frame Action Unit analysis.
 * Tracks movement onset, peak intensity, offset, duration, and temporal reliability.
 */
export class TemporalRingBuffer {
  constructor(maxFrames = 150) {
    this.maxFrames = maxFrames;
    this.frames = [];
    this.baseline = {};
    this.activeStates = {};
    this.recentEvents = [];
  }

  reset() {
    this.frames = [];
    this.baseline = {};
    this.activeStates = {};
    this.recentEvents = [];
  }

  pushFrame(frame) {
    this.frames.push(frame);
    if (this.frames.length > this.maxFrames) {
      this.frames.shift();
    }

    if (!frame.faceDetected || !frame.aus) return;

    const t = frame.t;
    const onsetThresh = 0.48;
    const offsetThresh = 0.24;

    for (const [au, val] of Object.entries(frame.aus)) {
      // Slow EMA baseline so resting facial anatomy does not trigger false movements
      if (this.baseline[au] === undefined) {
        this.baseline[au] = val;
      } else if (val < this.baseline[au] + 0.35) {
        this.baseline[au] = 0.96 * this.baseline[au] + 0.04 * val;
      }

      const delta = Math.max(0, val - this.baseline[au]);
      const st = this.activeStates[au];

      if (!st) {
        if (delta >= onsetThresh) {
          this.activeStates[au] = {
            onsetMs: t,
            peakMs: t,
            peakDelta: delta,
          };
        }
      } else {
        if (delta > st.peakDelta) {
          st.peakDelta = delta;
          st.peakMs = t;
        }
        if (delta <= offsetThresh) {
          const durationMs = t - st.onsetMs;
          if (durationMs >= 60) {
            this.recentEvents.unshift({
              au,
              onsetMs: st.onsetMs,
              peakMs: st.peakMs,
              offsetMs: t,
              durationMs: Math.round(durationMs),
              peakIntensity: Number(Math.min(5.0, st.peakDelta).toFixed(2)),
              category: durationMs <= 500 ? 'micro_movement' : 'macro_movement',
            });
            if (this.recentEvents.length > 20) this.recentEvents.pop();
          }
          delete this.activeStates[au];
        }
      }
    }
  }

  getLiveSummary(processingFps, lightingQuality) {
    const total = this.frames.length;
    const valid = this.frames.filter((f) => f.faceDetected);
    const faceCoverage = total > 0 ? valid.length / total : 0;

    let reliable = true;
    let reason = 'Tracking quality sufficient for temporal analysis.';

    if (total < 10) {
      reliable = false;
      reason = `Collecting consecutive frames (${total}/10 minimum)...`;
    } else if (processingFps < 10) {
      reliable = false;
      reason = `Processing rate (${processingFps.toFixed(1)} FPS) is below 10 FPS; brief micro-movements may be missed.`;
    } else if (faceCoverage < 0.65) {
      reliable = false;
      reason = `Face tracking intermittent (${Math.round(faceCoverage * 100)}% coverage).`;
    } else if (lightingQuality === 'Very Dark (Unreliable)') {
      reliable = false;
      reason = 'Lighting is too dark for reliable Action Unit tracking.';
    }

    const activeAus = Object.entries(this.activeStates).map(([au, st]) => ({
      au,
      peakIntensity: Number(st.peakDelta.toFixed(2)),
      elapsedMs: Math.round((this.frames[this.frames.length - 1]?.t || st.onsetMs) - st.onsetMs),
    }));

    return {
      reliable,
      reason,
      frameCount: total,
      faceCoverage: Number(faceCoverage.toFixed(2)),
      activeAus,
      recentEvents: this.recentEvents.slice(0, 6),
    };
  }

  exportSequence(cameraFps, processingFps, lightingQuality) {
    // Normalize timestamps relative to start of window
    const t0 = this.frames[0]?.t || 0;
    return {
      cameraFps: Number(cameraFps.toFixed(1)),
      processingFps: Number(processingFps.toFixed(1)),
      lightingQuality,
      frames: this.frames.map((f) => ({
        t: Number((f.t - t0).toFixed(1)),
        faceDetected: f.faceDetected,
        aus: f.aus,
        headPose: f.headPose,
        ear: f.ear,
      })),
    };
  }
}
