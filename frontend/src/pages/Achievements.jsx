import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import axios from 'axios';
import Navbar from '../components/Navbar';

const ALL_BADGES = [
  { id: 'first_focus', name: 'First Focus', emoji: '🎯' },
  { id: 'streak_3', name: '3-Day Streak', emoji: '🔥' },
  { id: 'streak_7', name: 'Week Warrior', emoji: '⚡' },
  { id: 'xp_500', name: 'Rising Star', emoji: '⭐' },
  { id: 'xp_1000', name: 'Mind Master', emoji: '🧠' },
  { id: 'minutes_60', name: 'Hour Hero', emoji: '⏱️' },
  { id: 'minutes_300', name: 'Focus Champion', emoji: '🏆' },
  { id: 'focus_mode_5', name: 'Focus Flow', emoji: '🎧' },
  { id: 'sleep_healer', name: 'Sleep Healer', emoji: '🌙' },
];

const Achievements = () => {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    axios
      .get('/api/achievements')
      .then((res) => setData(res.data.data))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  const unlockedIds = new Set(data?.badges?.map((b) => b.id) || []);
  const weeklyPct = data
    ? Math.min(100, (data.weeklyProgress / data.weeklyGoal) * 100)
    : 0;

  if (loading) {
    return (
      <div className="min-h-screen">
        <Navbar />
        <div className="flex justify-center items-center min-h-[80vh]">
          <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-purple-500" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      <Navbar />
      <div className="max-w-5xl mx-auto px-4 py-8">
        <motion.h1
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-4xl font-bold mb-8"
        >
          Achievements
        </motion.h1>

        <div className="grid md:grid-cols-3 gap-6 mb-8">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="card text-center"
          >
            <div className="text-3xl mb-2">⭐</div>
            <div className="text-3xl font-bold text-amber-400">{data?.xp || 0}</div>
            <div className="text-sm text-slate-400">Total XP</div>
          </motion.div>
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
            className="card text-center"
          >
            <div className="text-3xl mb-2">🔥</div>
            <div className="text-3xl font-bold text-orange-400">{data?.streak || 0}</div>
            <div className="text-sm text-slate-400">Day Streak</div>
          </motion.div>
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2 }}
            className="card text-center"
          >
            <div className="text-3xl mb-2">🏅</div>
            <div className="text-3xl font-bold text-purple-400">{data?.totalBadges || 0}</div>
            <div className="text-sm text-slate-400">Badges Unlocked</div>
          </motion.div>
        </div>

        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="card mb-8"
        >
          <div className="flex justify-between mb-2">
            <h3 className="font-bold">Weekly Focus Goal</h3>
            <span className="text-sm text-slate-400">
              {data?.weeklyProgress || 0} / {data?.weeklyGoal || 300} min
            </span>
          </div>
          <div className="h-4 bg-slate-700 rounded-full overflow-hidden">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${weeklyPct}%` }}
              transition={{ duration: 1, ease: 'easeOut' }}
              className="h-full bg-gradient-to-r from-purple-600 to-blue-500 rounded-full"
            />
          </div>
        </motion.div>

        <h2 className="text-xl font-bold mb-4">Badges</h2>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
          {ALL_BADGES.map((badge, i) => {
            const unlocked = unlockedIds.has(badge.id);
            return (
              <motion.div
                key={badge.id}
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: i * 0.05 }}
                className={`card text-center relative overflow-hidden ${
                  unlocked ? 'ring-2 ring-amber-500/50' : 'opacity-50 grayscale'
                }`}
              >
                {unlocked && (
                  <motion.div
                    className="absolute inset-0 bg-amber-500/5"
                    animate={{ opacity: [0.3, 0.6, 0.3] }}
                    transition={{ duration: 2, repeat: Infinity }}
                  />
                )}
                <div className="text-4xl mb-2 relative">{badge.emoji}</div>
                <div className="font-semibold relative">{badge.name}</div>
                <div className="text-xs text-slate-500 mt-1 relative">
                  {unlocked ? '✓ Unlocked' : 'Locked'}
                </div>
              </motion.div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default Achievements;
