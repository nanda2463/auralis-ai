import * as Dialog from '@radix-ui/react-dialog';
import Companion from './Companion';
import { createContext, useContext, useState, useEffect } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useNeural } from '../context/NeuralContext';
import AuralisLogo from './AuralisLogo';
import AuralisIntelligenceSetup from './AuralisIntelligenceSetup';
import {
  Home, PanelLeft,
  MessageSquare,
  BookOpen,
  Clock,
  ScanFace,
  Heart,
  Sparkles,
  Settings2,
  BarChart3,
  FolderKanban,
  Settings,
  Search,
  Mountain,
  Sun,
  Moon,
  LogOut,
  Menu,
  X,
  ChevronDown,
} from 'lucide-react';

export const ShellContext = createContext(false);
export const useInsideShell = () => useContext(ShellContext);

const NAV_ITEMS = [
  { path: '/dashboard', label: 'Home', icon: Home },
  { path: '/chat', label: 'AI Assistant', icon: MessageSquare },
  { path: '/study', label: 'Study Studio', icon: BookOpen },
  { path: '/focus', label: 'Focus Environment', icon: Clock },
  { path: '/mood', label: 'Vision Lab', icon: ScanFace },
  { path: '/journal', label: 'Inner Space', icon: Heart },
  { path: '/environments', label: 'Environments', icon: Sparkles },
  { path: '/ai-models', label: 'AI Models', icon: Settings2 },
  { path: '/analytics', label: 'Analytics', icon: BarChart3 },
  { path: '/planner', label: 'Workspace', icon: FolderKanban },
];

const CORE_STATE_BADGE = {
  idle: { dot: 'bg-emerald-400', text: 'Ready' },
  processing: { dot: 'bg-cyan-400 animate-ping', text: 'Processing' },
  active_study: { dot: 'bg-indigo-400 animate-pulse', text: 'Studying' },
  ai_response: { dot: 'bg-emerald-400', text: 'Synthesized' },
  focus_session: { dot: 'bg-emerald-400 animate-pulse', text: 'Focus Flow' },
  error: { dot: 'bg-rose-500', text: 'Error' },
};

