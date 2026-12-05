import { FilesetResolver, FaceLandmarker, DrawingUtils } from '@mediapipe/tasks-vision';

/**
 * FACS Action Unit metadata mapped from MediaPipe 52 ARKit blendshapes.
 * All scores are converted to the standard 0.0 - 5.0 FACS intensity scale.
 */
export const AU_DEFINITIONS = [
  { key: 'AU1', name: 'Inner Brow Raiser', region: 'brow' },
  { key: 'AU2', name: 'Outer Brow Raiser', region: 'brow' },
  { key: 'AU4', name: 'Brow Lowerer', region: 'brow' },
  { key: 'AU5', name: 'Upper Lid Raiser', region: 'eye' },
  { key: 'AU6', name: 'Cheek Raiser', region: 'cheek' },
  { key: 'AU7', name: 'Lid Tightener', region: 'eye' },
  { key: 'AU9', name: 'Nose Wrinkler', region: 'midface' },
  { key: 'AU10', name: 'Upper Lip Raiser', region: 'mouth' },
  { key: 'AU12', name: 'Lip Corner Puller', region: 'mouth' },
  { key: 'AU14', name: 'Dimpler', region: 'mouth' },
  { key: 'AU15', name: 'Lip Corner Depressor', region: 'mouth' },
  { key: 'AU17', name: 'Chin Raiser', region: 'mouth' },
  { key: 'AU20', name: 'Lip Stretcher', region: 'mouth' },
  { key: 'AU23', name: 'Lip Tightener', region: 'mouth' },
  { key: 'AU25', name: 'Lips Part', region: 'mouth' },
  { key: 'AU26', name: 'Jaw Drop', region: 'mouth' },
  { key: 'AU45', name: 'Blink / Eye Closure', region: 'eye' },
];

let cachedLandmarker = null;
let cachedDelegate = null;

/**
 * Initialize MediaPipe Face Landmarker with GPU acceleration and automatic CPU fallback.
 */
