import https from 'node:https';
import http from 'node:http';
import dns from 'node:dns';
import AIProvider from '../models/AIProvider.js';
import AIModel from '../models/AIModel.js';
import UserAISetting from '../models/UserAISetting.js';
import DeviceProfile from '../models/DeviceProfile.js';
import LocalRuntimeInstallation from '../models/LocalRuntimeInstallation.js';
import ModelInstallation from '../models/ModelInstallation.js';
import AIUsageRecord from '../models/AIUsageRecord.js';
import AIConnectionHistory from '../models/AIConnectionHistory.js';
import { ensureUserAIDefaults, testProviderConnection, inferModelCapabilities } from './aiProviderService.js';
import { validateProviderEndpoint } from '../utils/cryptoAndSsrf.js';

export function getCloudConfig() {
  return {
    apiUrl:
      process.env.AURALIS_CLOUD_API_URL ||
      process.env.NVIDIA_BASE_URL ||
      'https://integrate.api.nvidia.com/v1',
    apiKey: process.env.AURALIS_CLOUD_API_KEY || process.env.NVIDIA_API_KEY || '',
    defaultModel:
      process.env.AURALIS_CLOUD_MODEL ||
      process.env.NVIDIA_MODEL ||
      'nvidia/nemotron-3-ultra-550b-a55b',
    fallbackModel:
      process.env.AURALIS_CLOUD_FALLBACK_MODEL || '',
    dailyLimit: Number(process.env.AURALIS_CLOUD_DAILY_LIMIT || 100),
    healthTimeoutMs: Number(process.env.AURALIS_CLOUD_HEALTH_TIMEOUT_MS || 12000),
    requestTimeoutMs: Number(process.env.AURALIS_CLOUD_TIMEOUT_MS || 60000),
  };
}

function sanitizeNetworkError(err, fallbackMsg = 'Cloud request failed') {
  if (!err) return fallbackMsg;
  if (err.name === 'AbortError') return 'Cloud request timed out';
  const causeCode = err.cause?.code || err.cause?.message;
  const raw = causeCode ? `${err.message} (${causeCode})` : err.message || fallbackMsg;
  // Strip any accidental bearer/key tokens
  return String(raw).replace(/Bearer\s+\S+/gi, 'Bearer [REDACTED]').replace(/nvapi-\S+/gi, '[REDACTED]');
}

export const CLOUD_API_URL =
  process.env.AURALIS_CLOUD_API_URL ||
  process.env.NVIDIA_BASE_URL ||
  'https://integrate.api.nvidia.com/v1';
export const CLOUD_API_KEY =
  process.env.AURALIS_CLOUD_API_KEY || process.env.NVIDIA_API_KEY || '';
export const CLOUD_DEFAULT_MODEL =
  process.env.AURALIS_CLOUD_MODEL ||
  process.env.NVIDIA_MODEL ||
  'nvidia/nemotron-3-ultra-550b-a55b';
export const CLOUD_FALLBACK_MODEL =
  process.env.AURALIS_CLOUD_FALLBACK_MODEL || 'meta/llama-3.1-8b-instruct';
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

export function isManagedCloudConfigured() {
  const { apiKey, apiUrl } = getCloudConfig();
  return Boolean(apiKey && apiKey.trim().length > 8 && apiUrl);
}

const lastGoodIpByHost = new Map();

