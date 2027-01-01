import AwarenessCheckIn from '../components/AwarenessCheckIn';
import { useState, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import axios from 'axios';
import { Link, useNavigate } from 'react-router-dom';
import {
  AreaChart,
  Area,
  ResponsiveContainer,
  XAxis,
  YAxis,
  Tooltip,
} from 'recharts';
import Navbar from '../components/Navbar';
import {
  initFaceLandmarker,
  extractActionUnits,
  extractHeadPose,
  extractEyeMetrics,
  assessLightingQuality,
  drawLandmarkOverlay,
  AU_DEFINITIONS,
} from '../vision/mediaPipeTracker';
import { TemporalRingBuffer } from '../vision/temporalRingBuffer';
import {
  Brain,
  Sparkles,
  Smile,
  Feather,
  MinusCircle,
  CloudRain,
  Flame,
  AlertCircle,
  BatteryLow,
  Layers,
  BarChart3,
  Edit3,
  Trash2,
  Clock,
  Zap,
  Activity,
  CheckCircle2,
  X,
  Wind,
  Cpu,
  ArrowRight,
  ShieldCheck,
  RefreshCw,
  Send,
  Check,
  ChevronDown,
  HelpCircle,
  Headphones,
  BookOpen,
  TrendingUp,
  MessageSquareQuote,
  SlidersHorizontal,
  Camera,
  Scan,
  Eye,
  Play,
  Square,
  FlipHorizontal2,
  Sun,
  Gauge,
  Compass,
} from 'lucide-react';

const EMOTION_METAS = {
  happy: {
    label: 'Happy',
    icon: Smile,
    color: 'from-amber-500/20 to-yellow-500/10 text-amber-300 border-amber-500/40 shadow-amber-500/10',
    bg: 'bg-amber-500/15',
    text: 'text-amber-400',
    badge: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
  },
  excited: {
    label: 'Excited',
    icon: Sparkles,
    color: 'from-yellow-500/20 to-orange-500/10 text-yellow-300 border-yellow-500/40 shadow-yellow-500/10',
    bg: 'bg-yellow-500/15',
    text: 'text-yellow-400',
    badge: 'bg-yellow-500/20 text-yellow-300 border-yellow-500/40',
  },
  calm: {
    label: 'Calm',
    icon: Feather,
    color: 'from-emerald-500/20 to-teal-500/10 text-emerald-300 border-emerald-500/40 shadow-emerald-500/10',
    bg: 'bg-emerald-500/15',
    text: 'text-emerald-400',
    badge: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
  },
  neutral: {
    label: 'Neutral',
    icon: MinusCircle,
    color: 'from-slate-500/20 to-gray-500/10 text-slate-300 border-slate-500/40 shadow-slate-500/10',
    bg: 'bg-slate-500/15',
    text: 'text-slate-400',
    badge: 'bg-slate-500/20 text-slate-300 border-slate-500/40',
  },
  sad: {
    label: 'Sad',
    icon: CloudRain,
    color: 'from-blue-500/20 to-cyan-500/10 text-blue-300 border-blue-500/40 shadow-blue-500/10',
    bg: 'bg-blue-500/15',
    text: 'text-blue-400',
    badge: 'bg-blue-500/20 text-blue-300 border-blue-500/40',
  },
  stressed: {
    label: 'Stressed',
    icon: Flame,
    color: 'from-red-500/20 to-rose-500/10 text-red-300 border-red-500/40 shadow-red-500/10',
    bg: 'bg-red-500/15',
    text: 'text-red-400',
    badge: 'bg-red-500/20 text-red-300 border-red-500/40',
  },
  anxious: {
    label: 'Anxious',
    icon: AlertCircle,
    color: 'from-orange-500/20 to-amber-500/10 text-orange-300 border-orange-500/40 shadow-orange-500/10',
    bg: 'bg-orange-500/15',
    text: 'text-orange-400',
    badge: 'bg-orange-500/20 text-orange-300 border-orange-500/40',
  },
  tired: {
    label: 'Tired',
    icon: BatteryLow,
    color: 'from-indigo-500/20 to-purple-500/10 text-indigo-300 border-indigo-500/40 shadow-indigo-500/10',
    bg: 'bg-indigo-500/15',
    text: 'text-indigo-400',
    badge: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40',
  },
  overwhelmed: {
    label: 'Overwhelmed',
    icon: Layers,
    color: 'from-rose-500/20 to-pink-500/10 text-rose-300 border-rose-500/40 shadow-rose-500/10',
    bg: 'bg-rose-500/15',
    text: 'text-rose-400',
    badge: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
  },
};

const SUGGESTED_PROMPTS = [
  "I've been feeling overwhelmed by project deadlines and poor sleep...",
  "Today was surprisingly productive and I feel energized, though tired.",
  "Feeling peaceful and calm after taking a long break from screens.",
  "Struggling to focus today, feeling anxious about upcoming evaluations...",
];

const FEATURED_AUS = ['AU1', 'AU2', 'AU4', 'AU5', 'AU6', 'AU7', 'AU12', 'AU15', 'AU23', 'AU26', 'AU45'];

const MoodTracking = () => {
  const navigate = useNavigate();

  // Mode Selection
  const [detectionMode, setDetectionMode] = useState('facial');

  // Camera & Vision Refs
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const lumaCanvasRef = useRef(null);
  const streamRef = useRef(null);
  const landmarkerRef = useRef(null);
  const rafRef = useRef(null);
  const vfcRef = useRef(null);
  const ringBufferRef = useRef(new TemporalRingBuffer(150));

  // Camera Device & Orientation Config
  const [devices, setDevices] = useState([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');
  const [resolution, setResolution] = useState('640x480');
  const [targetFps, setTargetFps] = useState(30);
  const [mirrorPreview, setMirrorPreview] = useState(true); // Visual-only selfie preview mirror
  const [showMesh, setShowMesh] = useState(true);
  const [showMovements, setShowMovements] = useState(true);

  // Vision Pipeline Status
  const [modelsLoading, setModelsLoading] = useState(false);
  const [activeDelegate, setActiveDelegate] = useState(null); // 'GPU' | 'CPU'
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState(null);
  const [faceDetected, setFaceDetected] = useState(false);

  // Real-time Telemetry State (Strictly measured, never fabricated)
  const [cameraFps, setCameraFps] = useState(0);
  const [processingFps, setProcessingFps] = useState(0);
  const [lightingInfo, setLightingInfo] = useState({ quality: 'Unknown', meanLuma: 0, contrast: 0 });
  const [liveAus, setLiveAus] = useState({});
  const [headPose, setHeadPose] = useState({ pitch: 0, yaw: 0, roll: 0 });
  const [eyeMetrics, setEyeMetrics] = useState({ left: 0.3, right: 0.3 });
  const [temporalSummary, setTemporalSummary] = useState({
    reliable: false,
    reason: 'Camera inactive.',
    frameCount: 0,
    faceCoverage: 0,
    activeAus: [],
    recentEvents: [],
  });
  const [faceScanNote, setFaceScanNote] = useState('');

  // Conversational Reflection State
  const [journalText, setJournalText] = useState('');
  const [contextNotes, setContextNotes] = useState('');
  const [showNotes, setShowNotes] = useState(false);

  // Analysis & Feedback State
  const [analyzing, setAnalyzing] = useState(false);
  const [currentResult, setCurrentResult] = useState(null);
  const [feedbackStatus, setFeedbackStatus] = useState(null);
  const [showCorrectDropdown, setShowCorrectDropdown] = useState(false);
  const [correctionEmotion, setCorrectionEmotion] = useState('calm');

  // Breathing Exercise State
  const [breathingActive, setBreathingActive] = useState(false);
  const [breathingPhase, setBreathingPhase] = useState('Inhale');
  const [breathingTimer, setBreathingTimer] = useState(4);

  // Trends & History State
  const [trends, setTrends] = useState(null);
  const [trendDays, setTrendDays] = useState(30);
  const [entries, setEntries] = useState([]);
  const [historyFilter, setHistoryFilter] = useState('all');
  const [initialLoading, setInitialLoading] = useState(true);
  const [activeHistoryModal, setActiveHistoryModal] = useState(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState(null);
  const [toast, setToast] = useState(null);

  const showToast = (message, type = 'info') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4500);
  };

  // Enumerate cameras (after permission or on mount)
  const refreshCameraDevices = useCallback(async () => {
    try {
      if (!navigator.mediaDevices?.enumerateDevices) return;
      const all = await navigator.mediaDevices.enumerateDevices();
      const videoInputs = all.filter((d) => d.kind === 'videoinput');
      setDevices(videoInputs);
      if (!selectedDeviceId && videoInputs.length > 0) {
        setSelectedDeviceId(videoInputs[0].deviceId);
      }
    } catch {
      // Ignore before permission granted
    }
  }, [selectedDeviceId]);

  useEffect(() => {
    refreshCameraDevices();
  }, [refreshCameraDevices]);

  const stopCamera = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (vfcRef.current && videoRef.current?.cancelVideoFrameCallback) {
      try {
        videoRef.current.cancelVideoFrameCallback(vfcRef.current);
      } catch {
        // Ignore
      }
      vfcRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        track.onended = null;
        track.stop();
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    if (canvasRef.current) {
      const ctx = canvasRef.current.getContext('2d');
      if (ctx) ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
    }
    setCameraActive(false);
    setFaceDetected(false);
    setCameraFps(0);
    setProcessingFps(0);
  }, []);

  useEffect(() => {
    fetchEntries();
    fetchTrends();
  }, [historyFilter, trendDays]);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  // Breathing Exercise Timer
  useEffect(() => {
    let interval = null;
    if (breathingActive) {
      interval = setInterval(() => {
        setBreathingTimer((prev) => {
          if (prev <= 1) {
            setBreathingPhase((current) => {
              if (current === 'Inhale') return 'Hold';
              if (current === 'Hold') return 'Exhale';
              return 'Inhale';
            });
            return 4;
          }
          return prev - 1;
        });
      }, 1000);
    } else {
      setBreathingTimer(4);
      setBreathingPhase('Inhale');
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [breathingActive]);

  const fetchEntries = async () => {
    try {
      const params = new URLSearchParams();
      if (historyFilter !== 'all') params.set('mood', historyFilter);
      const res = await axios.get(`/api/mood?${params.toString()}`);
      if (res.data?.success && res.data?.data?.entries) {
        setEntries(res.data.data.entries);
      }
    } catch (err) {
      console.error('Failed to load mood records:', err);
    } finally {
      setInitialLoading(false);
    }
  };

  const fetchTrends = async () => {
    try {
      const res = await axios.get(`/api/mood/trends?days=${trendDays}`);
      if (res.data?.success && res.data?.data) {
        setTrends(res.data.data);
      }
    } catch (err) {
      console.error('Failed to load emotional trends:', err);
    }
  };

  const startTrackingLoop = useCallback(() => {
    if (!videoRef.current || !landmarkerRef.current) return;

    const videoEl = videoRef.current;
    if (!lumaCanvasRef.current) {
      lumaCanvasRef.current = document.createElement('canvas');
    }

    let camFrames = 0;
    let procFrames = 0;
    let lastFpsTick = performance.now();
    let lastProcTime = 0;
    let lastLumaTime = 0;
    let lastVideoTime = -1;
    let currentLighting = { quality: 'Optimal', meanLuma: 120, contrast: 45 };

    // Measure actual Camera FPS independently via requestVideoFrameCallback
    const onVideoFrame = () => {
      camFrames++;
      if (videoEl.srcObject && videoEl.requestVideoFrameCallback) {
        vfcRef.current = videoEl.requestVideoFrameCallback(onVideoFrame);
      }
    };
    if (videoEl.requestVideoFrameCallback) {
      vfcRef.current = videoEl.requestVideoFrameCallback(onVideoFrame);
    }

    // Adaptive processing loop (target max ~20 Hz to prevent UI/GPU lag)
    const minIntervalMs = 45;

    const step = (now) => {
      if (!streamRef.current || !videoEl.srcObject) return;

      if (videoEl.readyState >= 2 && videoEl.videoWidth > 0) {
        // Sync canvas pixel dimensions to actual video dimensions
        if (
          canvasRef.current &&
          (canvasRef.current.width !== videoEl.videoWidth ||
            canvasRef.current.height !== videoEl.videoHeight)
        ) {
          canvasRef.current.width = videoEl.videoWidth;
          canvasRef.current.height = videoEl.videoHeight;
        }

        // Assess lighting quality every 500ms on un-mirrored video
        if (now - lastLumaTime >= 500) {
          currentLighting = assessLightingQuality(videoEl, lumaCanvasRef.current);
          setLightingInfo(currentLighting);
          lastLumaTime = now;
        }

        // Only run MediaPipe inference on new video frames & within adaptive FPS budget
        if (videoEl.currentTime !== lastVideoTime && now - lastProcTime >= minIntervalMs) {
          lastVideoTime = videoEl.currentTime;
          lastProcTime = now;

          try {
            // AI inference runs strictly on the raw, un-mirrored video element
            const result = landmarkerRef.current.detectForVideo(videoEl, now);
            procFrames++;

            const hasFace = result?.faceLandmarks?.length > 0;
            setFaceDetected(hasFace);

            if (hasFace) {
              const landmarks = result.faceLandmarks[0];
              const blendshapes = result.faceBlendshapes?.[0]?.categories || [];
              const matrix = result.facialTransformationMatrixes?.[0]?.data || null;

              const { aus } = extractActionUnits(blendshapes);
              const pose = extractHeadPose(matrix);
              const ear = extractEyeMetrics(landmarks);

              setLiveAus(aus);
              setHeadPose(pose);
              setEyeMetrics(ear);

              ringBufferRef.current.pushFrame({
                t: now,
                faceDetected: true,
                aus,
                headPose: pose,
                ear,
              });

              drawLandmarkOverlay(canvasRef.current, landmarks, {
                showMesh,
                showMovements,
              });
            } else {
              ringBufferRef.current.pushFrame({ t: now, faceDetected: false });
              drawLandmarkOverlay(canvasRef.current, null);
            }
          } catch {
            // Ignore transient frame decode error
          }
        }
      }

      // Report Camera FPS & Processing FPS separately every 1s
      if (now - lastFpsTick >= 1000) {
        const elapsedSec = (now - lastFpsTick) / 1000;
        const measuredCamFps = videoEl.requestVideoFrameCallback
          ? camFrames / elapsedSec
          : procFrames / elapsedSec;
        const measuredProcFps = procFrames / elapsedSec;

        setCameraFps(Number(measuredCamFps.toFixed(1)));
        setProcessingFps(Number(measuredProcFps.toFixed(1)));
        setTemporalSummary(
          ringBufferRef.current.getLiveSummary(measuredProcFps, currentLighting.quality)
        );

        camFrames = 0;
        procFrames = 0;
        lastFpsTick = now;
      }

      rafRef.current = requestAnimationFrame(step);
    };

    rafRef.current = requestAnimationFrame(step);
  }, [showMesh, showMovements]);

  const startCamera = async () => {
    setCameraError(null);
    stopCamera();
    ringBufferRef.current.reset();

    try {
      setModelsLoading(true);
      const { landmarker, delegate } = await initFaceLandmarker();
      landmarkerRef.current = landmarker;
      setActiveDelegate(delegate);
      setModelsLoading(false);

      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Webcam API (getUserMedia) is not supported in this browser.');
      }

      const [width, height] = resolution.split('x').map(Number);
      const videoConstraints = {
        width: { ideal: width },
        height: { ideal: height },
        frameRate: { ideal: targetFps, max: 60 },
      };

      if (selectedDeviceId) {
        videoConstraints.deviceId = { exact: selectedDeviceId };
      } else {
        videoConstraints.facingMode = 'user';
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: videoConstraints,
        audio: false, // Never access microphone
      });

      streamRef.current = stream;
      await refreshCameraDevices();

      // Detect camera disconnect during active analysis
      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack) {
        const settings = videoTrack.getSettings?.() || {};
        // Auto-adjust selfie mirror if camera explicitly reports environment-facing
        if (settings.facingMode === 'environment') {
          setMirrorPreview(false);
        }
        videoTrack.onended = () => {
          stopCamera();
          setCameraError('Camera was disconnected during analysis.');
          showToast('Camera disconnected.', 'error');
        };
      }

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.onloadedmetadata = () => {
          videoRef.current.play();
          setCameraActive(true);
          startTrackingLoop();
          showToast(`MediaPipe Face Landmarker active (${delegate} acceleration).`, 'info');
        };
      }
    } catch (err) {
      setModelsLoading(false);
      console.error('Camera initialization error:', err);
      setCameraError(
        err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError'
          ? 'Camera permission denied. Please grant camera access in your browser settings to run live tracking.'
          : err.name === 'NotFoundError'
          ? 'No camera device found. Connect a webcam and try again.'
          : err.message || 'Unable to start camera.'
      );
      setCameraActive(false);
    }
  };

  // Restart tracking loop when overlay toggles change without dropping camera stream
  useEffect(() => {
    if (cameraActive && rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      if (vfcRef.current && videoRef.current?.cancelVideoFrameCallback) {
        try {
          videoRef.current.cancelVideoFrameCallback(vfcRef.current);
        } catch {
          // Ignore
        }
      }
      startTrackingLoop();
    }
  }, [showMesh, showMovements, cameraActive, startTrackingLoop]);

  const handleTemporalAnalyze = async () => {
    const seq = ringBufferRef.current.exportSequence(
      cameraFps,
      processingFps,
      lightingInfo.quality
    );

    if (seq.frames.length < 8) {
      showToast('Hold steady for at least 1 second so consecutive frames can be captured.', 'error');
      return;
    }

    setAnalyzing(true);
    setCurrentResult(null);
    setFeedbackStatus(null);
    setShowCorrectDropdown(false);

    try {
      // Derive cautious auxiliary hint from measured Action Units (strictly numeric, non-diagnostic)
      const au12 = liveAus.AU12 || 0;
      const au6 = liveAus.AU6 || 0;
      const au4 = liveAus.AU4 || 0;
      const au15 = liveAus.AU15 || 0;
      let domHint = 'neutral';
      if (au12 > 1.8 && au6 > 1.0) domHint = 'happy';
      else if (au4 > 1.6 && au15 > 1.0) domHint = 'sad';
      else if (au4 > 1.8) domHint = 'stressed';

      const res = await axios.post('/api/mood/detect-facial', {
        dominantExpression: domHint,
        confidenceScore: temporalSummary.reliable ? 78 : 48,
        journal: faceScanNote.trim() || 'Temporal facial movement sequence',
        sequence: seq,
      });

      if (res.data?.success && res.data?.data) {
        const { entry, analysis, detection } = res.data.data;
        setCurrentResult({ entry, detection: analysis || detection });
        showToast('Temporal sequence analyzed by OpenCV + NVIDIA Nemotron.', 'success');
        fetchEntries();
        fetchTrends();
      }
    } catch (err) {
      console.error('Temporal facial analysis failed:', err);
      showToast(err.response?.data?.message || 'Failed to analyze temporal sequence.', 'error');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleTextAnalyze = async (e) => {
    e.preventDefault();
    if (!journalText.trim()) {
      showToast('Please describe your thoughts or how your day has been.', 'error');
      return;
    }

    setAnalyzing(true);
    setCurrentResult(null);
    setFeedbackStatus(null);
    setShowCorrectDropdown(false);

    try {
      const res = await axios.post('/api/mood/detect', {
        text: journalText,
        notes: contextNotes,
      });

      if (res.data?.success && res.data?.data) {
        const { entry, detection } = res.data.data;
        setCurrentResult({ entry, detection });
        showToast('NVIDIA Nemotron has analyzed your reflections.', 'success');
        fetchEntries();
        fetchTrends();
      }
    } catch (err) {
      console.error('Emotion detection failed:', err);
      showToast(err.response?.data?.message || 'Failed to analyze text.', 'error');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleFeedback = async (feedbackType, correctedMood = null) => {
    if (!currentResult?.entry?.id) return;

    try {
      const res = await axios.put(`/api/mood/${currentResult.entry.id}/feedback`, {
        feedback: feedbackType,
        correctedMood: correctedMood || correctionEmotion,
      });
      if (res.data?.success) {
        setFeedbackStatus(feedbackType);
        setShowCorrectDropdown(false);
        setCurrentResult((prev) => ({
          ...prev,
          entry: {
            ...prev.entry,
            userFeedback: feedbackType,
            mood: feedbackType === 'corrected' ? (correctedMood || correctionEmotion) : prev.entry.mood,
          },
        }));
        showToast(
          feedbackType === 'confirmed'
            ? 'Confirmed! Your user-verified state has been recorded.'
            : feedbackType === 'corrected'
            ? `Updated! Recorded your actual feeling as ${correctedMood || correctionEmotion}.`
            : 'Feedback noted.',
          'success'
        );
        fetchEntries();
        fetchTrends();
      }
    } catch {
      showToast('Failed to save feedback.', 'error');
    }
  };

  const confirmDelete = async () => {
    if (!deleteConfirmId) return;
    try {
      await axios.delete(`/api/mood/${deleteConfirmId}`);
      setEntries(entries.filter((e) => e.id !== deleteConfirmId));
      if (activeHistoryModal?.id === deleteConfirmId) setActiveHistoryModal(null);
      if (currentResult?.entry?.id === deleteConfirmId) setCurrentResult(null);
      setDeleteConfirmId(null);
      showToast('Record deleted successfully.', 'info');
      fetchTrends();
    } catch {
      showToast('Failed to delete entry.', 'error');
    }
  };

  const activeDetection = currentResult?.detection;
  const primaryKey = activeDetection?.primaryEmotion?.toLowerCase() || 'neutral';
  const primaryMeta = EMOTION_METAS[primaryKey] || EMOTION_METAS.neutral;
  const PrimaryIcon = primaryMeta.icon;

  const displayedAus = AU_DEFINITIONS.filter((d) => FEATURED_AUS.includes(d.key));

  return (
    <div className="min-h-screen pb-24 text-slate-100">
      <Navbar />

      {/* Toast Notification */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.95 }}
            className={`fixed top-20 right-6 z-50 p-4 rounded-2xl shadow-2xl backdrop-blur-xl border flex items-center space-x-3 ${
              toast.type === 'error'
                ? 'bg-rose-950/90 border-rose-500/40 text-rose-200'
                : 'bg-slate-900/90 border-purple-500/40 text-purple-200'
            }`}
          >
            {toast.type === 'error' ? (
              <AlertCircle className="w-5 h-5 text-rose-400 shrink-0" />
            ) : (
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
            )}
            <span className="text-xs font-medium leading-relaxed">{toast.message}</span>
            <button onClick={() => setToast(null)} className="text-slate-400 hover:text-white p-1">
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Delete Confirmation Modal */}
      <AnimatePresence>
        {deleteConfirmId && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="glass-panel p-6 max-w-sm w-full border-rose-500/30 text-center space-y-4"
            >
              <div className="w-12 h-12 rounded-full bg-rose-500/20 border border-rose-500/30 flex items-center justify-center mx-auto text-rose-400">
                <Trash2 className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-bold text-white">Delete Mood Record?</h3>
              <p className="text-xs text-slate-300">
                This will permanently delete this entry and its associated analysis from MySQL.
              </p>
              <div className="flex items-center justify-center space-x-3 pt-2">
                <button onClick={() => setDeleteConfirmId(null)} className="btn-secondary text-xs py-2 px-4 cursor-pointer">
                  Cancel
                </button>
                <button
                  onClick={confirmDelete}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs shadow-lg transition cursor-pointer"
                >
                  Yes, Delete
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 space-y-6">
        {/* Editorial CV Lab & Wellness Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-4 border-b border-white/[0.08]">
          <div>
            <div className="text-[11px] font-mono uppercase tracking-widest text-cyan-400">
              Wellness
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight mt-0.5">
              Auralis Awareness
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 mt-1 max-w-2xl">
              Check in manually or explore the optional tools below. Facial movements cannot tell you how you feel.
            </p>
          </div>

          <button
            type="button"
            onClick={() => navigate('/mood-analytics')}
            className="btn-secondary inline-flex items-center space-x-2 w-fit"
          >
            <BarChart3 className="w-4 h-4 text-cyan-400" />
            <span>Longitudinal Analytics</span>
          </button>
        </div>

        <AwarenessCheckIn standalone onSaved={() => { fetchEntries(); fetchTrends(); }} />
        <div className="flex items-center space-x-6 border-b border-white/[0.08]">
          <button
            type="button"
            onClick={() => setDetectionMode('facial')}
            className={`pb-2.5 text-xs font-semibold flex items-center space-x-2 border-b-2 transition cursor-pointer ${
              detectionMode === 'facial'
                ? 'text-white border-cyan-400'
                : 'text-slate-400 border-transparent hover:text-slate-200'
            }`}
          >
            <Camera className="w-3.5 h-3.5 text-cyan-400" />
            <span>Optional camera</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setDetectionMode('text');
              stopCamera();
            }}
            className={`pb-2.5 text-xs font-semibold flex items-center space-x-2 border-b-2 transition cursor-pointer ${
              detectionMode === 'text'
                ? 'text-white border-cyan-400'
                : 'text-slate-400 border-transparent hover:text-slate-200'
            }`}
          >
            <Brain className="w-3.5 h-3.5 text-cyan-400" />
            <span>Wellness Journal</span>
          </button>
        </div>

        {/* MODE 1: Temporal Facial Movement & Micro-Expression HUD */}
        {detectionMode === 'facial' && (
          <div className="glass-panel p-6 sm:p-8 relative overflow-hidden border-cyan-500/30 shadow-2xl space-y-6">
            {/* Header & Camera Controls */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/10 pb-4">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
                  <Scan className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold tracking-wider text-cyan-400 block">
                    MediaPipe Face Landmarker • OpenCV Temporal Sequence
                  </span>
                  <h2 className="text-xl font-black text-white">
                    Live Facial Tracking & Action Unit Telemetry
                  </h2>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {cameraActive && (
                  <span className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-emerald-950/70 border border-emerald-500/40 text-emerald-300 text-[11px] font-bold">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                    <span>CAMERA ACTIVE</span>
                  </span>
                )}

                {cameraActive ? (
                  <button
                    type="button"
                    onClick={stopCamera}
                    className="inline-flex items-center space-x-2 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition shadow-lg cursor-pointer"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                    <span>Stop Camera Immediately</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={startCamera}
                    disabled={modelsLoading}
                    className="inline-flex items-center space-x-2 px-5 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold transition shadow-lg cursor-pointer disabled:opacity-50"
                  >
                    {modelsLoading ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" />
                        <span>Initializing MediaPipe...</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>Start Camera</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>

            {/* Camera Hardware, Orientation & Overlay Controls */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 p-3.5 rounded-2xl bg-slate-900/70 border border-white/5 text-xs">
              <div>
                <label className="text-[10px] uppercase font-bold text-slate-400 block mb-1">Camera Device</label>
                <select
                  value={selectedDeviceId}
                  onChange={(e) => setSelectedDeviceId(e.target.value)}
                  disabled={cameraActive}
                  className="w-full bg-slate-950 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 disabled:opacity-50"
                >
                  {devices.length === 0 ? (
                    <option value="">Default Camera</option>
                  ) : (
                    devices.map((d, idx) => (
                      <option key={d.deviceId} value={d.deviceId}>
                        {d.label || `Camera ${idx + 1}`}
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div>
                <label className="text-[10px] uppercase font-bold text-slate-400 block mb-1">Resolution</label>
                <select
                  value={resolution}
                  onChange={(e) => setResolution(e.target.value)}
                  disabled={cameraActive}
                  className="w-full bg-slate-950 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 disabled:opacity-50"
                >
                  <option value="640x480">640 × 480 (Low CPU)</option>
                  <option value="1280x720">1280 × 720 (HD)</option>
                </select>
              </div>

              <div>
                <label className="text-[10px] uppercase font-bold text-slate-400 block mb-1">Target Camera FPS</label>
                <select
                  value={targetFps}
                  onChange={(e) => setTargetFps(Number(e.target.value))}
                  disabled={cameraActive}
                  className="w-full bg-slate-950 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 disabled:opacity-50"
                >
                  <option value={15}>15 FPS</option>
                  <option value={30}>30 FPS</option>
                </select>
              </div>

              <div className="flex items-end">
                <button
                  type="button"
                  onClick={() => setMirrorPreview((v) => !v)}
                  className={`w-full flex items-center justify-center space-x-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition cursor-pointer ${
                    mirrorPreview
                      ? 'bg-cyan-950/60 border-cyan-500/40 text-cyan-300'
                      : 'bg-slate-950 border-white/10 text-slate-400 hover:text-white'
                  }`}
                >
                  <FlipHorizontal2 className="w-3.5 h-3.5" />
                  <span>{mirrorPreview ? 'Preview: Mirrored (Selfie)' : 'Preview: True / Unmirrored'}</span>
                </button>
              </div>

              <div className="flex items-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowMesh((v) => !v)}
                  className={`flex-1 py-1.5 px-2 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                    showMesh
                      ? 'bg-purple-950/60 border-purple-500/40 text-purple-300'
                      : 'bg-slate-950 border-white/10 text-slate-400'
                  }`}
                >
                  Mesh
                </button>
                <button
                  type="button"
                  onClick={() => setShowMovements((v) => !v)}
                  className={`flex-1 py-1.5 px-2 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                    showMovements
                      ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300'
                      : 'bg-slate-950 border-white/10 text-slate-400'
                  }`}
                >
                  Regions
                </button>
              </div>
            </div>

            {cameraError && (
              <div className="p-4 rounded-xl bg-rose-950/60 border border-rose-500/30 text-rose-200 text-xs flex items-start space-x-3">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <p className="font-semibold">{cameraError}</p>
              </div>
            )}

            {/* Main HUD Grid: Dominant 8-col Camera Lab + 4-col Telemetry Rack */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left: Video Preview + Landmark Canvas */}
              <div className="lg:col-span-8 space-y-4">
                <div className="relative aspect-[4/3] w-full rounded-2xl overflow-hidden bg-slate-950 border border-cyan-400/40 shadow-[0_0_40px_-10px_rgba(6,182,212,0.3)]">
                  {/* Lab Reticle Corner Brackets */}
                  <div className="absolute top-3 left-3 w-5 h-5 border-t-2 border-l-2 border-cyan-400/80 pointer-events-none z-20" />
                  <div className="absolute top-3 right-3 w-5 h-5 border-t-2 border-r-2 border-cyan-400/80 pointer-events-none z-20" />
                  <div className="absolute bottom-3 left-3 w-5 h-5 border-b-2 border-l-2 border-cyan-400/80 pointer-events-none z-20" />
                  <div className="absolute bottom-3 right-3 w-5 h-5 border-b-2 border-r-2 border-cyan-400/80 pointer-events-none z-20" />

                  {/* Animated Scanning Laser when Camera is Active */}
                  {cameraActive && (
                    <motion.div
                      animate={{ top: ['0%', '100%', '0%'] }}
                      transition={{ duration: 4, repeat: Infinity, ease: 'linear' }}
                      className="absolute left-0 right-0 h-0.5 bg-gradient-to-r from-transparent via-cyan-400/70 to-transparent shadow-[0_0_12px_#22d3ee] pointer-events-none z-20"
                    />
                  )}

                  {/* Shared Preview Container: Video & Canvas share exact visual mirror transform, separate from AI inference */}
                  <div
                    className="w-full h-full relative"
                    style={{ transform: mirrorPreview ? 'scaleX(-1)' : 'none' }}
                  >
                    <video
                      ref={videoRef}
                      playsInline
                      muted
                      autoPlay
                      className={`w-full h-full object-cover transition-opacity duration-300 ${
                        cameraActive ? 'opacity-100' : 'opacity-0'
                      }`}
                    />
                    <canvas
                      ref={canvasRef}
                      className="absolute inset-0 w-full h-full pointer-events-none object-cover"
                    />
                  </div>

                  {/* Non-mirrored HUD Status Overlays */}
                  {!cameraActive && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center space-y-4 bg-slate-950/90 z-20">
                      <div className="w-16 h-16 rounded-2xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
                        <Camera className="w-8 h-8" />
                      </div>
                      <div>
                        <h4 className="text-base font-bold text-white">Camera Permission Required</h4>
                        <p className="text-xs text-slate-400 max-w-sm mt-1">
                          Auralis AI requests webcam access only when you click Start Camera. Raw video stays in browser memory and is never saved or uploaded.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={startCamera}
                        disabled={modelsLoading}
                        className="btn-primary py-2.5 px-6 text-xs flex items-center space-x-2 cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>{modelsLoading ? 'Loading MediaPipe...' : 'Allow & Start Camera'}</span>
                      </button>
                    </div>
                  )}

                  {cameraActive && (
                    <div className="absolute top-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2 text-[11px] z-20 pointer-events-none">
                      <div className="flex items-center space-x-2 px-3 py-1 rounded-full bg-slate-950/85 backdrop-blur-md border border-white/10">
                        <span className={`w-2 h-2 rounded-full ${faceDetected ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`} />
                        <span className="font-mono text-slate-200">
                          {faceDetected ? 'Face Tracked (478 Landmarks)' : 'No Face Detected'}
                        </span>
                      </div>

                      <div className="px-2.5 py-1 rounded-full bg-slate-950/85 backdrop-blur-md border border-white/10 text-cyan-300 font-mono text-[10px]">
                        AI Orientation: Canonical Unmirrored ({activeDelegate || 'CPU'})
                      </div>
                    </div>
                  )}

                  {cameraActive && faceDetected && (
                    <div className="absolute bottom-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono z-20 pointer-events-none">
                      <div className="px-3 py-1 rounded-xl bg-slate-950/85 border border-white/10 text-slate-200 flex items-center space-x-2">
                        <Compass className="w-3.5 h-3.5 text-cyan-400" />
                        <span>
                          Pose: P {headPose.pitch}° | Y {headPose.yaw}° | R {headPose.roll}°
                        </span>
                      </div>
                      <div className="px-3 py-1 rounded-xl bg-slate-950/85 border border-white/10 text-emerald-300 flex items-center space-x-2">
                        <Eye className="w-3.5 h-3.5" />
                        <span>EAR L {eyeMetrics.left} / R {eyeMetrics.right}</span>
                      </div>
                    </div>
                  )}
                </div>

                {/* Live Performance, Lighting & Quality Telemetry Bar */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3 rounded-xl bg-slate-900/80 border border-white/10">
                    <span className="text-[10px] text-slate-400 uppercase font-bold flex items-center space-x-1">
                      <Gauge className="w-3 h-3 text-cyan-400" />
                      <span>Camera FPS</span>
                    </span>
                    <div className="text-base font-black font-mono text-white mt-0.5">{cameraFps}</div>
                  </div>

                  <div className="p-3 rounded-xl bg-slate-900/80 border border-white/10">
                    <span className="text-[10px] text-slate-400 uppercase font-bold flex items-center space-x-1">
                      <Cpu className="w-3 h-3 text-purple-400" />
                      <span>Processing FPS</span>
                    </span>
                    <div className={`text-base font-black font-mono mt-0.5 ${processingFps >= 10 || !cameraActive ? 'text-emerald-400' : 'text-amber-400'}`}>
                      {processingFps}
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-slate-900/80 border border-white/10">
                    <span className="text-[10px] text-slate-400 uppercase font-bold flex items-center space-x-1">
                      <Sun className="w-3 h-3 text-amber-400" />
                      <span>Lighting</span>
                    </span>
                    <div className={`text-xs font-bold mt-1 ${lightingInfo.quality.includes('Dark') ? 'text-rose-400' : lightingInfo.quality === 'Optimal' ? 'text-emerald-300' : 'text-amber-300'}`}>
                      {lightingInfo.quality}
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-slate-900/80 border border-white/10">
                    <span className="text-[10px] text-slate-400 uppercase font-bold">Temporal Buffer</span>
                    <div className="text-xs font-mono font-bold text-slate-200 mt-1">
                      {temporalSummary.frameCount}/150 frames
                    </div>
                  </div>
                </div>

                {/* Reliability Warning Banner if FPS / Lighting / Tracking is insufficient */}
                {cameraActive && !temporalSummary.reliable && (
                  <div className="p-3.5 rounded-xl bg-amber-950/50 border border-amber-500/40 text-amber-200 text-xs flex items-start space-x-2.5">
                    <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold">Reliable micro-expression analysis unavailable: </span>
                      <span>{temporalSummary.reason}</span>
                    </div>
                  </div>
                )}

                <div className="flex items-center space-x-2 text-xs text-slate-400 px-1">
                  <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>
                    Privacy First: All video frames are processed locally. Only numeric AU movement summaries are sent to the temporal analyzer & Nemotron upon request.
                  </span>
                </div>
              </div>

              {/* Right: Live Action Units (0-5 FACS) & Temporal Movement Events */}
              <div className="lg:col-span-4 space-y-4">
                <div className="p-4 rounded-2xl bg-slate-900/80 border border-white/10 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs uppercase font-bold tracking-wider text-slate-300 flex items-center space-x-1.5">
                      <Activity className="w-3.5 h-3.5 text-cyan-400" />
                      <span>Measured Facial Action Units (0–5)</span>
                    </span>
                    <span className="text-[10px] font-mono text-slate-400">
                      {activeDelegate ? `${activeDelegate} Delegate` : 'Standby'}
                    </span>
                  </div>

                  <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
                    {displayedAus.map((auDef) => {
                      const val = liveAus[auDef.key] || 0;
                      const pct = Math.min(100, (val / 5.0) * 100);
                      return (
                        <div key={auDef.key} className="p-2 rounded-lg bg-slate-950/50 border border-white/5">
                          <div className="flex items-center justify-between text-[11px] mb-1">
                            <span className="font-semibold text-slate-200">
                              <span className="font-mono text-cyan-300 mr-1.5">{auDef.key}</span>
                              {auDef.name}
                            </span>
                            <span className="font-mono text-slate-300">{val.toFixed(2)}</span>
                          </div>
                          <div className="w-full bg-slate-800 h-1.5 rounded-full overflow-hidden">
                            <div
                              style={{ width: `${pct}%` }}
                              className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-purple-500 transition-all duration-100"
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Live Consecutive-Frame Movement Events */}
                <div className="p-4 rounded-2xl bg-slate-900/80 border border-white/10 space-y-2">
                  <span className="text-[10px] uppercase font-bold tracking-wider text-purple-300 block">
                    Recent Temporal Movement Events (Onset → Peak → Offset)
                  </span>
                  {temporalSummary.recentEvents.length === 0 ? (
                    <p className="text-xs text-slate-500 italic">
                      No brief or sustained AU deflections recorded in current window yet.
                    </p>
                  ) : (
                    <div className="space-y-1.5 max-h-36 overflow-y-auto">
                      {temporalSummary.recentEvents.map((ev, i) => (
                        <div key={i} className="flex items-center justify-between text-[11px] p-2 rounded-lg bg-slate-950/60 border border-white/5">
                          <span className="text-slate-200 font-semibold">
                            <span className="font-mono text-cyan-300 mr-1">{ev.au}</span>
                            {ev.category === 'micro_movement' ? 'Micro-movement' : 'Macro-movement'}
                          </span>
                          <span className="font-mono text-slate-400">
                            {ev.durationMs}ms • peak {ev.peakIntensity}/5
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Optional Context Note */}
                <div className="space-y-1.5">
                  <label className="text-[11px] font-semibold text-slate-400 flex items-center space-x-1">
                    <SlidersHorizontal className="w-3 h-3 text-purple-400" />
                    <span>Optional Context Note</span>
                  </label>
                  <input
                    type="text"
                    value={faceScanNote}
                    onChange={(e) => setFaceScanNote(e.target.value)}
                    placeholder="E.g., reading dense documentation, eye strain..."
                    className="input-field text-xs bg-slate-950/70 border-white/10 rounded-xl"
                  />
                </div>

                {/* Analyze Temporal Sequence CTA */}
                <button
                  type="button"
                  onClick={handleTemporalAnalyze}
                  disabled={analyzing || temporalSummary.frameCount < 8}
                  className="w-full btn-primary py-3.5 px-6 text-sm flex items-center justify-center space-x-2.5 shadow-xl cursor-pointer disabled:opacity-50"
                >
                  {analyzing ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin text-purple-200" />
                      <span>Running OpenCV Temporal + Nemotron Analysis...</span>
                    </>
                  ) : (
                    <>
                      <Brain className="w-4 h-4 text-purple-200" />
                      <span>Analyze Temporal Sequence with Nemotron</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* MODE 2: Conversational Reflection */}
        {detectionMode === 'text' && (
          <div className="glass-panel p-6 sm:p-8 relative overflow-hidden border-purple-500/30 shadow-2xl">
            <div className="flex items-center space-x-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-purple-500/15 border border-purple-500/30 flex items-center justify-center text-purple-400">
                <Brain className="w-5 h-5" />
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold tracking-wider text-purple-400 block">
                  Conversational Reflection
                </span>
                <h2 className="text-xl sm:text-2xl font-black text-white">
                  "How has your day been? Tell me what's on your mind."
                </h2>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 mb-4">
              <span className="text-[11px] text-slate-400 font-semibold flex items-center space-x-1">
                <Sparkles className="w-3 h-3 text-purple-400" />
                <span>Prompt ideas:</span>
              </span>
              {SUGGESTED_PROMPTS.map((prompt, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setJournalText(prompt)}
                  className="text-[11px] px-3 py-1 rounded-xl bg-slate-900/80 hover:bg-slate-800 text-slate-300 hover:text-white border border-white/5 transition truncate max-w-xs cursor-pointer"
                >
                  "{prompt.slice(0, 42)}..."
                </button>
              ))}
            </div>

            <form onSubmit={handleTextAnalyze} className="space-y-4">
              <div className="relative">
                <textarea
                  rows={5}
                  value={journalText}
                  onChange={(e) => setJournalText(e.target.value)}
                  placeholder="Write whatever is on your mind right now..."
                  className="input-field text-base leading-relaxed p-4 bg-slate-950/80 border-white/10 rounded-2xl resize-none placeholder-slate-500"
                />
                <div className="absolute right-3 bottom-3 text-[11px] text-slate-500 font-mono">
                  {journalText.length} characters
                </div>
              </div>

              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setShowNotes(!showNotes)}
                  className="text-xs text-purple-300 hover:text-purple-200 flex items-center space-x-1.5 transition cursor-pointer"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>{showNotes ? 'Hide Context Notes' : '+ Add Optional Context Notes'}</span>
                </button>

                <AnimatePresence>
                  {showNotes && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      className="mt-2"
                    >
                      <textarea
                        rows={2}
                        value={contextNotes}
                        onChange={(e) => setContextNotes(e.target.value)}
                        placeholder="E.g., sleep, workload..."
                        className="input-field text-xs bg-slate-950/60 rounded-xl"
                      />
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-3 border-t border-white/5">
                <div className="flex items-center space-x-2 text-xs text-slate-400">
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  <span>Private local LLM inference via NVIDIA Nemotron.</span>
                </div>

                <button
                  type="submit"
                  disabled={analyzing || !journalText.trim()}
                  className="w-full sm:w-auto btn-primary px-8 py-3.5 text-sm flex items-center justify-center space-x-2.5 shadow-xl cursor-pointer disabled:opacity-50"
                >
                  {analyzing ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin text-purple-200" />
                      <span>NVIDIA Nemotron is Analyzing...</span>
                    </>
                  ) : (
                    <>
                      <Send className="w-4 h-4 text-purple-200" />
                      <span>Analyze Reflection with Nemotron AI</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* AI Insights Results (Strictly separated: Observed Movements vs Interpretations vs User Confirmation) */}
        <AnimatePresence>
          {currentResult && activeDetection && (
            <motion.div
              initial={{ opacity: 0, y: 25 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="glass-panel p-6 sm:p-8 space-y-6 border-purple-500/40 relative overflow-hidden shadow-2xl"
            >
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 pb-6 border-b border-white/10">
                <div className="flex items-start space-x-4">
                  <div className={`w-14 h-14 rounded-2xl flex items-center justify-center border shadow-xl ${primaryMeta.bg} ${primaryMeta.color}`}>
                    <PrimaryIcon className="w-8 h-8" />
                  </div>
                  <div>
                    <div className="flex items-center space-x-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-purple-400">
                        Possible Expression Interpretation (Non-Diagnostic)
                      </span>
                      <span className={`text-xs px-2.5 py-0.5 rounded-full font-bold uppercase tracking-wider border ${primaryMeta.badge}`}>
                        {activeDetection.primaryEmotion}
                      </span>
                    </div>
                    <h3 className="text-2xl font-black text-white mt-1 capitalize">
                      {activeDetection.primaryEmotion} Cues Observed
                    </h3>
                    {activeDetection.secondaryEmotions?.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 mt-2">
                        <span className="text-[11px] text-slate-400">Secondary nuances:</span>
                        {activeDetection.secondaryEmotions.map((sec, idx) => (
                          <span key={idx} className="text-[11px] px-2 py-0.5 rounded-md bg-slate-900 border border-white/10 text-slate-300 font-medium">
                            {sec}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-slate-900/90 border border-white/10 flex flex-col justify-between max-w-sm w-full">
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="text-slate-400 font-bold flex items-center space-x-1.5">
                      <HelpCircle className="w-3.5 h-3.5 text-purple-400" />
                      <span>Signal Confidence</span>
                    </span>
                    <span className="font-mono font-bold text-emerald-400">
                      {activeDetection.confidenceScore || 75}%
                    </span>
                  </div>
                  <div className="w-full bg-slate-800 h-2 rounded-full overflow-hidden mb-2">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${activeDetection.confidenceScore || 75}%` }}
                      transition={{ duration: 0.8 }}
                      className="bg-gradient-to-r from-purple-500 to-emerald-400 h-full rounded-full"
                    />
                  </div>
                  <p className="text-[10px] text-slate-400 leading-snug italic">
                    {activeDetection.confidenceDisclaimer ||
                      'Non-diagnostic interpretation. Only you know how you truly feel.'}
                  </p>
                </div>
              </div>

              {/* Explicit 2-Column Separation: Observed Facial Movements vs Possible Interpretations */}
              {activeDetection.observedFacialMovements && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div className="p-5 rounded-2xl bg-cyan-950/25 border border-cyan-500/30 space-y-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-300 flex items-center space-x-1.5">
                      <Activity className="w-3.5 h-3.5" />
                      <span>1. Observed Facial Movements (Measured CV)</span>
                    </span>
                    <ul className="space-y-1.5 pt-1">
                      {activeDetection.observedFacialMovements.map((obs, idx) => (
                        <li key={idx} className="text-xs text-slate-200 flex items-start space-x-2">
                          <span className="text-cyan-400 font-bold">•</span>
                          <span>{obs}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="p-5 rounded-2xl bg-purple-950/25 border border-purple-500/30 space-y-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-purple-300 flex items-center space-x-1.5">
                      <Brain className="w-3.5 h-3.5" />
                      <span>2. Possible Expression Interpretations (Nemotron)</span>
                    </span>
                    <ul className="space-y-1.5 pt-1">
                      {(activeDetection.possibleExpressionInterpretations || [activeDetection.emotionalPatterns]).map((interp, idx) => (
                        <li key={idx} className="text-xs text-slate-200 flex items-start space-x-2">
                          <span className="text-purple-400 font-bold">•</span>
                          <span>{interp}</span>
                        </li>
                      ))}
                    </ul>
                    <p className="text-[11px] text-slate-400 italic pt-1">{activeDetection.emotionalPatterns}</p>
                  </div>
                </div>
              )}

              {/* Supportive Recommendations & Activities */}
              <div className="p-5 rounded-2xl bg-indigo-950/40 border border-indigo-500/20 space-y-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-300 flex items-center space-x-1">
                  <MessageSquareQuote className="w-3.5 h-3.5 text-indigo-400" />
                  <span>Supportive Wellness Reflection</span>
                </span>
                <p className="text-xs text-indigo-100 leading-relaxed italic pt-1">
                  "{activeDetection.supportiveRecommendations}"
                </p>
              </div>

              {activeDetection.suggestedWellnessActivities?.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {activeDetection.suggestedWellnessActivities.map((act, idx) => (
                    <div key={idx} className="p-4 rounded-xl bg-slate-900/80 border border-white/5 space-y-1.5">
                      <div className="flex items-center justify-between text-xs font-bold text-white">
                        <span>{act.title}</span>
                        <span className="text-[10px] font-mono text-emerald-400 px-2 py-0.5 rounded bg-emerald-950/80 border border-emerald-500/30">
                          {act.duration}
                        </span>
                      </div>
                      <p className="text-xs text-slate-300 leading-relaxed">{act.instruction}</p>
                    </div>
                  ))}
                </div>
              )}

              {/* Connected Cognitive Actions */}
              <div className="p-5 rounded-2xl bg-gradient-to-r from-purple-950/40 via-slate-900/80 to-indigo-950/40 border border-purple-500/30">
                <span className="text-[10px] font-bold uppercase tracking-wider text-purple-400 block mb-3">
                  Connected Cognitive Actions
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-3.5 rounded-xl bg-slate-900 border border-white/5 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center space-x-2 text-xs font-bold text-white mb-1">
                        <Headphones className="w-4 h-4 text-purple-400" />
                        <span>Focus Mode Integration</span>
                      </div>
                      <p className="text-xs text-slate-400">
                        {activeDetection.connectedActions?.focusMode?.reason || 'Calibrate focus audio.'}
                      </p>
                    </div>
                    <Link to="/focus" className="mt-3 inline-flex items-center space-x-1.5 text-xs text-purple-300 hover:text-white font-semibold">
                      <span>Launch Focus Audio Session</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>

                  <div className="p-3.5 rounded-xl bg-slate-900 border border-white/5 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center space-x-2 text-xs font-bold text-white mb-1">
                        <BookOpen className="w-4 h-4 text-indigo-400" />
                        <span>Study Planner Adaptation</span>
                      </div>
                      <p className="text-xs text-slate-400">
                        {activeDetection.connectedActions?.studyPlanner?.reason || 'Adjust study intervals.'}
                      </p>
                    </div>
                    <Link to="/planner" className="mt-3 inline-flex items-center space-x-1.5 text-xs text-indigo-300 hover:text-white font-semibold">
                      <span>Review Adapted Schedule</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </div>
              </div>

              {/* Breathing Exercise */}
              <div className="p-5 rounded-2xl bg-emerald-950/30 border border-emerald-500/20 flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="flex items-center space-x-4">
                  <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-300">
                    <Wind className="w-6 h-6" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-white">
                      {activeDetection.breathingExercise?.name || '4-4-4 Box Regulating Breath'}
                    </h4>
                    <p className="text-xs text-slate-300 mt-0.5">
                      {activeDetection.breathingExercise?.description || 'Guided rhythmic respiration.'}
                    </p>
                  </div>
                </div>

                <div>
                  {breathingActive ? (
                    <div className="flex items-center space-x-3 px-4 py-2 rounded-xl bg-emerald-900/60 border border-emerald-500/40">
                      <span className="text-xs font-bold uppercase tracking-wider text-emerald-200">
                        {breathingPhase}: {breathingTimer}s
                      </span>
                      <button onClick={() => setBreathingActive(false)} className="text-[11px] text-slate-300 hover:text-white underline cursor-pointer">
                        Stop
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => setBreathingActive(true)}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-md transition cursor-pointer"
                    >
                      Start Breathing Session
                    </button>
                  )}
                </div>
              </div>

              {/* 3. User-Confirmed Emotional State */}
              <div className="p-5 rounded-2xl bg-slate-900/90 border border-white/10 flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="space-y-0.5 text-center sm:text-left">
                  <span className="text-xs font-bold text-white block">
                    3. User-Confirmed Emotional State
                  </span>
                  <span className="text-[11px] text-slate-400 block">
                    Confirm, correct, or reject this non-diagnostic interpretation.
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {feedbackStatus === 'confirmed' ? (
                    <span className="text-xs px-3.5 py-1.5 rounded-xl bg-emerald-950 border border-emerald-500/40 text-emerald-300 font-bold flex items-center space-x-1.5">
                      <Check className="w-3.5 h-3.5" />
                      <span>Confirmed: {currentResult.entry.mood}</span>
                    </span>
                  ) : feedbackStatus === 'corrected' ? (
                    <span className="text-xs px-3.5 py-1.5 rounded-xl bg-amber-950 border border-amber-500/40 text-amber-300 font-bold flex items-center space-x-1.5">
                      <Check className="w-3.5 h-3.5" />
                      <span>User Corrected: {currentResult.entry.mood}</span>
                    </span>
                  ) : feedbackStatus === 'rejected' ? (
                    <span className="text-xs px-3.5 py-1.5 rounded-xl bg-rose-950 border border-rose-500/40 text-rose-300 font-bold">
                      Rejected as Inaccurate
                    </span>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => handleFeedback('confirmed')}
                        className="px-3.5 py-2 rounded-xl bg-emerald-600/30 hover:bg-emerald-600/50 border border-emerald-500/40 text-emerald-200 text-xs font-bold transition flex items-center space-x-1.5 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Confirm</span>
                      </button>

                      <div className="relative">
                        <button
                          type="button"
                          onClick={() => setShowCorrectDropdown(!showCorrectDropdown)}
                          className="px-3.5 py-2 rounded-xl bg-amber-600/20 hover:bg-amber-600/40 border border-amber-500/40 text-amber-200 text-xs font-bold transition flex items-center space-x-1.5 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Correct Mood</span>
                          <ChevronDown className="w-3 h-3" />
                        </button>

                        {showCorrectDropdown && (
                          <div className="absolute right-0 mt-2 w-48 rounded-xl bg-slate-900 border border-white/10 shadow-2xl p-2 z-30 space-y-1">
                            {Object.entries(EMOTION_METAS).map(([key, meta]) => (
                              <button
                                key={key}
                                type="button"
                                onClick={() => handleFeedback('corrected', key)}
                                className="w-full text-left px-3 py-1.5 rounded-lg text-xs hover:bg-white/10 text-slate-200 flex items-center justify-between capitalize cursor-pointer"
                              >
                                <span>{meta.label}</span>
                                {key === primaryKey && <Check className="w-3 h-3 text-purple-400" />}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => handleFeedback('rejected')}
                        className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-rose-950/40 border border-white/10 text-slate-400 hover:text-rose-300 text-xs font-semibold transition cursor-pointer"
                      >
                        Reject
                      </button>
                    </>
                  )}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Longitudinal Trends */}
        {trends && (
          <div className="glass-panel p-6 sm:p-8 space-y-6 border-white/10">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h3 className="text-lg font-black text-white flex items-center space-x-2">
                  <TrendingUp className="w-5 h-5 text-purple-400" />
                  <span>Emotional Trajectory & Longitudinal Trends</span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Aggregate trends from saved records in MySQL.
                </p>
              </div>
              <div className="flex gap-2">
                {[7, 14, 30].map((d) => (
                  <button
                    key={d}
                    onClick={() => setTrendDays(d)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                      trendDays === d
                        ? 'bg-purple-600 text-white'
                        : 'bg-slate-900 border border-white/10 text-slate-300 hover:text-white'
                    }`}
                  >
                    {d} Days
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="p-4 rounded-xl bg-slate-900/60 border border-white/5">
                <span className="text-[10px] text-slate-400 uppercase font-bold tracking-wider">Entries Logged</span>
                <div className="text-2xl font-black text-white font-mono mt-0.5">{trends.totalEntries}</div>
              </div>
              <div className="p-4 rounded-xl bg-slate-900/60 border border-white/5">
                <span className="text-[10px] text-slate-400 uppercase font-bold tracking-wider">Avg Intensity</span>
                <div className="text-2xl font-black text-purple-300 font-mono mt-0.5">{trends.avgIntensity} <span className="text-xs font-normal text-slate-400">/10</span></div>
              </div>
              <div className="p-4 rounded-xl bg-slate-900/60 border border-white/5">
                <span className="text-[10px] text-slate-400 uppercase font-bold tracking-wider">User Agreement</span>
                <div className="text-2xl font-black text-emerald-400 font-mono mt-0.5">{trends.accuracyRate}%</div>
              </div>
              <div className="p-4 rounded-xl bg-slate-900/60 border border-white/5">
                <span className="text-[10px] text-slate-400 uppercase font-bold tracking-wider">Confirmed</span>
                <div className="text-2xl font-black text-cyan-300 font-mono mt-0.5">{trends.feedbackStats?.confirmed || 0}</div>
              </div>
            </div>

            {trends.timeline?.length > 0 && (
              <div className="h-48 pt-2">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={trends.timeline}>
                    <defs>
                      <linearGradient id="intensityGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#8b5cf6" stopOpacity={0.6} />
                        <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <XAxis dataKey="date" stroke="#64748b" tick={{ fill: '#94a3b8', fontSize: 10 }} />
                    <YAxis domain={[0, 10]} stroke="#64748b" tick={{ fill: '#94a3b8', fontSize: 10 }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        border: '1px solid rgba(255,255,255,0.1)',
                        borderRadius: '12px',
                        fontSize: '12px',
                      }}
                    />
                    <Area type="monotone" dataKey="avgIntensity" name="Intensity" stroke="#a855f7" strokeWidth={2} fill="url(#intensityGrad)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        )}

        {/* History */}
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-xl font-black text-white flex items-center space-x-2">
                <Clock className="w-5 h-5 text-purple-400" />
                <span>Detection History & Telemetry Logs</span>
              </h3>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {['all', 'happy', 'calm', 'neutral', 'sad', 'stressed', 'anxious'].map((f) => (
                <button
                  key={f}
                  onClick={() => setHistoryFilter(f)}
                  className={`text-xs px-3 py-1 rounded-xl capitalize font-semibold transition cursor-pointer ${
                    historyFilter === f
                      ? 'bg-purple-600 text-white'
                      : 'bg-slate-900/80 border border-white/5 text-slate-400 hover:text-white'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>

          {initialLoading ? (
            <div className="glass-panel p-12 text-center text-slate-400 text-xs flex items-center justify-center space-x-2">
              <RefreshCw className="w-4 h-4 animate-spin text-purple-400" />
              <span>Loading mood history from MySQL...</span>
            </div>
          ) : entries.length === 0 ? (
            <div className="glass-panel p-12 text-center space-y-2 border-white/5">
              <p className="text-sm font-semibold text-slate-300">No detection entries found.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {entries.map((entry) => {
                const meta = EMOTION_METAS[entry.mood] || EMOTION_METAS.neutral;
                const Icon = meta.icon;
                const analysis = entry.aiAnalysis;
                const formattedDate = new Date(entry.createdAt).toLocaleDateString([], {
                  month: 'short',
                  day: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                });
                const isFacial = entry.source === 'facial_expression_detection';

                return (
                  <motion.div
                    key={entry.id}
                    layout
                    initial={{ opacity: 0, scale: 0.95 }}
                    animate={{ opacity: 1, scale: 1 }}
                    className="glass-panel p-5 space-y-4 border-white/5 hover:border-purple-500/30 transition flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2 mb-3">
                        <div className="flex items-center space-x-3">
                          <div className={`w-10 h-10 rounded-xl flex items-center justify-center border shadow-sm ${meta.bg} ${meta.color}`}>
                            <Icon className="w-5 h-5" />
                          </div>
                          <div>
                            <div className="flex items-center space-x-1.5">
                              <span className="text-sm font-bold capitalize text-white">{entry.mood}</span>
                              <span className="text-[10px] font-mono text-slate-400">{entry.confidence}%</span>
                              {isFacial ? (
                                <span className="text-[9px] px-1.5 py-0.2 rounded bg-cyan-950 border border-cyan-500/30 text-cyan-300 font-mono flex items-center space-x-0.5">
                                  <Camera className="w-2.5 h-2.5" />
                                  <span>Face</span>
                                </span>
                              ) : (
                                <span className="text-[9px] px-1.5 py-0.2 rounded bg-purple-950 border border-purple-500/30 text-purple-300 font-mono flex items-center space-x-0.5">
                                  <Brain className="w-2.5 h-2.5" />
                                  <span>Text</span>
                                </span>
                              )}
                            </div>
                            <span className="text-[11px] text-slate-400 font-mono flex items-center space-x-1 mt-0.5">
                              <Clock className="w-3 h-3 text-slate-500" />
                              <span>{formattedDate}</span>
                            </span>
                          </div>
                        </div>

                        <button
                          onClick={() => setDeleteConfirmId(entry.id)}
                          title="Delete this record"
                          className="p-1.5 text-slate-400 hover:text-rose-400 hover:bg-slate-800 rounded-lg transition cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      {entry.journal && (
                        <div className="text-xs text-slate-200 line-clamp-3 mb-3 italic leading-relaxed bg-slate-950/50 p-3 rounded-xl border border-white/5">
                          "{entry.journal}"
                        </div>
                      )}

                      {analysis?.summary && (
                        <div className="bg-purple-950/40 border border-purple-500/20 rounded-xl p-3 mb-3 text-xs">
                          <p className="line-clamp-2 text-slate-300 text-[11px] leading-relaxed">{analysis.summary}</p>
                        </div>
                      )}
                    </div>

                    <div className="pt-2 border-t border-white/5">
                      <button
                        type="button"
                        onClick={() => setActiveHistoryModal(entry)}
                        className="w-full py-2.5 rounded-xl bg-slate-800/80 hover:bg-purple-600/20 text-purple-300 hover:text-white border border-white/10 text-xs font-semibold transition flex items-center justify-center space-x-1.5 cursor-pointer"
                      >
                        <Brain className="w-3.5 h-3.5 text-purple-400" />
                        <span>View Full Detection Insights</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          )}
        </div>

        {/* History Detail Modal */}
        <AnimatePresence>
          {activeHistoryModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: 15 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 15 }}
                className="glass-panel max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 sm:p-8 space-y-6 border-purple-500/30"
              >
                <div className="flex items-start justify-between border-b border-white/10 pb-4">
                  <div>
                    <h3 className="text-lg font-black text-white">NVIDIA Nemotron Analysis</h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Logged {new Date(activeHistoryModal.createdAt).toLocaleString()}
                    </p>
                  </div>
                  <button
                    onClick={() => setActiveHistoryModal(null)}
                    className="p-1.5 rounded-xl bg-slate-800 text-slate-400 hover:text-white transition cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {activeHistoryModal.aiAnalysis ? (
                  <div className="space-y-4">
                    <div className="p-4 rounded-xl bg-purple-950/30 border border-purple-500/20">
                      <span className="text-[10px] uppercase font-bold tracking-wider text-purple-400 block mb-1">
                        Summary
                      </span>
                      <p className="text-xs text-slate-200 leading-relaxed">{activeHistoryModal.aiAnalysis.summary}</p>
                    </div>
                    {activeHistoryModal.aiAnalysis.observedFacialMovements && (
                      <div className="p-4 rounded-xl bg-cyan-950/25 border border-cyan-500/20">
                        <span className="text-[10px] uppercase font-bold tracking-wider text-cyan-300 block mb-1">
                          Observed Facial Movements
                        </span>
                        <ul className="space-y-1">
                          {activeHistoryModal.aiAnalysis.observedFacialMovements.map((m, i) => (
                            <li key={i} className="text-xs text-slate-300">• {m}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {activeHistoryModal.aiAnalysis.supportiveRecommendations && (
                      <div className="p-4 rounded-xl bg-indigo-950/30 border border-indigo-500/20">
                        <span className="text-[10px] uppercase font-bold tracking-wider text-indigo-300 block mb-1">
                          Supportive Guidance
                        </span>
                        <p className="text-xs text-indigo-100 italic">"{activeHistoryModal.aiAnalysis.supportiveRecommendations}"</p>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-slate-400">No structured analysis saved.</p>
                )}

                <div className="pt-4 border-t border-white/10 flex justify-end">
                  <button onClick={() => setActiveHistoryModal(null)} className="btn-primary text-xs py-2 px-5 cursor-pointer">
                    Done Reading
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};

export default MoodTracking;
