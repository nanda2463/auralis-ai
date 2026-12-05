import { useState, useEffect } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useInsideShell } from './NeuralShell';
import { motion, AnimatePresence } from 'framer-motion';
import axios from 'axios';
import {
  LayoutDashboard,
  HeartPulse,
  BookOpen,
  Headphones,
  MessageSquare,
  BarChart3,
  Award,
  BookText,
  LogOut,
  Menu,
  X,
  Cpu,
  Moon,
  Sun,
  ChevronDown,
  Command,
  Calendar,
  Sliders,
  Settings,
  Search,
} from 'lucide-react';

const ALL_ROUTES = [
  { path: '/dashboard', label: 'Dashboard', group: 'Workspace', icon: LayoutDashboard },
  { path: '/chat', label: 'AI Assistant', group: 'Workspace', icon: MessageSquare },
  { path: '/study', label: 'Study Materials & AI', group: 'Workspace', icon: BookOpen },
  { path: '/planner', label: 'Study Planner', group: 'Workspace', icon: Calendar },
  { path: '/focus', label: 'Focus Mode', group: 'Productivity', icon: Headphones },
  { path: '/mood', label: 'Facial Analysis & Wellness', group: 'Wellness', icon: HeartPulse },
  { path: '/mood-analytics', label: 'Wellness Insights', group: 'Wellness', icon: BarChart3 },
  { path: '/journal', label: 'Journal', group: 'Wellness', icon: BookText },
  { path: '/sleep', label: 'Sleep Therapy', group: 'Wellness', icon: Moon },
  { path: '/analytics', label: 'Analytics', group: 'Insights', icon: BarChart3 },
  { path: '/achievements', label: 'Achievements', group: 'Insights', icon: Award },
  { path: '/ai-models', label: 'AI Model Manager', group: 'System', icon: Sliders },
  { path: '/profile', label: 'Settings', group: 'System', icon: Settings },
];

