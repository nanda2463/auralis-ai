import AwarenessCheckIn from '../components/AwarenessCheckIn';
import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import axios from 'axios';
import Navbar from '../components/Navbar';
import Waveform from '../components/Waveform';
import { PageHeader, SurfaceCard } from '../components/ui/DesignSystem';
import { playFocusAudio, stopFocusAudio, setFocusVolume } from '../utils/audioEngine';
import { useEmotion } from '../context/EmotionContext';
import { useNeural } from '../context/NeuralContext';
import {
  Target,
  Feather,
  Sparkles,
  Play,
  Pause,
  Square,
  CheckCircle2,
  AlertCircle,
  X,
  History,
  Volume2,
  CloudRain,
  Waves,
  Trees,
  Radio,
  Coffee,
  Music,
} from 'lucide-react';

const AMBIENT_SOUNDS = [
  { id: 'deep_focus', label: 'Deep Focus', icon: Target, color: '#818cf8' },
  { id: 'calm_mind', label: 'Calm Mind', icon: Feather, color: '#34d399' },
  { id: 'stress_relief', label: 'Soft Pad', icon: Sparkles, color: '#38bdf8' },
  { id: 'rain', label: 'Rain', icon: CloudRain, color: '#60a5fa' },
  { id: 'ocean', label: 'Ocean', icon: Waves, color: '#22d3ee' },
  { id: 'forest', label: 'Forest', icon: Trees, color: '#4ade80' },
  { id: 'white_noise', label: 'White Noise', icon: Radio, color: '#cbd5e1' },
  { id: 'brown_noise', label: 'Brown Noise', icon: Radio, color: '#a78bfa' },
  { id: 'cafe', label: 'Cafe Ambience', icon: Coffee, color: '#fbbf24' },
  { id: 'lofi', label: 'Lo-fi Pad', icon: Music, color: '#f472b6' },
];

const TIMER_PRESETS = [
  { id: 'pomodoro', label: 'Pomodoro (25m)', seconds: 25 * 60 },
  { id: 'deep', label: 'Deep Work (50m)', seconds: 50 * 60 },
  { id: 'break', label: 'Break (5m)', seconds: 5 * 60 },
  { id: 'sprint', label: 'Sprint (15m)', seconds: 15 * 60 },
];

