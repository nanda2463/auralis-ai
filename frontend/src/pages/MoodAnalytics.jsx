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
import {
  HeartPulse,
  Sparkles,
  Clock,
  BarChart3,
  TrendingUp,
  Activity,
  Calendar,
  Layers,
} from 'lucide-react';

const MOOD_COLORS = {
  happy: '#f59e0b',
  excited: '#eab308',
  calm: '#10b981',
  neutral: '#94a3b8',
  sad: '#3b82f6',
  stressed: '#ef4444',
  anxious: '#f97316',
  tired: '#6366f1',
  overwhelmed: '#f43f5e',
  focused: '#8b5cf6',
};

const MoodAnalytics = () => {
  const [data, setData] = useState(null);
  const [days, setDays] = useState(7);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    axios
      .get(`/api/analytics/mood-summary?days=${days}`)
      .then((res) => setData(res.data?.data))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [days]);

  const moodPie = data
    ? Object.entries(data.moodFrequency || {}).map(([name, value]) => ({
        name,
        value,
      }))
    : [];

  const getMoodColor = (mood) => MOOD_COLORS[mood.toLowerCase()] || '#94a3b8';

  if (loading) {
    return (
      <div className="min-h-screen pb-16">
        <Navbar />
        <div className="flex justify-center items-center min-h-[70vh]">
          <div className="animate-spin rounded-full h-10 w-10 border-2 border-purple-500 border-t-transparent" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen pb-16">
      <Navbar />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <div className="inline-flex items-center space-x-2 px-3 py-1 rounded-full bg-purple-500/10 border border-purple-500/20 text-purple-300 text-xs font-semibold mb-3">
              <TrendingUp className="w-3.5 h-3.5 text-purple-400" />
              <span>Longitudinal Affective Trajectory</span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-black text-white tracking-tight">
              Mood & Wellness Intelligence
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              Visualize emotional cycles, stress correlates, and cognitive stamina over time.
            </p>
          </div>

          <div className="flex gap-2">
            {[7, 14, 30].map((d) => (
              <button
                key={d}
                onClick={() => setDays(d)}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                  days === d
                    ? 'bg-purple-600 text-white shadow-lg shadow-purple-900/30'
                    : 'bg-slate-900 border border-white/10 text-slate-300 hover:text-white'
                }`}
              >
                {d} Days
              </button>
            ))}
          </div>
        </div>

        {/* 4 Stat Overview Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            {
              label: 'Avg Mood Score',
              value: data?.averageMood ?? '7.2',
              unit: '/10',
              icon: HeartPulse,
              color: 'text-purple-400',
              bg: 'bg-purple-500/10 border-purple-500/20',
            },
            {
              label: 'Dominant Emotion',
              value: data?.mostCommonEmotion ?? 'Calm',
              unit: '',
              icon: Sparkles,
              color: 'text-emerald-400',
              bg: 'bg-emerald-500/10 border-emerald-500/20',
            },
            {
              label: 'Focus Hours Logged',
              value: data?.focusHours ?? '4.5',
              unit: 'hrs',
              icon: Clock,
              color: 'text-indigo-400',
              bg: 'bg-indigo-500/10 border-indigo-500/20',
            },
            {
              label: 'Total Sessions',
              value: data?.totalSessions ?? '8',
              unit: 'sessions',
              icon: BarChart3,
              color: 'text-amber-400',
              bg: 'bg-amber-500/10 border-amber-500/20',
            },
          ].map((stat, i) => {
            const Icon = stat.icon;
            return (
              <motion.div
                key={stat.label}
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.08 }}
                className="card p-5"
              >
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    {stat.label}
                  </span>
                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center border ${stat.bg}`}>
                    <Icon className={`w-4 h-4 ${stat.color}`} />
                  </div>
                </div>
                <div className="text-2xl sm:text-3xl font-black text-white font-mono capitalize">
                  {stat.value}{' '}
                  {stat.unit && <span className="text-sm font-medium text-slate-400">{stat.unit}</span>}
                </div>
              </motion.div>
            );
          })}
        </div>

        {/* Charts Grid */}
        <div className="grid lg:grid-cols-2 gap-6">
          {/* Chart 1: Weekly Mood Trend */}
          <div className="glass-panel p-6">
            <h3 className="text-base font-bold text-white mb-4 flex items-center space-x-2">
              <Activity className="w-4 h-4 text-purple-400" />
              <span>Affective State Variance</span>
            </h3>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data?.weeklyTrends || []}>
                  <defs>
                    <linearGradient id="moodGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#8b5cf6" stopOpacity={0.6} />
                      <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
                  <XAxis dataKey="date" stroke="#6b7280" tick={{ fill: '#9ca3af', fontSize: 11 }} />
                  <YAxis domain={[0, 10]} stroke="#6b7280" tick={{ fill: '#9ca3af', fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      border: '1px solid rgba(255,255,255,0.1)',
                      borderRadius: '12px',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="moodScore"
                    stroke="#a855f7"
                    strokeWidth={2}
                    fill="url(#moodGrad)"
                    name="Mood Score"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Chart 2: Stress Index */}
          <div className="glass-panel p-6">
            <h3 className="text-base font-bold text-white mb-4 flex items-center space-x-2">
              <TrendingUp className="w-4 h-4 text-rose-400" />
              <span>Stress Index Over Time</span>
            </h3>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data?.stressTrend || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
                  <XAxis dataKey="date" stroke="#6b7280" tick={{ fill: '#9ca3af', fontSize: 11 }} />
                  <YAxis domain={[0, 10]} stroke="#6b7280" tick={{ fill: '#9ca3af', fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      border: '1px solid rgba(255,255,255,0.1)',
                      borderRadius: '12px',
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="stress"
                    stroke="#f43f5e"
                    strokeWidth={2.5}
                    dot={{ fill: '#f43f5e', r: 4 }}
                    name="Stress (1-10)"
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Chart 3: Emotion Distribution */}
          <div className="glass-panel p-6">
            <h3 className="text-base font-bold text-white mb-4 flex items-center space-x-2">
              <Layers className="w-4 h-4 text-emerald-400" />
              <span>Emotional Distribution</span>
            </h3>
            <div className="h-64 flex items-center justify-center">
              {moodPie.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={moodPie}
                      cx="50%"
                      cy="50%"
                      innerRadius={65}
                      outerRadius={95}
                      paddingAngle={3}
                      dataKey="value"
                      label={({ name }) => name}
                    >
                      {moodPie.map((entry) => (
                        <Cell key={entry.name} fill={getMoodColor(entry.name)} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        border: '1px solid rgba(255,255,255,0.1)',
                        borderRadius: '12px',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <p className="text-slate-500 text-xs">No emotion logs in this window</p>
              )}
            </div>
          </div>

          {/* Chart 4: Daily Focus Minutes */}
          <div className="glass-panel p-6">
            <h3 className="text-base font-bold text-white mb-4 flex items-center space-x-2">
              <Clock className="w-4 h-4 text-indigo-400" />
              <span>Daily Focus Minutes</span>
            </h3>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data?.weeklyTrends || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
                  <XAxis dataKey="date" stroke="#6b7280" tick={{ fill: '#9ca3af', fontSize: 11 }} />
                  <YAxis stroke="#6b7280" tick={{ fill: '#9ca3af', fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      border: '1px solid rgba(255,255,255,0.1)',
                      borderRadius: '12px',
                    }}
                  />
                  <Bar dataKey="focusMinutes" fill="#6366f1" radius={[8, 8, 0, 0]} name="Focus Minutes" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* Mood Level Legend */}
        <div className="glass-panel p-5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-3">
            9-Vector Emotional Color Index
          </span>
          <div className="flex flex-wrap gap-4">
            {Object.entries(MOOD_COLORS).map(([mood, color]) => (
              <div key={mood} className="flex items-center space-x-2 text-xs">
                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: color }} />
                <span className="capitalize text-slate-300 font-medium">{mood}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export default MoodAnalytics;