const Navbar = () => {
  const insideShell = useInsideShell();
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();

  const [menuOpen, setMenuOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState('');
  const [llmInfo, setLlmInfo] = useState({ connected: false, model: 'nemotron-mini:4b' });

  useEffect(() => {
    if (insideShell) return;
    axios
      .get('/api/ai/status')
      .then((res) => {
        if (res.data?.success && res.data?.data) {
          const { localLlm } = res.data.data;
          setLlmInfo({
            connected: localLlm?.available || false,
            model: localLlm?.activeModel || 'nemotron-mini:4b',
          });
        }
      })
      .catch(() => {});
  }, []);

  // Global Cmd+K / Ctrl+K Command Palette Shortcut
  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setCmdOpen(false);
        setMoreOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const primaryLinks = [
    { path: '/dashboard', label: 'Overview', icon: LayoutDashboard },
    { path: '/chat', label: 'Assistant', icon: MessageSquare },
    { path: '/study', label: 'Study', icon: BookOpen },
    { path: '/focus', label: 'Focus', icon: Headphones },
    { path: '/mood', label: 'Vision & Wellness', icon: HeartPulse },
    { path: '/ai-models', label: 'Models', icon: Sliders },
  ];

  const secondaryLinks = ALL_ROUTES.filter(
    (r) => !primaryLinks.some((p) => p.path === r.path)
  );

  const filteredCmds = ALL_ROUTES.filter((r) =>
    r.label.toLowerCase().includes(cmdQuery.toLowerCase()) ||
    r.group.toLowerCase().includes(cmdQuery.toLowerCase())
  );

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  if (insideShell) {
    return null;
  }

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-cyan-500/15 bg-[#040714]/80 backdrop-blur-2xl shadow-lg shadow-black/30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          {/* Brand */}
          <Link to="/dashboard" className="flex items-center space-x-3 shrink-0 group">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-cyan-400 via-blue-500 to-violet-600 p-[1.5px] shadow-lg shadow-cyan-500/20">
              <div className="w-full h-full rounded-[10px] bg-[#040714] flex items-center justify-center">
                <div className="w-3 h-3 rounded-sm bg-gradient-to-tr from-cyan-400 to-fuchsia-400 group-hover:rotate-45 transition-transform duration-300" />
              </div>
            </div>
            <div className="flex flex-col">
              <span className="text-base font-extrabold tracking-tight bg-gradient-to-r from-white via-cyan-100 to-violet-200 bg-clip-text text-transparent">
                Auralis AI
              </span>
              <span className="text-[9px] font-mono uppercase tracking-widest text-cyan-400/80 -mt-0.5 hidden sm:block">
                Neural Workspace
              </span>
            </div>
          </Link>

          {/* Center Precision Navigation */}
          <nav className="hidden lg:flex items-center space-x-1">
            {primaryLinks.map((link) => {
              const Icon = link.icon;
              const isActive = location.pathname === link.path;
              return (
                <Link
                  key={link.path}
                  to={link.path}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors flex items-center space-x-1.5 ${
                    isActive
                      ? 'bg-white/[0.08] text-white border border-white/[0.08]'
                      : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04]'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-violet-400' : 'text-zinc-500'}`} />
                  <span>{link.label}</span>
                </Link>
              );
            })}

            <div className="relative">
              <button
                type="button"
                onClick={() => setMoreOpen((v) => !v)}
                className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04] transition flex items-center space-x-1 cursor-pointer"
              >
                <span>Workspace</span>
                <ChevronDown className={`w-3 h-3 transition-transform ${moreOpen ? 'rotate-180' : ''}`} />
              </button>

              <AnimatePresence>
                {moreOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 6 }}
                    transition={{ duration: 0.12 }}
                    className="absolute left-0 mt-2 w-52 bg-zinc-900 border border-white/10 rounded-xl shadow-2xl py-1.5 z-50"
                  >
                    {secondaryLinks.map((item) => {
                      const Icon = item.icon;
                      return (
                        <Link
                          key={item.path}
                          to={item.path}
                          onClick={() => setMoreOpen(false)}
                          className="flex items-center justify-between px-3.5 py-2 text-xs text-zinc-300 hover:text-white hover:bg-white/[0.05] transition"
                        >
                          <span className="flex items-center space-x-2.5">
                            <Icon className="w-3.5 h-3.5 text-zinc-400" />
                            <span>{item.label}</span>
                          </span>
                          <span className="text-[10px] text-zinc-500">{item.group}</span>
                        </Link>
                      );
                    })}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </nav>

          {/* Right Command Controls */}
          <div className="flex items-center space-x-2">
            {/* Command Palette Trigger */}
            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              className="hidden md:flex items-center space-x-2 px-2.5 py-1.5 rounded-lg bg-zinc-900 border border-white/[0.08] hover:border-white/20 text-xs text-zinc-400 hover:text-zinc-200 transition cursor-pointer"
            >
              <Search className="w-3.5 h-3.5" />
              <span>Command</span>
              <kbd className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-zinc-950 border border-white/10 text-zinc-400">
                Ctrl K
              </kbd>
            </button>

            {/* Active AI Engine Status */}
            <Link
              to="/ai-models"
              className="hidden sm:flex items-center space-x-1.5 px-2.5 py-1.5 rounded-lg bg-zinc-900 border border-white/[0.08] hover:border-white/20 text-[11px] font-mono text-zinc-300 transition"
              title="AI Model Manager"
            >
              <span className={`w-1.5 h-1.5 rounded-full ${llmInfo.connected ? 'bg-emerald-400' : 'bg-amber-400'}`} />
              <span className="max-w-[110px] truncate">{llmInfo.model}</span>
            </Link>

            {/* Theme Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              title={theme === 'dark' ? 'Light theme' : 'Dark theme'}
              className="p-1.5 rounded-lg bg-zinc-900 border border-white/[0.08] hover:border-white/20 text-zinc-400 hover:text-white transition cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>

            {/* User & Settings */}
            {user ? (
              <div className="flex items-center space-x-1.5">
                <Link
                  to="/profile"
                  className="flex items-center space-x-2 px-2.5 py-1 rounded-lg bg-zinc-900 border border-white/[0.08] hover:border-white/20 transition"
                  title="Settings & Profile"
                >
                  <div className="w-5 h-5 rounded-md bg-violet-600/30 border border-violet-500/40 flex items-center justify-center text-[10px] font-bold text-violet-200">
                    {user.name?.charAt(0)?.toUpperCase() || 'U'}
                  </div>
                  <span className="text-xs font-medium text-zinc-200 hidden xl:inline max-w-[90px] truncate">
                    {user.name}
                  </span>
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  title="Sign out"
                  className="p-1.5 rounded-lg bg-zinc-900 border border-white/[0.08] hover:border-rose-500/40 text-zinc-400 hover:text-rose-400 transition cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <Link to="/login" className="btn-primary">
                Sign In
              </Link>
            )}

            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              className="lg:hidden p-1.5 rounded-lg bg-zinc-900 border border-white/10 text-zinc-300"
            >
              {menuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        <AnimatePresence>
          {menuOpen && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="lg:hidden border-t border-white/[0.08] bg-zinc-950 px-4 py-3 space-y-1"
            >
              {ALL_ROUTES.map((link) => {
                const Icon = link.icon;
                const isActive = location.pathname === link.path;
                return (
                  <Link
                    key={link.path}
                    to={link.path}
                    onClick={() => setMenuOpen(false)}
                    className={`flex items-center space-x-2.5 px-3 py-2 rounded-lg text-xs font-medium ${
                      isActive ? 'bg-violet-600/20 text-white' : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    <Icon className="w-4 h-4 text-violet-400" />
                    <span>{link.label}</span>
                  </Link>
                );
              })}
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      {/* Raycast-style Command Palette (Ctrl+K / Cmd+K) */}
      <AnimatePresence>
        {cmdOpen && (
          <div
            className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-start justify-center pt-24 px-4"
            onClick={() => setCmdOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.97, y: -8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: -8 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg bg-zinc-900 border border-white/15 rounded-xl shadow-2xl overflow-hidden"
            >
              <div className="flex items-center px-4 py-3 border-b border-white/[0.08] space-x-3">
                <Command className="w-4 h-4 text-zinc-400" />
                <input
                  autoFocus
                  type="text"
                  value={cmdQuery}
                  onChange={(e) => setCmdQuery(e.target.value)}
                  placeholder="Jump to workspace, tool, or settings..."
                  className="w-full bg-transparent text-sm text-white placeholder-zinc-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setCmdOpen(false)}
                  className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-400"
                >
                  ESC
                </button>
              </div>
              <div className="max-h-72 overflow-y-auto p-2 space-y-0.5">
                {filteredCmds.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.path}
                      type="button"
                      onClick={() => {
                        navigate(item.path);
                        setCmdOpen(false);
                        setCmdQuery('');
                      }}
                      className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs text-zinc-200 hover:bg-violet-600/20 hover:text-white transition cursor-pointer"
                    >
                      <span className="flex items-center space-x-2.5">
                        <Icon className="w-4 h-4 text-violet-400" />
                        <span className="font-medium">{item.label}</span>
                      </span>
                      <span className="text-[10px] text-zinc-500">{item.group}</span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => {
                    toggleTheme();
                    setCmdOpen(false);
                  }}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs text-zinc-300 hover:bg-white/[0.06] transition cursor-pointer"
                >
                  <span className="flex items-center space-x-2.5">
                    {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-violet-400" />}
                    <span className="font-medium">Toggle {theme === 'dark' ? 'Light' : 'Dark'} Theme</span>
                  </span>
                  <span className="text-[10px] text-zinc-500">Appearance</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
};

export default Navbar;
