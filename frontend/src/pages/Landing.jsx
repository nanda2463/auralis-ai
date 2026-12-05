import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useAuth } from '../context/AuthContext';
import NeuralManifold3D from '../components/three/NeuralManifold3D';
import {
  Sparkles,
  ArrowRight,
  Cpu,
  BookOpen,
  Headphones,
  ScanFace,
  Feather,
  Sliders,
  ShieldCheck,
  Target,
  HeartPulse,
  Moon,
  BarChart3,
} from 'lucide-react';

const Landing = () => {
  const { user } = useAuth();

  return (
    <div className="min-h-screen bg-[#030712] text-slate-100 overflow-hidden relative">
      {/* Ambient Radial Mesh Gradients */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[1000px] h-[550px] bg-gradient-to-b from-purple-600/20 via-indigo-600/10 to-transparent blur-[120px] pointer-events-none -z-10" />
      <div className="absolute top-[40%] right-[-10%] w-[500px] h-[500px] bg-emerald-500/10 blur-[130px] pointer-events-none -z-10" />

      {/* Navigation Header */}
      <header className="border-b border-white/[0.08] backdrop-blur-xl sticky top-0 z-50 bg-slate-950/70">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-purple-600 via-indigo-600 to-emerald-400 p-[1.5px] shadow-lg shadow-purple-500/30 flex items-center justify-center">
              <div className="w-full h-full bg-slate-950 rounded-[10px] flex items-center justify-center">
                <Sparkles className="w-4 h-4 text-purple-400" />
              </div>
            </div>
            <span className="text-lg font-black tracking-tight bg-gradient-to-r from-purple-200 via-white to-indigo-200 bg-clip-text text-transparent">
              Auralis AI
            </span>
          </div>

          <div className="flex items-center space-x-3">
            {user ? (
              <Link to="/dashboard" className="btn-primary text-xs py-2 px-4 flex items-center space-x-1.5">
                <span>Enter Dashboard</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            ) : (
              <>
                <Link to="/login" className="btn-secondary text-xs py-2 px-4">
                  Sign In
                </Link>
                <Link to="/signup" className="btn-primary text-xs py-2 px-4 flex items-center space-x-1.5">
                  <span>Get Started Free</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <main>
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-16 pb-20 relative">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45 }}
            className="lg:col-span-7 space-y-6 text-center lg:text-left"
          >
            <div className="inline-flex items-center space-x-2 px-3.5 py-1.5 rounded-full bg-indigo-500/10 border border-indigo-400/25 text-indigo-300 text-xs font-medium backdrop-blur-md">
              <Cpu className="w-3.5 h-3.5 text-sky-400" />
              <span>The Neural Universe • Multi-Model AI + Local CV</span>
            </div>

            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-white leading-[1.08]">
              Your Intelligence.{' '}
              <span className="bg-gradient-to-r from-sky-300 via-indigo-300 to-violet-300 bg-clip-text text-transparent">
                Your Universe.
              </span>
            </h1>

            <p className="text-base sm:text-lg text-slate-300 max-w-2xl mx-auto lg:mx-0 leading-relaxed">
              An intelligent student companion uniting a Three-Panel Study Studio, multi-model AI routing (NVIDIA Nemotron, Ollama, LM Studio &amp; Cloud), temporal computer vision, and calm wellness reflection.
            </p>

            <div className="flex flex-wrap items-center justify-center lg:justify-start gap-3 pt-2">
              <Link to={user ? '/dashboard' : '/signup'} className="btn-primary px-6 py-3 text-sm flex items-center space-x-2">
                <span>{user ? 'Enter Neural Space' : 'Launch Your Workspace'}</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              {!user && (
                <Link to="/login" className="btn-secondary px-6 py-3 text-sm">
                  Sign In
                </Link>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-center lg:justify-start gap-5 pt-2 text-xs text-slate-400">
              <span className="flex items-center space-x-1.5"><ShieldCheck className="w-4 h-4 text-emerald-400" /><span>Local-first Camera Privacy</span></span>
              <span className="flex items-center space-x-1.5"><Sliders className="w-4 h-4 text-sky-400" /><span>Task-Based Model Routing</span></span>
            </div>
          </motion.div>

          {/* Interactive 3D Neural Core Showcase */}
          <div className="lg:col-span-5 h-72 sm:h-80 rounded-3xl glass-panel border border-indigo-400/20 flex flex-col items-center justify-center relative overflow-hidden">
            <NeuralManifold3D coreState="active_study" />
            <div className="absolute bottom-3 inset-x-4 flex items-center justify-between text-[11px] font-mono text-slate-400 pointer-events-none">
              <span>Auralis Neural Core</span>
              <span className="text-sky-300">Interactive 3D GLSL</span>
            </div>
          </div>
        </div>

        {/* Core Modules Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-16">
          {[
            { icon: BookOpen, title: 'Study Studio', desc: 'Upload PDFs, PPTX & DOCX for grounded Q&A, quizzes, and revision.', color: 'text-sky-400' },
            { icon: ScanFace, title: 'Vision Lab', desc: '478-landmark MediaPipe + OpenCV temporal Action Unit telemetry.', color: 'text-emerald-400' },
            { icon: Headphones, title: 'Focus Environment', desc: 'Pomodoro & Deep Work timers with synthesized ambient soundscapes.', color: 'text-indigo-400' },
            { icon: Feather, title: 'Inner Space', desc: 'Private reflective journaling with non-diagnostic AI emotional themes.', color: 'text-amber-400' },
          ].map((m) => {
            const Icon = m.icon;
            return (
              <div key={m.title} className="glass-panel p-5 text-left space-y-2">
                <Icon className={`w-5 h-5 ${m.color}`} />
                <h3 className="text-sm font-bold text-white">{m.title}</h3>
                <p className="text-xs text-slate-400 leading-relaxed">{m.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Feature Pillars Showcase (6 Core Capabilities) */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20 border-t border-white/[0.06]">
        <div className="text-center max-w-3xl mx-auto mb-16 space-y-3">
          <h2 className="text-xs font-bold uppercase tracking-widest text-purple-400">
            Engineered for Deep Work & Mental Resilience
          </h2>
          <p className="text-3xl sm:text-4xl font-black text-white">
            A Complete Cognitive Care Ecosystem
          </p>
          <p className="text-sm text-slate-400">
            Seamlessly bridging productivity, emotional tracking, and neurological sound therapy.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[
            {
              icon: Target,
              title: 'Adaptive Focus Tracking',
              desc: 'Passively monitors keystroke rhythm and interaction density to detect mental fatigue before burnout occurs.',
              badge: 'Real-time',
            },
            {
              icon: HeartPulse,
              title: '9-Vector Mood Analysis',
              desc: 'Structured mood check-in across 9 emotional states with deep root-cause extraction by NVIDIA Nemotron.',
              badge: 'Nemotron AI',
            },
            {
              icon: BookOpen,
              title: 'Study AI Tutor & Quiz',
              desc: 'Generate interactive flashcards, multi-tier quizzes, and adaptive learning paths directly in your browser.',
              badge: 'Cognitive',
            },
            {
              icon: Headphones,
              title: 'Binaural Audio Engine',
              desc: 'Custom-tuned frequencies: Alpha waves for relaxation, Beta waves for focus, and Delta waves for deep rest.',
              badge: 'Acoustics',
            },
            {
              icon: Moon,
              title: 'Delta Rest & Sleep Mode',
              desc: 'Nighttime restoration protocols with sleep hygiene timers, blue-light mitigation, and wind-down sounds.',
              badge: 'Circadian',
            },
            {
              icon: BarChart3,
              title: 'Longitudinal Analytics',
              desc: 'Track emotional trajectory, study endurance, and productivity streaks over 7-day and 30-day horizons.',
              badge: 'Insights',
            },
          ].map((item, index) => {
            const Icon = item.icon;
            return (
              <motion.div
                key={index}
                whileHover={{ y: -4 }}
                transition={{ duration: 0.2 }}
                className="card p-6 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <div className="w-12 h-12 rounded-xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-400">
                      <Icon className="w-6 h-6" />
                    </div>
                    <span className="text-[10px] font-mono px-2.5 py-0.5 rounded-full bg-slate-900 border border-white/10 text-slate-300">
                      {item.badge}
                    </span>
                  </div>
                  <h3 className="text-lg font-bold text-white mb-2">{item.title}</h3>
                  <p className="text-xs text-slate-400 leading-relaxed">{item.desc}</p>
                </div>
              </motion.div>
            );
          })}
        </div>
      </section>

      {/* Conversion Banner Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
        <div className="glass-panel p-8 sm:p-14 text-center border-purple-500/30 relative overflow-hidden">
          <div className="absolute inset-0 bg-gradient-to-r from-purple-900/20 via-transparent to-emerald-900/20 pointer-events-none" />

          <div className="max-w-2xl mx-auto space-y-5 relative z-10">
            <h2 className="text-3xl sm:text-4xl font-black text-white">
              Elevate your daily mental performance
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              Experience the power of local NVIDIA Nemotron intelligence without subscriptions or privacy compromises.
            </p>
            <div className="pt-2">
              <Link to="/signup" className="btn-primary text-sm px-8 py-4 inline-flex items-center space-x-2">
                <span>Create Your Free Account</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
        </div>
      </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-white/[0.08] py-8 text-center text-xs text-slate-500">
        <p>© 2026 Auralis AI • NVIDIA Nemotron Neural Cognitive System • Private & Open Source</p>
      </footer>
    </div>
  );
};

export default Landing;
