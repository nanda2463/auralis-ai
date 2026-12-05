import AIProvider from '../models/AIProvider.js';
import AIModel from '../models/AIModel.js';
import UserAISetting from '../models/UserAISetting.js';
import {
  decryptSecret,
  encryptSecret,
  maskSecret,
  resolveAndValidateEndpoint,
} from '../utils/cryptoAndSsrf.js';
import {
  isManagedCloudConfigured,
  invokeManagedCloudChat,
  checkUserDailyQuota,
  recordAiUsage,
  getCloudConfig,
  CLOUD_DAILY_LIMIT,
} from './aiInitService.js';

export const OLLAMA_DEFAULT_URL = process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434';
export const OLLAMA_DEFAULT_MODEL = process.env.OLLAMA_MODEL || 'nemotron-mini:4b';

export const TASK_KEYS = [
  'generalAssistant',
  'studyAssistant',
  'documentAnalysis',
  'wellnessJournal',
  'facialExplanations',
];

export const DEFAULT_CAPABILITIES = {
  textGeneration: true,
  imageUnderstanding: false,
  documentProcessing: true,
  structuredOutput: true,
  toolCalling: false,
};

export function inferModelCapabilities(modelId = '') {
  const lower = String(modelId).toLowerCase();
  const isVision =
    lower.includes('vision') ||
    lower.includes('llava') ||
    lower.includes('vl') ||
    lower.includes('gpt-4o') ||
    lower.includes('claude-3') ||
    lower.includes('gemini');
  const isToolCapable =
    lower.includes('gpt-4') ||
    lower.includes('qwen') ||
    lower.includes('nemotron') ||
    lower.includes('llama3.1') ||
    lower.includes('llama3.2') ||
    lower.includes('mistral');

  return {
    textGeneration: true,
    imageUnderstanding: isVision,
    documentProcessing: true,
    structuredOutput: true,
    toolCalling: isToolCapable,
  };
}

/**
 * Ensures a default NVIDIA Nemotron provider & user AI settings exist for the user.
 */
export async function ensureUserAIDefaults(userId) {
  const existingProviders = await AIProvider.find({ userId }).sort({ createdAt: 1 });
  let defaultProvider = existingProviders.find((p) => p.isDefault) || existingProviders[0];

  if (!defaultProvider) {
    defaultProvider = await AIProvider.create({
      userId,
      name: 'NVIDIA Nemotron (Default Local)',
      providerType: 'nvidia-nemotron',
      baseUrl: OLLAMA_DEFAULT_URL,
      encryptedApiKey: null,
      executionMode: 'backend',
      isDefault: true,
      status: 'unknown',
    });

    await AIModel.create({
      userId,
      providerId: defaultProvider.id,
      modelId: OLLAMA_DEFAULT_MODEL,
      displayName: 'NVIDIA Nemotron Mini 4B',
      capabilities: inferModelCapabilities(OLLAMA_DEFAULT_MODEL),
      contextLength: 8192,
      isAvailable: true,
    });
  }

  let settings = await UserAISetting.findOne({ userId });
  if (!settings) {
    settings = await UserAISetting.create({
      userId,
      taskRouting: {
        generalAssistant: { providerId: defaultProvider.id, modelId: OLLAMA_DEFAULT_MODEL },
        studyAssistant: { providerId: defaultProvider.id, modelId: OLLAMA_DEFAULT_MODEL },
        documentAnalysis: { providerId: defaultProvider.id, modelId: OLLAMA_DEFAULT_MODEL },
        wellnessJournal: { providerId: defaultProvider.id, modelId: OLLAMA_DEFAULT_MODEL },
        facialExplanations: { providerId: defaultProvider.id, modelId: OLLAMA_DEFAULT_MODEL },
      },
      allowFallback: false,
      requestTimeoutMs: 45000,
    });
  }

  return { defaultProvider, settings };
}

/**
 * Sanitizes a provider record before sending to the frontend (never leaks API keys).
 */
export function serializeProvider(provider) {
  const plain = typeof provider.toJSON === 'function' ? provider.toJSON() : { ...provider };
  const decrypted = plain.encryptedApiKey ? decryptSecret(plain.encryptedApiKey) : null;
  return {
    id: plain.id,
    name: plain.name,
    providerType: plain.providerType,
    baseUrl: plain.baseUrl,
    hasApiKey: Boolean(decrypted),
    maskedApiKey: decrypted ? maskSecret(decrypted) : '',
    executionMode: plain.executionMode || 'backend',
    isDefault: Boolean(plain.isDefault),
    status: plain.status || 'unknown',
    lastCheckedAt: plain.lastCheckedAt || null,
    lastError: plain.lastError || null,
    createdAt: plain.createdAt,
  };
}

