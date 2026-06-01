import { useState, useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import axios from 'axios';
import Navbar from '../components/Navbar';
import Waveform from '../components/Waveform';
import { playFocusAudio, stopFocusAudio } from '../utils/audioEngine';
import { useEmotion } from '../context/EmotionContext';

const MODES = [
  { id: 'deep_focus', label: 'Deep Focus', emoji: '🎯', color: '#6366f1' },
  { id: 'calm_mind', label: 'Calm Mind', emoji: '🧘', color: '#2dd4bf' },
  { id: 'stress_relief', label: 'Stress Relief', emoji: '🌿', color: '#34d399' },
];

const DURATIONS = [
  { label: '15 min', seconds: 15 * 60 },
  { label: '25 min', seconds: 25 * 60 },
  { label: '45 min', seconds: 45 * 60 },
];

const FocusMode = () => {
  const { setMood } = useEmotion();
  const [mode, setMode] = useState('deep_focus');
  const [duration, setDuration] = useState(25 * 60);
  const [remaining, setRemaining] = useState(25 * 60);
  const [status, setStatus] = useState('idle');
  const [sessionId, setSessionId] = useState(null);
  const [history, setHistory] = useState([]);
  const intervalRef = useRef(null);
  const elapsedRef = useRef(0);

  useEffect(() => {
    fetchHistory();
    return () => {
      stopFocusAudio();
      clearInterval(intervalRef.current);
    };
  }, []);

  useEffect(() => {
    setRemaining(duration);
  }, [duration]);

  const fetchHistory = async () => {
    try {
      const res = await axios.get('/api/focus/history');
      setHistory(res.data.data.sessions.slice(0, 5));
    } catch (e) {
      console.error(e);
    }
  };

  const formatTime = (s) => {
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${m.toString().padStart(2, '0')}:${sec.toString().padStart(2, '0')}`;
  };

  const start = async () => {
    try {
      const res = await axios.post('/api/focus/start', { mode, duration });
      setSessionId(res.data.data.session._id);
      setStatus('running');
      elapsedRef.current = 0;
      playFocusAudio(mode);
      setMood(mode === 'stress_relief' ? 'calm' : 'focused');

      intervalRef.current = setInterval(() => {
        setRemaining((r) => {
          elapsedRef.current = duration - r + 1;
          if (r <= 1) {
            complete(duration);
            return 0;
          }
          return r - 1;
        });
      }, 1000);
    } catch {
      alert('Failed to start focus session');
    }
  };

  const pause = () => {
    setStatus('paused');
    clearInterval(intervalRef.current);
    stopFocusAudio();
  };

  const resume = () => {
    setStatus('running');
    playFocusAudio(mode);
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
      await axios.put('/api/focus/complete', {
        sessionId,
        actualDuration: actual,
      });
      fetchHistory();
    }
    setStatus('idle');
    setRemaining(duration);
    setSessionId(null);
    setMood('calm');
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
  };

  const activeMode = MODES.find((m) => m.id === mode);

  return (
    <div className="min-h-screen">
      <Navbar />
      <div className="max-w-4xl mx-auto px-4 py-8">
        <motion.h1
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-4xl font-bold mb-2"
        >
          Focus Mode
        </motion.h1>
        <p className="text-slate-400 mb-8">Immersive sessions with ambient soundscapes</p>

        <div className="grid grid-cols-3 gap-4 mb-8">
          {MODES.map((m) => (
            <motion.button
              key={m.id}
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.97 }}
              onClick={() => {
                setMode(m.id);
                if (status === 'idle') stopFocusAudio();
              }}
              className={`card text-center cursor-pointer transition-all ${
                mode === m.id ? 'ring-2 ring-purple-500' : ''
              }`}
            >
              <div className="text-3xl mb-2">{m.emoji}</div>
              <div className="font-semibold">{m.label}</div>
            </motion.button>
          ))}
        </div>

        <div className="flex gap-3 mb-8 justify-center">
          {DURATIONS.map((d) => (
            <button
              key={d.seconds}
              onClick={() => status === 'idle' && setDuration(d.seconds)}
              disabled={status !== 'idle'}
              className={`px-4 py-2 rounded-lg transition-all ${
                duration === d.seconds
                  ? 'bg-purple-600 text-white'
                  : 'bg-slate-800/50 text-slate-300'
              }`}
            >
              {d.label}
            </button>
          ))}
        </div>

        <motion.div className="card text-center mb-8">
          <div className="text-7xl font-mono font-bold mb-4 tabular-nums">
            {formatTime(remaining)}
          </div>
          <Waveform
            isActive={status === 'running'}
            color={activeMode?.color || '#8b5cf6'}
          />
          <div className="flex gap-4 justify-center mt-6">
            {status === 'idle' && (
              <button onClick={start} className="btn-primary">
                ▶ Start
              </button>
            )}
            {status === 'running' && (
              <>
                <button onClick={pause} className="btn-secondary">
                  ⏸ Pause
                </button>
                <button onClick={stop} className="btn-primary bg-red-600 hover:bg-red-700">
                  ⏹ Stop
                </button>
              </>
            )}
            {status === 'paused' && (
              <>
                <button onClick={resume} className="btn-primary">
                  ▶ Resume
                </button>
                <button onClick={stop} className="btn-secondary">
                  ⏹ Stop
                </button>
              </>
            )}
          </div>
        </motion.div>

        {history.length > 0 && (
          <div className="card">
            <h3 className="font-bold mb-4">Recent Sessions</h3>
            <div className="space-y-2">
              {history.map((s) => (
                <div
                  key={s._id}
                  className="flex justify-between text-sm text-slate-300 py-2 border-b border-slate-700/50"
                >
                  <span>
                    {MODES.find((m) => m.id === s.mode)?.emoji}{' '}
                    {s.mode.replace('_', ' ')}
                  </span>
                  <span>
                    {Math.floor(s.duration / 60)}m ·{' '}
                    {s.completed ? '✅' : '—'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default FocusMode;
