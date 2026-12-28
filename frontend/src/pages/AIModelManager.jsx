import { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import { motion, AnimatePresence } from 'framer-motion';
import Navbar from '../components/Navbar';
import { useNeural } from '../context/NeuralContext';
import {
  Cpu,
  Plus,
  Trash2,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  ShieldCheck,
  Server,
  KeyRound,
  Sliders,
  Sparkles,
  Globe,
  Laptop,
  Star,
  Zap,
  X,
  Cloud,
  Download,
  Pencil,
  Eye,
  EyeOff,
} from 'lucide-react';

const PROVIDER_PRESETS = {
  'nvidia-nemotron': {
    label: 'NVIDIA NIM (Cloud)',
    defaultUrl: 'https://integrate.api.nvidia.com/v1',
    defaultModel: 'nvidia/nemotron-3-ultra-550b-a55b',
    requiresApiKey: true,
    hint: 'NVIDIA NIM Cloud API (/v1/models & /v1/chat/completions). Enter your NVIDIA API key (encrypted at rest with AES-256-GCM).',
  },
  ollama: {
    label: 'Ollama (Local / Tunnel)',
    defaultUrl: 'http://127.0.0.1:11434',
    defaultModel: 'nemotron-mini:4b',
    requiresApiKey: false,
    hint: 'Local Ollama (or public HTTPS tunnel). Kept separate from NVIDIA Cloud; on Render, localhost requires Browser-Direct mode (OLLAMA_ORIGINS=*).',
  },
  lmstudio: {
    label: 'LM Studio (Local / Tunnel)',
    defaultUrl: 'http://127.0.0.1:1234',
    defaultModel: 'local-model',
    requiresApiKey: false,
    hint: 'Connect to the OpenAI-compatible server provided by LM Studio.',
  },
  'openai-compatible': {
    label: 'OpenAI-Compatible',
    defaultUrl: '',
    defaultModel: '',
    requiresApiKey: true,
    hint: 'Enter your provider’s API base URL, model ID, and API key.',
  },
  custom: {
    label: 'Custom Endpoint',
    defaultUrl: '',
    defaultModel: '',
    requiresApiKey: false,
    hint: 'Connect to a custom OpenAI-compatible endpoint.',
  },
};

const TASK_LABELS = [
  { key: 'generalAssistant', title: 'General Assistant', desc: 'Dashboard & AI Coach conversations' },
  { key: 'studyAssistant', title: 'Study Assistant', desc: 'Doubt solver, flashcards & quizzes' },
  { key: 'documentAnalysis', title: 'Document Analysis', desc: 'PDF / DOCX / PPT study resource Q&A' },
  { key: 'wellnessJournal', title: 'Wellness Journal Analysis', desc: 'Text-based mood & reflection insights' },
  { key: 'facialExplanations', title: 'Facial Analysis Explanations', desc: 'Interprets measured CV Action Units (text-only)' },
];

const AIModelManager = () => {
  const {
    readiness,
    setSetupOpen,
    switchAiMode,
    runDeviceAssessment,
    deleteDeviceProfile,
    initializeAiWorkspace,
  } = useNeural();

  const [providers, setProviders] = useState([]);
  const [models, setModels] = useState([]);
  const [routing, setRouting] = useState({});
  const [allowFallback, setAllowFallback] = useState(false);
  const [requestTimeoutMs, setRequestTimeoutMs] = useState(45000);
  const [isProdDeploy, setIsProdDeploy] = useState(false);
  const [localCatalog, setLocalCatalog] = useState([]);
  const [installations, setInstallations] = useState([]);
  const [localRuntimes, setLocalRuntimes] = useState([]);
  const [installingModel, setInstallingModel] = useState(null);

  const [loading, setLoading] = useState(true);
  const [testingId, setTestingId] = useState(null);
  const [savingRouting, setSavingRouting] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);
  const [toast, setToast] = useState(null);

  // Add Provider Form State
  const [formType, setFormType] = useState('nvidia-nemotron');
  const [formName, setFormName] = useState('NVIDIA NIM');
  const [formUrl, setFormUrl] = useState('https://integrate.api.nvidia.com/v1');
  const [formApiKey, setFormApiKey] = useState('');
  const [formModelId, setFormModelId] = useState('nvidia/nemotron-3-ultra-550b-a55b');
  const [formExecMode, setFormExecMode] = useState('backend');
  const [formDefault, setFormDefault] = useState(true);
  const [probing, setProbing] = useState(false);
  const [probeResult, setProbeResult] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [editingProviderId, setEditingProviderId] = useState(null);
  const [editingHasKey, setEditingHasKey] = useState(false);
  const [showApiKey, setShowApiKey] = useState(false);
  const addFormRef = useRef(null);

  const notify = (message, type = 'info') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4500);
  };

  const fetchLocalCatalog = async () => {
    try {
      const res = await axios.get('/api/ai/local/catalog');
      if (res.data?.success && res.data?.data) {
        setLocalCatalog(res.data.data.catalog || []);
        setInstallations(res.data.data.installations || []);
        setLocalRuntimes(res.data.data.runtimes || []);
      }
    } catch {
      // Non-blocking
    }
  };

  const fetchProviders = async () => {
    try {
      const [provRes] = await Promise.all([
        axios.get('/api/ai-providers'),
        fetchLocalCatalog(),
      ]);
      const res = provRes;
      if (res.data?.success && res.data?.data) {
        const d = res.data.data;
        setProviders(d.providers || []);
        setModels(d.models || []);
        setRouting(d.settings?.taskRouting || {});
        setAllowFallback(Boolean(d.settings?.allowFallback));
        setRequestTimeoutMs(d.settings?.requestTimeoutMs || 45000);
        setIsProdDeploy(Boolean(d.isProductionDeployment));
        if (d.isProductionDeployment && formType === 'ollama' && !showAddForm) {
          const nv = PROVIDER_PRESETS['nvidia-nemotron'];
          setFormType('nvidia-nemotron');
          setFormName(nv.label);
          setFormUrl(nv.defaultUrl);
          setFormModelId(nv.defaultModel);
        }
      }
    } catch (err) {
      notify(err.response?.data?.message || 'Failed to load AI providers.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProviders();
  }, []);

  const handlePresetChange = (type) => {
    setFormType(type);
    const p = PROVIDER_PRESETS[type] || PROVIDER_PRESETS['nvidia-nemotron'];
    if (!editingProviderId) {
      setFormName(p.label);
    }
    setFormUrl(p.defaultUrl);
    setFormModelId(p.defaultModel);
    setProbeResult(null);
    setFormError('');
  };

  const toggleAddForm = () => {
    setShowAddForm((prev) => {
      const next = !prev;
      if (next) {
        setEditingProviderId(null);
        setEditingHasKey(false);
        setFormApiKey('');
        setFormDefault(true);
        setFormError('');
        setProbeResult(null);
        setTimeout(() => {
          addFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }, 80);
      }
      return next;
    });
  };

  const startEditProvider = (provider) => {
    const providerModels = models.filter((m) => m.providerId === provider.id);
    setEditingProviderId(provider.id);
    setEditingHasKey(Boolean(provider.hasApiKey));
    setFormType(PROVIDER_PRESETS[provider.providerType] ? provider.providerType : 'nvidia-nemotron');
    setFormName(provider.name || '');
    setFormUrl(provider.baseUrl || '');
    const assistantRoute = routing.generalAssistant;
    const routedModel = Number(assistantRoute?.providerId) === Number(provider.id) ? assistantRoute.modelId : null;
    setFormModelId(routedModel || provider.verifiedModelId || providerModels[0]?.modelId || '');
    setFormApiKey('');
    setFormExecMode(provider.executionMode || 'backend');
    setFormDefault(Boolean(provider.isDefault));
    setFormError('');
    setProbeResult(null);
    setShowAddForm(true);
    setTimeout(() => {
      addFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 80);
  };

  const validateProviderForm = ({ isProbe = false } = {}) => {
    const trimmedName = formName.trim();
    const trimmedUrl = formUrl.trim();
    if (!isProbe && trimmedName.length < 2) {
      return 'Provider name must be at least 2 characters.';
    }
    if (!trimmedUrl) {
      return 'Base endpoint URL is required.';
    }
    let parsed;
    try {
      parsed = new URL(trimmedUrl);
    } catch {
      return 'Please enter a valid endpoint URL (e.g. https://integrate.api.nvidia.com/v1).';
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return 'Endpoint URL must use http:// or https://.';
    }
    const preset = PROVIDER_PRESETS[formType];
    const requiresUserKey = preset?.requiresApiKey || parsed.hostname === 'integrate.api.nvidia.com';
    const keyRequired = requiresUserKey && !(editingProviderId && editingHasKey);
    if (keyRequired && !formApiKey.trim()) {
      return `API key is required for ${preset.label}.`;
    }
    const isLocalHost = ['localhost', '127.0.0.1', '::1', '[::1]'].includes(parsed.hostname.toLowerCase());
    if (isProdDeploy && formExecMode === 'backend' && isLocalHost) {
      return 'Localhost endpoints cannot be reached from the cloud backend. Switch to Browser-Direct mode or enter a public HTTPS endpoint.';
    }
    return '';
  };

  const handleProbe = async () => {
    const validationError = validateProviderForm({ isProbe: true });
    if (validationError) {
      setFormError(validationError);
      return;
    }
    setFormError('');
    setProbing(true);
    setProbeResult(null);
    try {
      const savedProvider = providers.find((provider) => provider.id === editingProviderId);
      if (savedProvider?.hasApiKey && !formApiKey.trim()) {
        if (savedProvider.providerType !== formType || savedProvider.baseUrl !== formUrl.trim()) {
          setFormError('Re-enter your API key to test a changed endpoint.');
          return;
        }
        const res = await axios.post(`/api/ai-providers/${editingProviderId}/test`, {
          manualModelId: formModelId.trim(),
        });
        setProbeResult(res.data?.data?.probe);
        return;
      }
      const res = await axios.post('/api/ai-providers/probe', {
        providerType: formType,
        baseUrl: formUrl.trim(),
        apiKey: formApiKey.trim(),
        manualModelId: formModelId.trim(),
      });
      setProbeResult(res.data?.data);
    } catch (err) {
      const msg = err.response?.data?.message || 'Connection test failed.';
      setFormError(msg);
      setProbeResult({
        available: false,
        error: msg,
        models: [],
      });
    } finally {
      setProbing(false);
    }
  };

  const handleAddProvider = async (e) => {
    e.preventDefault();
    const validationError = validateProviderForm();
    if (validationError) {
      setFormError(validationError);
      notify(validationError, 'error');
      return;
    }

    setFormError('');
    setSubmitting(true);
    try {
      const payload = {
        name: formName.trim(),
        providerType: formType,
        baseUrl: formUrl.trim(),
        apiKey: formApiKey.trim(),
        executionMode: formExecMode,
        manualModelId: formModelId.trim(),
        isDefault: formDefault,
      };
      const res = editingProviderId
        ? await axios.put(`/api/ai-providers/${editingProviderId}`, payload)
        : await axios.post('/api/ai-providers', payload);

      if (res.data?.success) {
        const probe = res.data?.data?.probe;
        const provider = res.data?.data?.provider;
        if (formExecMode === 'backend' && probe && !probe.available) {
          notify(
            `Provider saved as disconnected: ${probe.error || 'Connection validation failed.'}`,
            'error'
          );
        } else if (provider?.status === 'connected') {
          notify(
            editingProviderId ? 'AI Provider updated and connected.' : 'AI Provider connected and saved securely.',
            'success'
          );
        } else {
          notify('AI Provider saved. Test connection to validate.', 'info');
        }
        setShowAddForm(false);
        setEditingProviderId(null);
        setEditingHasKey(false);
        setFormApiKey('');
        setProbeResult(null);
        setFormError('');
        fetchProviders();
        initializeAiWorkspace({ verifyInference: false });
      } else {
        const msg = res.data?.message || 'Failed to save provider.';
        setFormError(msg);
        notify(msg, 'error');
      }
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to save provider.';
      setFormError(msg);
      notify(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTestProvider = async (id) => {
    setTestingId(id);
    try {
      const res = await axios.post(`/api/ai-providers/${id}/test`);
      const probe = res.data?.data?.probe;
      notify(
        probe?.available
          ? `Connected! Discovered ${probe.models?.length || 0} model(s).`
          : `Connection failed: ${probe?.error || 'Unreachable'}`,
        probe?.available ? 'success' : 'error'
      );
      fetchProviders();
      initializeAiWorkspace({ verifyInference: false });
    } catch (err) {
      notify(err.response?.data?.message || 'Connection test failed.', 'error');
    } finally {
      setTestingId(null);
    }
  };

  const handleSetDefault = async (id) => {
    try {
      await axios.put(`/api/ai-providers/${id}/default`);
      notify('Default AI provider updated.', 'success');
      fetchProviders();
      initializeAiWorkspace({ verifyInference: false });
    } catch (err) {
      notify(err.response?.data?.message || 'Failed to set default.', 'error');
    }
  };

  const handleDeleteProvider = async (id) => {
    try {
      await axios.delete(`/api/ai-providers/${id}`);
      notify('Provider removed.', 'info');
      fetchProviders();
      initializeAiWorkspace({ verifyInference: false });
    } catch (err) {
      notify(err.response?.data?.message || 'Failed to remove provider.', 'error');
    }
  };

  const handleSaveRouting = async () => {
    setSavingRouting(true);
    try {
      await axios.put('/api/ai-providers/routing', {
        taskRouting: routing,
        allowFallback,
        requestTimeoutMs,
      });
      notify('Task-based model routing saved.', 'success');
      initializeAiWorkspace({ verifyInference: false });
    } catch (err) {
      notify(err.response?.data?.message || 'Failed to save routing.', 'error');
    } finally {
      setSavingRouting(false);
    }
  };

  return (
    <div className="min-h-screen pb-24 text-slate-100">
      <Navbar />

      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -15 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -15 }}
            className={`fixed top-20 right-6 z-50 p-4 rounded-2xl shadow-2xl backdrop-blur-xl border flex items-center space-x-3 ${
              toast.type === 'error'
                ? 'bg-rose-950/90 border-rose-500/40 text-rose-200'
                : 'bg-slate-900/90 border-purple-500/40 text-purple-200'
            }`}
          >
            {toast.type === 'error' ? (
              <AlertCircle className="w-5 h-5 text-rose-400 shrink-0" />
            ) : (
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
            )}
            <span className="text-xs font-medium">{toast.message}</span>
            <button onClick={() => setToast(null)} className="text-slate-400 hover:text-white">
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 space-y-8">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <div className="inline-flex items-center space-x-2 px-3 py-1 rounded-full bg-purple-500/10 border border-purple-500/20 text-purple-300 text-xs font-semibold mb-3">
              <Cpu className="w-3.5 h-3.5 text-purple-400" />
              <span>Multi-Model Orchestration • Secure Credential Vault</span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-black text-white tracking-tight">
              AI Model Manager & Task Routing
            </h1>
            <p className="text-sm text-slate-400 mt-1 max-w-2xl">
              Configure NVIDIA Nemotron, Ollama, LM Studio, or OpenAI-compatible endpoints and assign dedicated models per cognitive task.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setSetupOpen(true)}
              className="btn-secondary text-xs py-2.5 px-4 flex items-center space-x-2"
            >
              <Sparkles className="w-4 h-4 text-cyan-300" />
              <span>Intelligence Setup</span>
            </button>
            <button
              type="button"
              onClick={toggleAddForm}
              className="btn-primary text-xs py-2.5 px-5 flex items-center space-x-2 w-fit"
            >
              <Plus className="w-4 h-4" />
              <span>{showAddForm ? 'Close Form' : 'Add AI Provider'}</span>
            </button>
          </div>
        </div>

        {/* Unified Automatic / Cloud / Local Switcher & Device Compatibility */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Mode & Privacy Card */}
          <div className="lg:col-span-6 glass-panel p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Cloud className="w-4 h-4 text-cyan-300" />
                <h2 className="text-base font-bold text-white">Unified AI Execution Mode</h2>
              </div>
              <span className="text-[11px] font-mono px-2.5 py-0.5 rounded-full bg-white/5 border border-white/10 text-slate-300">
                Active: {readiness?.activeSource?.toUpperCase() || 'CHECKING'}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'auto', label: 'Automatic', desc: 'Use your selected provider' },
                { id: 'cloud', label: 'Cloud AI', desc: 'Use your cloud provider key' },
                { id: 'local', label: 'Local AI', desc: 'On-device Ollama / LM Studio' },
              ].map((opt) => {
                const active = (readiness?.aiMode || 'auto') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={async () => {
                      await switchAiMode({ aiMode: opt.id });
                      notify(`Switched AI mode to ${opt.label}.`, 'success');
                    }}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      active
                        ? 'bg-violet-600/30 border-violet-400 text-white shadow-md'
                        : 'bg-white/[0.03] border-white/10 text-slate-300 hover:bg-white/[0.06]'
                    }`}
                  >
                    <div className="text-xs font-bold">{opt.label}</div>
                    <div className="text-[10px] text-slate-400 mt-0.5">{opt.desc}</div>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-3 pt-2 border-t border-white/10 text-xs">
              <div>
                <div className="font-semibold text-white">Private Document &amp; Journal Cloud Consent</div>
                <div className="text-[11px] text-slate-400">
                  Off by default — private notes &amp; journals never silently upload to Cloud AI.
                </div>
              </div>
              <input
                type="checkbox"
                checked={Boolean(readiness?.allowCloudForPrivateDocs)}
                onChange={async (e) => {
                  await switchAiMode({ allowCloudForPrivateDocs: e.target.checked });
                  notify('Privacy preference updated.', 'success');
                }}
                className="w-4 h-4 accent-violet-500 cursor-pointer"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <div className="p-3 rounded-xl bg-white/[0.04] border border-white/10 flex items-center justify-between gap-2">
                <span className="text-slate-300 font-medium">Cloud provider</span>
                <span className={`font-mono text-[11px] ${readiness?.cloud?.available ? 'text-emerald-300' : 'text-amber-300'}`}>
                  {readiness?.cloud?.available
                    ? `Connected • ${readiness.cloud.defaultModel}`
                    : readiness?.cloud?.configured
                    ? `Offline (${readiness?.cloud?.reason || 'unreachable'})`
                    : 'Not configured'}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-white/[0.04] border border-white/10 flex items-center justify-between gap-2">
                <span className="text-slate-300 font-medium">Local Ollama / Runtime</span>
                <span className={`font-mono text-[11px] ${localRuntimes.some((r) => r.available) ? 'text-cyan-300' : 'text-slate-400'}`}>
                  {localRuntimes.some((r) => r.available) ? 'Running (127.0.0.1)' : 'Not detected'}
                </span>
              </div>
            </div>

            {readiness?.quota && (
              <div className="text-[11px] text-slate-400 flex items-center justify-between pt-1">
                <span>
                  Daily Cloud Usage: <strong className="text-slate-200">{readiness.quota.usedToday}</strong> / {readiness.quota.limit} requests
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    const res = await initializeAiWorkspace({ verifyInference: true });
                    notify(
                      res?.verifiedInference
                        ? `Verified live inference with ${res.activeModelId}`
                        : res?.verificationError || 'Could not verify live inference yet.',
                      res?.verifiedInference ? 'success' : 'error'
                    );
                  }}
                  className="text-cyan-300 hover:text-cyan-200 font-semibold"
                >
                  Verify Live Inference →
                </button>
              </div>
            )}
          </div>

          {/* Device Compatibility Card */}
          <div className="lg:col-span-6 glass-panel p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Laptop className="w-4 h-4 text-violet-300" />
                <h2 className="text-base font-bold text-white">Device Compatibility Report</h2>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={async () => {
                    await runDeviceAssessment();
                    await fetchLocalCatalog();
                    notify('Device compatibility re-assessed.', 'success');
                  }}
                  className="text-cyan-300 hover:underline"
                >
                  Re-scan
                </button>
                {readiness?.deviceProfile && (
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteDeviceProfile();
                      notify('Stored device profile deleted.', 'info');
                    }}
                    className="text-rose-400 hover:underline"
                  >
                    Delete
                  </button>
                )}
              </div>
            </div>

            {readiness?.deviceProfile ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                <div className="p-2.5 rounded-xl bg-white/[0.04] border border-white/10">
                  <div className="text-[10px] text-slate-400">Tier</div>
                  <div className="font-bold text-white capitalize">{readiness.deviceProfile.tier}</div>
                </div>
                <div className="p-2.5 rounded-xl bg-white/[0.04] border border-white/10">
                  <div className="text-[10px] text-slate-400">OS / Threads</div>
                  <div className="font-bold text-white">
                    {readiness.deviceProfile.osName} • {readiness.deviceProfile.cpuCores || '?'}c
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-white/[0.04] border border-white/10">
                  <div className="text-[10px] text-slate-400">Approx. RAM / GPU</div>
                  <div className="font-bold text-white">
                    ~{readiness.deviceProfile.approxMemoryGb || '?'}GB • {readiness.deviceProfile.webgpuSupported ? 'WebGPU' : 'WebGL'}
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-400">No stored device profile. Click Re-scan to assess compatibility.</p>
            )}

            <p className="text-[11px] text-slate-400 leading-relaxed">
              Browser APIs provide approximate CPU/RAM hints and WebGL/WebGPU support, not exact GPU VRAM.
              Local runtime status: <strong className="text-slate-200">{localRuntimes.some((r) => r.available) ? 'Running' : 'Not detected'}</strong>
            </p>
          </div>
        </div>

        {/* Optional Compatible Local Models Catalog */}
        {localCatalog.length > 0 && (
          <div className="glass-panel p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <Download className="w-4 h-4 text-cyan-300" />
                  <span>Optional Local AI Models (Multi-Factor Compatibility)</span>
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Requires local Ollama running on 127.0.0.1:11434. Downloads require your explicit confirmation and pass verification before activation.
                </p>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {localCatalog.map((m) => {
                const inst = installations.find((i) => i.modelId === m.modelId);
                return (
                  <div key={m.modelId} className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 flex flex-col justify-between gap-3">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-white">{m.displayName}</span>
                        <span className={`text-[10px] px-2 py-0.5 rounded-full border ${m.compatible ? 'border-emerald-400/40 text-emerald-300 bg-emerald-500/10' : 'border-amber-400/40 text-amber-300 bg-amber-500/10'}`}>
                          {m.compatible ? 'Compatible' : 'Heavy for Device'}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-1">
                        {m.parameterSize} • {m.quantization} • {m.downloadSizeGb} GB download • {m.minRamGb} GB RAM / {m.minVramGb} GB VRAM
                      </div>
                      {!m.compatible && m.reasons?.length > 0 && (
                        <div className="text-[10px] text-amber-300 mt-1.5">{m.reasons[0]}</div>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10">
                      <span className="text-[11px] text-slate-400">
                        {inst ? `${inst.status} (${inst.progressPct}%)` : 'Not installed'}
                      </span>
                      {inst?.status === 'downloading' ? (
                        <button
                          type="button"
                          onClick={async () => {
                            await axios.post('/api/ai/local/cancel', { modelId: m.modelId });
                            fetchLocalCatalog();
                          }}
                          className="text-xs text-rose-300 hover:underline"
                        >
                          Cancel
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={installingModel === m.modelId}
                          onClick={async () => {
                            if (!confirm(`Download ${m.displayName} (${m.downloadSizeGb} GB) to your local Ollama runtime?`)) return;
                            setInstallingModel(m.modelId);
                            try {
                              await axios.post('/api/ai/local/install', { modelId: m.modelId });
                              notify(`Started verified install for ${m.modelId}.`, 'success');
                              fetchLocalCatalog();
                            } catch (err) {
                              notify(err.response?.data?.message || 'Local install failed.', 'error');
                            } finally {
                              setInstallingModel(null);
                            }
                          }}
                          className="px-3 py-1.5 rounded-lg bg-violet-600/80 hover:bg-violet-500 text-xs font-semibold text-white"
                        >
                          {inst?.status === 'ready' ? 'Re-verify' : 'Download'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Remote Localhost & CORS Educational Notice */}
        <div className="p-4 rounded-2xl bg-indigo-950/35 border border-indigo-500/30 flex items-start space-x-3 text-xs">
          <Globe className="w-5 h-5 text-indigo-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-bold text-indigo-200">
              Localhost vs. Cloud Deployment Notice {isProdDeploy ? '(Production Cloud Active)' : '(Local Dev)'}
            </p>
            <p className="text-slate-300 leading-relaxed">
              When accessing Auralis AI from a deployed cloud server (e.g., Netlify + Render), <code>http://127.0.0.1</code> refers to <strong>your own device</strong>, not the Render server. Use <strong>Browser-Direct</strong> mode with CORS enabled on Ollama (<code>OLLAMA_ORIGINS=*</code>) or LM Studio, or configure a public HTTPS / tunneled endpoint for server-side routing. Cloud API keys are encrypted with AES-256-GCM on the backend and protected against SSRF.
            </p>
          </div>
        </div>

        {/* Add Provider Drawer */}
        <AnimatePresence>
          {showAddForm && (
            <motion.form
              key="add-provider-form"
              ref={addFormRef}
              initial={{ opacity: 0, y: -12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              onSubmit={handleAddProvider}
              noValidate
              className="glass-panel p-6 sm:p-8 space-y-5 border-purple-500/40"
            >
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-lg font-black text-white flex items-center space-x-2">
                  <Server className="w-5 h-5 text-purple-400" />
                  <span>{editingProviderId ? 'Edit AI Provider' : 'Register New AI Provider'}</span>
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setShowAddForm(false);
                    setEditingProviderId(null);
                  }}
                  aria-label="Close Add Provider Form"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {formError && (
                <div className="p-3 rounded-xl text-xs border bg-rose-950/60 border-rose-500/40 text-rose-200 flex items-center space-x-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
                {Object.entries(PROVIDER_PRESETS).map(([key, info]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => handlePresetChange(key)}
                    className={`p-3 rounded-xl border text-left text-xs font-bold transition cursor-pointer ${
                      formType === key
                        ? 'bg-purple-600/30 border-purple-400 text-white'
                        : 'bg-slate-900/70 border-white/10 text-slate-400 hover:text-white'
                    }`}
                  >
                    {info.label}
                  </button>
                ))}
              </div>

              <p className="text-xs text-cyan-300 bg-cyan-950/30 border border-cyan-500/20 rounded-xl p-3">
                {(PROVIDER_PRESETS[formType] || PROVIDER_PRESETS['nvidia-nemotron']).hint}
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-semibold text-slate-300 block mb-1">Provider Name</label>
                  <input
                    type="text"
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-300 block mb-1">Base Endpoint URL</label>
                  <input
                    type="url"
                    required
                    value={formUrl}
                    onChange={(e) => setFormUrl(e.target.value)}
                    placeholder="http://127.0.0.1:11434"
                    className="input-field font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-300 block mb-1">Default / Initial Model ID</label>
                  <input
                    type="text"
                    value={formModelId}
                    onChange={(e) => setFormModelId(e.target.value)}
                    placeholder="nemotron-mini:4b"
                    className="input-field font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-300 block mb-1 flex items-center space-x-1">
                    <KeyRound className="w-3.5 h-3.5 text-amber-400" />
                    <span>API Key (Optional for Local, Encrypted AES-256-GCM)</span>
                  </label>
                  <div className="relative">
                    <input
                      type={showApiKey ? 'text' : 'password'}
                      value={formApiKey}
                      onChange={(e) => setFormApiKey(e.target.value)}
                      placeholder={
                        editingProviderId && editingHasKey
                          ? 'Leave blank to keep existing encrypted key'
                          : 'Enter provider API key...'
                      }
                      autoComplete="off"
                      className="input-field font-mono text-xs pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowApiKey((v) => !v)}
                      aria-label={showApiKey ? 'Hide API key' : 'Show API key'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                    >
                      {showApiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
                <div className="flex items-center space-x-4 text-xs">
                  <label className="flex items-center space-x-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formDefault}
                      onChange={(e) => setFormDefault(e.target.checked)}
                      className="rounded border-white/20"
                    />
                    <span className="text-slate-300">Set as Default Provider</span>
                  </label>

                  <select
                    value={formExecMode}
                    onChange={(e) => setFormExecMode(e.target.value)}
                    className="bg-slate-900 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-slate-200"
                  >
                    <option value="backend">Backend Server Proxy (Recommended)</option>
                    <option value="browser-direct">Browser-Direct (User Localhost + CORS)</option>
                  </select>
                </div>

                <div className="flex items-center space-x-3">
                  <button
                    type="button"
                    onClick={handleProbe}
                    disabled={probing}
                    className="btn-secondary text-xs py-2 px-4 flex items-center space-x-1.5"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${probing ? 'animate-spin' : ''}`} />
                    <span>Test Connection</span>
                  </button>
                  <button type="submit" disabled={submitting} className="btn-primary text-xs py-2 px-5">
                    {submitting ? 'Saving...' : 'Save Provider'}
                  </button>
                </div>
              </div>

              {probeResult && (
                <div
                  className={`p-3 rounded-xl text-xs border space-y-2 ${
                    probeResult.available
                      ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-200'
                      : 'bg-rose-950/40 border-rose-500/40 text-rose-200'
                  }`}
                >
                  <div>
                    {probeResult.available
                      ? `Connection succeeded! Discovered ${probeResult.models?.length || 0} model(s).`
                      : `Connection failed: ${probeResult.error}`}
                  </div>
                  {probeResult.available && probeResult.models?.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {probeResult.models.slice(0, 12).map((m) => (
                        <button
                          key={m.modelId}
                          type="button"
                          onClick={() => setFormModelId(m.modelId)}
                          className={`px-2 py-1 rounded-lg border text-[11px] font-mono transition cursor-pointer ${
                            formModelId === m.modelId
                              ? 'bg-emerald-500/30 border-emerald-400 text-white'
                              : 'bg-slate-900/70 border-white/10 text-slate-300 hover:text-white'
                          }`}
                        >
                          {m.modelId}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </motion.form>
          )}
        </AnimatePresence>

        {/* Configured Providers Grid */}
        <div className="space-y-4">
          <h2 className="text-lg font-black text-white flex items-center space-x-2">
            <Laptop className="w-5 h-5 text-cyan-400" />
            <span>Configured AI Providers</span>
          </h2>

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[1, 2].map((i) => (
                <div key={i} className="glass-panel p-6 h-44 animate-pulse bg-slate-900/60" />
              ))}
            </div>
          ) : providers.length === 0 ? (
            <div className="glass-panel p-10 text-center text-xs text-slate-400">
              No providers configured yet. Click "Add AI Provider" to begin.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {providers.map((p) => {
                const providerModels = models.filter((m) => m.providerId === p.id);
                return (
                  <div key={p.id} className="glass-panel p-5 space-y-4 border-white/10">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center space-x-2">
                          <h3 className="text-base font-bold text-white">{p.name}</h3>
                          {p.isDefault && (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300 font-bold flex items-center space-x-1">
                              <Star className="w-2.5 h-2.5 fill-current" />
                              <span>Default</span>
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-mono text-slate-400 mt-0.5">{p.baseUrl}</p>
                        <div className="flex items-center space-x-2 mt-1.5 text-[10px]">
                          <span className="px-2 py-0.5 rounded bg-slate-900 border border-white/10 text-slate-300 uppercase">
                            {p.providerType}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded border font-semibold ${
                              p.status === 'connected'
                                ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300'
                                : p.status === 'error' || p.status === 'disconnected'
                                ? 'bg-rose-950/60 border-rose-500/40 text-rose-300'
                                : 'bg-slate-900 border-white/10 text-slate-400'
                            }`}
                          >
                            {p.status}
                          </span>
                          {p.hasApiKey && (
                            <span className="px-2 py-0.5 rounded bg-amber-950/40 border border-amber-500/30 text-amber-300 font-mono">
                              Key: {p.maskedApiKey}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center space-x-1.5">
                        <button
                          type="button"
                          onClick={() => startEditProvider(p)}
                          className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/10 text-slate-300 text-xs cursor-pointer"
                          title="Edit Provider Configuration"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleTestProvider(p.id)}
                          disabled={testingId === p.id}
                          className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/10 text-cyan-300 text-xs cursor-pointer"
                          title="Test Connection & Refresh Models"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${testingId === p.id ? 'animate-spin' : ''}`} />
                        </button>
                        {!p.isDefault && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleSetDefault(p.id)}
                              className="p-2 rounded-xl bg-slate-900 hover:bg-amber-950/40 border border-white/10 text-amber-300 text-xs cursor-pointer"
                              title="Set as Default"
                            >
                              <Star className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteProvider(p.id)}
                              className="p-2 rounded-xl bg-slate-900 hover:bg-rose-950/40 border border-white/10 text-rose-400 text-xs cursor-pointer"
                              title="Remove Provider"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {p.lastError && (
                      <p className="text-[11px] text-rose-300 bg-rose-950/30 border border-rose-500/20 rounded-lg p-2">
                        Last error: {p.lastError}
                      </p>
                    )}

                    {/* Available Models + Capabilities */}
                    <div className="space-y-1.5">
                      <span className="text-[10px] uppercase font-bold text-slate-400">
                        Models ({providerModels.length})
                      </span>
                      <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                        {providerModels.map((m) => (
                          <div
                            key={m.id}
                            className="text-[11px] px-2.5 py-1 rounded-lg bg-slate-950/70 border border-white/10 flex items-center space-x-1.5"
                          >
                            <span className="font-mono text-slate-200">{m.modelId}</span>
                            {m.capabilities?.imageUnderstanding && (
                              <span className="text-[9px] px-1 rounded bg-cyan-500/20 text-cyan-300">Vision</span>
                            )}
                            {m.capabilities?.toolCalling && (
                              <span className="text-[9px] px-1 rounded bg-purple-500/20 text-purple-300">Tools</span>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Task-Based Model Routing Matrix */}
        <div className="glass-panel p-6 sm:p-8 space-y-6 border-purple-500/30">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-4">
            <div>
              <h2 className="text-lg font-black text-white flex items-center space-x-2">
                <Sliders className="w-5 h-5 text-purple-400" />
                <span>Task-Based Model Routing</span>
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Route each Auralis AI workflow to its own provider & model. Computer Vision (MediaPipe + OpenCV) runs independently of LLMs.
              </p>
            </div>

            <button
              type="button"
              onClick={handleSaveRouting}
              disabled={savingRouting}
              className="btn-primary text-xs py-2.5 px-5 flex items-center space-x-2 w-fit"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{savingRouting ? 'Saving...' : 'Save Routing Configuration'}</span>
            </button>
          </div>

          <div className="space-y-3">
            {TASK_LABELS.map((task) => {
              const currentRoute = routing[task.key] || {};
              const selectedPid = currentRoute.providerId || providers[0]?.id || '';
              const pidModels = models.filter((m) => Number(m.providerId) === Number(selectedPid));

              return (
                <div
                  key={task.key}
                  className="p-4 rounded-xl bg-slate-900/70 border border-white/5 grid grid-cols-1 md:grid-cols-12 gap-3 items-center"
                >
                  <div className="md:col-span-4">
                    <div className="text-xs font-bold text-white flex items-center space-x-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-purple-400" />
                      <span>{task.title}</span>
                    </div>
                    <p className="text-[11px] text-slate-400">{task.desc}</p>
                  </div>

                  <div className="md:col-span-4">
                    <select
                      value={selectedPid}
                      onChange={(e) => {
                        const newPid = Number(e.target.value);
                        const firstModel = models.find((m) => Number(m.providerId) === newPid)?.modelId || 'nemotron-mini:4b';
                        setRouting((prev) => ({
                          ...prev,
                          [task.key]: { providerId: newPid, modelId: firstModel },
                        }));
                      }}
                      className="w-full bg-slate-950 border border-white/10 rounded-lg px-3 py-2 text-xs text-slate-200"
                    >
                      {providers.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.providerType})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="md:col-span-4">
                    {pidModels.length > 0 ? (
                      <select
                        value={currentRoute.modelId || pidModels[0]?.modelId || ''}
                        onChange={(e) =>
                          setRouting((prev) => ({
                            ...prev,
                            [task.key]: { providerId: Number(selectedPid), modelId: e.target.value },
                          }))
                        }
                        className="w-full bg-slate-950 border border-white/10 rounded-lg px-3 py-2 text-xs font-mono text-slate-200"
                      >
                        {pidModels.map((m) => (
                          <option key={m.id} value={m.modelId}>
                            {m.modelId}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        value={currentRoute.modelId || ''}
                        onChange={(e) =>
                          setRouting((prev) => ({
                            ...prev,
                            [task.key]: { providerId: Number(selectedPid), modelId: e.target.value },
                          }))
                        }
                        placeholder="Model ID"
                        className="input-field text-xs font-mono"
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Fallback & Timeout Controls */}
          <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-white/10 text-xs">
            <label className="flex items-center space-x-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={allowFallback}
                onChange={(e) => setAllowFallback(e.target.checked)}
                className="rounded border-white/20"
              />
              <span className="text-slate-300">
                Allow optional fallback to Default Provider if routed model fails (always reports actual model used)
              </span>
            </label>

            <div className="flex items-center space-x-2">
              <Zap className="w-3.5 h-3.5 text-amber-400" />
              <span className="text-slate-400">Request Timeout:</span>
              <select
                value={requestTimeoutMs}
                onChange={(e) => setRequestTimeoutMs(Number(e.target.value))}
                className="bg-slate-950 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-slate-200"
              >
                <option value={15000}>15 seconds</option>
                <option value={30000}>30 seconds</option>
                <option value={45000}>45 seconds</option>
                <option value={90000}>90 seconds</option>
              </select>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AIModelManager;
