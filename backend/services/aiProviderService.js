import AIProvider from '../models/AIProvider.js';
import AIModel from '../models/AIModel.js';
import UserAISetting from '../models/UserAISetting.js';
import {
  decryptSecret,
  encryptSecret,
  resolveAndValidateEndpoint,
} from '../utils/cryptoAndSsrf.js';
import { recordAiUsage } from './aiInitService.js';
import {
  getProviderAdapter,
  VALID_PROVIDER_TYPES,
  redactProviderKey,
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

function resolveProviderModel(provider, modelId) {
  if (['nemotron-mini:4b', OLLAMA_DEFAULT_MODEL].includes(modelId) && isNvidiaCloudUrl(provider.baseUrl)) {
    return getProviderAdapter(provider.providerType, provider.baseUrl).defaultModel;
  }
  return modelId;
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

export function providerRequiresKey(providerType, baseUrl) {
  return getProviderAdapter(providerType, baseUrl).requiresApiKey || isNvidiaCloudUrl(baseUrl) ||
    (providerType === 'custom' && !isLocalOrPrivateUrl(baseUrl));
}

function checkCredentialTransport(baseUrl, apiKey) {
  if (!apiKey) return;
  const endpoint = new URL(baseUrl);
  if (endpoint.protocol !== 'https:' && (process.env.NODE_ENV === 'production' || !isLocalOrPrivateUrl(baseUrl))) {
    throw new Error('Provider API keys require an HTTPS endpoint.');
  }
}

export async function ensureUserAIDefaults(userId) {
  const existingProviders = await AIProvider.find({ userId }).sort({ createdAt: 1 });
  let defaultProvider = existingProviders.find((provider) => provider.isDefault) || existingProviders[0];

  if (!defaultProvider && process.env.NODE_ENV !== 'production') {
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
    const defaultModelId = getProviderAdapter(defaultProvider?.providerType, defaultProvider?.baseUrl).defaultModel;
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
  }

  return { defaultProvider, settings };
}

/**
 * Sanitizes a provider record before sending to the frontend (never leaks API keys).
 */
export function serializeProvider(provider) {
  const plain = typeof provider.toJSON === 'function' ? provider.toJSON() : { ...provider };
  const hasApiKey = Boolean(plain.encryptedApiKey && decryptSecret(plain.encryptedApiKey));
  const execMode = plain.executionMode || 'backend';
  const isUnreachableLocalInProd =
    process.env.NODE_ENV === 'production' && execMode !== 'browser-direct' && isLocalOrPrivateUrl(plain.baseUrl);
  const missingKey = providerRequiresKey(plain.providerType, plain.baseUrl) && !hasApiKey;
  const verified = plain.status === 'connected' && Boolean(plain.verifiedModelId) && !missingKey;

  return {
    id: plain.id,
    name: plain.name,
    providerType: plain.providerType,
    baseUrl: plain.baseUrl,
    hasApiKey,
    maskedApiKey: hasApiKey ? '••••••••' : '',
    executionMode: execMode,
    isDefault: Boolean(plain.isDefault),
    status: isUnreachableLocalInProd || missingKey
      ? 'disconnected'
      : plain.status === 'connected' && !verified
      ? 'unknown'
      : plain.status || 'unknown',
    verifiedModelId: verified && !isUnreachableLocalInProd ? plain.verifiedModelId : null,
    lastCheckedAt: plain.lastCheckedAt || null,
    lastError: isUnreachableLocalInProd
      ? 'Local provider is unavailable from the deployed backend. Use Browser-Direct mode or a secure tunnel.'
      : missingKey
      ? 'Add your API key in AI Model Manager.'
      : ['error', 'disconnected'].includes(plain.status)
      ? 'The last inference failed. Test this provider in AI Model Manager for details.'
      : null,
    createdAt: plain.createdAt,
  };
}

/**
 * Tests connection to a provider using its official protocol adapter and discovers available models.
 */
export async function testProviderConnection({
  providerType, baseUrl, apiKey = null, modelId = null, timeoutMs = 20000,
}) {
  const adapter = getProviderAdapter(providerType, baseUrl);
  const targetUrl = baseUrl || adapter.defaultBaseUrl;
  if (providerRequiresKey(providerType, targetUrl) && !apiKey) {
    return { available: false, error: 'Add your API key in AI Model Manager.', models: [] };
  }
  try {
    checkCredentialTransport(targetUrl, apiKey);
  } catch (error) {
    return { available: false, error: error instanceof TypeError ? 'Invalid provider URL.' : error.message, models: [] };
  }

  const discovery = await adapter.testConnection({ baseUrl: targetUrl, apiKey, timeoutMs: Math.min(timeoutMs, 5000) });
  const selectedModel = resolveProviderModel(
    { providerType, baseUrl: targetUrl }, modelId || discovery.models[0]?.modelId || adapter.defaultModel
  );
  try {
    await adapter.chatCompletion({
      baseUrl: targetUrl, apiKey, modelId: selectedModel,
      messages: [{ role: 'user', content: 'Reply with only OK.' }],
      temperature: 0, timeoutMs, maxTokens: 128,
    });
  } catch (error) {
    return { available: false, error: redactProviderKey(error.message, apiKey), models: discovery.models };
  }
  const models = discovery.models.some((model) => model.modelId === selectedModel)
    ? discovery.models
    : [{ modelId: selectedModel, displayName: selectedModel, capabilities: inferModelCapabilities(selectedModel) }, ...discovery.models];
  return { available: true, error: null, models, verifiedModelId: selectedModel };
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
  const apiKey = provider.encryptedApiKey ? decryptSecret(provider.encryptedApiKey) : null;
  const baseUrl = provider.baseUrl || adapter.defaultBaseUrl;
  if (provider.encryptedApiKey && !apiKey) {
    throw new Error('The saved API key could not be decrypted. Re-enter it in AI Model Manager.');
  }
  if (!apiKey && providerRequiresKey(provider.providerType, baseUrl)) {
    throw new Error(
      `API key is missing for "${provider.name}". Please add your API key in AI Model Manager.`
    );
  }

  checkCredentialTransport(baseUrl, apiKey);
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
    content: redactProviderKey(result.content, apiKey),
    modelUsed: redactProviderKey(result.modelUsed, apiKey),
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
  const apiKey = provider.encryptedApiKey ? decryptSecret(provider.encryptedApiKey) : null;
  const baseUrl = provider.baseUrl || adapter.defaultBaseUrl;
  if (provider.encryptedApiKey && !apiKey) {
    throw new Error('The saved API key could not be decrypted. Re-enter it in AI Model Manager.');
  }
  if (!apiKey && providerRequiresKey(provider.providerType, baseUrl)) {
    throw new Error(
      `API key is missing for "${provider.name}". Please add your API key in AI Model Manager.`
    );
  }

  checkCredentialTransport(baseUrl, apiKey);
  const result = await adapter.streamChatCompletion({
    baseUrl,
    apiKey,
    modelId,
    messages,
    temperature,
    timeoutMs,
    onToken: apiKey ? undefined : onToken,
  });
  if (apiKey && result.content) onToken?.(redactProviderKey(result.content, apiKey));

  return {
    ...result,
    content: redactProviderKey(result.content, apiKey),
    modelUsed: redactProviderKey(result.modelUsed, apiKey),
    providerName: provider.name,
    providerType: provider.providerType,
  };
}

export async function resolveUserProvider(userId, settings, defaultProvider, {
  taskKey = 'generalAssistant', providerId = null, overrideModel = null,
} = {}) {
  const route = settings.taskRouting?.[taskKey];
  const requestedId = providerId ?? route?.providerId;
  const requested = requestedId == null ? null : await AIProvider.findOne({ id: requestedId, userId });
  if (providerId != null && (!requested || !VALID_PROVIDER_TYPES.includes(requested.providerType))) {
    throw new Error('The selected AI provider is unavailable for this account.');
  }

  let provider = requested || defaultProvider;
  const usable = (candidate) => candidate && VALID_PROVIDER_TYPES.includes(candidate.providerType) &&
    (!providerRequiresKey(candidate.providerType, candidate.baseUrl) || candidate.encryptedApiKey) &&
    (process.env.NODE_ENV !== 'production' || candidate.executionMode === 'browser-direct' ||
      !isLocalOrPrivateUrl(candidate.baseUrl));
  const legacyPlaceholder = provider && !provider.encryptedApiKey &&
    (isNvidiaCloudUrl(provider.baseUrl) ||
      (process.env.NODE_ENV === 'production' && isLocalOrPrivateUrl(provider.baseUrl) && provider.executionMode !== 'browser-direct'));
  if (providerId == null && (!provider || !VALID_PROVIDER_TYPES.includes(provider.providerType) || legacyPlaceholder)) {
    const providers = await AIProvider.find({ userId }).sort({ isDefault: -1, createdAt: 1 });
    provider = providers.find(usable) || (legacyPlaceholder && !isNvidiaCloudUrl(provider.baseUrl) ? provider : null);
  }
  if (!provider) return { provider: null, modelId: null };

  const adapter = getProviderAdapter(provider.providerType, provider.baseUrl);
  const routedModel = Number(route?.providerId) === Number(provider.id) ? route?.modelId : null;
  const requestedModel = overrideModel || routedModel;
  const savedModels = !requestedModel
    ? await AIModel.find({ userId, providerId: provider.id }).sort({ createdAt: 1 })
    : [];
  const modelId = requestedModel || provider.verifiedModelId || savedModels[0]?.modelId || adapter.defaultModel;
  return { provider, modelId: resolveProviderModel(provider, modelId) };
}

/** Stores the result only if the provider still has the configuration used for inference. */
export async function recordProviderInference(provider, modelId, error = null) {
  const status = error ? 'error' : 'connected';
  const verifiedModelId = error ? null : modelId;
  await AIProvider.updateMany({
    id: provider.id, userId: provider.userId, encryptedApiKey: provider.encryptedApiKey ?? null,
    providerType: provider.providerType, baseUrl: provider.baseUrl,
    executionMode: provider.executionMode || 'backend',
  }, { status, verifiedModelId, lastCheckedAt: new Date(), lastError: null });
}

export async function getUserProviderStatus(userId, { verifyInference = false } = {}) {
  if (!userId) return { provider: null, modelId: null, available: false, error: null };
  const { defaultProvider, settings } = await ensureUserAIDefaults(userId);
  const { provider, modelId } = await resolveUserProvider(userId, settings, defaultProvider);
  if (!provider) {
    return { provider: null, modelId: null, available: false, error: 'Add your provider in AI Model Manager.' };
  }
  const serialized = serializeProvider(provider);
  const isLocal = isLocalOrPrivateUrl(provider.baseUrl);
  if (settings.aiMode === (isLocal ? 'cloud' : 'local')) {
    return { provider: serialized, modelId, available: false, error: 'The selected provider does not match your AI mode.' };
  }
  if (verifyInference && provider.executionMode !== 'browser-direct') {
    try {
      await executeRoutedTask({ userId, messages: [{ role: 'user', content: 'Reply with only OK.' }], temperature: 0 });
      return { provider: serialized, modelId, available: true, error: null };
    } catch (error) {
      return { provider: serialized, modelId, available: false, error: error.message };
    }
  }
  const available = serialized.status === 'connected' && serialized.verifiedModelId === modelId;
  return { provider: serialized, modelId, available, error: available ? null : serialized.lastError };
}

export async function executeRoutedTask({
  userId, taskKey = 'generalAssistant', messages, temperature = 0.4,
  overrideModel = null, providerId = null, requiresImage = false, requiresDocument = false,
}) {
  if (!userId) {
    return invokeProviderChat({
      provider: { name: 'NVIDIA Nemotron (System Local)', providerType: 'nvidia-nemotron', baseUrl: OLLAMA_DEFAULT_URL },
      modelId: overrideModel || OLLAMA_DEFAULT_MODEL,
      messages, temperature, requiresImage, requiresDocument,
    });
  }

  const { defaultProvider, settings } = await ensureUserAIDefaults(userId);
  const { provider, modelId } = await resolveUserProvider(userId, settings, defaultProvider, { taskKey, providerId, overrideModel });
  if (!provider) {
    throw new Error('No AI provider is configured for your account. Add an API key in AI Model Manager to continue.');
  }
  if (provider.executionMode === 'browser-direct') {
    throw new Error('This provider is configured for Browser-Direct mode. Select a backend provider for this request.');
  }
  const isLocal = isLocalOrPrivateUrl(provider.baseUrl);
  if (isLocal && process.env.NODE_ENV === 'production') {
    throw new Error('This local provider is unavailable from the deployed backend. Configure a secure tunnel or a cloud provider.');
  }
  if (settings.aiMode === (isLocal ? 'cloud' : 'local')) {
    throw new Error('The selected provider does not match your AI mode.');
  }
  if (!isLocal && (requiresDocument || taskKey === 'wellnessJournal') && !settings.allowCloudForPrivateDocs) {
    throw new Error('Cloud AI is paused for private documents/journals by your privacy settings.');
  }
  const start = Date.now();
  let result;
  try {
    result = await invokeProviderChat({
      provider, modelId, messages, temperature, timeoutMs: settings.requestTimeoutMs || 45000,
      requiresImage, requiresDocument,
    });
  } catch (error) {
    await recordProviderInference(provider, modelId, error).catch(() => {});
    throw error;
  }
  await recordProviderInference(provider, modelId).catch(() => {});

  const executionSource = isLocal ? 'local' : 'cloud';
  await recordAiUsage({
    userId, taskKey, providerType: result.providerType, modelId: result.modelUsed, executionSource,
    latencyMs: Date.now() - start, success: true,
  });
  return { ...result, executionSource };
}

export { encryptSecret };