const NeuralShell = ({ children }) => {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const {
    coreState,
    activeModel,
    aiConnected,
    readiness,
    setupOpen,
    setSetupOpen,
    refreshAiStatus,
    switchAiMode,
  } = useNeural();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    if (!readiness) {
      refreshAiStatus();
    }
  }, [readiness, refreshAiStatus]);

  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState('');
  const [compact, setCompact] = useState(() => {
    try { return sessionStorage.getItem('auralis:compact') === '1'; } catch { return false; }
  });
  useEffect(() => {
    try { sessionStorage.setItem('auralis:compact', compact ? '1' : '0'); } catch { /* Optional preference. */ }
  }, [compact]);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((v) => !v);
      } else if (e.key === 'Escape') {
        setCmdOpen(false);
        setMobileOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  const badge = CORE_STATE_BADGE[coreState] || CORE_STATE_BADGE.idle;
  const allCommands = [
    ...NAV_ITEMS,
    { path: '/profile', label: 'Settings & Profile', icon: Settings },
  ];
  const filteredCmds = allCommands.filter((item) =>
    item.label.toLowerCase().includes(cmdQuery.toLowerCase())
  );

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  const SidebarContent = () => (
    <div className="flex flex-col h-full">
      {/* Brand Header */}
      <Link
        to="/dashboard"
        aria-label="Auralis home" className="rail-brand flex items-center px-4 py-5 border-b border-white/[0.08]"
      >
        <AuralisLogo className="w-9 h-9 transition-transform hover:scale-105" />
        <div className="text-base font-bold tracking-tight text-white">Auralis AI</div>
      </Link>

      {/* Main Nav Links */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = location.pathname === item.path;
          return (
            <Link
              key={item.path}
              to={item.path} title={item.label} aria-label={item.label} aria-current={active ? "page" : undefined}
              className={`group relative flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-[13px] font-medium transition-all duration-200 ${
                active
                  ? 'auralis-nav-active text-white bg-gradient-to-r from-violet-600/35 via-indigo-500/20 to-transparent border border-violet-400/40 shadow-[0_0_20px_rgba(139,92,246,0.22)]'
                  : 'text-slate-300/80 hover:text-white hover:bg-white/[0.06] border border-transparent'
              }`}
            >
              {active && (
                <span className="auralis-nav-indicator absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-gradient-to-b from-cyan-400 to-violet-400" />
              )}
              <Icon
                className={`w-4 h-4 shrink-0 transition-colors ${
                  active ? 'text-violet-300' : 'text-slate-400 group-hover:text-slate-200'
                }`}
              />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
      </nav>

      {/* Bottom Settings & Sign Out */}
      <div className="p-3 border-t border-white/[0.08] space-y-1">
        <Link
          to="/profile" title="Settings" aria-label="Settings"
          className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-[13px] font-medium transition-all ${
            location.pathname === '/profile'
              ? 'text-white bg-violet-600/30 border border-violet-400/40'
              : 'text-slate-300/80 hover:text-white hover:bg-white/[0.06]'
          }`}
        >
          <Settings className="w-4 h-4 text-slate-400" />
          <span>Settings</span>
        </Link>
        <button
          onClick={handleLogout} title="Sign out" aria-label="Sign out"
          className="w-full flex items-center gap-3 px-3.5 py-2 rounded-xl text-[13px] font-medium text-slate-400 hover:text-rose-300 hover:bg-rose-500/10 transition-all"
        >
          <LogOut className="w-4 h-4" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <ShellContext.Provider value={true}>
      <div className="workspace-shell min-h-screen flex relative" data-compact={compact}>
        {/* Desktop Fixed Translucent Left Sidebar */}
        <aside className="auralis-sidebar desktop-rail hidden lg:flex lg:flex-col lg:w-56 xl:w-60 fixed inset-y-0 left-0 z-40 bg-slate-950/65 backdrop-blur-2xl border-r border-white/[0.10] shadow-[8px_0_32px_rgba(2,6,23,0.45)]">
          <SidebarContent />
        </aside>

        {/* Mobile Slide-Over Sidebar */}
        <AnimatePresence>
          {mobileOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 lg:hidden flex"
            >
              <div
                className="fixed inset-0 bg-slate-950/75 backdrop-blur-sm"
                onClick={() => setMobileOpen(false)}
              />
              <motion.aside
                initial={{ x: -260 }}
                animate={{ x: 0 }}
                exit={{ x: -260 }}
                transition={{ type: 'spring', damping: 28, stiffness: 300 }}
                className="auralis-sidebar relative w-64 max-w-[80vw] h-full bg-slate-950/95 backdrop-blur-2xl border-r border-white/10 z-10"
              >
                <button
                  onClick={() => setMobileOpen(false)}
                  className="absolute top-4 right-3 p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
                  aria-label="Close navigation"
                >
                  <X className="w-4 h-4" />
                </button>
                <SidebarContent />
              </motion.aside>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Main Workspace Column */}
        <div className="workspace-body flex-1 flex flex-col min-w-0 lg:pl-56 xl:pl-60">
          {/* Top Command & Telemetry Header */}
          <header className="auralis-topbar sticky top-0 z-30 h-16 px-4 sm:px-6 flex items-center justify-between gap-3 bg-[color:var(--ui-chrome)] backdrop-blur-md border-b border-[color:var(--ui-border)]">
            <div className="flex min-w-0 items-center gap-2 flex-1 max-w-xl">
              <button className="rail-toggle" onClick={() => setCompact(v => !v)}
                title={compact ? 'Expand sidebar' : 'Collapse sidebar'}
                aria-label={compact ? 'Expand sidebar' : 'Collapse sidebar'} aria-expanded={!compact}>
                <PanelLeft size={18} />
              </button>
              <button
                onClick={() => setMobileOpen(true)}
                className="lg:hidden p-2 rounded-xl bg-white/[0.06] border border-white/10 text-slate-200 hover:bg-white/10"
                aria-label="Open navigation"
              >
                <Menu className="w-4 h-4" />
              </button>

              <button
                onClick={() => setCmdOpen(true)}
                aria-label="Search workspace"
                className="min-w-0 flex-1 max-w-md flex items-center gap-2.5 px-3.5 py-2 rounded-full bg-slate-900/60 hover:bg-slate-900/80 border border-white/[0.12] text-xs text-slate-300 transition-all shadow-inner"
              >
                <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span className="truncate text-slate-400">
                  Search or use <span className="text-slate-200 font-medium">Ctrl + K</span>
                </span>
              </button>
            </div>

            <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
              {location.pathname !== '/dashboard' && <Companion />}
              {/* Active AI Model Pill */}
              <Link
                to="/ai-models"
                className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-900/70 hover:bg-slate-800/80 border border-white/[0.12] text-xs text-slate-200 transition-colors"
                title={`Core status: ${badge.text}`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    aiConnected ? badge.dot : 'bg-amber-400'
                  }`}
                />
                <span className="max-w-[150px] truncate font-medium">
                  {activeModel || 'AI Control'}
                </span>
                <ChevronDown className="w-3 h-3 text-slate-400" />
              </Link>

              {/* Environment Studio Quick Button */}
              <Link
                to="/environments"
                className="p-2 rounded-full bg-slate-900/60 hover:bg-slate-800/80 border border-white/[0.10] text-slate-300 hover:text-white transition-colors"
                title="Living Environments"
              >
                <Mountain className="w-4 h-4" />
              </Link>

              {/* Theme Toggle */}
              <button
                onClick={toggleTheme}
                className="p-2 rounded-full bg-slate-900/60 hover:bg-slate-800/80 border border-white/[0.10] text-slate-300 hover:text-white transition-colors"
                title="Toggle Dark / Light Theme"
              >
                {theme === 'dark' ? (
                  <Sun className="w-4 h-4 text-amber-300" />
                ) : (
                  <Moon className="w-4 h-4 text-indigo-300" />
                )}
              </button>

              {/* User Avatar */}
              <Link
                to="/profile"
                className="w-8 h-8 rounded-full bg-gradient-to-tr from-violet-500 to-cyan-400 p-[1.5px] shadow-md hover:scale-105 transition-transform"
                title={user?.name || 'Profile'}
              >
                <div className="w-full h-full rounded-full bg-slate-950 flex items-center justify-center text-xs font-bold text-white">
                  {(user?.name || 'A').charAt(0).toUpperCase()}
                </div>
              </Link>
            </div>
          </header>

          {/* Main Page Content */}
          <main className="flex-1 w-full">{children}</main>
        </div>

        {/* Auralis Intelligence Setup Onboarding Modal */}
        <AuralisIntelligenceSetup
          open={setupOpen}
          readiness={readiness}
          onStartUsing={async () => {
            await switchAiMode({ onboardingCompleted: true });
            setSetupOpen(false);
          }}
          onEnableLocalAi={async () => {
            await switchAiMode({ onboardingCompleted: true });
            setSetupOpen(false);
            navigate('/ai-models');
          }}
          onClose={() => setSetupOpen(false)}
        />

        {/* Ctrl+K Command Palette */}
        <Dialog.Root open={cmdOpen} onOpenChange={setCmdOpen}>
          <Dialog.Portal>
            <Dialog.Overlay className="search-shade" />
            <Dialog.Content className="auralis-dialog workspace-search" aria-describedby={undefined}>
              <Dialog.Title className="sr-only">Search Auralis</Dialog.Title>
                <div className="flex items-center px-4 py-3 border-b border-white/10">
                  <Search className="w-4 h-4 text-slate-400 mr-3" />
                  <input
                    type="text"
                    value={cmdQuery}
                    onChange={(e) => setCmdQuery(e.target.value)}
                    placeholder="Find a tool or page…"
                    aria-label="Search workspace modules"
                    className="w-full bg-transparent text-sm text-white placeholder-slate-400 focus:outline-none"
                  />
                  <button
                    onClick={() => setCmdOpen(false)}
                    aria-label="Close workspace search"
                    className="text-[10px] px-2 py-0.5 rounded bg-white/10 text-slate-300"
                  >
                    ESC
                  </button>
                </div>
                <div className="max-h-80 overflow-y-auto p-2 space-y-1">
                  {filteredCmds.map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.path}
                        onClick={() => {
                          navigate(item.path);
                          setCmdOpen(false);
                          setCmdQuery('');
                        }}
                        className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-left text-sm text-slate-200 hover:bg-violet-500/20 hover:text-white transition-colors"
                      >
                        <span className="flex items-center gap-3">
                          <Icon className="w-4 h-4 text-violet-300" />
                          <span>{item.label}</span>
                        </span>
                        <span className="text-[11px] text-slate-500">{item.path}</span>
                      </button>
                    );
                  })}
                  {filteredCmds.length === 0 && (
                    <div className="py-6 text-center text-xs text-slate-400">
                      No matching module
                    </div>
                  )}
                </div>
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>

      </div>
    </ShellContext.Provider>
  );
};

export default NeuralShell;
