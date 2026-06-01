import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '../context/AuthContext';
import Navbar from '../components/Navbar';
import RecommendationCard from '../components/RecommendationCard';
import axios from 'axios';
import { Link } from 'react-router-dom';

const Dashboard = () => {
  const { user, updateUser } = useAuth();
  const [isSessionActive, setIsSessionActive] = useState(false);
  const [sessionId, setSessionId] = useState(null);
  const [focusState, setFocusState] = useState('focused');
  const [interactionCount, setInteractionCount] = useState(0);
  const [sessionDuration, setSessionDuration] = useState(0);
  const [sessionStartTime, setSessionStartTime] = useState(null);
  const intervalRef = useRef(null);
  const updateIntervalRef = useRef(null);

  useEffect(() => {
    // Simulate user interactions (clicks, typing, etc.)
    const handleInteraction = () => {
      if (isSessionActive) {
        setInteractionCount((prev) => prev + 1);
      }
    };

    window.addEventListener('click', handleInteraction);
    window.addEventListener('keydown', handleInteraction);
    window.addEventListener('mousemove', handleInteraction, { once: true });

    return () => {
      window.removeEventListener('click', handleInteraction);
      window.removeEventListener('keydown', handleInteraction);
      window.removeEventListener('mousemove', handleInteraction);
    };
  }, [isSessionActive]);

  useEffect(() => {
    if (isSessionActive) {
      // Update duration every second
      intervalRef.current = setInterval(() => {
        setSessionDuration((prev) => prev + 1);
      }, 1000);

      // Update focus state every 5 seconds
      updateIntervalRef.current = setInterval(async () => {
        try {
          await axios.put(`/api/sessions/${sessionId}/update`, {
            interactionCount,
          });

          // Calculate focus state (mock AI logic)
          const interactionRate = interactionCount / Math.max(sessionDuration, 1);
          let newState = 'focused';
          if (interactionRate > 0.5) {
            newState = 'focused';
          } else if (interactionRate > 0.2) {
            newState = 'tired';
          } else {
            newState = 'overloaded';
          }
          setFocusState(newState);
        } catch (error) {
          console.error('Error updating session:', error);
        }
      }, 5000);
    } else {
      if (intervalRef.current) clearInterval(intervalRef.current);
      if (updateIntervalRef.current) clearInterval(updateIntervalRef.current);
    }

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
      if (updateIntervalRef.current) clearInterval(updateIntervalRef.current);
    };
  }, [isSessionActive, sessionId, interactionCount, sessionDuration]);

  const startSession = async () => {
    try {
      const response = await axios.post('/api/sessions/start');
      const { sessionId: newSessionId, session } = response.data.data;
      
      setSessionId(newSessionId);
      setIsSessionActive(true);
      setSessionStartTime(new Date());
      setSessionDuration(0);
      setInteractionCount(0);
      setFocusState(session.currentState);
    } catch (error) {
      console.error('Error starting session:', error);
      alert('Failed to start session');
    }
  };

  const endSession = async () => {
    try {
      const response = await axios.put(`/api/sessions/${sessionId}/end`, {
        duration: sessionDuration,
      });
      const { session: sessionData, user: userData } = response.data.data;
      
      setIsSessionActive(false);
      setSessionId(null);
      updateUser(userData);
      
      alert(
        `Session ended! Duration: ${Math.floor(sessionDuration / 60)} minutes. XP earned: ${sessionData.xpEarned}`
      );
      
      setSessionDuration(0);
      setInteractionCount(0);
      setFocusState('focused');
    } catch (error) {
      console.error('Error ending session:', error);
      alert('Failed to end session');
    }
  };

  const formatTime = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const getFocusColor = () => {
    switch (focusState) {
      case 'focused':
        return 'from-green-500 to-emerald-600';
      case 'tired':
        return 'from-yellow-500 to-orange-600';
      case 'overloaded':
        return 'from-red-500 to-rose-600';
      default:
        return 'from-purple-500 to-blue-600';
    }
  };

  const getFocusEmoji = () => {
    switch (focusState) {
      case 'focused':
        return '🎯';
      case 'tired':
        return '😴';
      case 'overloaded':
        return '⚠️';
      default:
        return '🧠';
    }
  };

  const getFocusPercentage = () => {
    const interactionRate = interactionCount / Math.max(sessionDuration, 1);
    if (interactionRate > 0.5) return 85;
    if (interactionRate > 0.2) return 60;
    return 30;
  };

  return (
    <div className="min-h-screen">
      <Navbar />
      
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Welcome Section */}
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-8"
        >
          <h1 className="text-4xl font-bold mb-2">
            Welcome back, {user?.name}! 👋
          </h1>
          <p className="text-slate-400">
            Ready to optimize your focus and productivity?
          </p>
        </motion.div>

        <RecommendationCard />

        {/* Quick Actions */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 my-8">
          {[
            { to: '/focus', label: 'Focus Mode', emoji: '🎧' },
            { to: '/chat', label: 'Wellness Chat', emoji: '💬' },
            { to: '/voice', label: 'Voice Mood', emoji: '🎤' },
            { to: '/sleep', label: 'Sleep Mode', emoji: '🌙' },
          ].map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className="card text-center hover:ring-2 hover:ring-purple-500/50 transition-all"
            >
              <div className="text-2xl mb-1">{item.emoji}</div>
              <div className="text-sm font-medium">{item.label}</div>
            </Link>
          ))}
        </div>

        {/* Stats Cards */}
        <div className="grid md:grid-cols-4 gap-6 mb-8">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
            className="card"
          >
            <div className="text-3xl mb-2">🔥</div>
            <div className="text-2xl font-bold">{user?.streak || 0}</div>
            <div className="text-sm text-slate-400">Day Streak</div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2 }}
            className="card"
          >
            <div className="text-3xl mb-2">⭐</div>
            <div className="text-2xl font-bold">{user?.xp || 0}</div>
            <div className="text-sm text-slate-400">Total XP</div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3 }}
            className="card"
          >
            <div className="text-3xl mb-2">📊</div>
            <div className="text-2xl font-bold">{user?.totalSessions || 0}</div>
            <div className="text-sm text-slate-400">Total Sessions</div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.4 }}
            className="card"
          >
            <div className="text-3xl mb-2">⏱️</div>
            <div className="text-2xl font-bold">{user?.totalMinutes || 0}</div>
            <div className="text-sm text-slate-400">Minutes Focused</div>
          </motion.div>
        </div>

        {/* Focus Meter */}
        <motion.div
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 0.5 }}
          className="card mb-8"
        >
          <div className="text-center mb-6">
            <h2 className="text-2xl font-bold mb-2">Live Focus Meter</h2>
            <p className="text-slate-400">
              {isSessionActive
                ? 'Your focus state is being tracked'
                : 'Start a session to begin tracking'}
            </p>
          </div>

          <div className="flex flex-col items-center justify-center space-y-6">
            {/* Focus State Indicator */}
            <AnimatePresence mode="wait">
              <motion.div
                key={focusState}
                initial={{ scale: 0.8, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.8, opacity: 0 }}
                className="text-8xl"
              >
                {getFocusEmoji()}
              </motion.div>
            </AnimatePresence>

            {/* Focus Meter Circle */}
            <div className="relative w-64 h-64">
              <svg className="transform -rotate-90 w-64 h-64">
                <circle
                  cx="128"
                  cy="128"
                  r="120"
                  stroke="currentColor"
                  strokeWidth="8"
                  fill="none"
                  className="text-slate-700"
                />
                <motion.circle
                  cx="128"
                  cy="128"
                  r="120"
                  stroke="url(#gradient)"
                  strokeWidth="8"
                  fill="none"
                  strokeDasharray={2 * Math.PI * 120}
                  initial={{ strokeDashoffset: 2 * Math.PI * 120 }}
                  animate={{
                    strokeDashoffset:
                      2 * Math.PI * 120 * (1 - getFocusPercentage() / 100),
                  }}
                  transition={{ duration: 1 }}
                />
                <defs>
                  <linearGradient id="gradient" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#10b981" />
                    <stop offset="100%" stopColor="#059669" />
                  </linearGradient>
                </defs>
              </svg>
              <div className="absolute inset-0 flex items-center justify-center">
                <div className="text-center">
                  <div className="text-4xl font-bold">{getFocusPercentage()}%</div>
                  <div className="text-sm text-slate-400 capitalize">
                    {focusState}
                  </div>
                </div>
              </div>
            </div>

            {/* Session Info */}
            {isSessionActive && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="text-center space-y-2"
              >
                <div className="text-2xl font-bold">
                  {formatTime(sessionDuration)}
                </div>
                <div className="text-sm text-slate-400">
                  {interactionCount} interactions
                </div>
              </motion.div>
            )}

            {/* Control Buttons */}
            <div className="flex gap-4">
              {!isSessionActive ? (
                <button onClick={startSession} className="btn-primary">
                  🚀 Start Focus Session
                </button>
              ) : (
                <button onClick={endSession} className="btn-primary bg-red-600 hover:bg-red-700">
                  ⏹️ End Session
                </button>
              )}
            </div>
          </div>
        </motion.div>

        {/* Tips */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.7 }}
          className="card"
        >
          <h3 className="text-xl font-bold mb-4">💡 Focus Tips</h3>
          <ul className="space-y-2 text-slate-300">
            <li>• Stay active during your session to maintain high focus</li>
            <li>• Take breaks when you see the "tired" or "overloaded" state</li>
            <li>• Consistency builds streaks - aim for daily sessions</li>
            <li>• Longer focused sessions earn more XP bonuses</li>
          </ul>
        </motion.div>
      </div>
    </div>
  );
};

export default Dashboard;