/**
 * Tests connection to a provider and discovers available models.
 */
export async function testProviderConnection({ providerType, baseUrl, apiKey = null, timeoutMs = 6000 }) {
  const ssrfCheck = await resolveAndValidateEndpoint(baseUrl, {
    allowLocal: process.env.NODE_ENV !== 'production',
  });
  if (!ssrfCheck.valid) {
    return {
      available: false,
      error: ssrfCheck.reason,
      isLocalEndpoint: Boolean(ssrfCheck.isLocalEndpoint),
      models: [],
    };
  }

  const normalizedUrl = ssrfCheck.normalizedUrl;
  const isOllamaLike = providerType === 'ollama' || providerType === 'nvidia-nemotron';
  const probeUrl = isOllamaLike ? `${normalizedUrl}/api/tags` : `${normalizedUrl}/v1/models`;

  const headers = { 'Content-Type': 'application/json' };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const res = await fetch(probeUrl, { method: 'GET', headers, signal: controller.signal });
    clearTimeout(timer);

    if (!res.ok) {
      return {
        available: false,
        error: `Endpoint returned HTTP ${res.status}`,
        models: [],
      };
    }

    const data = await res.json().catch(() => ({}));
    let discovered = [];
    if (isOllamaLike && Array.isArray(data.models)) {
      discovered = data.models.map((m) => ({
        modelId: m.name,
        displayName: m.name,
        capabilities: inferModelCapabilities(m.name),
        contextLength: 8192,
      }));
    } else if (Array.isArray(data.data)) {
      discovered = data.data.map((m) => ({
        modelId: m.id,
        displayName: m.id,
        capabilities: inferModelCapabilities(m.id),
        contextLength: 16384,
      }));
    }

    return {
      available: true,
      error: null,
      normalizedUrl,
      models: discovered,
    };
  } catch (err) {
    return {
      available: false,
      error: err.name === 'AbortError' ? 'Connection timed out' : err.message,
      models: [],
    };
  }
}

/**
 * Executes chat completion against a specific provider configuration.
 */