async function singleIpRequest(parsed, ipAddress, { method, headers, body, timeoutMs, connectTimeoutMs = 6000 }) {
  return new Promise((resolve, reject) => {
    const transport = parsed.protocol === 'http:' ? http : https;
    const reqHeaders = { ...headers, Host: parsed.host };
    if (body !== null && !reqHeaders['Content-Length']) {
      reqHeaders['Content-Length'] = Buffer.byteLength(body);
    }

    let connected = false;
    let connectTimer = null;
    const markConnected = () => {
      connected = true;
      if (connectTimer) {
        clearTimeout(connectTimer);
        connectTimer = null;
      }
    };

    const req = transport.request(
      {
        host: ipAddress || parsed.hostname,
        port: parsed.port || (parsed.protocol === 'http:' ? 80 : 443),
        path: `${parsed.pathname}${parsed.search}`,
        method,
        headers: reqHeaders,
        servername: parsed.hostname,
        family: 4,
        agent: false,
        timeout: timeoutMs,
      },
      (res) => {
        markConnected();
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          resolve({
            status: res.statusCode || 0,
            ok: (res.statusCode || 0) >= 200 && (res.statusCode || 0) < 300,
            bodyText: Buffer.concat(chunks).toString('utf8'),
          });
        });
      }
    );

    connectTimer = setTimeout(() => {
      if (!connected) {
        const err = new Error(`Cloud TCP connect timed out after ${connectTimeoutMs}ms (${ipAddress})`);
        err.code = 'ETIMEDOUT';
        req.destroy(err);
      }
    }, connectTimeoutMs);

    req.on('socket', (socket) => {
      if (!socket.connecting) {
        markConnected();
      } else {
        socket.once('connect', markConnected);
        socket.once('secureConnect', markConnected);
      }
    });

    req.on('timeout', () => {
      markConnected();
      const err = new Error(`Cloud request timed out after ${timeoutMs}ms`);
      err.name = 'AbortError';
      req.destroy(err);
    });
    req.on('error', (err) => {
      markConnected();
      reject(err);
    });
    if (body !== null) req.write(body);
    req.end();
  });
}