export async function initFaceLandmarker() {
  if (cachedLandmarker) {
    return { landmarker: cachedLandmarker, delegate: cachedDelegate };
  }

  const vision = await FilesetResolver.forVisionTasks('/mediapipe/wasm');
  const baseOptionsCommon = {
    modelAssetPath: '/mediapipe/face_landmarker.task',
  };

  try {
    cachedLandmarker = await FaceLandmarker.createFromOptions(vision, {
      baseOptions: { ...baseOptionsCommon, delegate: 'GPU' },
      runningMode: 'VIDEO',
      numFaces: 1,
      outputFaceBlendshapes: true,
      outputFacialTransformationMatrixes: true,
      minFaceDetectionConfidence: 0.5,
      minFacePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
    cachedDelegate = 'GPU';
  } catch (gpuErr) {
    console.warn('MediaPipe GPU delegate unavailable, falling back to CPU:', gpuErr?.message);
    cachedLandmarker = await FaceLandmarker.createFromOptions(vision, {
      baseOptions: { ...baseOptionsCommon, delegate: 'CPU' },
      runningMode: 'VIDEO',
      numFaces: 1,
      outputFaceBlendshapes: true,
      outputFacialTransformationMatrixes: true,
      minFaceDetectionConfidence: 0.5,
      minFacePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
    cachedDelegate = 'CPU';
  }

  return { landmarker: cachedLandmarker, delegate: cachedDelegate };
}

/**
 * Map MediaPipe 52 blendshape categories to 17 FACS Action Units (0.0 - 5.0 scale).
 * Uses consistent un-mirrored anatomical left/right channels.
 */
export function extractActionUnits(blendshapeCategories = []) {
  const b = {};
  for (const cat of blendshapeCategories) {
    b[cat.categoryName] = cat.score;
  }
  const avg = (k1, k2) => ((b[k1] || 0) + (b[k2] || 0)) * 0.5;
  const toFacs = (v) => Number(Math.min(5.0, Math.max(0.0, v * 5.0)).toFixed(3));

  const aus = {
    AU1: toFacs(b.browInnerUp || 0),
    AU2: toFacs(avg('browOuterUpLeft', 'browOuterUpRight')),
    AU4: toFacs(avg('browDownLeft', 'browDownRight')),
    AU5: toFacs(avg('eyeWideLeft', 'eyeWideRight')),
    AU6: toFacs(avg('cheekSquintLeft', 'cheekSquintRight')),
    AU7: toFacs(avg('eyeSquintLeft', 'eyeSquintRight')),
    AU9: toFacs(avg('noseSneerLeft', 'noseSneerRight')),
    AU10: toFacs(avg('mouthUpperUpLeft', 'mouthUpperUpRight')),
    AU12: toFacs(avg('mouthSmileLeft', 'mouthSmileRight')),
    AU14: toFacs(avg('mouthDimpleLeft', 'mouthDimpleRight')),
    AU15: toFacs(avg('mouthFrownLeft', 'mouthFrownRight')),
    AU17: toFacs(b.mouthShrugLower || 0),
    AU20: toFacs(avg('mouthStretchLeft', 'mouthStretchRight')),
    AU23: toFacs(avg('mouthPressLeft', 'mouthPressRight')),
    AU25: toFacs(Math.max(b.mouthFunnel || 0, (b.jawOpen || 0) * 0.6)),
    AU26: toFacs(b.jawOpen || 0),
    AU45: toFacs(avg('eyeBlinkLeft', 'eyeBlinkRight')),
  };

  // Preserve anatomical left/right asymmetry checks
  const asymmetry = {
    smileAsymmetry: Number(Math.abs((b.mouthSmileLeft || 0) - (b.mouthSmileRight || 0)).toFixed(3)),
    browAsymmetry: Number(Math.abs((b.browOuterUpLeft || 0) - (b.browOuterUpRight || 0)).toFixed(3)),
    eyeBlinkLeft: Number((b.eyeBlinkLeft || 0).toFixed(3)),
    eyeBlinkRight: Number((b.eyeBlinkRight || 0).toFixed(3)),
  };

  return { aus, asymmetry };
}

/**
 * Decompose MediaPipe 4x4 column-major facialTransformationMatrix into Euler angles (deg).
 */
export function extractHeadPose(matrixData) {
  if (!matrixData || matrixData.length < 16) {
    return { pitch: 0, yaw: 0, roll: 0 };
  }
  // Column-major 4x4 rotation submatrix
  const r00 = matrixData[0], r10 = matrixData[1], r20 = matrixData[2];
  const r01 = matrixData[4], r11 = matrixData[5], r21 = matrixData[6];
  const r02 = matrixData[8], r12 = matrixData[9], r22 = matrixData[10];

  const sy = Math.sqrt(r00 * r00 + r10 * r10);
  let pitch, yaw, roll;
  if (sy > 1e-6) {
    pitch = Math.atan2(r21, r22);
    yaw = Math.atan2(-r20, sy);
    roll = Math.atan2(r10, r00);
  } else {
    pitch = Math.atan2(-r12, r11);
    yaw = Math.atan2(-r20, sy);
    roll = 0;
  }

  const deg = 180 / Math.PI;
  return {
    pitch: Number((pitch * deg).toFixed(1)),
    yaw: Number((yaw * deg).toFixed(1)),
    roll: Number((roll * deg).toFixed(1)),
  };
}

/**
 * Compute Eye Aspect Ratio (EAR) from MediaPipe 478 landmarks.
 * Anatomical left eye: 362, 385, 387, 263, 373, 380
 * Anatomical right eye: 33, 160, 158, 133, 153, 144
 */
export function extractEyeMetrics(landmarks) {
  if (!landmarks || landmarks.length < 468) {
    return { left: 0.3, right: 0.3 };
  }
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const calcEar = (idx) => {
    const p1 = landmarks[idx[0]], p2 = landmarks[idx[1]], p3 = landmarks[idx[2]];
    const p4 = landmarks[idx[3]], p5 = landmarks[idx[4]], p6 = landmarks[idx[5]];
    const h = dist(p1, p4);
    if (h < 1e-5) return 0.3;
    return Number(((dist(p2, p6) + dist(p3, p5)) / (2.0 * h)).toFixed(3));
  };

  return {
    left: calcEar([362, 385, 387, 263, 373, 380]),
    right: calcEar([33, 160, 158, 133, 153, 144]),
  };
}

/**
 * Assess lighting & contrast quality on a tiny un-mirrored offscreen canvas (96x72).
 */
export function assessLightingQuality(videoEl, sampleCanvas) {
  if (!videoEl || !sampleCanvas || videoEl.videoWidth === 0) {
    return { quality: 'Unknown', meanLuma: 0, contrast: 0 };
  }
  const w = 96;
  const h = 72;
  if (sampleCanvas.width !== w) sampleCanvas.width = w;
  if (sampleCanvas.height !== h) sampleCanvas.height = h;

  const ctx = sampleCanvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(videoEl, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;

  let sum = 0;
  let sumSq = 0;
  let darkCount = 0;
  let brightCount = 0;
  const n = w * h;

  for (let i = 0; i < data.length; i += 4) {
    const luma = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    sum += luma;
    sumSq += luma * luma;
    if (luma < 28) darkCount++;
    if (luma > 238) brightCount++;
  }

  const meanLuma = sum / n;
  const stdDev = Math.sqrt(Math.max(0, sumSq / n - meanLuma * meanLuma));
  const darkRatio = darkCount / n;
  const brightRatio = brightCount / n;

  let quality = 'Optimal';
  if (meanLuma < 38 || darkRatio > 0.65) {
    quality = 'Very Dark (Unreliable)';
  } else if (meanLuma < 68) {
    quality = 'Low Light';
  } else if (meanLuma > 215 || brightRatio > 0.45) {
    quality = 'Overexposed';
  } else if (stdDev < 20) {
    quality = 'Low Contrast';
  }

  return {
    quality,
    meanLuma: Math.round(meanLuma),
    contrast: Math.round(stdDev),
  };
}

/**
 * Draw MediaPipe Face Landmarker mesh and region highlights onto overlay canvas.
 * Operates in raw un-mirrored video coordinate space; CSS wrapper handles preview mirroring cleanly.
 */
export function drawLandmarkOverlay(canvasEl, landmarks, options = { showMesh: true, showMovements: true }) {
  if (!canvasEl) return;
  const ctx = canvasEl.getContext('2d');
  ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
  if (!landmarks || landmarks.length === 0) return;

  const drawingUtils = new DrawingUtils(ctx);

  if (options.showMesh) {
    drawingUtils.drawConnectors(landmarks, FaceLandmarker.FACE_LANDMARKS_TESSELATION, {
      color: 'rgba(56, 189, 248, 0.14)',
      lineWidth: 0.7,
    });
    drawingUtils.drawConnectors(landmarks, FaceLandmarker.FACE_LANDMARKS_FACE_OVAL, {
      color: 'rgba(34, 211, 238, 0.55)',
      lineWidth: 1.4,
    });
  }

  if (options.showMovements) {
    // Eye regions (anatomical left & right)
    drawingUtils.drawConnectors(landmarks, FaceLandmarker.FACE_LANDMARKS_LEFT_EYE, {
      color: '#34d399',
      lineWidth: 1.4,
    });
    drawingUtils.drawConnectors(landmarks, FaceLandmarker.FACE_LANDMARKS_RIGHT_EYE, {
      color: '#34d399',
      lineWidth: 1.4,
    });
    // Eyebrows
    drawingUtils.drawConnectors(landmarks, FaceLandmarker.FACE_LANDMARKS_LEFT_EYEBROW, {
      color: '#a78bfa',
      lineWidth: 1.8,
    });
    drawingUtils.drawConnectors(landmarks, FaceLandmarker.FACE_LANDMARKS_RIGHT_EYEBROW, {
      color: '#a78bfa',
      lineWidth: 1.8,
    });
    // Lips / Mouth
    drawingUtils.drawConnectors(landmarks, FaceLandmarker.FACE_LANDMARKS_LIPS, {
      color: '#fbbf24',
      lineWidth: 1.5,
    });
  }
}
