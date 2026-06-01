import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import axios from 'axios';
import Navbar from '../components/Navbar';

const MOOD_COLORS = {
  happy: '#fbbf24',
  calm: '#2dd4bf',
  focused: '#818cf8',
  stressed: '#f87171',
  anxious: '#fb923c',
  sad: '#60a5fa',
  neutral: '#94a3b8',
};

const MoodAnalytics = () => {
  const [data, setData] = useState(null);
  const [days, setDays] = useState(7);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    axios
      .get(`/api/analytics/mood-summary?days=${days}`)
      .then((res) => setData(res.data.data))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [days]);

  const moodPie = data
    ? Object.entries(data.moodFrequency || {}).map(([name, value]) => ({
        name,
        value,
      }))
    : [];

  const getMoodColor = (mood) => MOOD_COLORS[mood] || '#94a3b8';

  if (loading) {
    return (
      <div className="min-h-screen">
        <Navbar />
        <div className="flex justify-center items-center min-h-[80vh]">
          <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-purple-500" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      <Navbar />
      <div className="max-w-7xl mx-auto px-4 py-8">
        <motion.div initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }}>
          <h1 className="text-4xl font-bold mb-2">Mood Analytics</h1>
          <p className="text-slate-400 mb-8">Insights into your emotional wellness journey</p>
        </motion.div>

        <div className="flex gap-2 mb-6">
          {[7, 14, 30].map((d) => (
            <button
              key={d}
              onClick={() => setDays(d)}
              className={`px-4 py-2 rounded-lg ${
                days === d ? 'bg-purple-600 text-white' : 'bg-slate-800/50 text-slate-300'
              }`}
            >
              {d} days
            </button>
          ))}
        </div>

        <div className="grid md:grid-cols-4 gap-4 mb-8">
          {[
            {
              label: 'Avg Mood Score',
              value: data?.averageMood ?? '—',
              emoji: '💭',
              color: 'text-purple-400',
            },
            {
              label: 'Top Emotion',
              value: data?.mostCommonEmotion ?? '—',
              emoji: '🎭',
              color: 'text-teal-400',
            },
            {
              label: 'Focus Hours',
              value: data?.focusHours ?? 0,
              emoji: '⏱️',
              color: 'text-indigo-400',
            },
            {
              label: 'Total Sessions',
              value: data?.totalSessions ?? 0,
              emoji: '📊',
              color: 'text-amber-400',
            },
          ].map((stat, i) => (
            <motion.div
              key={stat.label}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.1 }}
              className="card text-center"
            >
              <div className="text-2xl mb-2">{stat.emoji}</div>
              <div className={`text-2xl font-bold capitalize ${stat.color}`}>
                {stat.value}
              </div>
              <div className="text-sm text-slate-400">{stat.label}</div>
            </motion.div>
          ))}
        </div>

        <div className="grid lg:grid-cols-2 gap-6 mb-8">
          <motion.div
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            className="card"
          >
            <h3 className="text-xl font-bold mb-4">Weekly Mood Trend</h3>
            <ResponsiveContainer width="100%" height={280}>
              <AreaChart data={data?.weeklyTrends || []}>
                <defs>
                  <linearGradient id="moodGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#8b5cf6" stopOpacity={0.8} />
                    <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#374151" />
                <XAxis dataKey="date" stroke="#9ca3af" tick={{ fill: '#9ca3af', fontSize: 11 }} />
                <YAxis domain={[0, 10]} stroke="#9ca3af" tick={{ fill: '#9ca3af' }} />
                <Tooltip contentStyle={{ backgroundColor: '#1e293b', border: '1px solid #475569' }} />
                <Area
                  type="monotone"
                  dataKey="moodScore"
                  stroke="#8b5cf6"
                  fill="url(#moodGrad)"
                  name="Mood"
                />
              </AreaChart>
            </ResponsiveContainer>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            className="card"
          >
            <h3 className="text-xl font-bold mb-4">Stress Trend</h3>
            <ResponsiveContainer width="100%" height={280}>
              <LineChart data={data?.stressTrend || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#374151" />
                <XAxis dataKey="date" stroke="#9ca3af" tick={{ fill: '#9ca3af', fontSize: 11 }} />
                <YAxis domain={[0, 10]} stroke="#9ca3af" tick={{ fill: '#9ca3af' }} />
                <Tooltip contentStyle={{ backgroundColor: '#1e293b', border: '1px solid #475569' }} />
                <Line
                  type="monotone"
                  dataKey="stress"
                  stroke="#f87171"
                  strokeWidth={2}
                  dot={{ fill: '#f87171' }}
                />
              </LineChart>
            </ResponsiveContainer>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="card"
          >
            <h3 className="text-xl font-bold mb-4">Emotion Distribution</h3>
            {moodPie.length > 0 ? (
              <ResponsiveContainer width="100%" height={280}>
                <PieChart>
                  <Pie
                    data={moodPie}
                    cx="50%"
                    cy="50%"
                    innerRadius={60}
                    outerRadius={100}
                    dataKey="value"
                    label={({ name }) => name}
                  >
                    {moodPie.map((entry) => (
                      <Cell key={entry.name} fill={getMoodColor(entry.name)} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <p className="text-slate-400 text-center py-12">
                Log moods via Chat or Voice to see distribution
              </p>
            )}
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="card"
          >
            <h3 className="text-xl font-bold mb-4">Daily Focus Minutes</h3>
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={data?.weeklyTrends || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#374151" />
                <XAxis dataKey="date" stroke="#9ca3af" tick={{ fill: '#9ca3af', fontSize: 11 }} />
                <YAxis stroke="#9ca3af" tick={{ fill: '#9ca3af' }} />
                <Tooltip contentStyle={{ backgroundColor: '#1e293b', border: '1px solid #475569' }} />
                <Bar dataKey="focusMinutes" fill="#6366f1" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </motion.div>
        </div>

        <div className="card">
          <h3 className="font-bold mb-4">Mood Level Guide</h3>
          <div className="flex flex-wrap gap-3">
            {Object.entries(MOOD_COLORS).map(([mood, color]) => (
              <div key={mood} className="flex items-center gap-2">
                <div
                  className="w-3 h-3 rounded-full"
                  style={{ backgroundColor: color }}
                />
                <span className="text-sm capitalize text-slate-300">{mood}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export default MoodAnalytics;
