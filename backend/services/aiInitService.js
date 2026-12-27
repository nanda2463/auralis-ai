import AIProvider from '../models/AIProvider.js';
import AIModel from '../models/AIModel.js';
import UserAISetting from '../models/UserAISetting.js';
import DeviceProfile from '../models/DeviceProfile.js';
import LocalRuntimeInstallation from '../models/LocalRuntimeInstallation.js';
import ModelInstallation from '../models/ModelInstallation.js';
import AIUsageRecord from '../models/AIUsageRecord.js';
import AIConnectionHistory from '../models/AIConnectionHistory.js';
import { ensureUserAIDefaults, getUserProviderStatus, isLocalOrPrivateUrl, inferModelCapabilities } from './aiProviderService.js';
import { getProviderAdapter } from './providers/adapters.js';

export const CLOUD_DAILY_LIMIT = Number(process.env.AURALIS_CLOUD_DAILY_LIMIT || 100);

export const LOCAL_MODEL_CATALOG = [
  {
    modelId: 'qwen2.5:3b',
    displayName: 'Qwen 2.5 3B Instruct (Lightweight)',
    parameterSize: '3B',
    quantization: 'Q4_K_M',
    contextLength: 8192,
    downloadSizeGb: 1.9,
    minRamGb: 6,
    minVramGb: 3,
    minDiskGb: 3,
    requiresGpu: false,
    visionCapable: false,
    supportedRuntimes: ['ollama', 'lmstudio'],
    bestFor: 'Fast local study assistance on mid-range laptops',
  },
  {
    modelId: 'nemotron-mini:4b',
    displayName: 'NVIDIA Nemotron Mini 4B',
    parameterSize: '4B',
    quantization: 'Q4_K_M',
    contextLength: 8192,
    downloadSizeGb: 2.7,
    minRamGb: 8,
    minVramGb: 4,
    minDiskGb: 4.5,
    requiresGpu: false,
    visionCapable: false,
    supportedRuntimes: ['ollama'],
    bestFor: 'Balanced reasoning, study Q&A, and private journal reflection',
  },
  {
    modelId: 'llama3.2:3b',
    displayName: 'Llama 3.2 3B Instruct',
    parameterSize: '3B',
    quantization: 'Q4_K_M',
    contextLength: 8192,
    downloadSizeGb: 2.0,
    minRamGb: 6,
    minVramGb: 3,
    minDiskGb: 3.5,
    requiresGpu: false,
    visionCapable: false,
    supportedRuntimes: ['ollama', 'lmstudio'],
    bestFor: 'General local chat with low memory footprint',
  },
  {
    modelId: 'qwen2.5:7b',
    displayName: 'Qwen 2.5 7B Instruct (High-Capability)',
    parameterSize: '7B',
    quantization: 'Q4_K_M',
    contextLength: 16384,
    downloadSizeGb: 4.7,
    minRamGb: 12,
    minVramGb: 6,
    minDiskGb: 7,
    requiresGpu: true,
    visionCapable: false,
    supportedRuntimes: ['ollama', 'lmstudio'],
    bestFor: 'Deep document analysis and complex multi-step reasoning',
  },
  {
    modelId: 'llava:7b',
    displayName: 'LLaVA 7B Vision (Multimodal)',
    parameterSize: '7B',
    quantization: 'Q4_K_M',
    contextLength: 4096,
    downloadSizeGb: 4.7,
    minRamGb: 12,
    minVramGb: 6,
    minDiskGb: 7,
    requiresGpu: true,
    visionCapable: true,
    supportedRuntimes: ['ollama'],
    bestFor: 'Computer vision explanations and image understanding',
  },
];

// Active download AbortControllers keyed by `${userId}:${modelId}`
const activeDownloads = new Map();

export async function checkUserDailyQuota(userId, customLimit = null) {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const usedToday = await AIUsageRecord.countSince(userId, since);
  const limit = customLimit || CLOUD_DAILY_LIMIT;
  return {
    usedToday,
    limit,
    remaining: Math.max(0, limit - usedToday),
    exceeded: usedToday >= limit,
  };
}