const FocusMode = () => {
  const { setMood } = useEmotion();
  const { setCoreState } = useNeural();
  const [mode, setMode] = useState('deep_focus');
  const [duration, setDuration] = useState(25 * 60);
  const [customMinutes, setCustomMinutes] = useState(30);
  const [remaining, setRemaining] = useState(25 * 60);
  const [volume, setVolume] = useState(0.7);
  const [status, setStatus] = useState('idle');
  const [sessionId, setSessionId] = useState(null);
  const [history, setHistory] = useState([]);
  const [toast, setToast] = useState(null);
  const intervalRef = useRef(null);

  const showToast = (message, type = 'info') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  useEffect(() => {
    fetchHistory();
    return () => {
      stopFocusAudio();
      clearInterval(intervalRef.current);
      setCoreState('idle');
    };
  }, [setCoreState]);

  useEffect(() => {
    setRemaining(duration);
  }, [duration]);

  const fetchHistory = async () => {
    try {
      const res = await axios.get('/api/focus/history');
      if (res.data?.data?.sessions) {
        setHistory(res.data.data.sessions.slice(0, 6));
      }
    } catch (e) {
      console.error(e);
    }
  };

  const formatTime = (s) => {
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${m.toString().padStart(2, '0')}:${sec.toString().padStart(2, '0')}`;
  };

  const complete = async (actualDuration) => {
    clearInterval(intervalRef.current);
    stopFocusAudio();
    if (sessionId) {
      await axios.put('/api/focus/complete', { sessionId, actualDuration });
      fetchHistory();
    }
    setStatus('idle');
    setRemaining(duration);
    setSessionId(null);
    setMood('happy');
    setCoreState('idle');
    showToast('Focus session completed.', 'success');
  };

  const start = async () => {
    try {
      const res = await axios.post('/api/focus/start', { mode, duration });
      setSessionId(res.data?.data?.session?._id || res.data?.data?.session?.id);
      setStatus('running');
      playFocusAudio(mode, volume);
      setMood(mode === 'stress_relief' ? 'calm' : 'focused');
      setCoreState('focus_session');
      showToast('Focus environment active.', 'success');

      intervalRef.current = setInterval(() => {
        setRemaining((r) => {
          if (r <= 1) {
            complete(duration);
            return 0;
          }
          return r - 1;
        });
      }, 1000);
    } catch {
      showToast('Failed to start focus session.', 'error');
    }
  };

  const pause = () => {
    setStatus('paused');
    clearInterval(intervalRef.current);
    stopFocusAudio();
  };

  const resume = () => {
    setStatus('running');
    playFocusAudio(mode, volume);
    intervalRef.current = setInterval(() => {
      setRemaining((r) => {
        if (r <= 1) {
          complete(duration - r);
          return 0;
        }
        return r - 1;
      });
    }, 1000);
  };

  const stop = async () => {
    clearInterval(intervalRef.current);
    stopFocusAudio();
    const actual = duration - remaining;
    if (sessionId && actual > 10) {
      await axios.put('/api/focus/complete', { sessionId, actualDuration: actual });
      fetchHistory();
    }
    setStatus('idle');
    setRemaining(duration);
    setSessionId(null);
    setMood('calm');
    setCoreState('idle');
  };

  const handleSoundSwitch = (newMode) => {
    setMode(newMode);
    if (status === 'running') {
      playFocusAudio(newMode, volume);
    }
  };

  const handleVolumeChange = (v) => {
    setVolume(v);
    setFocusVolume(v);
  };

  const activeMode = AMBIENT_SOUNDS.find((m) => m.id === mode);
  const progress = duration > 0 ? ((duration - remaining) / duration) * 100 : 0;
  const radius = 108;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (progress / 100) * circumference;

  return (
    <div className="min-h-screen pb-20">
      <Navbar />

      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            className="fixed top-20 right-6 z-50 px-4 py-3 rounded-xl bg-slate-900 border border-white/15 text-xs text-slate-100 flex items-center space-x-2 shadow-xl"
          >
            {toast.type === 'error' ? <AlertCircle className="w-4 h-4 text-rose-400" /> : <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
            <span>{toast.message}</span>
            <button onClick={() => setToast(null)} className="text-slate-400 hover:text-white"><X className="w-3.5 h-3.5" /></button>
          </motion.div>
        )}
      </AnimatePresence>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 space-y-8">
        <PageHeader
          eyebrow="Focus Environment"
          title="Concentration & Ambient Soundstage"
          subtitle="Structured Pomodoro, Deep Work, and custom timers paired with optional synthesized ambient audio."
        />

        <AwarenessCheckIn focus />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Immersive Timer & Soundstage */}
          <SurfaceCard className="lg:col-span-7 p-6 sm:p-8 flex flex-col items-center justify-center space-y-6">
            {/* Timer Presets */}
            <div className="flex flex-wrap items-center justify-center gap-2">
              {TIMER_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  disabled={status !== 'idle'}
                  onClick={() => setDuration(p.seconds)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer disabled:opacity-50 ${
                    duration === p.seconds
                      ? 'bg-violet-600 border-violet-500 text-white shadow-sm'
                      : 'bg-slate-950/60 border-white/10 text-slate-300 hover:border-violet-400/50 hover:text-white'
                  }`}
                >
                  {p.label}
                </button>
              ))}
              <div className="flex items-center space-x-1.5 bg-slate-950/60 border border-white/10 rounded-xl px-3 py-1.5 text-xs">
                <input
                  type="number"
                  min={1}
                  max={180}
                  disabled={status !== 'idle'}
                  value={customMinutes}
                  onChange={(e) => {
                    const m = Math.min(180, Math.max(1, Number(e.target.value) || 1));
                    setCustomMinutes(m);
                    setDuration(m * 60);
                  }}
                  className="w-12 bg-transparent font-mono text-white focus:outline-none text-center"
                />
                <span className="text-slate-400">min</span>
              </div>
            </div>

            {/* Animated Ring Timer */}
            <div data-timer={status} className="aura-timer relative w-72 max-w-full aspect-square flex items-center justify-center">
              <svg className="w-full h-full -rotate-90" viewBox="0 0 240 240">
                <circle cx="120" cy="120" r={radius} fill="none" stroke="rgba(148,163,184,0.22)" strokeWidth="8" />
                <circle
                  cx="120"
                  cy="120"
                  r={radius}
                  fill="none"
                  stroke={activeMode?.color || '#6366f1'}
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeDashoffset}
                  className="transition-all duration-500"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-[10px] font-mono uppercase tracking-widest text-slate-400 mb-1">
                  {status === 'running' ? 'In Session' : status === 'paused' ? 'Paused' : 'Ready'}
                </span>
                <div className="text-6xl font-extrabold font-mono tabular-nums tracking-tight text-white">
                  {formatTime(remaining)}
                </div>
                <span className="text-xs font-medium text-violet-300 mt-2">{activeMode?.label}</span>
              </div>
            </div>

            <div className="w-full max-w-sm">
              <Waveform isActive={status === 'running'} color={activeMode?.color} />
            </div>

            {/* Volume Control */}
            <div className="w-full max-w-xs flex items-center space-x-3 text-xs text-slate-400">
              <Volume2 className="w-4 h-4 text-sky-400 shrink-0" />
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={volume}
                onChange={(e) => handleVolumeChange(Number(e.target.value))}
                className="w-full"
              />
              <span className="font-mono w-9 text-right">{Math.round(volume * 100)}%</span>
            </div>

            {/* Transport Controls */}
            <div className="flex flex-wrap items-center justify-center gap-3">
              {status === 'idle' && (
                <button type="button" onClick={start} className="btn-primary px-6 py-2.5 flex items-center space-x-2">
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Begin Session</span>
                </button>
              )}

              {status === 'running' && (
                <>
                  <button type="button" onClick={pause} className="btn-secondary px-5 py-2.5 flex items-center space-x-2">
                    <Pause className="w-3.5 h-3.5" />
                    <span>Pause</span>
                  </button>
                  <button type="button" onClick={stop} className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold flex items-center space-x-2 cursor-pointer">
                    <Square className="w-3.5 h-3.5 fill-current" />
                    <span>Stop</span>
                  </button>
                </>
              )}

              {status === 'paused' && (
                <>
                  <button type="button" onClick={resume} className="btn-primary px-5 py-2.5 flex items-center space-x-2">
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Resume</span>
                  </button>
                  <button type="button" onClick={stop} className="btn-secondary px-5 py-2.5">
                    End Session
                  </button>
                </>
              )}
            </div>
          </SurfaceCard>

          {/* Right Column: Ambient Soundscapes + Session History */}
          <div className="lg:col-span-5 space-y-6">
            <SurfaceCard className="p-5 space-y-3">
              <h2 className="text-sm font-bold text-white">Ambient Soundscapes</h2>
              <div className="grid grid-cols-2 gap-2">
                {AMBIENT_SOUNDS.map((s) => {
                  const Icon = s.icon;
                  const active = mode === s.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => handleSoundSwitch(s.id)}
                      className={`p-3 rounded-xl border text-left text-xs font-semibold flex items-center justify-between gap-2 transition cursor-pointer ${
                        active
                          ? 'bg-violet-600/15 border-violet-500 ring-1 ring-violet-500/30 text-white'
                          : 'bg-slate-950/50 border-white/[0.08] text-slate-300 hover:border-violet-400/40 hover:text-white'
                      }`}
                    >
                      <span className="flex items-center space-x-2 min-w-0">
                        <Icon className="w-3.5 h-3.5 shrink-0" style={{ color: s.color }} />
                        <span className="truncate">{s.label}</span>
                      </span>
                      {active && <span className="w-1.5 h-1.5 rounded-full bg-violet-500 shrink-0" />}
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-slate-500">
                Synthesized locally in your browser via Web Audio API for background ambience.
              </p>
            </SurfaceCard>

            <SurfaceCard className="p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-white flex items-center space-x-2">
                  <History className="w-4 h-4 text-indigo-400" />
                  <span>Session History</span>
                </h2>
                <span className="text-[11px] font-mono text-slate-500">{history.length} recent</span>
              </div>

              {history.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">No focus sessions completed yet.</p>
              ) : (
                <div className="divide-y divide-white/[0.06]">
                  {history.map((s) => (
                    <div key={s._id || s.id} className="py-2.5 flex items-center justify-between text-xs">
                      <div>
                        <div className="font-medium text-slate-200 capitalize">{String(s.mode || 'focus').replace('_', ' ')}</div>
                        <div className="text-[11px] text-slate-500">{new Date(s.createdAt).toLocaleString()}</div>
                      </div>
                      <span className="font-mono px-2 py-0.5 rounded bg-slate-950 border border-white/10 text-slate-300">
                        {Math.round((s.duration || 0) / 60)}m
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </SurfaceCard>
          </div>
        </div>
      </main>
    </div>
  );
};

export default FocusMode;
