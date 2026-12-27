import { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Cloud,
  Cpu,
  Monitor,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  ShieldCheck,
  Download,
  X,
} from 'lucide-react';

const AuralisIntelligenceSetup = ({
  open,
  readiness,
  onStartUsing,
  onEnableLocalAi,
  onClose,
}) => {
  const [saving, setSaving] = useState(false);

  if (!open) return null;

  const cloudAvailable = Boolean(readiness?.cloud?.available);
  const localRunning = Boolean(readiness?.localRuntimes?.some((r) => r.available));
  const profile = readiness?.deviceProfile;
  const tierLabel =
    profile?.tier === 'high-end'
      ? 'High-End Workstation'
      : profile?.tier === 'mid-range'
      ? 'Mid-Range Device'
      : 'Lightweight / Cloud-First';

  const handlePrimary = async () => {
    setSaving(true);
    await onStartUsing?.();
    setSaving(false);
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xl">
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96 }}
          className="relative w-full max-w-2xl rounded-3xl border border-violet-400/25 bg-slate-950/90 p-6 sm:p-8 shadow-[0_24px_80px_rgba(79,70,229,0.35)] overflow-hidden"
        >
          {/* Ambient observatory glow */}
          <div className="absolute -top-24 left-1/2 -translate-x-1/2 w-96 h-48 rounded-full bg-violet-600/20 blur-3xl pointer-events-none" />

          <button
            type="button"
            onClick={onClose}
            className="absolute top-5 right-5 p-2 rounded-full bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white transition-colors"
            aria-label="Close setup"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="relative z-10">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-violet-500/15 border border-violet-400/30 text-[11px] font-mono uppercase tracking-wider text-violet-300 mb-3">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Auralis Intelligence Setup</span>
            </div>

            <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
              Your AI Workspace Observatory
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 mt-1.5">
              Connect your cloud provider in AI Model Manager or configure a local AI runtime.
            </p>

            {/* 3 Status Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-6">
              {/* AI SERVICE */}
              <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                    AI Service
                  </span>
                  <Cloud className={`w-4 h-4 ${cloudAvailable ? 'text-emerald-400' : 'text-amber-400'}`} />
                </div>
                <div className="text-sm font-bold text-white">
                  {cloudAvailable ? 'Cloud AI Connected' : readiness?.cloud?.configured ? 'Inference Unverified' : 'Cloud Key Needed'}
                </div>
                <p className="text-[11px] text-slate-400 mt-1 truncate">
                  {readiness?.cloud?.defaultModel || 'No cloud model selected'}
                </p>
              </div>

              {/* DEVICE */}
              <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                    Device
                  </span>
                  <Monitor className="w-4 h-4 text-cyan-300" />
                </div>
                <div className="text-sm font-bold text-white">
                  {profile ? 'Assessment Complete' : 'Checking...'}
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  {tierLabel}
                  {profile?.cpuCores ? ` • ${profile.cpuCores} threads` : ''}
                  {profile?.approxMemoryGb ? ` • ~${profile.approxMemoryGb}GB RAM` : ''}
                </p>
              </div>

              {/* LOCAL AI */}
              <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                    Local AI
                  </span>
                  <Cpu className={`w-4 h-4 ${localRunning ? 'text-emerald-400' : 'text-slate-400'}`} />
                </div>
                <div className="text-sm font-bold text-white">
                  {localRunning ? 'Available & Running' : 'Not Configured'}
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  {localRunning ? 'Ollama / LM Studio detected' : 'Ollama or LM Studio'}
                </p>
              </div>
            </div>

            {/* Recommendation Banner */}
            <div className="mt-5 rounded-2xl border border-cyan-400/25 bg-cyan-500/10 p-4 flex items-start gap-3">
              {cloudAvailable || localRunning ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
              )}
              <div className="text-xs text-slate-200 leading-relaxed">
                <div className="font-semibold text-white mb-0.5">Recommended Setup</div>
                {profile?.tier === 'high-end'
                  ? 'Your device supports GPU-accelerated local models for private notes and offline study.'
                  : 'A cloud provider lets you use AI without downloading a local model.'}
              </div>
            </div>

            {/* Privacy Assurance */}
            <div className="mt-4 flex items-center gap-2 text-[11px] text-slate-400">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>
                Private study documents &amp; journals are never silently sent to Cloud AI unless you permit it in AI Settings.
              </span>
            </div>

            {/* Actions */}
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={onEnableLocalAi}
                className="btn-secondary flex items-center gap-2 text-xs px-4 py-2.5"
              >
                <Download className="w-3.5 h-3.5 text-cyan-300" />
                <span>Enable Local AI (Optional)</span>
              </button>

              {!cloudAvailable && readiness?.activeSource !== 'local' ? (
                <Link to="/ai-models" onClick={handlePrimary} className="btn-primary text-xs px-6 py-2.5">
                  Open AI Model Manager
                </Link>
              ) : <button
                type="button"
                disabled={saving}
                onClick={handlePrimary}
                className="btn-primary text-xs px-6 py-2.5 flex items-center gap-2"
              >
                <span>{saving ? 'Initializing...' : 'Start Using Auralis'}</span>
              </button>}
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};

export default AuralisIntelligenceSetup;