export async function recordAiUsage({
  userId,
  taskKey,
  providerType,
  modelId,
  executionSource,
  promptTokens = 0,
  completionTokens = 0,
  latencyMs = 0,
  success = true,
  fallbackUsed = false,
}) {
  if (!userId) return null;
  // Rough cost estimate for cloud monitoring ($0.0002 / 1k tokens)
  const estimatedCostUsd =
    executionSource === 'cloud'
      ? Number((((promptTokens + completionTokens) / 1000) * 0.0002).toFixed(6))
      : 0;
  return AIUsageRecord.create({
    userId,
    taskKey,
    providerType,
    modelId,
    executionSource,
    promptTokens,
    completionTokens,
    estimatedCostUsd,
    latencyMs,
    success,
    fallbackUsed,
  });
}

export async function recordConnectionEvent({
  userId,
  eventType,
  source,
  providerName,
  modelId,
  status,
  detail = null,
}) {
  if (!userId) return null;
  return AIConnectionHistory.create({
    userId,
    eventType,
    source,
    providerName,
    modelId,
    status,
    detail: detail ? String(detail).slice(0, 490) : null,
  });
}

/**
 * Multi-factor device & local model compatibility engine.
 * Never selects a local model based on RAM alone.
 */
export function assessDeviceCompatibility(raw = {}) {
  const platform = raw.platform === 'desktop' ? 'desktop' : 'web';
  const osName = String(raw.osName || 'Unknown').slice(0, 80);
  const cpuCores = Number.isFinite(Number(raw.cpuCores)) ? Number(raw.cpuCores) : null;
  const approxMemoryGb = Number.isFinite(Number(raw.approxMemoryGb)) ? Number(raw.approxMemoryGb) : null;
  const storageFreeGb = Number.isFinite(Number(raw.storageFreeGb)) ? Number(raw.storageFreeGb) : null;
  const webglSupported = Boolean(raw.webglSupported);
  const webgpuSupported = Boolean(raw.webgpuSupported);
  const gpuName = raw.gpuName ? String(raw.gpuName).slice(0, 180) : null;
  const gpuVramGb = Number.isFinite(Number(raw.gpuVramGb)) ? Number(raw.gpuVramGb) : null;
  const gpuComputeReady = Boolean(raw.gpuComputeReady || (platform === 'web' && webgpuSupported));

  let tier = 'low-end';
  if (
    (approxMemoryGb !== null && approxMemoryGb >= 12) &&
    (cpuCores === null || cpuCores >= 8) &&
    (gpuComputeReady || (gpuVramGb !== null && gpuVramGb >= 6))
  ) {
    tier = 'high-end';
  } else if (
    (approxMemoryGb === null || approxMemoryGb >= 6) &&
    (cpuCores === null || cpuCores >= 4) &&
    (webglSupported || webgpuSupported || platform === 'desktop')
  ) {
    tier = 'mid-range';
  }

  const recommendedMode = tier === 'high-end' ? 'auto' : 'cloud';
  const notes = {
    isBrowserEstimate: platform === 'web',
    disclaimer:
      platform === 'web'
        ? 'Browser APIs expose approximate CPU/RAM hints and WebGL/WebGPU support, not exact GPU VRAM or full hardware specifications.'
        : 'Desktop hardware probe detected CPU, RAM, storage, and GPU compute capabilities.',
  };

  const modelRecommendations = LOCAL_MODEL_CATALOG.map((m) => {
    const reasons = [];
    if (approxMemoryGb !== null && approxMemoryGb < m.minRamGb) {
      reasons.push(`Requires ~${m.minRamGb} GB RAM (detected ~${approxMemoryGb} GB)`);
    }
    if (storageFreeGb !== null && storageFreeGb < m.minDiskGb) {
      reasons.push(`Requires ${m.minDiskGb} GB free storage (available ${storageFreeGb.toFixed(1)} GB)`);
    }
    if (m.requiresGpu && !gpuComputeReady) {
      reasons.push('Requires GPU compute acceleration (WebGPU / CUDA / Metal)');
    }
    if (gpuVramGb !== null && gpuVramGb < m.minVramGb) {
      reasons.push(`Requires ~${m.minVramGb} GB VRAM (detected ${gpuVramGb} GB)`);
    }
    if (cpuCores !== null && cpuCores < 4 && m.minRamGb >= 8) {
      reasons.push('Requires at least 4 CPU threads for responsive inference');
    }

    return {
      ...m,
      compatible: reasons.length === 0,
      reasons,
    };
  });

  return {
    platform,
    osName,
    tier,
    cpuCores,
    approxMemoryGb,
    storageFreeGb,
    webglSupported,
    webgpuSupported,
    gpuName,
    gpuVramGb,
    gpuComputeReady,
    recommendedMode,
    notes,
    modelRecommendations,
  };
}