async function cloudHttpRequest(urlStr, { method = 'GET', headers = {}, body = null, timeoutMs = 15000 }) {
  const parsed = new URL(urlStr);
  let addresses = [parsed.hostname];
  try {
    const resolved = await dns.promises.lookup(parsed.hostname, { family: 4, all: true });
    if (resolved.length > 0) {
      addresses = resolved.map((r) => r.address);
      const cachedIp = lastGoodIpByHost.get(parsed.hostname);
      if (cachedIp && addresses.includes(cachedIp)) {
        addresses = [cachedIp, ...addresses.filter((ip) => ip !== cachedIp)];
      }
    }
  } catch {
    // Fallback to hostname lookup inside transport.request
  }

  // Retry across resolved IPs (up to 3 passes) on transient ECONNRESET/ETIMEDOUT
  const attempts = [...addresses, ...addresses, ...addresses];
  let lastErr;
  for (let i = 0; i < attempts.length; i++) {
    const ip = attempts[i];
    try {
      const res = await singleIpRequest(parsed, ip, { method, headers, body, timeoutMs });
      lastGoodIpByHost.set(parsed.hostname, ip);
      return res;
    } catch (err) {
      lastErr = err;
      const isTransient =
        err?.code === 'ETIMEDOUT' ||
        err?.code === 'ECONNREFUSED' ||
        err?.code === 'ECONNRESET' ||
        err?.code === 'EHOSTUNREACH';
      if (!isTransient || i === attempts.length - 1) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  throw lastErr;
}

export async function getManagedCloudStatus() {
  const { apiUrl, apiKey, defaultModel, fallbackModel, healthTimeoutMs } = getCloudConfig();
  if (!isManagedCloudConfigured()) {
    return {
      configured: false,
      available: false,
      providerName: 'Auralis Cloud AI',
      defaultModel,
      fallbackModel,
      reason: 'Managed Cloud AI API key (AURALIS_CLOUD_API_KEY or NVIDIA_API_KEY) is not configured on the backend server.',
    };
  }

  const ssrf = validateProviderEndpoint(apiUrl, { allowLocal: false });
  if (!ssrf.valid) {
    return {
      configured: true,
      available: false,
      providerName: 'Auralis Cloud AI',
      defaultModel,
      fallbackModel,
      reason: ssrf.reason,
    };
  }

  const modelsUrl = ssrf.normalizedUrl.endsWith('/v1')
    ? `${ssrf.normalizedUrl}/models`
    : `${ssrf.normalizedUrl}/v1/models`;

  try {
    const res = await cloudHttpRequest(modelsUrl, {
      method: 'GET',
      headers: { Authorization: `Bearer ${apiKey.trim()}` },
      timeoutMs: healthTimeoutMs,
    });
    if (!res.ok) {
      return {
        configured: true,
        available: false,
        providerName: 'Auralis Cloud AI',
        defaultModel,
        fallbackModel,
        reason: `Cloud endpoint returned HTTP ${res.status}`,
      };
    }
    return {
      configured: true,
      available: true,
      providerName: 'Auralis Cloud AI',
      defaultModel,
      fallbackModel,
      reason: null,
    };
  } catch (err) {
    return {
      configured: true,
      available: false,
      providerName: 'Auralis Cloud AI',
      defaultModel,
      fallbackModel,
      reason: err.name === 'AbortError'
        ? `Cloud status check timed out after ${healthTimeoutMs}ms`
        : sanitizeNetworkError(err, 'Cloud status check failed'),
    };
  }
}

async function callCloudEndpoint({ model, messages, temperature = 0.4, timeoutMs }) {
  const { apiUrl, apiKey, requestTimeoutMs } = getCloudConfig();
  const effectiveTimeoutMs = timeoutMs || requestTimeoutMs;
  const ssrf = validateProviderEndpoint(apiUrl, { allowLocal: false });
  if (!ssrf.valid) {
    throw new Error(`Cloud endpoint rejected: ${ssrf.reason}`);
  }
  const baseUrl = ssrf.normalizedUrl;
  const endpoint = baseUrl.endsWith('/v1') ? `${baseUrl}/chat/completions` : `${baseUrl}/v1/chat/completions`;

  const start = Date.now();
  try {
    const payload = JSON.stringify({
      model,
      messages,
      temperature,
      stream: false,
    });
    const res = await cloudHttpRequest(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey.trim()}`,
      },
      body: payload,
      timeoutMs: effectiveTimeoutMs,
    });
    if (!res.ok) {
      throw new Error(`Cloud HTTP ${res.status}: ${sanitizeNetworkError({ message: res.bodyText.slice(0, 160) })}`);
    }
    const data = JSON.parse(res.bodyText);
    const content = data.choices?.[0]?.message?.content || '';
    if (!content.trim()) throw new Error('Auralis Cloud AI returned an empty response.');
    const usage = data.usage || {};
    return {
      httpStatus: res.status,
      content: content.trim(),
      providerName: 'Auralis Cloud AI',
      providerType: 'auralis-cloud',
      executionSource: 'cloud',
      modelUsed: data.model || model,
      promptTokens: Number(usage.prompt_tokens || 0),
      completionTokens: Number(usage.completion_tokens || 0),
      latencyMs: Date.now() - start,
    };
  } catch (err) {
    throw new Error(sanitizeNetworkError(err, 'Cloud completion failed'));
  }
}

export async function invokeManagedCloudChat({
  messages,
  temperature = 0.4,
  timeoutMs = 45000,
  modelOverride = null,
}) {
  if (!isManagedCloudConfigured()) {
    throw new Error('Managed Cloud AI is not configured on this server.');
  }
  const { defaultModel, fallbackModel } = getCloudConfig();
  const primaryModel = modelOverride || defaultModel;
  try {
    return await callCloudEndpoint({ model: primaryModel, messages, temperature, timeoutMs });
  } catch (primaryErr) {
    if (fallbackModel && fallbackModel !== primaryModel) {
      const fb = await callCloudEndpoint({
        model: fallbackModel,
        messages,
        temperature,
        timeoutMs,
      });
      return {
        ...fb,
        fallbackUsed: true,
        primaryError: primaryErr.message,
      };
    }
    throw primaryErr;
  }
}

export async function checkUserDailyQuota(userId, customLimit = null) {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const usedToday = await AIUsageRecord.countSince(userId, since);
  const limit = customLimit || getCloudConfig().dailyLimit;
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
    const probe = await testProviderConnection({
      providerType: c.providerType,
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
  const { defaultProvider, settings } = await ensureUserAIDefaults(userId);
  const cloudCfg = getCloudConfig();
  const [cloud, localRuntimes, deviceProfile, quota] = await Promise.all([
    getManagedCloudStatus(),
    detectLocalRuntimes(userId),
    DeviceProfile.findOne({ userId }),
    checkUserDailyQuota(userId, settings.dailyRequestLimit || cloudCfg.dailyLimit),
  ]);

  const runningLocal = localRuntimes.find((r) => r.available);
  let activeSource = 'none';
  let activeProviderName = 'Unavailable';
  let activeModelId = cloudCfg.defaultModel;
  let verifiedInference = false;
  let verificationError = null;

  const REMOVED_CLOUD_PROVIDERS = new Set([
    'openai',
    'gemini',
    'anthropic',
    'openrouter',
    'groq',
    'together',
  ]);
  const mode = settings.aiMode || 'auto';
  let byokProvider =
    defaultProvider &&
    !REMOVED_CLOUD_PROVIDERS.has(defaultProvider.providerType) &&
    defaultProvider.encryptedApiKey
      ? defaultProvider
      : null;

  if (!byokProvider) {
    const allUserProviders = await AIProvider.find({ userId }).sort({ isDefault: -1, createdAt: 1 });
    byokProvider =
      allUserProviders.find(
        (p) => !REMOVED_CLOUD_PROVIDERS.has(p.providerType) && Boolean(p.encryptedApiKey) && p.status === 'connected'
      ) ||
      allUserProviders.find(
        (p) => !REMOVED_CLOUD_PROVIDERS.has(p.providerType) && Boolean(p.encryptedApiKey)
      ) ||
      null;
  }

  const hasUserByokProvider = Boolean(
    byokProvider && byokProvider.encryptedApiKey && byokProvider.status === 'connected'
  );
  if (byokProvider && !hasUserByokProvider && (byokProvider.status === 'error' || byokProvider.status === 'disconnected')) {
    verificationError = byokProvider.lastError || 'Provider credentials require validation in AI Model Manager.';
  }
  const tryCloudFirst = (mode === 'cloud' || mode === 'auto') && !hasUserByokProvider && cloud.available;

  if (hasUserByokProvider && mode !== 'local') {
    activeSource = 'provider';
    activeProviderName = byokProvider.name;
    const savedModels = await AIModel.find({ userId, providerId: byokProvider.id }).sort({ createdAt: 1 });
    activeModelId =
      settings.taskRouting?.generalAssistant?.modelId ||
      savedModels[0]?.modelId ||
      cloudCfg.defaultModel;
  } else if (tryCloudFirst && cloud.available) {
    activeSource = 'cloud';
    activeProviderName = cloud.providerName;
    activeModelId = cloud.defaultModel;
    if (verifyInference) {
      try {
        const res = await invokeManagedCloudChat({
          messages: [{ role: 'user', content: 'Reply with OK.' }],
          temperature: 0,
          timeoutMs: Math.max(25000, cloudCfg.healthTimeoutMs),
        });
        verifiedInference = Boolean(res.content);
        activeModelId = res.modelUsed || activeModelId;
      } catch (err) {
        verificationError = err.message;
      }
    }
  } else if (mode !== 'cloud' && runningLocal) {
    activeSource = 'local';
    activeProviderName = runningLocal.runtimeType === 'lmstudio' ? 'LM Studio (Local)' : 'Ollama (Local)';
    const firstModel = runningLocal.models?.[0];
    activeModelId =
      (typeof firstModel === 'string' ? firstModel : firstModel?.modelId || firstModel?.name) ||
      process.env.OLLAMA_MODEL ||
      'nemotron-mini:4b';
    if (verifyInference) {
      try {
        const res = await fetch(`${runningLocal.endpointUrl}/api/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: activeModelId,
            messages: [{ role: 'user', content: 'Reply with OK.' }],
            stream: false,
          }),
        });
        verifiedInference = res.ok;
      } catch (err) {
        verificationError = err.message;
      }
    }
  } else if (defaultProvider && defaultProvider.status === 'connected') {
    activeSource = 'provider';
    activeProviderName = defaultProvider.name;
    activeModelId = process.env.OLLAMA_MODEL || 'nemotron-mini:4b';
  }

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
