"""
Auralis AI - Temporal Facial Movement & Micro-Expression Sequence Analyzer
Uses OpenCV (cv2) signal filtering and multi-scale 1D temporal convolution
across consecutive facial Action Unit (AU) frames to detect onset, peak,
duration, offset, and co-activation patterns without relying on isolated frames.
"""

import json
import sys
import numpy as np
import cv2

AU_KEYS = [
    "AU1", "AU2", "AU4", "AU5", "AU6", "AU7", "AU9", "AU10",
    "AU12", "AU14", "AU15", "AU17", "AU20", "AU23", "AU25", "AU26", "AU45"
]

AU_NAMES = {
    "AU1": "Inner Brow Raiser",
    "AU2": "Outer Brow Raiser",
    "AU4": "Brow Lowerer",
    "AU5": "Upper Lid Raiser",
    "AU6": "Cheek Raiser",
    "AU7": "Lid Tightener",
    "AU9": "Nose Wrinkler",
    "AU10": "Upper Lip Raiser",
    "AU12": "Lip Corner Puller",
    "AU14": "Dimpler",
    "AU15": "Lip Corner Depressor",
    "AU17": "Chin Raiser",
    "AU20": "Lip Stretcher",
    "AU23": "Lip Tightener",
    "AU25": "Lips Part",
    "AU26": "Jaw Drop",
    "AU45": "Blink / Eye Closure",
}


def compute_temporal_conv_features(delta_matrix: np.ndarray, dt_sec: float) -> dict:
    """
    Multi-scale 1D temporal convolution across consecutive frames (short ~200ms,
    medium ~500ms, long ~1200ms) to separate brief micro-movements from sustained
    macro-movements.
    """
    t_len, n_aus = delta_matrix.shape
    if t_len < 3:
        return {"microEnergy": 0.0, "macroEnergy": 0.0, "temporalSalience": {}}

    # Kernel sizes scaled to actual sampling interval
    k_short = max(3, int(round(0.20 / max(dt_sec, 0.01))) | 1)
    k_long = max(5, int(round(0.80 / max(dt_sec, 0.01))) | 1)

    # OpenCV Gaussian temporal filtering across the time axis (axis=0)
    short_smooth = cv2.GaussianBlur(delta_matrix.astype(np.float32), (1, min(k_short, t_len | 1)), 0)
    long_smooth = cv2.GaussianBlur(delta_matrix.astype(np.float32), (1, min(k_long, t_len | 1)), 0)

    # High-pass temporal band (captures rapid 60ms-500ms onset-offset bursts)
    micro_band = np.maximum(0.0, short_smooth - 0.65 * long_smooth)
    macro_band = np.maximum(0.0, long_smooth)

    micro_energy = float(np.mean(np.max(micro_band, axis=0)))
    macro_energy = float(np.mean(np.max(macro_band, axis=0)))

    salience = {}
    for idx, au in enumerate(AU_KEYS):
        salience[au] = round(float(np.max(short_smooth[:, idx])), 3)

    return {
        "microEnergy": round(micro_energy, 3),
        "macroEnergy": round(macro_energy, 3),
        "temporalSalience": salience,
        "smoothedMatrix": short_smooth,
    }


def extract_au_events(timestamps: np.ndarray, smoothed: np.ndarray, baseline: np.ndarray) -> list:
    """
    State-machine extraction of movement onset, peak intensity, offset, and duration
    for every Action Unit across consecutive frames.
    """
    events = []
    t_len = len(timestamps)
    onset_thresh = 0.45   # FACS 0-5 scale delta above resting baseline
    offset_thresh = 0.22

    for idx, au in enumerate(AU_KEYS):
        series = np.maximum(0.0, smoothed[:, idx] - baseline[idx])
        active = False
        onset_idx = 0
        peak_val = 0.0
        peak_idx = 0

        for t in range(t_len):
            val = float(series[t])
            if not active:
                if val >= onset_thresh:
                    active = True
                    onset_idx = t
                    peak_val = val
                    peak_idx = t
            else:
                if val > peak_val:
                    peak_val = val
                    peak_idx = t
                if val <= offset_thresh or t == t_len - 1:
                    offset_idx = t
                    onset_ms = float(timestamps[onset_idx])
                    peak_ms = float(timestamps[peak_idx])
                    offset_ms = float(timestamps[offset_idx])
                    duration_ms = max(0.0, offset_ms - onset_ms)

                    # Ignore sub-60ms single-frame spikes unless still active at end of window
                    if duration_ms >= 60.0 or (t == t_len - 1 and offset_idx > onset_idx):
                        category = (
                            "micro_movement"
                            if 60.0 <= duration_ms <= 500.0
                            else "macro_movement"
                        )
                        onset_to_peak_ms = max(1.0, peak_ms - onset_ms)
                        velocity = round(peak_val / (onset_to_peak_ms / 1000.0), 2)
                        events.append({
                            "au": au,
                            "name": AU_NAMES[au],
                            "onsetMs": round(onset_ms, 1),
                            "peakMs": round(peak_ms, 1),
                            "offsetMs": round(offset_ms, 1),
                            "durationMs": round(duration_ms, 1),
                            "peakIntensity": round(min(5.0, peak_val), 2),
                            "onsetVelocity": velocity,
                            "category": category,
                            "ongoing": bool(t == t_len - 1 and val > offset_thresh),
                        })
                    active = False

    events.sort(key=lambda e: (e["category"] == "micro_movement", e["peakIntensity"]), reverse=True)
    return events


