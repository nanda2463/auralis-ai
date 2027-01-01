import { useState, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useEnvironment } from '../context/EnvironmentContext';
import { ENVIRONMENTS, AMBIENT_CHANNELS } from '../environments/environmentRegistry';
import LivingEnvironmentCanvas from '../components/LivingEnvironmentCanvas';
import {
  Sparkles,
  Upload,
  Sliders,
  Volume2,
  BookmarkPlus,
  Trash2,
  RotateCcw,
  Wand2,
  Check,
  Layers,
  Image as ImageIcon,
} from 'lucide-react';

const ACCENT_PRESETS = ['#38bdf8', '#818cf8', '#a78bfa', '#34d399', '#fbbf24', '#f472b6'];
const MOOD_OPTIONS = ['stressed', 'tired', 'overwhelmed', 'happy', 'calm', 'motivated', 'focused'];

const EnvironmentStudio = () => {
  const {
    preferences,
    presets,
    updatePreferences,
    resetPreferences,
    uploadCustomBackground,
    savePreset,
    applyPreset,
    deletePreset,
    triggerSurpriseMe,
    requestAiRecommendation,
  } = useEnvironment();

  const fileRef = useRef(null);
  const [presetName, setPresetName] = useState('');
  const [uploading, setUploading] = useState(false);
  const [surprising, setSurprising] = useState(false);

  const [selectedMood, setSelectedMood] = useState('calm');
  const [moodNote, setMoodNote] = useState('');
  const [recommending, setRecommending] = useState(false);
  const [aiRecommendation, setAiRecommendation] = useState(null);
  const [toast, setToast] = useState(null);

  const notify = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  const handleSelectEnvironment = async (env) => {
    await updatePreferences({
      activeEnvironmentId: env.id,
      customBackgroundUrl: null,
      accentColor: env.defaultAccent,
    });
    notify(`Environment set to ${env.name}`);
  };

  const handleSurpriseMe = async () => {
    setSurprising(true);
    try {
      const s = await triggerSurpriseMe('studio');
      if (s) {
        await updatePreferences({
          activeEnvironmentId: s.environmentId,
          customBackgroundUrl: null,
          accentColor: s.accentColor,
          soundMix: s.soundMix,
          ambientAudioEnabled: true,
        });
        notify(`Surprise applied: ${ENVIRONMENTS.find((e) => e.id === s.environmentId)?.name || s.environmentId}`);
      }
    } finally {
      setSurprising(false);
    }
  };

  const handleRecommend = async () => {
    setRecommending(true);
    try {
      const rec = await requestAiRecommendation({
        selectedMood,
        journalText: moodNote,
        activityMode: 'study',
      });
      setAiRecommendation(rec);
    } finally {
      setRecommending(false);
    }
  };

  const handleUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      await uploadCustomBackground(file);
      notify('Custom background uploaded.');
    } catch (err) {
      notify(err.response?.data?.message || 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleSavePreset = async (e) => {
    e.preventDefault();
    if (!presetName.trim()) return;
    await savePreset(presetName.trim());
    setPresetName('');
    notify('Custom combination preset saved.');
  };

  const handleSoundLevel = (channelId, val) => {
    const nextMix = { ...(preferences.soundMix || {}), [channelId]: val };
    updatePreferences({
      soundMix: nextMix,
      ambientAudioEnabled: Object.values(nextMix).some((v) => v > 0.02),
    });
  };

  const activeEnv = ENVIRONMENTS.find((e) => e.id === preferences.activeEnvironmentId) || ENVIRONMENTS[0];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-20 space-y-8">
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            className="fixed top-20 right-6 z-50 px-4 py-2.5 rounded-xl bg-slate-900/95 border border-sky-400/40 text-xs text-white shadow-2xl"
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Live Preview Observatory Stage */}
      <section className="scenic-dark-card relative rounded-3xl overflow-hidden border border-white/15 min-h-[260px] p-6 sm:p-8 flex flex-col justify-between shadow-2xl">
        <LivingEnvironmentCanvas className="absolute inset-0 z-0" />
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="text-[11px] font-mono uppercase tracking-widest text-sky-300">
              Living Environments • Personalization Studio
            </div>
            <h1 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight">
              {preferences.customBackgroundUrl ? 'Custom Uploaded Atmosphere' : activeEnv.name}
            </h1>
            <p className="text-xs sm:text-sm text-slate-200 max-w-xl">
              {preferences.customBackgroundUrl
                ? 'Using your uploaded background with custom lighting and ambient sound mix.'
                : activeEnv.tagline}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleSurpriseMe}
              disabled={surprising}
              className="btn-primary px-5 py-2.5 flex items-center space-x-2"
            >
              <Wand2 className="w-4 h-4" />
              <span>{surprising ? 'Curating...' : 'Surprise Me'}</span>
            </button>
            <button
              type="button"
              onClick={resetPreferences}
              className="btn-secondary px-4 py-2.5 flex items-center space-x-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Restore Defaults</span>
            </button>
          </div>
        </div>

        <div className="relative z-10 flex flex-wrap items-center gap-3 pt-6 text-[11px] font-mono text-slate-200">
          <span className="px-2.5 py-1 rounded-full bg-slate-950/70 border border-white/15">
            Mode: {preferences.isAnimated ? 'Animated' : 'Static'}
          </span>
          <span className="px-2.5 py-1 rounded-full bg-slate-950/70 border border-white/15">
            Brightness: {Math.round((preferences.brightness ?? 0.9) * 100)}%
          </span>
          <span className="px-2.5 py-1 rounded-full bg-slate-950/70 border border-white/15">
            Audio: {preferences.ambientAudioEnabled ? 'Mixed Ambient Active' : 'Muted'}
          </span>
        </div>
      </section>

      {/* Main Split: 12 Environment Gallery + Customization & Sound Mixer */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 8 Cols: Large Visual Environment Gallery */}
        <div className="lg:col-span-8 space-y-6">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-white">Environment Gallery (12 Atmospheres)</h2>
            <div className="flex items-center space-x-2">
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/avif"
                onChange={handleUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={uploading}
                className="btn-secondary flex items-center space-x-1.5"
              >
                <Upload className="w-3.5 h-3.5 text-sky-400" />
                <span>{uploading ? 'Uploading...' : 'Upload Custom Image'}</span>
              </button>
              {preferences.customBackgroundUrl && (
                <button
                  type="button"
                  onClick={() => updatePreferences({ customBackgroundUrl: null })}
                  className="btn-secondary text-rose-300"
                >
                  Clear Custom
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
            {ENVIRONMENTS.map((env) => {
              const isSelected = preferences.activeEnvironmentId === env.id && !preferences.customBackgroundUrl;
              return (
                <motion.button
                  key={env.id}
                  type="button"
                  whileHover={{ y: -3 }}
                  onClick={() => handleSelectEnvironment(env)}
                  className={`scenic-dark-card group relative rounded-2xl overflow-hidden text-left border transition-all cursor-pointer h-44 flex flex-col justify-end p-4 ${
                    isSelected
                      ? 'border-sky-400 ring-2 ring-sky-400/40 shadow-xl'
                      : 'border-white/10 hover:border-white/25'
                  }`}
                >
                  <LivingEnvironmentCanvas overrideEnv={env} className="absolute inset-0 z-0" />
                  <div className="relative z-10 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold text-white">{env.name}</span>
                      {isSelected && (
                        <span className="w-5 h-5 rounded-full bg-sky-400 text-slate-950 flex items-center justify-center">
                          <Check className="w-3 h-3" />
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-200 line-clamp-1">{env.bestFor}</p>
                  </div>
                </motion.button>
              );
            })}
          </div>

          {/* Context-Aware Per-Page Environments */}
          <div className="glass-panel p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center space-x-2">
                  <Layers className="w-4 h-4 text-indigo-400" />
                  <span>Context-Aware Module Environments</span>
                </h3>
                <p className="text-xs text-slate-400">
                  Optionally switch atmosphere automatically as you move between Dashboard, Study, Focus, Auralis Awareness, and Inner Space.
                </p>
              </div>
              <label className="flex items-center space-x-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(preferences.contextAwareEnabled)}
                  onChange={(e) => updatePreferences({ contextAwareEnabled: e.target.checked })}
                />
                <span className="text-slate-200 font-medium">Enable</span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {[
                { key: 'dashboard', label: 'Neural Home' },
                { key: 'study', label: 'Study Studio' },
                { key: 'focus', label: 'Focus Mode' },
                { key: 'vision', label: 'Auralis Awareness' },
                { key: 'journal', label: 'Inner Space' },
              ].map((ctx) => (
                <div key={ctx.key} className="p-3 rounded-xl bg-slate-950/60 border border-white/10 space-y-1.5">
                  <label className="text-[11px] font-semibold text-slate-300 block">{ctx.label}</label>
                  <select
                    value={preferences.contextEnvironments?.[ctx.key] || preferences.activeEnvironmentId}
                    onChange={(e) =>
                      updatePreferences({
                        contextEnvironments: {
                          ...(preferences.contextEnvironments || {}),
                          [ctx.key]: e.target.value,
                        },
                      })
                    }
                    className="w-full bg-slate-900 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-slate-100"
                  >
                    {ENVIRONMENTS.map((e) => (
                      <option key={e.id} value={e.id}>{e.name}</option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right 4 Cols: Lighting, Audio Mixer, Presets & Optional AI Recommendation */}
        <div className="lg:col-span-4 space-y-6">
          {/* Visual & Performance Controls */}
          <div className="glass-panel p-5 space-y-4">
            <h3 className="text-sm font-bold text-white flex items-center space-x-2">
              <Sliders className="w-4 h-4 text-sky-400" />
              <span>Atmosphere Controls</span>
            </h3>

            <div className="space-y-3 text-xs">
              <div>
                <div className="flex justify-between text-slate-300 mb-1">
                  <span>Brightness</span>
                  <span className="font-mono">{Math.round((preferences.brightness ?? 0.9) * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.4}
                  max={1.15}
                  step={0.05}
                  value={preferences.brightness ?? 0.9}
                  onChange={(e) => updatePreferences({ brightness: Number(e.target.value) })}
                  className="w-full"
                />
              </div>

              <div>
                <div className="flex justify-between text-slate-300 mb-1">
                  <span>Animation Intensity</span>
                  <span className="font-mono">{Math.round((preferences.animationIntensity ?? 0.75) * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={preferences.animationIntensity ?? 0.75}
                  onChange={(e) => updatePreferences({ animationIntensity: Number(e.target.value) })}
                  className="w-full"
                />
              </div>

              <div>
                <span className="text-slate-300 block mb-1.5">Accent Lighting</span>
                <div className="flex items-center gap-2">
                  {ACCENT_PRESETS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => updatePreferences({ accentColor: hex })}
                      className={`w-7 h-7 rounded-full border-2 cursor-pointer transition ${
                        preferences.accentColor === hex ? 'border-white scale-110' : 'border-transparent'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>

              <label className="flex items-center justify-between pt-1 cursor-pointer">
                <span className="text-slate-300">Animated Environment</span>
                <input
                  type="checkbox"
                  checked={Boolean(preferences.isAnimated)}
                  onChange={(e) => updatePreferences({ isAnimated: e.target.checked })}
                />
              </label>

              <label className="flex items-center justify-between cursor-pointer">
                <span className="text-slate-300">Weather & Particle Layer</span>
                <input
                  type="checkbox"
                  checked={Boolean(preferences.particlesEnabled)}
                  onChange={(e) => updatePreferences({ particlesEnabled: e.target.checked })}
                />
              </label>
            </div>
          </div>

          {/* Multi-Sound Ambient Audio Mixer */}
          <div className="glass-panel p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white flex items-center space-x-2">
                <Volume2 className="w-4 h-4 text-emerald-400" />
                <span>Ambient Sound Mixer</span>
              </h3>
              <button
                type="button"
                onClick={() => updatePreferences({ ambientAudioEnabled: !preferences.ambientAudioEnabled })}
                className="text-[11px] font-mono text-sky-300 hover:text-white cursor-pointer"
              >
                {preferences.ambientAudioEnabled ? 'Mute All' : 'Enable Audio'}
              </button>
            </div>

            <div className="space-y-2.5 text-xs">
              {AMBIENT_CHANNELS.map((ch) => {
                const lvl = preferences.soundMix?.[ch.id] || 0;
                return (
                  <div key={ch.id} className="space-y-1">
                    <div className="flex justify-between text-slate-300">
                      <span>{ch.label}</span>
                      <span className="font-mono text-[11px]">{Math.round(lvl * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={lvl}
                      onChange={(e) => handleSoundLevel(ch.id, Number(e.target.value))}
                      className="w-full"
                    />
                  </div>
                );
              })}
            </div>
          </div>

          {/* Optional AI Environment Recommendation (User-Selected Mood Only) */}
          <div className="glass-panel p-5 space-y-3 border-indigo-500/25">
            <h3 className="text-sm font-bold text-white flex items-center space-x-2">
              <Sparkles className="w-4 h-4 text-indigo-400" />
              <span>AI Atmosphere Advisor</span>
            </h3>
            <p className="text-[11px] text-slate-400">
              Select how you feel right now (never uses camera or mic) to receive an optional suggestion.
            </p>

            <select
              value={selectedMood}
              onChange={(e) => setSelectedMood(e.target.value)}
              className="input-field text-xs py-2 capitalize"
            >
              {MOOD_OPTIONS.map((m) => (
                <option key={m} value={m} className="capitalize">{m}</option>
              ))}
            </select>

            <input
              type="text"
              value={moodNote}
              onChange={(e) => setMoodNote(e.target.value)}
              placeholder="Optional note (e.g. preparing for finals)..."
              className="input-field text-xs py-2"
            />

            <button
              type="button"
              onClick={handleRecommend}
              disabled={recommending}
              className="btn-secondary w-full"
            >
              {recommending ? 'Thinking...' : 'Suggest Atmosphere'}
            </button>

            {aiRecommendation && (
              <div className="p-3 rounded-xl bg-indigo-950/40 border border-indigo-400/30 space-y-2 text-xs">
                <div className="font-bold text-white">
                  Suggested: {ENVIRONMENTS.find((e) => e.id === aiRecommendation.environmentId)?.name}
                </div>
                <p className="text-slate-300 text-[11px] leading-relaxed">{aiRecommendation.reason}</p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      updatePreferences({
                        activeEnvironmentId: aiRecommendation.environmentId,
                        customBackgroundUrl: null,
                        accentColor: aiRecommendation.accentColor,
                        soundMix: aiRecommendation.soundMix,
                      });
                      notify('Applied AI recommendation.');
                    }}
                    className="btn-primary py-1.5 px-3 flex-1"
                  >
                    Apply
                  </button>
                  <button
                    type="button"
                    onClick={() => setAiRecommendation(null)}
                    className="btn-secondary py-1.5 px-3"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Custom Presets (e.g. Mountain Sunset + Rain + Purple) */}
          <div className="glass-panel p-5 space-y-3">
            <h3 className="text-sm font-bold text-white flex items-center space-x-2">
              <BookmarkPlus className="w-4 h-4 text-amber-400" />
              <span>Saved Combinations</span>
            </h3>

            <form onSubmit={handleSavePreset} className="flex gap-2">
              <input
                type="text"
                value={presetName}
                onChange={(e) => setPresetName(e.target.value)}
                placeholder="e.g. Mountain + Rain + Purple"
                className="input-field text-xs py-2 flex-1"
              />
              <button type="submit" className="btn-primary py-2 px-3">Save</button>
            </form>

            {presets.length === 0 ? (
              <p className="text-[11px] text-slate-500">No saved combinations yet.</p>
            ) : (
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {presets.map((p) => (
                  <div key={p.id} className="flex items-center justify-between p-2 rounded-lg bg-slate-950/60 border border-white/10 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        applyPreset(p);
                        notify(`Loaded preset "${p.name}"`);
                      }}
                      className="text-left text-slate-200 hover:text-sky-300 font-medium truncate flex-1 cursor-pointer"
                    >
                      <ImageIcon className="w-3 h-3 inline mr-1.5 text-sky-400" />
                      {p.name}
                    </button>
                    <button
                      type="button"
                      onClick={() => deletePreset(p.id)}
                      className="p-1 text-slate-500 hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default EnvironmentStudio;
