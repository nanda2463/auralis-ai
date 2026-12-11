import { useEffect, useState, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { motion } from 'framer-motion';
import { useAuth } from '../context/AuthContext';
import { useNeural } from '../context/NeuralContext';
import { useEnvironment } from '../context/EnvironmentContext';
import NeuralManifold3D from '../components/three/NeuralManifold3D';
import {
  BookOpen,
  Code2,
  BarChart3,
  Target,
  Heart,
  Compass,
  Flame,
  CheckSquare,
  Award,
  Play,
  FileText,
  UploadCloud,
  HelpCircle,
  Timer,
  Sparkles,
  Calendar as CalendarIcon,
  Check,
  ChevronRight,
  Smile,
} from 'lucide-react';

const MOOD_OPTIONS = [
  { label: 'Focused', emoji: '🎯', value: 'focused' },
  { label: 'Calm', emoji: '🌿', value: 'calm' },
  { label: 'Happy', emoji: '✨', value: 'happy' },
  { label: 'Tired', emoji: '🌙', value: 'tired' },
  { label: 'Stressed', emoji: '🌧️', value: 'stressed' },
  { label: 'Overwhelmed', emoji: '🌊', value: 'overwhelmed' },
];

const getGreeting = () => {
  const h = new Date().getHours();
  if (h < 12) return 'Good Morning';
  if (h < 17) return 'Good Afternoon';
  return 'Good Evening';
};

const formatDuration = (mins) => {
  const m = Math.max(0, Math.round(mins || 0));
  const h = Math.floor(m / 60);
  const rem = m % 60;
  if (h === 0) return `${rem}m`;
  return `${h}h ${rem}m`;
};

const timeAgo = (dateStr) => {
  if (!dateStr) return 'Recently';
  const diffMs = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
};

const ORBITAL_NODES = [
  { label: 'Learn', path: '/study', icon: BookOpen, pos: 'top-4 left-2 sm:left-4' },
  { label: 'Create', path: '/chat', icon: Code2, pos: 'top-1/2 -translate-y-1/2 left-0 sm:left-1' },
  { label: 'Analyze', path: '/analytics', icon: BarChart3, pos: 'bottom-4 left-2 sm:left-4' },
  { label: 'Focus', path: '/focus', icon: Target, pos: 'top-4 right-2 sm:right-4' },
  { label: 'Wellness', path: '/journal', icon: Heart, pos: 'top-1/2 -translate-y-1/2 right-0 sm:right-1' },
  { label: 'Explore', path: '/environments', icon: Compass, pos: 'bottom-4 right-2 sm:right-4' },
];

const Dashboard = () => {
  const { user } = useAuth();
  const { coreState } = useNeural();
  const {
    preferences,
    resolveEnvironmentForPath,
    requestAiRecommendation,
    updatePreferences,
  } = useEnvironment();
  const navigate = useNavigate();

  const [plans, setPlans] = useState([]);
  const [focusHistory, setFocusHistory] = useState([]);
  const [moods, setMoods] = useState([]);
  const [studyHistory, setStudyHistory] = useState([]);
  const [selectedMood, setSelectedMood] = useState('focused');
  const [moodLogging, setMoodLogging] = useState(false);
  const [suggestedEnv, setSuggestedEnv] = useState(null);

  const activeEnv = resolveEnvironmentForPath('/dashboard');
  const envThumb =
    preferences?.customBackgroundUrl ||
    (activeEnv?.id && activeEnv.id !== 'cloud_kingdom'
      ? `/environments/${activeEnv.id}.jpg`
      : '/environments/mountain_escape.jpg');

  useEffect(() => {
    let mounted = true;
    const loadDashboardData = async () => {
      const results = await Promise.allSettled([
        axios.get('/api/study-plans'),
        axios.get('/api/focus/history'),
        axios.get('/api/mood?limit=5'),
        axios.get('/api/study/history'),
      ]);

      if (!mounted) return;

      if (results[0].status === 'fulfilled') {
        const raw = results[0].value.data;
        setPlans(Array.isArray(raw) ? raw : raw?.plans || []);
      }
      if (results[1].status === 'fulfilled') {
        const raw = results[1].value.data;
        setFocusHistory(Array.isArray(raw) ? raw : raw?.sessions || raw?.history || []);
      }
      if (results[2].status === 'fulfilled') {
        const raw = results[2].value.data;
        const list = Array.isArray(raw) ? raw : raw?.moods || raw?.entries || [];
        setMoods(list);
        if (list[0]?.mood) setSelectedMood(list[0].mood);
      }
      if (results[3].status === 'fulfilled') {
        const raw = results[3].value.data;
        setStudyHistory(Array.isArray(raw) ? raw : raw?.history || []);
      }
    };

    loadDashboardData();
    return () => {
      mounted = false;
    };
  }, []);

  // Compute real Today's Focus minutes + 7-day sparkline
  const focusStats = useMemo(() => {
    const todayKey = new Date().toISOString().slice(0, 10);
    let todayMinutes = 0;
    const last7 = Array.from({ length: 7 }, (_, i) => {
      const d = new Date();
      d.setDate(d.getDate() - (6 - i));
      return { key: d.toISOString().slice(0, 10), minutes: 0 };
    });

    focusHistory.forEach((s) => {
      const mins = Number(s.durationMinutes || s.duration || 0);
      const day = (s.createdAt || s.startedAt || '').slice(0, 10);
      if (day === todayKey) todayMinutes += mins;
      const bucket = last7.find((b) => b.key === day);
      if (bucket) bucket.minutes += mins;
    });

    const goalMinutes = 120;
    const pct = Math.min(100, Math.round((todayMinutes / goalMinutes) * 100));
    const maxBar = Math.max(30, ...last7.map((b) => b.minutes));
    return { todayMinutes, goalMinutes, pct, last7, maxBar };
  }, [focusHistory]);

  // Compute real Tasks & Current Study Plan
  const taskStats = useMemo(() => {
    const total = plans.length;
    const completed = plans.filter((p) => p.status === 'completed' || Number(p.progress) >= 100).length;
    const activePlan =
      plans.find((p) => p.status !== 'completed' && Number(p.progress || 0) < 100) || plans[0] || null;
    const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
    return { total, completed, activePlan, pct };
  }, [plans]);

  // Compute Level & XP from real user stats
  const xp = Number(user?.xp || 0);
  const level = Math.floor(xp / 500) + 1;
  const xpInLevel = xp % 500;
  const levelPct = Math.round((xpInLevel / 500) * 100);
  const streak = Number(user?.streak || 0);

  // Merge real Recent Activity
  const recentActivities = useMemo(() => {
    const items = [];
    focusHistory.slice(0, 3).forEach((f) => {
      items.push({
        id: `focus-${f.id || f._id || Math.random()}`,
        title: 'Focus session',
        detail: `${f.durationMinutes || f.duration || 25} min`,
        at: f.createdAt || f.startedAt,
        dot: 'bg-cyan-400',
      });
    });
    studyHistory.slice(0, 3).forEach((s) => {
      items.push({
        id: `study-${s.id || s._id || Math.random()}`,
        title: s.type === 'quiz' ? 'Quiz generated' : 'Studied',
        detail: s.topic || s.subject || 'Study Studio',
        at: s.createdAt,
        dot: 'bg-violet-400',
      });
    });
    moods.slice(0, 2).forEach((m) => {
      items.push({
        id: `mood-${m.id || m._id || Math.random()}`,
        title: 'Mood logged',
        detail: m.mood || 'Check-in',
        at: m.createdAt,
        dot: 'bg-emerald-400',
      });
    });
    return items
      .sort((a, b) => new Date(b.at || 0) - new Date(a.at || 0))
      .slice(0, 4);
  }, [focusHistory, studyHistory, moods]);

  // Dynamic current week calendar strip
  const weekDays = useMemo(() => {
    const now = new Date();
    const startOfWeek = new Date(now);
    startOfWeek.setDate(now.getDate() - now.getDay());
    const labels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    return labels.map((label, idx) => {
      const d = new Date(startOfWeek);
      d.setDate(startOfWeek.getDate() + idx);
      return {
        label,
        dateNum: d.getDate(),
        isToday: d.toDateString() === now.toDateString(),
      };
    });
  }, []);

  const todayFormatted = useMemo(
    () =>
      new Date().toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      }),
    []
  );

  const handleTogglePlan = async (plan) => {
    const isDone = plan.status === 'completed' || Number(plan.progress) >= 100;
    const nextStatus = isDone ? 'in_progress' : 'completed';
    const nextProgress = isDone ? 50 : 100;
    setPlans((prev) =>
      prev.map((p) => (p.id === plan.id ? { ...p, status: nextStatus, progress: nextProgress } : p))
    );
    try {
      await axios.put(`/api/study-plans/${plan.id}`, {
        status: nextStatus,
        progress: nextProgress,
      });
    } catch {
      // Revert if API fails
      setPlans((prev) => prev.map((p) => (p.id === plan.id ? plan : p)));
    }
  };

  const handleMoodChange = async (moodVal) => {
    setSelectedMood(moodVal);
    setMoodLogging(true);
    try {
      await axios.post('/api/mood', { mood: moodVal, intensity: 7, note: 'Dashboard quick check-in' });
      const rec = await requestAiRecommendation?.(moodVal);
      if (rec?.environmentId) setSuggestedEnv(rec);
    } catch {
      // Non-blocking
    } finally {
      setMoodLogging(false);
    }
  };

  const ringRadius = 22;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference - (focusStats.pct / 100) * ringCircumference;

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-5">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Main Workspace Stage (9 cols on xl) */}
        <div className="xl:col-span-9 space-y-5">
          {/* HERO STAGE: Scenic Cozy Study Window + 3D Holographic Neural Core */}
          <motion.section
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4 }}
            className="scenic-dark-card relative rounded-3xl overflow-hidden border border-white/[0.14] bg-slate-950/60 backdrop-blur-xl shadow-[0_24px_60px_rgba(2,6,23,0.65)] min-h-[285px] grid grid-cols-1 lg:grid-cols-12 items-center"
          >
            {/* Illustrated Living Window Backdrop */}
            <img
              src="/environments/hero_study_window.jpg"
              alt=""
              className="absolute inset-0 w-full h-full object-cover object-left opacity-85 animate-living-backdrop"
            />
            <div className="absolute left-[26%] bottom-[18%] w-28 h-28 rounded-full bg-amber-400/20 blur-2xl animate-pulse pointer-events-none" />
            <div className="absolute inset-0 bg-gradient-to-r from-slate-950/25 via-slate-950/60 to-slate-950/92" />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-transparent to-transparent" />

            {/* Left Greeting */}
            <div className="lg:col-span-6 relative z-10 p-6 sm:p-8 flex flex-col justify-center">
              <div className="inline-flex items-center gap-2 self-start px-3 py-1 rounded-full bg-slate-950/60 border border-white/15 backdrop-blur-md text-[11px] text-slate-200 mb-4">
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: activeEnv?.defaultAccent || '#a78bfa' }}
                />
                <span>{activeEnv?.name || 'Mountain Escape'}</span>
                <Link
                  to="/environments"
                  className="text-violet-300 hover:text-violet-200 font-medium ml-1"
                >
                  Customize →
                </Link>
              </div>

              <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-white drop-shadow-md">
                {getGreeting()},{' '}
                <span className="bg-gradient-to-r from-violet-300 via-fuchsia-300 to-cyan-300 bg-clip-text text-transparent">
                  {user?.name?.split(' ')[0] || 'Explorer'}
                </span>{' '}
                👋
              </h1>
              <p className="text-sm sm:text-base text-slate-200/90 mt-2 max-w-md drop-shadow">
                Your study universe is ready.
              </p>
            </div>

            {/* Right 3D Holographic Core on Pedestal + 6 Floating Orbital Action Nodes */}
            <div className="lg:col-span-6 relative z-10 h-[265px] sm:h-[290px] flex items-center justify-center px-4 overflow-hidden">
              {/* Deep Space Cosmic Backdrop for Orb */}
              <div
                aria-hidden="true"
                className="absolute inset-0 pointer-events-none"
                style={{
                  background:
                    'radial-gradient(circle at 50% 48%, rgba(34,211,238,0.16) 0%, rgba(139,92,246,0.12) 28%, rgba(6,10,28,0.88) 64%, rgba(2,6,23,0.98) 100%)',
                  maskImage: 'linear-gradient(to right, transparent 0%, black 18%, black 100%)',
                  WebkitMaskImage: 'linear-gradient(to right, transparent 0%, black 18%, black 100%)',
                }}
              />
              {/* Subtle Space Starfield */}
              <div
                aria-hidden="true"
                className="absolute inset-0 pointer-events-none opacity-80"
                style={{
                  backgroundImage:
                    'radial-gradient(1.5px 1.5px at 14% 22%, rgba(224,242,254,0.9), transparent), radial-gradient(1px 1px at 28% 68%, rgba(103,232,249,0.8), transparent), radial-gradient(1.5px 1.5px at 42% 16%, rgba(196,181,253,0.85), transparent), radial-gradient(1px 1px at 66% 24%, rgba(255,255,255,0.85), transparent), radial-gradient(2px 2px at 78% 18%, rgba(56,189,248,0.75), transparent), radial-gradient(1px 1px at 84% 58%, rgba(224,242,254,0.8), transparent), radial-gradient(1.5px 1.5px at 22% 84%, rgba(167,139,250,0.75), transparent), radial-gradient(1px 1px at 62% 82%, rgba(103,232,249,0.75), transparent), radial-gradient(2.5px 2.5px at 90% 34%, rgba(165,243,252,0.55), transparent)',
                  maskImage: 'linear-gradient(to right, transparent 0%, black 18%, black 100%)',
                  WebkitMaskImage: 'linear-gradient(to right, transparent 0%, black 18%, black 100%)',
                }}
              />
              {/* Futuristic Space Horizon Glow */}
              <div
                aria-hidden="true"
                className="absolute inset-x-6 bottom-0 h-16 pointer-events-none opacity-45"
                style={{
                  background:
                    'radial-gradient(ellipse at 50% 100%, rgba(34,211,238,0.35) 0%, rgba(139,92,246,0.18) 45%, transparent 75%)',
                }}
              />

              {/* Radial Holographic Connector Lines */}
              <svg
                className="absolute inset-0 w-full h-full pointer-events-none opacity-25"
                viewBox="0 0 400 280"
                preserveAspectRatio="none"
              >
                <defs>
                  <linearGradient id="beamGrad" x1="0" y1="1" x2="0" y2="0">
                    <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.45" />
                    <stop offset="100%" stopColor="#8b5cf6" stopOpacity="0" />
                  </linearGradient>
                </defs>
                {/* Vertical Hologram Projection Beam from Pedestal */}
                <polygon points="155,255 245,255 225,115 175,115" fill="url(#beamGrad)" />
                {/* Connector lines to 6 Orbital Nodes */}
                {[
                  [65, 45],
                  [55, 140],
                  [65, 235],
                  [335, 45],
                  [345, 140],
                  [335, 235],
                ].map(([x2, y2], idx) => (
                  <line
                    key={idx}
                    x1="200"
                    y1="135"
                    x2={x2}
                    y2={y2}
                    stroke="#67e8f9"
                    strokeWidth="1"
                    strokeDasharray="3 3"
                    strokeOpacity="0.55"
                  />
                ))}
              </svg>

              {/* Glowing Pulsing Holographic Pedestal Disc */}
              <div className="absolute bottom-4 w-56 h-12 rounded-full bg-cyan-500/25 blur-xl animate-pulse pointer-events-none" />
              <div className="absolute bottom-5 w-52 h-8 rounded-full border border-cyan-400/45 bg-gradient-to-r from-violet-500/20 via-cyan-400/35 to-violet-500/20 shadow-[0_0_32px_rgba(34,211,238,0.4)] pointer-events-none" />
              <div className="absolute bottom-6 w-36 h-4 rounded-full border border-violet-300/55 animate-pulse pointer-events-none" />

              {/* Three.js Neural Core */}
              <div className="w-56 h-56 sm:w-64 sm:h-64 relative -mt-2">
                <NeuralManifold3D coreState={coreState} className="w-full h-full" />
              </div>

              {/* 6 Floating Orbital Action Pills */}
              {ORBITAL_NODES.map((node, idx) => {
                const Icon = node.icon;
                return (
                  <motion.button
                    key={node.label}
                    onClick={() => navigate(node.path)}
                    animate={{ y: [0, -5, 0] }}
                    transition={{
                      duration: 3.2 + (idx % 3) * 0.5,
                      repeat: Infinity,
                      ease: 'easeInOut',
                      delay: idx * 0.35,
                    }}
                    whileHover={{ scale: 1.08 }}
                    whileTap={{ scale: 0.96 }}
                    className={`absolute ${node.pos} z-20 flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-900/75 hover:bg-violet-600/45 border border-white/15 hover:border-violet-400/60 backdrop-blur-xl text-xs font-medium text-slate-100 shadow-lg transition-colors`}
                  >
                    <Icon className="w-3.5 h-3.5 text-cyan-300" />
                    <span>{node.label}</span>
                  </motion.button>
                );
              })}
            </div>
          </motion.section>

          {/* 4 COMPACT GLASS KPI CARDS */}
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* 1. Today's Focus */}
            <div className="rounded-2xl border border-white/[0.12] bg-slate-950/60 backdrop-blur-xl p-4 flex items-center gap-3.5 shadow-lg">
              <div className="relative w-14 h-14 shrink-0 flex items-center justify-center">
                <svg className="w-14 h-14 -rotate-90" viewBox="0 0 56 56">
                  <circle
                    cx="28"
                    cy="28"
                    r={ringRadius}
                    fill="none"
                    stroke="rgba(148,163,184,0.25)"
                    strokeWidth="5"
                  />
                  <circle
                    cx="28"
                    cy="28"
                    r={ringRadius}
                    fill="none"
                    stroke="#2dd4bf"
                    strokeWidth="5"
                    strokeLinecap="round"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={ringOffset}
                  />
                </svg>
                <span className="absolute text-[11px] font-bold text-white">
                  {focusStats.pct}%
                </span>
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs text-slate-400">Today&apos;s Focus</div>
                <div className="text-base font-bold text-white mt-0.5">
                  {formatDuration(focusStats.todayMinutes)}{' '}
                  <span className="text-xs font-normal text-slate-400">/ 2h</span>
                </div>
                <div className="flex items-end gap-1 h-4 mt-1.5">
                  {focusStats.last7.map((b) => (
                    <div
                      key={b.key}
                      className="flex-1 rounded-t bg-gradient-to-t from-violet-500/70 to-cyan-400/80"
                      style={{
                        height: `${Math.max(15, Math.round((b.minutes / focusStats.maxBar) * 100))}%`,
                      }}
                      title={`${b.key}: ${b.minutes}m`}
                    />
                  ))}
                </div>
              </div>
            </div>

            {/* 2. Study Streak */}
            <div className="rounded-2xl border border-white/[0.12] bg-slate-950/60 backdrop-blur-xl p-4 flex items-center gap-3.5 shadow-lg">
              <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center shrink-0">
                <Flame className="w-6 h-6 text-amber-400" />
              </div>
              <div>
                <div className="text-xs text-slate-400">Study Streak</div>
                <div className="text-xl font-bold text-white mt-0.5">{streak} Days</div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  {streak > 0 ? 'Keep going!' : 'Start your streak today'}
                </div>
              </div>
            </div>

            {/* 3. Tasks Today */}
            <div className="rounded-2xl border border-white/[0.12] bg-slate-950/60 backdrop-blur-xl p-4 flex flex-col justify-between shadow-lg">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center shrink-0">
                  <CheckSquare className="w-5 h-5 text-emerald-400" />
                </div>
                <div>
                  <div className="text-xs text-slate-400">Tasks Today</div>
                  <div className="text-base font-bold text-white">
                    {taskStats.completed} / {taskStats.total}{' '}
                    <span className="text-xs font-normal text-slate-400">Completed</span>
                  </div>
                </div>
              </div>
              <div className="w-full h-1.5 rounded-full bg-white/10 mt-3 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-cyan-400 transition-all"
                  style={{ width: `${taskStats.pct}%` }}
                />
              </div>
            </div>

            {/* 4. Your Level */}
            <div className="rounded-2xl border border-white/[0.12] bg-slate-950/60 backdrop-blur-xl p-4 flex flex-col justify-between shadow-lg">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center shrink-0">
                  <Award className="w-5 h-5 text-amber-300" />
                </div>
                <div>
                  <div className="text-xs text-slate-400">Your Level</div>
                  <div className="text-base font-bold text-white">
                    Lv. {level}{' '}
                    <span className="text-xs font-normal text-slate-400">
                      • {xp} XP
                    </span>
                  </div>
                </div>
              </div>
              <div className="w-full h-1.5 rounded-full bg-white/10 mt-3 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-violet-400 to-fuchsia-400 transition-all"
                  style={{ width: `${levelPct}%` }}
                />
              </div>
            </div>
          </section>

          {/* MIDDLE BENTO: Current Study Plan + Quick Actions */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Current Study Plan */}
            <div className="lg:col-span-6 rounded-2xl border border-white/[0.12] bg-slate-950/60 backdrop-blur-xl p-5 flex items-center justify-between gap-4 shadow-lg">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 text-sm font-semibold text-white mb-3">
                  <BookOpen className="w-4 h-4 text-cyan-300" />
                  <span>Current Study Plan</span>
                </div>

                {taskStats.activePlan ? (
                  <>
                    <div className="text-base font-bold text-white truncate">
                      {taskStats.activePlan.title}
                    </div>
                    <div className="text-xs text-slate-400 mt-0.5 truncate">
                      {taskStats.activePlan.subject || 'Active Module'}
                    </div>
                    <div className="flex items-center gap-3 mt-3">
                      <div className="flex-1 h-2 rounded-full bg-white/10 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-cyan-400"
                          style={{
                            width: `${Number(taskStats.activePlan.progress || 0)}%`,
                          }}
                        />
                      </div>
                      <span className="text-xs font-semibold text-slate-300">
                        {Number(taskStats.activePlan.progress || 0)}%
                      </span>
                    </div>
                    <Link
                      to="/planner"
                      className="inline-flex items-center gap-1.5 mt-4 px-4 py-1.5 rounded-lg bg-violet-600/80 hover:bg-violet-500 text-xs font-semibold text-white transition-colors shadow-md"
                    >
                      <Play className="w-3 h-3 fill-current" />
                      <span>Resume</span>
                    </Link>
                  </>
                ) : (
                  <div className="py-2">
                    <p className="text-xs text-slate-400 mb-3">
                      No active study plans yet. Create one to track your progress.
                    </p>
                    <Link
                      to="/planner"
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-violet-600/80 hover:bg-violet-500 text-xs font-semibold text-white transition-colors"
                    >
                      <span>Create Study Plan</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                )}
              </div>

              {/* Constellation Node Accent */}
              <svg
                className="hidden sm:block w-28 h-24 shrink-0 opacity-75"
                viewBox="0 0 120 100"
                fill="none"
              >
                <path
                  d="M15 70 L45 30 L85 20 L105 55 L70 80 L45 30 M85 20 L70 80"
                  stroke="rgba(167,139,250,0.45)"
                  strokeWidth="1.2"
                />
                {[
                  [15, 70],
                  [45, 30],
                  [85, 20],
                  [105, 55],
                  [70, 80],
                ].map(([cx, cy], idx) => (
                  <circle
                    key={idx}
                    cx={cx}
                    cy={cy}
                    r="4"
                    fill="#22d3ee"
                    stroke="#a78bfa"
                    strokeWidth="2"
                  />
                ))}
              </svg>
            </div>

            {/* Quick Actions */}
            <div className="lg:col-span-6 rounded-2xl border border-white/[0.12] bg-slate-950/60 backdrop-blur-xl p-5 shadow-lg">
              <div className="text-sm font-semibold text-white mb-3.5">Quick Actions</div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {[
                  { label: 'Ask My Notes', icon: FileText, path: '/study', color: 'text-cyan-300' },
                  { label: 'Upload & Study', icon: UploadCloud, path: '/study', color: 'text-sky-300' },
                  { label: 'Generate Quiz', icon: HelpCircle, path: '/study', color: 'text-violet-300' },
                  { label: 'Focus Mode', icon: Timer, path: '/focus', color: 'text-fuchsia-300' },
                ].map((action) => {
                  const Icon = action.icon;
                  return (
                    <button
                      key={action.label}
                      onClick={() => navigate(action.path)}
                      className="group flex flex-col items-center justify-center gap-2 p-3 rounded-xl bg-white/[0.04] hover:bg-violet-500/20 border border-white/[0.10] hover:border-violet-400/40 transition-all text-center"
                    >
                      <div className="w-9 h-9 rounded-lg bg-slate-900/80 border border-white/10 flex items-center justify-center group-hover:scale-105 transition-transform">
                        <Icon className={`w-4 h-4 ${action.color}`} />
                      </div>
                      <span className="text-[11px] font-medium text-slate-200 leading-tight">
                        {action.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* BOTTOM BENTO: Recent Activity + AI Insights */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Recent Activity */}
            <div className="lg:col-span-5 rounded-2xl border border-white/[0.12] bg-slate-950/60 backdrop-blur-xl p-5 shadow-lg">
              <div className="text-sm font-semibold text-white mb-3">Recent Activity</div>
              {recentActivities.length > 0 ? (
                <div className="space-y-3">
                  {recentActivities.map((item) => (
                    <div key={item.id} className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className={`w-2 h-2 rounded-full shrink-0 ${item.dot}`} />
                        <span className="text-slate-200 font-medium truncate">{item.title}</span>
                        <span className="px-2 py-0.5 rounded bg-white/[0.06] text-slate-300 text-[11px] truncate">
                          {item.detail}
                        </span>
                      </div>
                      <span className="text-[11px] text-slate-400 shrink-0">
                        {timeAgo(item.at)}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-slate-400 py-4">
                  Complete a focus session, quiz, or mood check-in to see your activity feed.
                </div>
              )}
            </div>

            {/* AI Insights */}
            <div className="lg:col-span-7 relative overflow-hidden rounded-2xl border border-white/[0.12] bg-slate-950/60 backdrop-blur-xl p-5 shadow-lg flex flex-col justify-between">
              <div className="relative z-10">
                <div className="flex items-center justify-between mb-2.5">
                  <div className="flex items-center gap-2 text-sm font-semibold text-white">
                    <Sparkles className="w-4 h-4 text-violet-300" />
                    <span>AI Insights</span>
                  </div>
                  <Link
                    to="/analytics"
                    className="text-xs text-slate-400 hover:text-white flex items-center gap-0.5"
                  >
                    <span>Explore</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </Link>
                </div>

                {moods[0]?.aiInsight || moods[0]?.recommendation ? (
                  <p className="text-sm text-slate-200 leading-relaxed max-w-xl">
                    {moods[0].aiInsight || moods[0].recommendation}
                  </p>
                ) : (
                  <p className="text-sm text-slate-300 leading-relaxed max-w-xl">
                    {focusStats.todayMinutes > 0
                      ? `You've logged ${formatDuration(focusStats.todayMinutes)} of deep focus today. Pair your next session with ${activeEnv?.name || 'Mountain Escape'} ambience.`
                      : 'Log a mood check-in or start a Study Studio session to receive personalized AI cognitive insights.'}
                  </p>
                )}
              </div>

              {/* Subtle glowing horizon wave */}
              <svg
                className="absolute right-0 bottom-0 w-64 h-24 opacity-40 pointer-events-none"
                viewBox="0 0 260 100"
                fill="none"
              >
                <path
                  d="M0 90 Q 70 60, 140 72 T 260 30 L 260 100 L 0 100 Z"
                  fill="url(#insightGrad)"
                />
                <defs>
                  <linearGradient id="insightGrad" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#8b5cf6" stopOpacity="0.4" />
                    <stop offset="100%" stopColor="#06b6d4" stopOpacity="0.8" />
                  </linearGradient>
                </defs>
              </svg>
            </div>
          </section>
        </div>

        {/* RIGHT RAIL (3 cols on xl) */}
        <aside className="xl:col-span-3 space-y-4">
          {/* Calendar Strip */}
          <div className="rounded-2xl border border-white/[0.12] bg-slate-950/60 backdrop-blur-xl p-4 shadow-lg">
            <div className="flex items-center gap-2 text-sm font-semibold text-white mb-3">
              <CalendarIcon className="w-4 h-4 text-violet-300" />
              <span>{todayFormatted}</span>
            </div>
            <div className="grid grid-cols-7 gap-1 text-center">
              {weekDays.map((d) => (
                <div
                  key={d.label}
                  className={`py-1.5 rounded-lg text-[11px] ${
                    d.isToday
                      ? 'bg-violet-600 text-white font-bold shadow-[0_0_16px_rgba(124,58,237,0.5)]'
                      : 'text-slate-400'
                  }`}
                >
                  <div className="text-[10px] opacity-80">{d.label}</div>
                  <div className="mt-0.5">{d.dateNum}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Upcoming Tasks */}
          <div className="rounded-2xl border border-white/[0.12] bg-slate-950/60 backdrop-blur-xl p-4 shadow-lg">
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm font-semibold text-white">Upcoming</span>
              <Link to="/planner" className="text-[11px] text-violet-300 hover:text-violet-200">
                View All
              </Link>
            </div>

            {plans.length > 0 ? (
              <div className="space-y-2.5">
                {plans.slice(0, 4).map((plan) => {
                  const done = plan.status === 'completed' || Number(plan.progress) >= 100;
                  return (
                    <button
                      key={plan.id}
                      onClick={() => handleTogglePlan(plan)}
                      className="w-full flex items-start gap-2.5 text-left p-2 rounded-xl hover:bg-white/[0.05] transition-colors"
                    >
                      <span
                        className={`mt-0.5 w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                          done
                            ? 'bg-violet-500 border-violet-400 text-white'
                            : 'border-white/25 bg-white/5'
                        }`}
                      >
                        {done && <Check className="w-3 h-3" />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div
                          className={`text-xs font-medium truncate ${
                            done ? 'line-through text-slate-500' : 'text-slate-200'
                          }`}
                        >
                          {plan.title}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate">
                          {plan.subject || 'Study Plan'}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="text-xs text-slate-400 py-3">
                No upcoming tasks.{' '}
                <Link to="/planner" className="text-violet-300 hover:underline">
                  Add one
                </Link>
              </div>
            )}
          </div>

          {/* Mood Check Card with Scenic Environment Thumbnail */}
          <div className="scenic-dark-card relative overflow-hidden rounded-2xl border border-white/[0.12] bg-slate-950/70 backdrop-blur-xl shadow-lg">
            <img
              src={envThumb}
              alt=""
              className="absolute inset-0 w-full h-full object-cover opacity-45"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
            <div className="absolute inset-0 bg-gradient-to-b from-slate-950/75 via-slate-950/60 to-slate-950/85" />

            <div className="relative z-10 p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <Smile className="w-4 h-4 text-fuchsia-300" />
                <span>Mood Check</span>
              </div>
              <p className="text-xs text-slate-300 mt-1 mb-3">How are you feeling today?</p>

              <select
                value={selectedMood}
                disabled={moodLogging}
                onChange={(e) => handleMoodChange(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-900/80 border border-white/15 text-xs text-white focus:outline-none focus:border-violet-400"
              >
                {MOOD_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.emoji} {opt.label}
                  </option>
                ))}
              </select>

              {suggestedEnv?.environmentId &&
                suggestedEnv.environmentId !== activeEnv?.id && (
                  <div className="mt-3 p-2.5 rounded-xl bg-slate-950/80 border border-violet-400/30 text-[11px] text-slate-200 flex items-center justify-between gap-2">
                    <span className="truncate">
                      Try <strong>{suggestedEnv.environmentName || suggestedEnv.environmentId}</strong>?
                    </span>
                    <button
                      onClick={() => {
                        updatePreferences({ activeEnvironmentId: suggestedEnv.environmentId });
                        setSuggestedEnv(null);
                      }}
                      className="px-2 py-1 rounded-lg bg-violet-600 hover:bg-violet-500 text-white font-semibold shrink-0"
                    >
                      Apply
                    </button>
                  </div>
                )}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};

export default Dashboard;
