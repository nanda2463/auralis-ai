import { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import axios from 'axios';
import { playFocusAudio, stopFocusAudio } from '../utils/audioEngine';

const SOUNDS = [
  { id: 'rain', label: 'Rain', emoji: '🌧️' },
  { id: 'sleep', label: 'Deep Sleep', emoji: '🌙' },
  { id: 'breathing', label: 'Breathing', emoji: '🌬️' },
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
  const intervalRef = useRef(null);
  const breathRef = useRef(null);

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
      setStats(res.data.data);
    } catch (e) {
      console.error(e);
    }
  };

  const start = async () => {
    try {
      const res = await axios.post('/api/sleep/start', { soundType: sound });
      setSessionId(res.data.data.session._id);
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
    } catch {
      alert('Failed to start sleep session');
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
  };

  const formatTime = (s) => {
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${m}:${sec.toString().padStart(2, '0')}`;
  };

  const breathScale =
    breathPhase === 'inhale' ? 1.3 : breathPhase === 'hold' ? 1.3 : 0.7;

  const aiMessages = [
    'Let your thoughts drift like clouds...',
    'You are safe. Rest is your right.',
    'Breathe slowly. Tomorrow can wait.',
    'Your body knows how to heal in sleep.',
  ];

  return (
    <div className="fixed inset-0 bg-gradient-to-b from-slate-950 via-indigo-950 to-slate-950 text-white overflow-auto">
      <div className="min-h-screen flex flex-col items-center justify-center p-6">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="text-center mb-8"
        >
          <h1 className="text-3xl font-light tracking-widest text-indigo-200">
            Sleep Recovery
          </h1>
          {stats && (
            <p className="text-indigo-400/60 text-sm mt-2">
              {stats.totalSleepTherapyMinutes} min total therapy time
            </p>
          )}
        </motion.div>

        <AnimatePresence mode="wait">
          <motion.div
            key={breathPhase}
            animate={{ scale: breathScale }}
            transition={{ duration: 4, ease: 'easeInOut' }}
            className="relative mb-12"
          >
            <div className="w-48 h-48 rounded-full bg-indigo-500/20 border border-indigo-400/30 flex items-center justify-center">
              <div className="w-36 h-36 rounded-full bg-indigo-500/30 flex items-center justify-center">
                <span className="text-indigo-200 text-sm capitalize tracking-wider">
                  {active ? breathPhase : 'rest'}
                </span>
              </div>
            </div>
            {active && (
              <motion.div
                className="absolute inset-0 rounded-full border border-indigo-400/20"
                animate={{ scale: [1, 1.5], opacity: [0.5, 0] }}
                transition={{ duration: 4, repeat: Infinity }}
              />
            )}
          </motion.div>
        </AnimatePresence>

        {active && (
          <motion.p
            key={Math.floor(remaining / 30)}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="text-indigo-300/70 text-center italic mb-8 max-w-sm"
          >
            {aiMessages[Math.floor(remaining / 30) % aiMessages.length]}
          </motion.p>
        )}

        <div className="text-4xl font-mono text-indigo-200 mb-8 tabular-nums">
          {formatTime(remaining)}
        </div>

        {!active && (
          <>
            <div className="flex gap-3 mb-6">
              {SOUNDS.map((s) => (
                <button
                  key={s.id}
                  onClick={() => setSound(s.id)}
                  className={`px-4 py-2 rounded-full text-sm transition-all ${
                    sound === s.id
                      ? 'bg-indigo-600/50 border border-indigo-400'
                      : 'bg-slate-800/50 border border-transparent'
                  }`}
                >
                  {s.emoji} {s.label}
                </button>
              ))}
            </div>
            <div className="flex gap-2 mb-8">
              {TIMER_OPTIONS.map((m) => (
                <button
                  key={m}
                  onClick={() => setTimerMins(m)}
                  className={`px-3 py-1 rounded-lg text-sm ${
                    timerMins === m ? 'bg-indigo-700' : 'bg-slate-800/50'
                  }`}
                >
                  {m}m
                </button>
              ))}
            </div>
          </>
        )}

        <div className="flex gap-4">
          {!active ? (
            <motion.button
              whileHover={{ scale: 1.05 }}
              onClick={start}
              className="px-8 py-3 rounded-full bg-indigo-600/80 hover:bg-indigo-500 transition-all"
            >
              Begin Sleep Session
            </motion.button>
          ) : (
            <button
              onClick={() => endSession(timerMins * 60 - remaining)}
              className="px-8 py-3 rounded-full bg-slate-700/50 hover:bg-slate-600 transition-all"
            >
              End Session
            </button>
          )}
        </div>

        <Link
          to="/dashboard"
          className="mt-12 text-indigo-400/50 text-sm hover:text-indigo-300"
        >
          ← Exit sleep mode
        </Link>
      </div>
    </div>
  );
};

export default SleepMode;