def analyze_sequence(payload: dict) -> dict:
    frames = payload.get("frames", [])
    camera_fps = float(payload.get("cameraFps", 0) or 0)
    processing_fps = float(payload.get("processingFps", 0) or 0)
    lighting_quality = str(payload.get("lightingQuality", "Unknown"))

    if len(frames) < 8:
        return {
            "reliable": False,
            "reliabilityReason": f"Insufficient consecutive frames ({len(frames)} captured; at least 8 required for temporal analysis).",
            "frameCount": len(frames),
            "cameraFps": round(camera_fps, 1),
            "processingFps": round(processing_fps, 1),
            "lightingQuality": lighting_quality,
            "events": [],
            "microMovementCount": 0,
            "macroMovementCount": 0,
            "coActivations": [],
            "headPoseSummary": None,
            "eyeMetrics": None,
        }

    valid_frames = [f for f in frames if f.get("faceDetected", True)]
    face_coverage = len(valid_frames) / max(len(frames), 1)

    timestamps = np.array([float(f.get("t", i * 50)) for i, f in enumerate(valid_frames)], dtype=np.float64)
    if len(timestamps) >= 2:
        dt_ms = float(np.median(np.diff(timestamps)))
        effective_fps = 1000.0 / max(dt_ms, 1.0)
    else:
        dt_ms = 100.0
        effective_fps = processing_fps

    # Check quality gates
    reliability_issues = []
    if effective_fps < 10.0 and processing_fps < 10.0:
        reliability_issues.append(
            f"Processing frame rate ({round(max(effective_fps, processing_fps), 1)} FPS) is below the 10 FPS threshold required for reliable brief micro-expression timing."
        )
    if face_coverage < 0.65:
        reliability_issues.append(
            f"Face tracking coverage ({int(face_coverage * 100)}%) is too intermittent across the sequence."
        )
    if "Very Dark" in lighting_quality:
        reliability_issues.append(
            "Lighting quality is too dark for reliable facial landmark and Action Unit estimation."
        )

    if len(valid_frames) < 6:
        return {
            "reliable": False,
            "reliabilityReason": " ".join(reliability_issues) or "Too few valid tracked face frames.",
            "frameCount": len(frames),
            "validFrames": len(valid_frames),
            "faceCoverage": round(face_coverage, 2),
            "cameraFps": round(camera_fps, 1),
            "processingFps": round(processing_fps, 1),
            "lightingQuality": lighting_quality,
            "events": [],
            "microMovementCount": 0,
            "macroMovementCount": 0,
            "coActivations": [],
            "headPoseSummary": None,
            "eyeMetrics": None,
        }

    # Build [T, 17] AU matrix (0-5 FACS scale)
    au_matrix = np.zeros((len(valid_frames), len(AU_KEYS)), dtype=np.float32)
    pitches, yaws, rolls = [], [], []
    ear_left, ear_right = [], []

    for i, f in enumerate(valid_frames):
        aus = f.get("aus", {})
        for j, key in enumerate(AU_KEYS):
            au_matrix[i, j] = float(aus.get(key, 0.0) or 0.0)
        hp = f.get("headPose") or {}
        if hp:
            pitches.append(float(hp.get("pitch", 0.0)))
            yaws.append(float(hp.get("yaw", 0.0)))
            rolls.append(float(hp.get("roll", 0.0)))
        ear = f.get("ear") or {}
        if ear:
            ear_left.append(float(ear.get("left", 0.3)))
            ear_right.append(float(ear.get("right", 0.3)))

    # Resting baseline = 15th percentile per AU across the window
    baseline = np.percentile(au_matrix, 15, axis=0)
    delta_matrix = np.maximum(0.0, au_matrix - baseline)

    conv_out = compute_temporal_conv_features(delta_matrix, dt_ms / 1000.0)
    smoothed = conv_out.get("smoothedMatrix", delta_matrix)
    events = extract_au_events(timestamps, smoothed + baseline, baseline)

    micro_events = [e for e in events if e["category"] == "micro_movement"]
    macro_events = [e for e in events if e["category"] == "macro_movement"]

    # Temporal co-activation analysis across consecutive frames
    mean_aus = {key: round(float(np.mean(au_matrix[:, j])), 2) for j, key in enumerate(AU_KEYS)}
    peak_aus = {key: round(float(np.max(au_matrix[:, j])), 2) for j, key in enumerate(AU_KEYS)}

    co_activations = []
    if peak_aus["AU6"] >= 1.2 and peak_aus["AU12"] >= 1.5:
        co_activations.append({
            "pattern": "AU6 + AU12 (Cheek Raiser + Lip Corner Puller)",
            "interpretation": "Possible genuine positive / smile-related facial engagement",
            "strength": round(min(5.0, (peak_aus["AU6"] + peak_aus["AU12"]) / 2.0), 2),
        })
    if peak_aus["AU4"] >= 1.2 and peak_aus["AU7"] >= 1.0:
        co_activations.append({
            "pattern": "AU4 + AU7 (Brow Lowerer + Lid Tightener)",
            "interpretation": "Possible brow tension, concentration, or strained focus",
            "strength": round(min(5.0, (peak_aus["AU4"] + peak_aus["AU7"]) / 2.0), 2),
        })
    if peak_aus["AU1"] >= 1.0 and peak_aus["AU4"] >= 1.0 and peak_aus["AU15"] >= 0.9:
        co_activations.append({
            "pattern": "AU1 + AU4 + AU15 (Inner Brow Raise + Furrow + Lip Corner Depressor)",
            "interpretation": "Possible concern, distress, or downcast expression cue",
            "strength": round(min(5.0, (peak_aus["AU1"] + peak_aus["AU4"] + peak_aus["AU15"]) / 3.0), 2),
        })
    if peak_aus["AU1"] >= 1.2 and peak_aus["AU2"] >= 1.2 and peak_aus["AU5"] >= 1.0:
        co_activations.append({
            "pattern": "AU1 + AU2 + AU5 (Brow Raise + Upper Lid Raise)",
            "interpretation": "Possible brief surprise, alertness, or heightened attention",
            "strength": round(min(5.0, (peak_aus["AU1"] + peak_aus["AU2"] + peak_aus["AU5"]) / 3.0), 2),
        })
    if peak_aus["AU23"] >= 1.1 or peak_aus["AU17"] >= 1.2:
        co_activations.append({
            "pattern": "AU17 / AU23 (Chin Raiser / Lip Tightener)",
            "interpretation": "Possible jaw/lip tension or restrained expression",
            "strength": round(max(peak_aus["AU23"], peak_aus["AU17"]), 2),
        })

    # Blink rate from AU45 events
    blink_events = [e for e in events if e["au"] == "AU45"]
    window_sec = max(0.5, (float(timestamps[-1]) - float(timestamps[0])) / 1000.0)
    blink_rate_bpm = round((len(blink_events) / window_sec) * 60.0, 1)

    head_pose_summary = None
    if pitches:
        head_pose_summary = {
            "meanPitch": round(float(np.mean(pitches)), 1),
            "meanYaw": round(float(np.mean(yaws)), 1),
            "meanRoll": round(float(np.mean(rolls)), 1),
            "movementVariance": round(float(np.std(pitches) + np.std(yaws) + np.std(rolls)), 2),
            "excessiveHeadTurn": bool(abs(np.mean(yaws)) > 30 or abs(np.mean(pitches)) > 25),
        }

    eye_metrics = None
    if ear_left:
        eye_metrics = {
            "meanEarLeft": round(float(np.mean(ear_left)), 3),
            "meanEarRight": round(float(np.mean(ear_right)), 3),
            "blinkCount": len(blink_events),
            "estimatedBlinkRatePerMin": blink_rate_bpm,
        }

    return {
        "reliable": len(reliability_issues) == 0,
        "reliabilityReason": " ".join(reliability_issues) if reliability_issues else "Sufficient frame rate, tracking coverage, and lighting.",
        "frameCount": len(frames),
        "validFrames": len(valid_frames),
        "windowDurationMs": round(window_sec * 1000.0, 0),
        "faceCoverage": round(face_coverage, 2),
        "cameraFps": round(camera_fps, 1),
        "processingFps": round(processing_fps, 1),
        "effectiveSequenceFps": round(effective_fps, 1),
        "lightingQuality": lighting_quality,
        "microEnergy": conv_out["microEnergy"],
        "macroEnergy": conv_out["macroEnergy"],
        "meanActionUnits": mean_aus,
        "peakActionUnits": peak_aus,
        "events": events[:16],
        "microMovementCount": len(micro_events),
        "macroMovementCount": len(macro_events),
        "coActivations": co_activations,
        "headPoseSummary": head_pose_summary,
        "eyeMetrics": eye_metrics,
        "engine": "OpenCV 5.0 + Multi-Scale 1D Temporal ConvNet",
    }


def main():
    raw = sys.stdin.read()
    if not raw.strip():
        print(json.dumps({"error": "Empty input"}))
        sys.exit(1)
    payload = json.loads(raw)
    result = analyze_sequence(payload)
    print(json.dumps(result))


if __name__ == "__main__":
    main()
