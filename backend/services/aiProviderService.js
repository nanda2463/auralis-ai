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
import {
  getProviderAdapter,
  inferModelCapabilities as inferAdapterModelCapabilities,
} from './providers/adapters.js';

export const OLLAMA_DEFAULT_URL = process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434';
export const OLLAMA_DEFAULT_MODEL = process.env.OLLAMA_MODEL || 'nemotron-mini:4b';

export function isLocalOrPrivateUrl(urlStr = '') {
  try {
    const parsed = new URL(String(urlStr).trim());
    const host = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '0.0.0.0' ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return true;
    }
    const parts = host.split('.').map(Number);
    if (parts.length === 4 && parts.every((n) => Number.isInteger(n) && n >= 0 && n <= 255)) {
      const [a, b] = parts;
      if (a === 10 || a === 127 || a === 0) return true;
      if (a === 172 && b >= 16 && b <= 31) return true;
      if (a === 192 && b === 168) return true;
      if (a === 169 && b === 254) return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function isNvidiaCloudUrl(urlStr = '') {
  try {
    const parsed = new URL(String(urlStr).trim());
    return parsed.origin === 'https://integrate.api.nvidia.com' && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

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
  return inferAdapterModelCapabilities(modelId);
}

/**
 * Ensures a default NVIDIA Nemotron provider & user AI settings exist for the user.
 * In production with NVIDIA Cloud configured, defaults to NVIDIA Nemotron Cloud
 * and prevents stale localhost providers from overriding the cloud default.
 */
export async function ensureUserAIDefaults(userId) {
  const isProd = process.env.NODE_ENV === 'production';
  const cloudConfigured = isManagedCloudConfigured();
  const cloudCfg = getCloudConfig();
  const existingProviders = await AIProvider.find({ userId }).sort({ createdAt: 1 });
  let defaultProvider = existingProviders.find((p) => p.isDefault) || existingProviders[0];

  if (cloudConfigured && (isProd || !defaultProvider)) {
    // Demote any stale localhost/private backend default provider in production
    if (
      isProd && defaultProvider &&
      defaultProvider.executionMode !== 'browser-direct' &&
      isLocalOrPrivateUrl(defaultProvider.baseUrl)
    ) {
      await AIProvider.updateMany({ userId, isDefault: true }, { isDefault: false });
      defaultProvider = existingProviders.find(
        (p) => !isLocalOrPrivateUrl(p.baseUrl) && p.executionMode === 'backend'
      );
    }

    if (!defaultProvider) {
      let cloudProvider = existingProviders.find((p) => isNvidiaCloudUrl(p.baseUrl));
      if (!cloudProvider) {
        cloudProvider = await AIProvider.create({
          userId,
          name: 'NVIDIA Nemotron Cloud',
          providerType: 'nvidia-nemotron',
          baseUrl: cloudCfg.apiUrl,
          encryptedApiKey: null,
          executionMode: 'backend',
          isDefault: true,
          status: 'unknown',
        });

        await AIModel.create({
          userId,
          providerId: cloudProvider.id,
          modelId: cloudCfg.defaultModel,
          displayName: `NVIDIA Nemotron (${cloudCfg.defaultModel})`,
          capabilities: inferModelCapabilities(cloudCfg.defaultModel),
          contextLength: 32768,
          isAvailable: true,
        });
      } else {
        cloudProvider.isDefault = true;
        await cloudProvider.save();
      }
      defaultProvider = cloudProvider;
    }
  } else if (!defaultProvider && !isProd) {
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
    const defaultModelId =
      isProd && cloudConfigured ? cloudCfg.defaultModel : OLLAMA_DEFAULT_MODEL;
    const initialRouting = defaultProvider
      ? {
          generalAssistant: { providerId: defaultProvider.id, modelId: defaultModelId },
          studyAssistant: { providerId: defaultProvider.id, modelId: defaultModelId },
          documentAnalysis: { providerId: defaultProvider.id, modelId: defaultModelId },
          wellnessJournal: { providerId: defaultProvider.id, modelId: defaultModelId },
          facialExplanations: { providerId: defaultProvider.id, modelId: defaultModelId },
        }
      : {};
    settings = await UserAISetting.create({
      userId,
      taskRouting: initialRouting,
      allowFallback: false,
      requestTimeoutMs: 45000,
    });
  } else if (isProd && cloudConfigured && settings.taskRouting) {
    // Re-point any stale local-provider task routes to the cloud default provider
    const localIds = new Set(
      existingProviders
        .filter((p) => p.executionMode !== 'browser-direct' && isLocalOrPrivateUrl(p.baseUrl))
        .map((p) => Number(p.id))
    );
    if (localIds.size > 0) {
      let updated = false;
      const nextRouting = { ...settings.taskRouting };
      for (const key of TASK_KEYS) {
        const route = nextRouting[key];
        if (route && localIds.has(Number(route.providerId))) {
          nextRouting[key] = {
            providerId: defaultProvider.id,
            modelId:
              route.modelId === OLLAMA_DEFAULT_MODEL
                ? cloudCfg.defaultModel
                : route.modelId || cloudCfg.defaultModel,
          };
          updated = true;
        }
      }
      if (updated) {
        settings.taskRouting = nextRouting;
        await settings.save();
      }
    }
  }

  return { defaultProvider, settings };
}

/**
 * Sanitizes a provider record before sending to the frontend (never leaks API keys).
 */
export function serializeProvider(provider) {
  const plain = typeof provider.toJSON === 'function' ? provider.toJSON() : { ...provider };
  const decrypted = plain.encryptedApiKey ? decryptSecret(plain.encryptedApiKey) : null;
  const isProd = process.env.NODE_ENV === 'production';
  const execMode = plain.executionMode || 'backend';
  const isUnreachableLocalInProd =
    isProd && execMode !== 'browser-direct' && isLocalOrPrivateUrl(plain.baseUrl);
  const usesServerKey = Boolean(!decrypted && isNvidiaCloudUrl(plain.baseUrl) && isManagedCloudConfigured());

  return {
    id: plain.id,
    name: plain.name,
    providerType: plain.providerType,
    baseUrl: plain.baseUrl,
    hasApiKey: Boolean(decrypted) || usesServerKey,
    maskedApiKey: decrypted
      ? maskSecret(decrypted)
      : usesServerKey
      ? 'Server NVIDIA_API_KEY'
      : '',
    executionMode: execMode,
    isDefault: Boolean(plain.isDefault),
    status: isUnreachableLocalInProd ? 'disconnected' : plain.status || 'unknown',
    lastCheckedAt: plain.lastCheckedAt || null,
    lastError: isUnreachableLocalInProd
      ? 'Local provider (localhost/LAN) is unavailable from the deployed backend. Use Browser-Direct mode, a secure tunnel, or NVIDIA Nemotron Cloud.'
      : plain.lastError || null,
    createdAt: plain.createdAt,
  };
}

/**
 * Tests connection to a provider using its official protocol adapter and discovers available models.
 */
export async function testProviderConnection({ providerType, baseUrl, apiKey = null, timeoutMs = 8000 }) {
  const adapter = getProviderAdapter(providerType, baseUrl);
  const targetUrl = baseUrl || adapter.defaultBaseUrl;
  const effectiveApiKey =
    apiKey ||
    (isNvidiaCloudUrl(targetUrl) && isManagedCloudConfigured() ? getCloudConfig().apiKey : null);

  return adapter.testConnection({
    baseUrl: targetUrl,
    apiKey: effectiveApiKey,
    timeoutMs,
  });
}

/**
 * Executes chat completion against a specific provider configuration via its adapter.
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
  const caps = inferModelCapabilities(modelId);
  if (requiresImage && !caps.imageUnderstanding) {
    throw new Error(
      `Model "${modelId}" does not support image/vision understanding. Please route this task to a vision-capable model.`
    );
  }
  if (requiresDocument && !caps.documentProcessing) {
    throw new Error(`Model "${modelId}" does not support document processing.`);
  }

  const adapter = getProviderAdapter(provider.providerType, provider.baseUrl);
  const decryptedKey = provider.encryptedApiKey ? decryptSecret(provider.encryptedApiKey) : null;
  const baseUrl = provider.baseUrl || adapter.defaultBaseUrl;
  const apiKey =
    decryptedKey || (isNvidiaCloudUrl(baseUrl) && isManagedCloudConfigured() ? getCloudConfig().apiKey : null);

  if (!apiKey && (adapter.requiresApiKey || isNvidiaCloudUrl(baseUrl))) {
    throw new Error(
      `API key is missing for "${provider.name}". Please add your API key in AI Model Manager.`
    );
  }

  const result = await adapter.chatCompletion({
    baseUrl,
    apiKey,
    modelId,
    messages,
    temperature,
    timeoutMs,
  });

  return {
    ...result,
    providerName: provider.name,
    providerType: provider.providerType,
  };
}

/**
 * Streams chat completion tokens from a provider configuration via its adapter.
 */
export async function streamProviderChat({
  provider,
  modelId,
  messages,
  temperature = 0.4,
  timeoutMs = 60000,
  onToken,
}) {
  const adapter = getProviderAdapter(provider.providerType, provider.baseUrl);
  const decryptedKey = provider.encryptedApiKey ? decryptSecret(provider.encryptedApiKey) : null;
  const baseUrl = provider.baseUrl || adapter.defaultBaseUrl;
  const apiKey =
    decryptedKey || (isNvidiaCloudUrl(baseUrl) && isManagedCloudConfigured() ? getCloudConfig().apiKey : null);

  if (!apiKey && (adapter.requiresApiKey || isNvidiaCloudUrl(baseUrl))) {
    throw new Error(
      `API key is missing for "${provider.name}". Please add your API key in AI Model Manager.`
    );
  }

  const result = await adapter.streamChatCompletion({
    baseUrl,
    apiKey,
    modelId,
    messages,
    temperature,
    timeoutMs,
    onToken,
  });

  return {
    ...result,
    providerName: provider.name,
    providerType: provider.providerType,
  };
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
  providerId = null,
  requiresImage = false,
  requiresDocument = false,
}) {
  // System/unauthenticated fallback when userId is not present
  if (!userId) {
    if (isManagedCloudConfigured()) {
      return invokeManagedCloudChat({
        messages,
        temperature,
        timeoutMs: 45000,
        modelOverride: overrideModel,
      });
    }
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
    if (!cloudConfigured) {
      throw new Error(
        'No AI provider is configured for your account. Add an API key in AI Model Manager to continue.'
      );
    }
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

  const REMOVED_CLOUD_PROVIDERS = new Set([
    'openai',
    'gemini',
    'anthropic',
    'openrouter',
    'groq',
    'together',
  ]);

  // Resolve user's selected provider for this task (explicit override -> taskRouting -> defaultProvider -> any saved BYOK key)
  const routeCfg = settings.taskRouting?.[taskKey] || {};
  let selectedProvider =
    defaultProvider && !REMOVED_CLOUD_PROVIDERS.has(defaultProvider.providerType)
      ? defaultProvider
      : null;
  if (providerId === 'managed-cloud') {
    if (mode === 'local') throw new Error('Select cloud mode to use NVIDIA Cloud.');
    return tryCloud();
  }
  const requestedProviderId = providerId || routeCfg.providerId;
  if (requestedProviderId) {
    const found = await AIProvider.findOne({ id: requestedProviderId, userId });
    if (providerId && (!found || REMOVED_CLOUD_PROVIDERS.has(found.providerType))) throw new Error('Selected provider is unavailable. Choose a provider in AI Model Manager.');
    if (found && !REMOVED_CLOUD_PROVIDERS.has(found.providerType)) {
      selectedProvider = found;
    }
  }

  const isPlaceholderWithoutKey = (p) =>
    Boolean(p && isNvidiaCloudUrl(p.baseUrl) && !p.encryptedApiKey);

  if (!selectedProvider || isPlaceholderWithoutKey(selectedProvider)) {
    const userProviders = await AIProvider.find({ userId }).sort({ isDefault: -1, createdAt: 1 });
    const isProd = process.env.NODE_ENV === 'production';
    const byokCandidate =
      userProviders.find(
        (p) =>
          !REMOVED_CLOUD_PROVIDERS.has(p.providerType) &&
          p.encryptedApiKey &&
          p.status === 'connected' &&
          (!isProd || p.executionMode === 'browser-direct' || !isLocalOrPrivateUrl(p.baseUrl))
      ) ||
      userProviders.find(
        (p) =>
          !REMOVED_CLOUD_PROVIDERS.has(p.providerType) &&
          p.encryptedApiKey &&
          (!isProd || p.executionMode === 'browser-direct' || !isLocalOrPrivateUrl(p.baseUrl))
      );
    if (byokCandidate) {
      selectedProvider = byokCandidate;
    }
  }

  const tryLocalOrConfiguredProvider = async () => {
    const targetProvider = selectedProvider;

    if (!targetProvider) {
      throw new Error(
        'No AI provider is configured for your account. Add an API key in AI Model Manager to continue.'
      );
    }

    if (
      process.env.NODE_ENV === 'production' &&
      targetProvider.executionMode !== 'browser-direct' &&
      isLocalOrPrivateUrl(targetProvider.baseUrl)
    ) {
      throw new Error(
        `Local provider "${targetProvider.name}" (${targetProvider.baseUrl}) is unavailable from the deployed backend. Configure a cloud BYOK provider or Browser-Direct mode / a secure tunnel.`
      );
    }

    const adapter = getProviderAdapter(targetProvider.providerType, targetProvider.baseUrl);
    const cloudCfg = getCloudConfig();
    const isTargetNvidiaCloud = isNvidiaCloudUrl(targetProvider.baseUrl);
    const fallbackModelForProvider = isTargetNvidiaCloud ? cloudCfg.defaultModel : adapter.defaultModel;
    const rawTargetModel = overrideModel || routeCfg.modelId || fallbackModelForProvider;
    const targetModelId =
      isTargetNvidiaCloud && rawTargetModel === OLLAMA_DEFAULT_MODEL
        ? cloudCfg.defaultModel
        : rawTargetModel;

    let res;
    try {
      res = await invokeProviderChat({
        provider: targetProvider,
        modelId: targetModelId,
        messages,
        temperature,
        timeoutMs,
        requiresImage,
        requiresDocument,
      });
    } catch (err) {
      if (
        targetProvider.id &&
        typeof targetProvider.save === 'function' &&
        /401|403|invalid api key|unauthorized|api key is missing/i.test(String(err?.message || ''))
      ) {
        targetProvider.status = 'error';
        targetProvider.lastCheckedAt = new Date();
        targetProvider.lastError = String(err.message).slice(0, 490);
        await targetProvider.save().catch(() => {});
      }
      throw err;
    }

    if (
      targetProvider.id &&
      typeof targetProvider.save === 'function' &&
      (targetProvider.status !== 'connected' || targetProvider.lastError)
    ) {
      targetProvider.status = 'connected';
      targetProvider.lastCheckedAt = new Date();
      targetProvider.lastError = null;
      await targetProvider.save().catch(() => {});
    }
    const execSource = isLocalOrPrivateUrl(targetProvider.baseUrl) ? 'local' : 'cloud';
    await recordAiUsage({
      userId,
      taskKey,
      providerType: res.providerType,
      modelId: res.modelUsed,
      executionSource: execSource,
      latencyMs: Date.now() - start,
      success: true,
    });
    return { ...res, executionSource: execSource };
  };

  const isSelectedUserCloudProvider =
    selectedProvider &&
    !isLocalOrPrivateUrl(selectedProvider.baseUrl) &&
    !isPlaceholderWithoutKey(selectedProvider);

  if (providerId && selectedProvider) {
    if (mode === 'local' && !isLocalOrPrivateUrl(selectedProvider.baseUrl)) throw new Error('Cloud provider selected in local mode.');
    if (!isLocalOrPrivateUrl(selectedProvider.baseUrl) && !cloudPermittedForTask) throw new Error('Cloud processing is disabled for this task.');
    return tryLocalOrConfiguredProvider();
  }

  // Route according to aiMode: 'cloud' | 'local' | 'auto'
  // Never silently fall back to another provider.
  if (mode === 'cloud') {
    if (isSelectedUserCloudProvider) {
      if (!cloudPermittedForTask) {
        throw new Error(
          'Cloud AI is paused for private documents/journals by your privacy settings. Enable Local AI or allow Cloud processing in AI Settings.'
        );
      }
      return await tryLocalOrConfiguredProvider();
    }
    return await tryCloud();
  }

  if (mode === 'local') {
    return await tryLocalOrConfiguredProvider();
  }

  // 'auto': Use user's configured BYOK cloud provider first; otherwise optional Managed Cloud AI
  if (isSelectedUserCloudProvider) {
    if (!cloudPermittedForTask) {
      throw new Error(
        'Cloud AI is paused for private documents/journals by your privacy settings. Enable Local AI or allow Cloud processing in AI Settings.'
      );
    }
    return await tryLocalOrConfiguredProvider();
  }

  if (cloudConfigured && cloudPermittedForTask && !quota.exceeded) {
    return await tryCloud();
  }

  return await tryLocalOrConfiguredProvider();
}

export { encryptSecret };