export async function invokeProviderChat({
  provider,
  modelId,
  messages,
  temperature = 0.4,
  timeoutMs = 45000,
  requiresImage = false,
  requiresDocument = false,
}) {
  const ssrfCheck = await resolveAndValidateEndpoint(provider.baseUrl, {
    allowLocal: process.env.NODE_ENV !== 'production',
  });
  if (!ssrfCheck.valid) {
    throw new Error(ssrfCheck.reason);
  }

  // Capability enforcement: never send image/video to text-only models
  const caps = inferModelCapabilities(modelId);
  if (requiresImage && !caps.imageUnderstanding) {
    throw new Error(
      `Model "${modelId}" does not support image/vision understanding. Please route this task to a vision-capable model.`
    );
  }
  if (requiresDocument && !caps.documentProcessing) {
    throw new Error(`Model "${modelId}" does not support document processing.`);
  }

  const apiKey = provider.encryptedApiKey ? decryptSecret(provider.encryptedApiKey) : null;
  const baseUrl = ssrfCheck.normalizedUrl;
  const isOllamaLike =
    provider.providerType === 'ollama' || provider.providerType === 'nvidia-nemotron';

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    if (isOllamaLike) {
      const res = await fetch(`${baseUrl}/api/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
        },
        body: JSON.stringify({
          model: modelId,
          messages,
          stream: false,
          options: { temperature },
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(`Provider "${provider.name}" HTTP ${res.status}: ${text.slice(0, 160)}`);
      }
      const data = await res.json();
      const content = data.message?.content || data.response || '';
      if (!content.trim()) throw new Error(`Provider "${provider.name}" returned an empty response.`);
      return {
        content: content.trim(),
        providerName: provider.name,
        providerType: provider.providerType,
        modelUsed: modelId,
      };
    }

    // OpenAI-compatible / LM Studio / Custom /v1/chat/completions
    const endpoint = baseUrl.endsWith('/v1')
      ? `${baseUrl}/chat/completions`
      : `${baseUrl}/v1/chat/completions`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
      body: JSON.stringify({
        model: modelId,
        messages,
        temperature,
        stream: false,
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`Provider "${provider.name}" HTTP ${res.status}: ${text.slice(0, 160)}`);
    }

    const data = await res.json();
    const content = data.choices?.[0]?.message?.content || '';
    if (!content.trim()) throw new Error(`Provider "${provider.name}" returned an empty response.`);

    return {
      content: content.trim(),
      providerName: provider.name,
      providerType: provider.providerType,
      modelUsed: data.model || modelId,
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Resolves the routed provider & model for a given user + task, with optional configured fallback.
 * Never silently pretends another model was used.
 */
export async function executeRoutedTask({
  userId,
  taskKey = 'generalAssistant',
  messages,
  temperature = 0.4,
  overrideModel = null,
  requiresImage = false,
  requiresDocument = false,
}) {
  // System/unauthenticated fallback when userId is not present
  if (!userId) {
    const sysProvider = {
      name: 'NVIDIA Nemotron (System Default)',
      providerType: 'nvidia-nemotron',
      baseUrl: OLLAMA_DEFAULT_URL,
      encryptedApiKey: null,
    };
    return invokeProviderChat({
      provider: sysProvider,
      modelId: overrideModel || OLLAMA_DEFAULT_MODEL,
      messages,
      temperature,
      requiresImage,
      requiresDocument,
    });
  }

  const { defaultProvider, settings } = await ensureUserAIDefaults(userId);
  const mode = settings.aiMode || 'auto';
  const isPrivateContent = Boolean(requiresDocument || taskKey === 'wellnessJournal');
  const cloudPermittedForTask = !isPrivateContent || Boolean(settings.allowCloudForPrivateDocs);
  const cloudConfigured = isManagedCloudConfigured();

  // Check per-user daily quota before cloud inference
  const quota = await checkUserDailyQuota(userId, settings.dailyRequestLimit || CLOUD_DAILY_LIMIT);
  const timeoutMs = settings.requestTimeoutMs || 45000;
  const start = Date.now();

  const tryCloud = async () => {
    if (!cloudConfigured) throw new Error('Managed Cloud AI is not configured on this server.');
    if (!cloudPermittedForTask) {
      throw new Error(
        'Cloud AI is paused for private documents/journals by your privacy settings. Enable Local AI or allow Cloud processing in AI Settings.'
      );
    }
    if (quota.exceeded) {
      throw new Error(`Daily AI usage limit reached (${quota.limit} requests/24h).`);
    }
    const cloudCfg = getCloudConfig();
    // Do not send stale local Ollama default tags (e.g. nemotron-mini:4b) as Cloud model overrides
    const cloudModelOverride =
      overrideModel &&
      !(overrideModel === OLLAMA_DEFAULT_MODEL && cloudCfg.defaultModel !== OLLAMA_DEFAULT_MODEL)
        ? overrideModel
        : null;
    const res = await invokeManagedCloudChat({
      messages,
      temperature,
      timeoutMs,
      modelOverride: cloudModelOverride,
    });
    await recordAiUsage({
      userId,
      taskKey,
      providerType: res.providerType,
      modelId: res.modelUsed,
      executionSource: 'cloud',
      promptTokens: res.promptTokens,
      completionTokens: res.completionTokens,
      latencyMs: res.latencyMs,
      success: true,
      fallbackUsed: Boolean(res.fallbackUsed),
    });
    return res;
  };

  const tryLocalOrConfiguredProvider = async () => {
    const routeCfg = settings.taskRouting?.[taskKey] || {};
    let targetProvider = defaultProvider;
    if (routeCfg.providerId) {
      const found = await AIProvider.findOne({ id: routeCfg.providerId, userId });
      if (found) targetProvider = found;
    }
    const targetModelId = overrideModel || routeCfg.modelId || OLLAMA_DEFAULT_MODEL;
    const res = await invokeProviderChat({
      provider: targetProvider,
      modelId: targetModelId,
      messages,
      temperature,
      timeoutMs,
      requiresImage,
      requiresDocument,
    });
    await recordAiUsage({
      userId,
      taskKey,
      providerType: res.providerType,
      modelId: res.modelUsed,
      executionSource: 'local',
      latencyMs: Date.now() - start,
      success: true,
    });
    return { ...res, executionSource: 'local' };
  };

  // Route according to aiMode: 'cloud' | 'local' | 'auto'
  if (mode === 'cloud') {
    return await tryCloud();
  }

  if (mode === 'local') {
    try {
      return await tryLocalOrConfiguredProvider();
    } catch (localErr) {
      if (settings.allowFallback && cloudConfigured && cloudPermittedForTask && !quota.exceeded) {
        const fb = await tryCloud();
        return { ...fb, fallbackUsed: true, primaryError: localErr.message };
      }
      throw localErr;
    }
  }

  // 'auto': Prefer Managed Cloud AI when configured & permitted, else local provider
  if (cloudConfigured && cloudPermittedForTask && !quota.exceeded) {
    try {
      return await tryCloud();
    } catch (cloudErr) {
      if (settings.allowFallback) {
        const fb = await tryLocalOrConfiguredProvider();
        return { ...fb, fallbackUsed: true, primaryError: cloudErr.message };
      }
      throw cloudErr;
    }
  }

  return await tryLocalOrConfiguredProvider();
}

export { encryptSecret };
