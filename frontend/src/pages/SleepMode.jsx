import { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import axios from 'axios';
import { playFocusAudio, stopFocusAudio } from '../utils/audioEngine';
import {
  CloudRain,
  Moon,
  Wind,
  Play,
  Square,
  ArrowLeft,
  Sparkles,
  Clock,
  CheckCircle2,
  AlertCircle,
  X,
} from 'lucide-react';

const SOUNDS = [
  { id: 'rain', label: 'Rain Fall', icon: CloudRain },
  { id: 'sleep', label: 'Delta Sleep', icon: Moon },
  { id: 'breathing', label: 'Deep Breath', icon: Wind },
];

const TIMER_OPTIONS = [15, 30, 45, 60];

const SleepMode = () => {
  const [sound, setSound] = useState('rain');
  const [timerMins, setTimerMins] = useState(30);
  const [remaining, setRemaining] = useState(30 * 60);
  const [active, setActive] = useState(false);
  const [breathPhase, setBreathPhase] = useState('inhale');
  const [sessionId, setSessionId] = useState(null);
  const [stats, setStats] = useState(null);
  const [toast, setToast] = useState(null);
  const intervalRef = useRef(null);
  const breathRef = useRef(null);

  const showToast = (message, type = 'info') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  useEffect(() => {
    fetchStats();
    return () => {
      stopFocusAudio();
      clearInterval(intervalRef.current);
      clearInterval(breathRef.current);
    };
  }, []);

  useEffect(() => {
    setRemaining(timerMins * 60);
  }, [timerMins]);

  useEffect(() => {
    if (active) {
      breathRef.current = setInterval(() => {
        setBreathPhase((p) => (p === 'inhale' ? 'hold' : p === 'hold' ? 'exhale' : 'inhale'));
      }, 4000);
    } else {
      clearInterval(breathRef.current);
      setBreathPhase('inhale');
    }
    return () => clearInterval(breathRef.current);
  }, [active]);

  const fetchStats = async () => {
    try {
      const res = await axios.get('/api/sleep/stats');
      if (res.data?.data) {
        setStats(res.data.data);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const start = async () => {
    try {
      const res = await axios.post('/api/sleep/start', { soundType: sound });
      setSessionId(res.data?.data?.session?._id);
      setActive(true);
      playFocusAudio(sound === 'rain' ? 'rain' : sound);

      intervalRef.current = setInterval(() => {
        setRemaining((r) => {
          if (r <= 1) {
            endSession(timerMins * 60);
            return 0;
          }
          return r - 1;
        });
      }, 1000);
      showToast('Sleep recovery soundscape initiated.', 'success');
    } catch {
      showToast('Failed to start sleep session.', 'error');
    }
  };

  const endSession = async (duration) => {
    clearInterval(intervalRef.current);
    stopFocusAudio();
    setActive(false);
    if (sessionId) {
      await axios.put('/api/sleep/complete', { sessionId, duration });
      fetchStats();
    }
    setRemaining(timerMins * 60);
    setSessionId(null);
    showToast('Sleep session completed and logged.', 'info');
  };

  const formatTime = (s) => {
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${m}:${sec.toString().padStart(2, '0')}`;
  };

  const breathScale =
    breathPhase === 'inhale' ? 1.25 : breathPhase === 'hold' ? 1.25 : 0.8;

  const aiMessages = [
    'Let your thoughts dissolve into calm serenity...',
    'You are safe. Your mind and body have permission to rest.',
    'Breathe slowly. Allow every tension to soften.',
    'Your neural circuits are restoring and healing now.',
  ];

  return (
    <div className="fixed inset-0 bg-[#020617] text-slate-100 overflow-auto">
      {/* Soft Indigo Nebula Glow */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[700px] h-[700px] bg-indigo-600/10 blur-[150px] pointer-events-none -z-10" />

      {/* In-app Toast */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.95 }}
            className="fixed top-6 right-6 z-50 p-4 rounded-2xl shadow-2xl backdrop-blur-xl border border-indigo-500/30 bg-slate-900/90 flex items-center space-x-3 text-indigo-200"
          >
            <CheckCircle2 className="w-5 h-5 text-indigo-400 shrink-0" />
            <span className="text-xs font-medium">{toast.message}</span>
            <button onClick={() => setToast(null)} className="text-slate-400 hover:text-white p-1">
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="min-h-screen flex flex-col items-center justify-center p-6 max-w-xl mx-auto">
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-center mb-8"
        >
          <div className="inline-flex items-center space-x-2 px-3 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/20 text-indigo-300 text-xs font-semibold mb-3">
            <Moon className="w-3.5 h-3.5 text-indigo-400" />
            <span>Circadian Restoration Protocol</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-white">
            Sleep & Night Recovery
          </h1>
          {stats && (
            <p className="text-indigo-400/80 text-xs font-mono mt-1">
              {stats.totalSleepTherapyMinutes || 0} min total restoration logged
            </p>
          )}
        </motion.div>

        {/* Pulsing Breathing Aura */}
        <AnimatePresence mode="wait">
          <motion.div
            key={breathPhase}
            animate={{ scale: breathScale }}
            transition={{ duration: 4, ease: 'easeInOut' }}
            className="relative mb-10"
          >
            <div className="w-52 h-52 rounded-full bg-gradient-to-tr from-indigo-600/20 via-purple-600/20 to-teal-600/10 border border-indigo-500/30 backdrop-blur-md flex items-center justify-center shadow-2xl shadow-indigo-950/50">
              <div className="w-36 h-36 rounded-full bg-indigo-950/60 border border-indigo-400/20 flex flex-col items-center justify-center">
                <span className="text-indigo-200 text-sm font-bold uppercase tracking-widest">
                  {active ? breathPhase : 'Rest'}
                </span>
                <span className="text-[10px] text-indigo-400/70 mt-0.5">
                  {active ? 'Paced respiration' : 'Touch to begin'}
                </span>
              </div>
            </div>
            {active && (
              <motion.div
                className="absolute inset-0 rounded-full border border-indigo-400/30"
                animate={{ scale: [1, 1.45], opacity: [0.6, 0] }}
                transition={{ duration: 4, repeat: Infinity }}
              />
            )}
          </motion.div>
        </AnimatePresence>

        {/* Dynamic Calm Reflections */}
        {active && (
          <motion.p
            key={Math.floor(remaining / 30)}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="text-indigo-200/80 text-center italic text-xs mb-6 max-w-sm leading-relaxed"
          >
            "{aiMessages[Math.floor(remaining / 30) % aiMessages.length]}"
          </motion.p>
        )}

        {/* Timer Display */}
        <div className="text-5xl font-mono font-black text-indigo-100 mb-8 tabular-nums tracking-tight">
          {formatTime(remaining)}
        </div>

        {!active && (
          <>
            {/* Sound Selector */}
            <div className="flex gap-2.5 mb-6">
              {SOUNDS.map((s) => {
                const Icon = s.icon;
                const isSelected = sound === s.id;
                return (
                  <button
                    key={s.id}
                    onClick={() => setSound(s.id)}
                    className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center space-x-2 transition cursor-pointer ${
                      isSelected
                        ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-950/50 border border-indigo-400'
                        : 'bg-slate-900/80 border border-white/10 text-slate-300 hover:text-white'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{s.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Duration Selector */}
            <div className="flex gap-2 mb-8">
              {TIMER_OPTIONS.map((m) => (
                <button
                  key={m}
                  onClick={() => setTimerMins(m)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-mono font-bold transition cursor-pointer ${
                    timerMins === m
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-900 border border-white/5 text-slate-400 hover:text-white'
                  }`}
                >
                  {m}m
                </button>
              ))}
            </div>
          </>
        )}

        {/* Start / Stop Trigger */}
        <div className="flex gap-4">
          {!active ? (
            <button
              onClick={start}
              className="btn-primary px-8 py-3.5 text-sm flex items-center space-x-2 cursor-pointer shadow-xl shadow-indigo-950/60"
            >
              <Play className="w-4 h-4 fill-white" />
              <span>Begin Sleep Session</span>
            </button>
          ) : (
            <button
              onClick={() => endSession(timerMins * 60 - remaining)}
              className="px-6 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-white/10 text-xs font-semibold flex items-center space-x-2 transition cursor-pointer"
            >
              <Square className="w-4 h-4" />
              <span>Conclude Session</span>
            </button>
          )}
        </div>

        <Link
          to="/dashboard"
          className="mt-12 text-slate-400 hover:text-white text-xs flex items-center space-x-1 transition"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Exit to Dashboard</span>
        </Link>
      </div>
    </div>
  );
};

export default SleepMode;
