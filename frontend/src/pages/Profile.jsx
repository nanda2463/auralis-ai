import { accountKey } from '../utils/accountStorage';
import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import Navbar from '../components/Navbar';
import { PageHeader, SurfaceCard } from '../components/ui/DesignSystem';
import axios from 'axios';
import {
  User,
  Sun,
  Moon,
  Cpu,
  Shield,
  Bell,
  Lock,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
} from 'lucide-react';

const TABS = [
  { id: 'profile', label: 'Profile', icon: User },
  { id: 'appearance', label: 'Appearance', icon: Sun },
  { id: 'ai', label: 'AI Providers & Models', icon: Cpu },
  { id: 'privacy', label: 'Privacy', icon: Shield },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'security', label: 'Security', icon: Lock },
];

const Profile = () => {
  const { user, updateUser } = useAuth();
  const { theme, setTheme } = useTheme();
  const [activeTab, setActiveTab] = useState('profile');
  const [name, setName] = useState(user?.name || '');
  const [email, setEmail] = useState(user?.email || '');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState(null);
  const [userStats, setUserStats] = useState(null);
  const [aiCount, setAiCount] = useState(0);

  const [prefs, setPrefs] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(accountKey(user, 'notifications')) || '{}');
    } catch {
      return { focusReminders: true, wellnessCheckins: true };
    }
  });

  useEffect(() => {
    axios
      .get('/api/user/profile')
      .then((res) => {
        const u = res.data?.data?.user;
        if (u) {
          setName(u.name);
          setEmail(u.email);
          setUserStats(u);
        }
      })
      .catch(() => {});

    axios
      .get('/api/ai-providers')
      .then((res) => setAiCount(res.data?.data?.providers?.length || 0))
      .catch(() => {});
  }, []);

  const handleUpdate = async (e) => {
    e.preventDefault();
    setLoading(true);
    setMessage(null);
    try {
      const response = await axios.put('/api/user/profile', { name });
      updateUser(response.data.data.user);
      setMessage({ type: 'success', text: 'Profile updated successfully.' });
      setTimeout(() => setMessage(null), 3000);
    } catch (error) {
      setMessage({ type: 'error', text: error.response?.data?.message || 'Failed to update profile.' });
    } finally {
      setLoading(false);
    }
  };

  const togglePref = (key) => {
    setPrefs((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      localStorage.setItem(accountKey(user, 'notifications'), JSON.stringify(next));
      return next;
    });
  };

  return (
    <div className="min-h-screen pb-20">
      <Navbar />

      <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 space-y-8">
        <PageHeader
          eyebrow="System Preferences"
          title="Settings"
          subtitle="Manage your profile, theme, AI provider routing, privacy guarantees, and account security."
        />

        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
          {/* Settings Navigation */}
          <aside className="md:col-span-3 space-y-1">
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`w-full flex items-center space-x-2.5 px-3 py-2 rounded-lg text-xs font-medium transition cursor-pointer ${
                    active
                      ? 'bg-white/[0.08] text-white border border-white/[0.08]'
                      : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.03]'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${active ? 'text-violet-400' : 'text-zinc-500'}`} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </aside>

          {/* Settings Content */}
          <section className="md:col-span-9">
            {activeTab === 'profile' && (
              <SurfaceCard className="p-6 space-y-6">
                <div>
                  <h2 className="text-base font-bold text-white">Profile Information</h2>
                  <p className="text-xs text-zinc-400">Your personal identity and study totals stored in MySQL.</p>
                </div>

                {message && (
                  <div
                    className={`p-3 rounded-lg text-xs border flex items-center space-x-2 ${
                      message.type === 'success'
                        ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-300'
                        : 'bg-rose-950/50 border-rose-500/40 text-rose-300'
                    }`}
                  >
                    {message.type === 'success' ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
                    <span>{message.text}</span>
                  </div>
                )}

                <form onSubmit={handleUpdate} className="space-y-4 max-w-md">
                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1.5">Display Name</label>
                    <input type="text" value={name} onChange={(e) => setName(e.target.value)} className="input-field" required />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1.5">Email Address</label>
                    <input type="email" value={email} disabled className="input-field opacity-60 cursor-not-allowed" />
                  </div>
                  <button type="submit" disabled={loading} className="btn-primary">
                    {loading ? 'Saving...' : 'Save Changes'}
                  </button>
                </form>

                {userStats && (
                  <div className="pt-4 border-t border-white/[0.08] grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div className="p-3 rounded-lg bg-zinc-950/60 border border-white/[0.06]">
                      <span className="text-zinc-500">Total XP</span>
                      <div className="text-lg font-bold font-mono text-white mt-0.5">{userStats.xp}</div>
                    </div>
                    <div className="p-3 rounded-lg bg-zinc-950/60 border border-white/[0.06]">
                      <span className="text-zinc-500">Streak</span>
                      <div className="text-lg font-bold font-mono text-white mt-0.5">{userStats.streak}d</div>
                    </div>
                    <div className="p-3 rounded-lg bg-zinc-950/60 border border-white/[0.06]">
                      <span className="text-zinc-500">Sessions</span>
                      <div className="text-lg font-bold font-mono text-white mt-0.5">{userStats.totalSessions}</div>
                    </div>
                    <div className="p-3 rounded-lg bg-zinc-950/60 border border-white/[0.06]">
                      <span className="text-zinc-500">Minutes</span>
                      <div className="text-lg font-bold font-mono text-white mt-0.5">{userStats.totalMinutes}</div>
                    </div>
                  </div>
                )}
              </SurfaceCard>
            )}

            {activeTab === 'appearance' && (
              <SurfaceCard className="p-6 space-y-5">
                <div>
                  <h2 className="text-base font-bold text-white">Appearance & Accessibility</h2>
                  <p className="text-xs text-zinc-400">Choose your preferred surface theme. Reduced-motion OS preferences are respected automatically.</p>
                </div>

                <div className="grid grid-cols-2 gap-4 max-w-md">
                  <button
                    type="button"
                    onClick={() => setTheme('dark')}
                    className={`p-4 rounded-xl border text-left space-y-2 cursor-pointer ${
                      theme === 'dark' ? 'border-violet-500 bg-violet-500/10' : 'border-white/10 bg-zinc-950/50'
                    }`}
                  >
                    <Moon className="w-4 h-4 text-violet-400" />
                    <div className="text-xs font-bold text-white">Obsidian Dark</div>
                    <div className="text-[11px] text-zinc-400">Deep charcoal command center</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTheme('light')}
                    className={`p-4 rounded-xl border text-left space-y-2 cursor-pointer ${
                      theme === 'light' ? 'border-violet-500 bg-violet-500/10' : 'border-white/10 bg-zinc-950/50'
                    }`}
                  >
                    <Sun className="w-4 h-4 text-amber-400" />
                    <div className="text-xs font-bold text-white">Studio Light</div>
                    <div className="text-[11px] text-zinc-400">High-contrast daylight surface</div>
                  </button>
                </div>
              </SurfaceCard>
            )}

            {activeTab === 'ai' && (
              <SurfaceCard className="p-6 space-y-4">
                <h2 className="text-base font-bold text-white">AI Providers & Model Routing</h2>
                <p className="text-xs text-zinc-400">
                  You currently have <span className="font-mono text-white">{aiCount}</span> registered AI provider(s). Configure NVIDIA Nemotron, Ollama, LM Studio, or OpenAI-compatible endpoints and task routing in the AI Model Manager.
                </p>
                <Link to="/ai-models" className="btn-primary inline-flex items-center space-x-2">
                  <span>Open AI Model Manager</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </SurfaceCard>
            )}

            {activeTab === 'privacy' && (
              <SurfaceCard className="p-6 space-y-3">
                <h2 className="text-base font-bold text-white">Privacy & Computer Vision Policy</h2>
                <ul className="space-y-2 text-xs text-zinc-300 leading-relaxed">
                  <li>• Webcam frames are processed 100% locally in browser memory via MediaPipe Face Landmarker.</li>
                  <li>• Raw video footage is never recorded, saved, or uploaded to any LLM.</li>
                  <li>• Only explicit numeric Action Unit summaries are analyzed when you trigger temporal analysis.</li>
                  <li>• SSRF protection blocks private metadata endpoints on provider registration.</li>
                </ul>
              </SurfaceCard>
            )}

            {activeTab === 'notifications' && (
              <SurfaceCard className="p-6 space-y-4">
                <h2 className="text-base font-bold text-white">Notifications</h2>
                <label className="flex items-center justify-between p-3 rounded-lg bg-zinc-950/60 border border-white/[0.06] text-xs cursor-pointer">
                  <span className="text-zinc-200">Focus session completion alerts</span>
                  <input type="checkbox" checked={Boolean(prefs.focusReminders ?? true)} onChange={() => togglePref('focusReminders')} />
                </label>
                <label className="flex items-center justify-between p-3 rounded-lg bg-zinc-950/60 border border-white/[0.06] text-xs cursor-pointer">
                  <span className="text-zinc-200">Wellness reflection reminders</span>
                  <input type="checkbox" checked={Boolean(prefs.wellnessCheckins ?? true)} onChange={() => togglePref('wellnessCheckins')} />
                </label>
              </SurfaceCard>
            )}

            {activeTab === 'security' && (
              <SurfaceCard className="p-6 space-y-3">
                <h2 className="text-base font-bold text-white">Account Security</h2>
                <div className="p-3 rounded-lg bg-zinc-950/60 border border-white/[0.06] text-xs space-y-1">
                  <div className="flex justify-between">
                    <span className="text-zinc-400">Authentication</span>
                    <span className="text-emerald-400 font-mono">JWT Bearer + bcrypt (12 rounds)</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-400">API Credential Vault</span>
                    <span className="text-emerald-400 font-mono">AES-256-GCM Encrypted</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-400">Email Verification</span>
                    <span className="text-zinc-200 font-mono">{user?.isVerified ? 'Verified' : 'Pending OTP'}</span>
                  </div>
                </div>
              </SurfaceCard>
            )}
          </section>
        </div>
      </main>
    </div>
  );
};

export default Profile;