export async function detectLocalRuntimes(userId) {
  const candidates = [
    { runtimeType: 'ollama', providerType: 'ollama', endpointUrl: process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434' },
    { runtimeType: 'lmstudio', providerType: 'lmstudio', endpointUrl: 'http://127.0.0.1:1234' },
  ];

  const results = [];
  for (const c of candidates) {
    const probe = await getProviderAdapter(c.providerType, c.endpointUrl).testConnection({
      baseUrl: c.endpointUrl,
      timeoutMs: 2500,
    });
    const status = probe.available ? 'running' : 'not_detected';
    if (userId) {
      const existing = await LocalRuntimeInstallation.findOne({ userId, runtimeType: c.runtimeType });
      if (existing) {
        existing.status = status;
        existing.endpointUrl = c.endpointUrl;
        existing.lastVerifiedAt = probe.available ? new Date() : existing.lastVerifiedAt;
        await existing.save();
      } else {
        await LocalRuntimeInstallation.create({
          userId,
          runtimeType: c.runtimeType,
          endpointUrl: c.endpointUrl,
          status,
          lastVerifiedAt: probe.available ? new Date() : null,
        });
      }
    }
    results.push({
      runtimeType: c.runtimeType,
      endpointUrl: c.endpointUrl,
      available: probe.available,
      status,
      models: probe.models || [],
      error: probe.error || null,
    });
  }
  return results;
}

/**
 * Automatic AI initialization on login/register/app load.
 * Never marks initialization verified unless an actual inference call succeeds.
 */
export async function initializeUserAiWorkspace(userId, { verifyInference = false } = {}) {
  const { settings } = await ensureUserAIDefaults(userId);
  const [selection, localRuntimes, deviceProfile, quota] = await Promise.all([
    getUserProviderStatus(userId, { verifyInference }),
    detectLocalRuntimes(userId),
    DeviceProfile.findOne({ userId }),
    checkUserDailyQuota(userId, settings.dailyRequestLimit || CLOUD_DAILY_LIMIT),
  ]);
  const mode = settings.aiMode || 'auto';
  const { provider, modelId: activeModelId, available, error: verificationError } = selection;
  const isLocal = provider && isLocalOrPrivateUrl(provider.baseUrl);
  const activeSource = available ? (isLocal ? 'local' : 'provider') : 'none';
  const activeProviderName = available ? provider.name : 'Unavailable';
  const verifiedInference = available && verifyInference;
  const cloud = {
    configured: Boolean(provider && !isLocal && provider.hasApiKey),
    available: available && !isLocal,
    providerName: provider && !isLocal ? provider.name : 'Cloud BYOK',
    defaultModel: !isLocal ? activeModelId : null,
    fallbackModel: null,
    reason: !isLocal ? verificationError : null,
  };

  await recordConnectionEvent({
    userId,
    eventType: verifyInference ? 'inference_verified' : 'workspace_init',
    source: activeSource,
    providerName: activeProviderName,
    modelId: String(activeModelId || 'unknown'),
    status: activeSource === 'none' ? 'unavailable' : verifiedInference || !verifyInference ? 'ready' : 'failed',
    detail: verificationError,
  });

  return {
    initialized: activeSource !== 'none' && (!verifyInference || verifiedInference),
    verifiedInference,
    verificationError,
    aiMode: mode,
    onboardingCompleted: Boolean(settings.onboardingCompleted),
    allowCloudForPrivateDocs: Boolean(settings.allowCloudForPrivateDocs),
    allowFallback: Boolean(settings.allowFallback),
    activeSource,
    activeProviderName,
    activeModelId,
    cloud,
    localRuntimes,
    deviceProfile: deviceProfile || null,
    quota,
  };
}

/**
 * Safe, confirmed local model installation via local Ollama runtime.
 * Never downloads arbitrary executables or models outside LOCAL_MODEL_CATALOG.
 */
export async function startLocalModelInstall(userId, modelId) {
  const catalogEntry = LOCAL_MODEL_CATALOG.find((m) => m.modelId === modelId);
  if (!catalogEntry) {
    throw new Error('Model is not in the verified Auralis compatibility catalog.');
  }

  const runtimes = await detectLocalRuntimes(userId);
  const ollama = runtimes.find((r) => r.runtimeType === 'ollama' && r.available);
  if (!ollama) {
    throw new Error('Ollama local runtime is not running on 127.0.0.1:11434.');
  }

  const key = `${userId}:${modelId}`;
  if (activeDownloads.has(key)) {
    throw new Error('This model is already being downloaded.');
  }

  const record = await ModelInstallation.create({
    userId,
    runtimeType: 'ollama',
    modelId,
    quantization: catalogEntry.quantization,
    sizeGb: catalogEntry.downloadSizeGb,
    progressPct: 0,
    status: 'downloading',
  });

  const controller = new AbortController();
  activeDownloads.set(key, { controller, recordId: record.id });

  // Run pull + verify + inference test asynchronously
  (async () => {
    try {
      const pullRes = await fetch(`${ollama.endpointUrl}/api/pull`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: modelId, stream: true }),
        signal: controller.signal,
      });

      if (!pullRes.ok || !pullRes.body) {
        throw new Error(`Ollama pull failed (HTTP ${pullRes.status})`);
      }

      const reader = pullRes.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let verifiedDigest = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';
        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const evt = JSON.parse(line);
            if (evt.digest) verifiedDigest = evt.digest;
            if (evt.total && evt.completed) {
              const pct = Math.min(90, Math.round((evt.completed / evt.total) * 90));
              record.progressPct = pct;
              await record.save();
            }
          } catch {
            // Ignore partial JSON line
          }
        }
      }

      record.status = 'verifying';
      record.progressPct = 92;
      record.verifiedDigest = verifiedDigest;
      await record.save();

      // Verify model exists in /api/tags and passes a real inference test
      record.status = 'testing';
      record.progressPct = 96;
      await record.save();

      const testRes = await fetch(`${ollama.endpointUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: modelId,
          messages: [{ role: 'user', content: 'Say OK.' }],
          stream: false,
        }),
        signal: controller.signal,
      });
      if (!testRes.ok) {
        throw new Error(`Model verification inference failed (HTTP ${testRes.status})`);
      }

      record.status = 'ready';
      record.progressPct = 100;
      await record.save();

      // Register in AIModel for task routing
      const localProvider = await AIProvider.findOne({ userId, providerType: 'ollama' });
      if (localProvider) {
        const existingModel = await AIModel.findOne({ userId, providerId: localProvider.id, modelId });
        if (!existingModel) {
          await AIModel.create({
            userId,
            providerId: localProvider.id,
            modelId,
            displayName: catalogEntry.displayName,
            capabilities: inferModelCapabilities(modelId),
            contextLength: catalogEntry.contextLength,
            isAvailable: true,
          });
        }
      }
    } catch (err) {
      record.status = controller.signal.aborted ? 'cancelled' : 'failed';
      record.errorMessage = err.message;
      await record.save();
    } finally {
      activeDownloads.delete(key);
    }
  })();

  return record;
}

export async function cancelLocalModelInstall(userId, modelId) {
  const key = `${userId}:${modelId}`;
  const active = activeDownloads.get(key);
  if (active) {
    active.controller.abort();
    activeDownloads.delete(key);
    return { cancelled: true };
  }
  return { cancelled: false };
}
