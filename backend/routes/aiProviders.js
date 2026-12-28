import { registerProvider } from '../src/db/schema.js';
import express from 'express';
import rateLimit from 'express-rate-limit';
import { protect } from '../middleware/auth.js';
import AIProvider from '../models/AIProvider.js';
import AIModel from '../models/AIModel.js';
import UserAISetting from '../models/UserAISetting.js';
import {
  ensureUserAIDefaults,
  serializeProvider,
  testProviderConnection,
  inferModelCapabilities,
  isLocalOrPrivateUrl,
  providerRequiresKey,
  recordProviderInference,
  resolveUserProvider,
  TASK_KEYS,
} from '../services/aiProviderService.js';
import {
  encryptSecret,
  decryptSecret,
  resolveAndValidateEndpoint,
} from '../utils/cryptoAndSsrf.js';

import {
  VALID_PROVIDER_TYPES,
  getProviderAdapter,
  getSupportedProvidersCatalog,
} from '../services/providers/adapters.js';

const syncDefaultTaskRouting = async (userId, providerId, modelId) => {
  const { settings } = await ensureUserAIDefaults(userId);
  const nextRouting = { ...(settings.taskRouting || {}) };
  for (const key of TASK_KEYS) {
    nextRouting[key] = {
      providerId,
      modelId: modelId || nextRouting[key]?.modelId || 'nvidia/nemotron-3-ultra-550b-a55b',
    };
  }
  settings.taskRouting = nextRouting;
  await settings.save();
};

const router = express.Router();

const providerTestLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    code: 'PROVIDER_TEST_RATE_LIMIT',
    message: 'Too many provider connection tests. Please wait a minute and try again.',
  },
});

/**
 * @route   GET /api/ai-providers
 * @desc    List user's AI providers, models, and task routing settings
 * @access  Private
 */
const REMOVED_CLOUD_PROVIDERS = new Set([
  'openai',
  'gemini',
  'anthropic',
  'openrouter',
  'groq',
  'together',
]);

const listProvidersHandler = async (req, res) => {
  try {
    const [{ settings, defaultProvider }, allProviders, allModels] = await Promise.all([
      ensureUserAIDefaults(req.userId),
      AIProvider.find({ userId: req.userId }).sort({ isDefault: -1, createdAt: 1 }),
      AIModel.find({ userId: req.userId }).sort({ createdAt: 1 }),
    ]);

    const providers = allProviders.filter((p) => !REMOVED_CLOUD_PROVIDERS.has(p.providerType));
    const activeProviderIds = new Set(providers.map((p) => p.id));
    const models = allModels.filter((m) => activeProviderIds.has(m.providerId));

    const selection = await resolveUserProvider(req.userId, settings, defaultProvider);
    const publicProviders = providers.map(serializeProvider);
    const cloudProvider = settings.aiMode !== 'local' && publicProviders.find((provider) =>
      provider.id === selection.provider?.id && !isLocalOrPrivateUrl(provider.baseUrl)
    );
    const cloudStatus = {
      configured: Boolean(cloudProvider?.hasApiKey),
      available: Boolean(cloudProvider?.verifiedModelId && cloudProvider.verifiedModelId === selection.modelId),
      providerName: cloudProvider?.name || 'Cloud BYOK',
      defaultModel: cloudProvider ? selection.modelId : null,
    };

    res.json({
      success: true,
      data: {
        providers: publicProviders,
        models: models.map((model) => ({
          ...(typeof model.toJSON === 'function' ? model.toJSON() : model.get()),
          isAvailable: publicProviders.some((provider) =>
            provider.id === model.providerId && provider.verifiedModelId === model.modelId
          ),
        })),
        cloudStatus,
        selection: { providerId: selection.provider?.id ?? null, modelId: selection.modelId },
        settings: {
          aiMode: settings.aiMode || 'auto',
          allowCloudForPrivateDocs: Boolean(settings.allowCloudForPrivateDocs),
          taskRouting: settings.taskRouting,
          allowFallback: Boolean(settings.allowFallback),
          requestTimeoutMs: settings.requestTimeoutMs || 45000,
        },
        isProductionDeployment: process.env.NODE_ENV === 'production',
        supportedProviders: getSupportedProvidersCatalog(),
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Unable to load AI providers.' });
  }
};

router.get('/', protect, listProvidersHandler);
router.get('/configurations', protect, listProvidersHandler);

/**
 * @route   POST /api/ai-providers/probe
 * @desc    Test an arbitrary endpoint configuration (SSRF-guarded) before saving
 * @access  Private
 */
const probeProviderHandler = async (req, res) => {
  try {
    const { providerType = 'ollama', provider, baseUrl, apiKey, manualModelId } = req.body || {};
    const resolvedType = provider || providerType;
    if (!VALID_PROVIDER_TYPES.includes(resolvedType)) {
      return res.status(400).json({ success: false, message: 'Invalid provider type.' });
    }
    if (!baseUrl || !String(baseUrl).trim()) {
      return res.status(400).json({ success: false, message: 'Base endpoint URL is required.' });
    }
    const probe = await testProviderConnection({
      providerType: resolvedType,
      baseUrl: String(baseUrl).trim(),
      apiKey: apiKey ? String(apiKey).trim() : null,
      modelId: String(manualModelId || '').trim().slice(0, 180) || null,
    });
    res.json({ success: true, data: probe });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to test provider endpoint.' });
  }
};

router.post('/probe', protect, providerTestLimiter, probeProviderHandler);
router.post('/test', protect, providerTestLimiter, probeProviderHandler);

/**
 * @route   POST /api/ai-providers
 * @desc    Add a new AI provider for the authenticated user
 * @access  Private
 */
function saveFailure(res, error, stage) {
  const dbCode = error?.original?.code || error?.parent?.code;
  const schema = ['ER_BAD_FIELD_ERROR', 'ER_NO_SUCH_TABLE', 'WARN_DATA_TRUNCATED', 'ER_TRUNCATED_WRONG_VALUE_FOR_FIELD'].includes(dbCode);
  const code = schema ? 'PROVIDER_SCHEMA_MISMATCH'
    : stage === 'encryption' ? 'PROVIDER_ENCRYPTION_UNAVAILABLE'
    : dbCode === 'ER_DATA_TOO_LONG' ? 'PROVIDER_FIELD_TOO_LONG'
    : dbCode === 'ER_DUP_ENTRY' ? 'PROVIDER_CONFLICT'
    : stage === 'verification' ? 'PROVIDER_CHECK_FAILED' : 'PROVIDER_STORAGE_FAILED';
  // Never log the Sequelize error, SQL, request, URL or provider response.
  console.error('Provider registration failed', { stage, code, errno: Number(error?.original?.errno) || undefined });
  const [status, message] = {
    PROVIDER_SCHEMA_MISMATCH: [503, 'Provider storage needs a database migration. Contact support.'],
    PROVIDER_ENCRYPTION_UNAVAILABLE: [503, 'Secure credential storage is unavailable. Contact support.'],
    PROVIDER_FIELD_TOO_LONG: [400, 'A provider or model field exceeds the supported length.'],
    PROVIDER_CONFLICT: [409, 'This configuration conflicts with a saved record. Refresh AI Model Manager.'],
    PROVIDER_CHECK_FAILED: [502, 'Provider verification failed. Check the endpoint and selected model.'],
    PROVIDER_STORAGE_FAILED: [503, 'Provider storage is unavailable. Refresh AI Model Manager before retrying.'],
  }[code];
  return res.status(status).json({ success: false, code, message });
}

const createProviderHandler = async (req, res) => {
  let stage = 'validation';
  try {
    const {
      name,
      providerType = 'ollama',
      baseUrl,
      apiKey = '',
      executionMode = 'backend',
      manualModelId = '',
      isDefault = false,
    } = req.body || {};

    if (!name || String(name).trim().length < 2) {
      return res.status(400).json({ success: false, message: 'Provider name must be at least 2 characters.' });
    }
    if (!VALID_PROVIDER_TYPES.includes(providerType)) {
      return res.status(400).json({ success: false, message: 'Unsupported provider type.' });
    }
    if (!baseUrl || !String(baseUrl).trim()) {
      return res.status(400).json({ success: false, message: 'Base endpoint URL is required.' });
    }
    const adapter = getProviderAdapter(providerType, baseUrl);
    const needsUserKey = providerRequiresKey(providerType, baseUrl);
    if (!['backend', 'browser-direct'].includes(executionMode) ||
        (executionMode === 'browser-direct' && (needsUserKey || String(apiKey).trim()))) {
      return res.status(400).json({ success: false, message: 'API keys require Backend execution mode.' });
    }
    if (needsUserKey && !String(apiKey || '').trim()) {
      return res.status(400).json({
        success: false,
        message: `API key is required for ${adapter.label}.`,
      });
    }

    const ssrf = await resolveAndValidateEndpoint(baseUrl, {
      allowLocal: executionMode === 'browser-direct' || process.env.NODE_ENV !== 'production',
    });
    if (!ssrf.valid) {
      return res.status(400).json({ success: false, message: ssrf.reason });
    }

    if (String(name).trim().length > 120 || ssrf.normalizedUrl.length > 500 || String(manualModelId || '').trim().length > 180) {
      return res.status(400).json({ success: false, message: 'Use a name up to 120 characters, URL up to 500 and model ID up to 180.' });
    }
    stage = 'encryption';
    const encryptedKey = apiKey && String(apiKey).trim() ? encryptSecret(String(apiKey)) : null;

    stage = 'defaults';
    // Auto-promote to default if requested OR if user has no existing default provider with an API key
    let shouldBeDefault = Boolean(isDefault);
    if (!shouldBeDefault && encryptedKey) {
      const existingDefaults = await AIProvider.find({ userId: req.userId, isDefault: true });
      const hasKeyedDefault = existingDefaults.some((p) => Boolean(p.encryptedApiKey));
      if (!hasKeyedDefault) {
        shouldBeDefault = true;
      }
    }

    const requestedModelId = String(manualModelId || '').trim().slice(0, 180);

    stage = 'verification';
    // Test connection if backend mode
    let probe = { available: false, error: null, models: [] };
    if (executionMode === 'backend') {
      probe = await testProviderConnection({
        providerType,
        baseUrl: ssrf.normalizedUrl,
        apiKey: apiKey ? String(apiKey).trim() : null,
        modelId: requestedModelId || null,
      });
    }

    shouldBeDefault = shouldBeDefault && (executionMode === 'browser-direct' || probe.available);
    const provider = {
      userId: req.userId,
      name: String(name).trim(),
      providerType,
      baseUrl: ssrf.normalizedUrl,
      encryptedApiKey: encryptedKey,
      executionMode: executionMode === 'browser-direct' ? 'browser-direct' : 'backend',
      isDefault: shouldBeDefault,
      status: executionMode === 'browser-direct' ? 'unknown' : probe.available ? 'connected' : 'disconnected',
      verifiedModelId: probe.verifiedModelId || null,
      lastCheckedAt: executionMode === 'backend' ? new Date() : null,
      lastError: probe.error ? String(probe.error).slice(0, 490) : null,
    };

    const modelsToSave = [...(probe.models || [])];
    if (requestedModelId && !modelsToSave.some((m) => m.modelId === requestedModelId)) {
      modelsToSave.unshift({
        modelId: requestedModelId,
        displayName: requestedModelId,
        capabilities: inferModelCapabilities(requestedModelId),
        contextLength: 16384,
      });
    }

    stage = 'registration';
    const preferred = requestedModelId || probe.verifiedModelId;
    const catalog = modelsToSave.filter(m => typeof m?.modelId === 'string' &&
      m.modelId.trim() && m.modelId.length <= 180);
    // The selected model may be late in a provider's long discovery list.
    if (preferred) catalog.sort((a, b) => Number(b.modelId === preferred) - Number(a.modelId === preferred));
    const rows = catalog.slice(0, 30).map(m => ({
      modelId: m.modelId,
      displayName: String(m.displayName || m.modelId).slice(0, 180),
      capabilities: m.capabilities || inferModelCapabilities(m.modelId),
      contextLength: Number.isSafeInteger(m.contextLength) && m.contextLength > 0 && m.contextLength <= 4294967295
        ? m.contextLength : 8192,
      isAvailable: m.modelId === probe.verifiedModelId,
    }));
    const { created, savedModels } = await registerProvider(
      provider, rows, TASK_KEYS, preferred || rows[0]?.modelId || adapter.defaultModel
    );

    const responseMessage =
      executionMode === 'browser-direct'
        ? 'AI provider saved for Browser-Direct mode.'
        : probe.available
        ? 'AI provider connected and registered securely.'
        : 'AI provider saved as disconnected. Connection validation failed.';

    res.status(201).json({
      success: true,
      message: responseMessage,
      data: {
        provider: serializeProvider(created),
        models: savedModels,
        probe,
      },
    });
  } catch (error) {
    return saveFailure(res, error, stage);
  }
};

router.post('/', protect, createProviderHandler);
router.post('/configurations', protect, createProviderHandler);

/**
 * @route   PUT /api/ai-providers/:id
 * @desc    Update a user-owned AI provider configuration
 * @access  Private
 */
const updateProviderHandler = async (req, res) => {
  try {
    const provider = await AIProvider.findOne({ id: req.params.id, userId: req.userId });
    if (!provider) {
      return res.status(404).json({ success: false, message: 'AI provider not found.' });
    }

    const {
      name,
      providerType,
      baseUrl,
      apiKey,
      clearApiKey = false,
      executionMode,
      manualModelId = '',
      isDefault,
    } = req.body || {};

    const nextType = providerType || provider.providerType;
    if (!VALID_PROVIDER_TYPES.includes(nextType)) {
      return res.status(400).json({ success: false, message: 'Unsupported provider type.' });
    }

    const nextExecMode =
      executionMode === 'browser-direct'
        ? 'browser-direct'
        : executionMode === 'backend'
        ? 'backend'
        : provider.executionMode || 'backend';

    const nextBaseUrl = baseUrl !== undefined ? String(baseUrl).trim() : provider.baseUrl;
    const ssrf = await resolveAndValidateEndpoint(nextBaseUrl, {
      allowLocal: nextExecMode === 'browser-direct' || process.env.NODE_ENV !== 'production',
    });
    if (!ssrf.valid) {
      return res.status(400).json({ success: false, message: ssrf.reason });
    }

    if (name !== undefined) {
      if (!String(name).trim() || String(name).trim().length < 2) {
        return res.status(400).json({ success: false, message: 'Provider name must be at least 2 characters.' });
      }
      provider.name = String(name).trim();
    }

    if (provider.encryptedApiKey && ssrf.normalizedUrl !== provider.baseUrl.replace(/\/+$/, '') &&
        !clearApiKey && !String(apiKey || '').trim()) {
      return res.status(400).json({ success: false, message: 'Re-enter your API key when changing the provider endpoint.' });
    }
    if (nextExecMode === 'browser-direct' &&
        (providerRequiresKey(nextType, ssrf.normalizedUrl) || String(apiKey || '').trim() ||
          (provider.encryptedApiKey && !clearApiKey))) {
      return res.status(400).json({ success: false, message: 'API keys require Backend execution mode.' });
    }
    provider.providerType = nextType;
    provider.baseUrl = ssrf.normalizedUrl;
    provider.executionMode = nextExecMode;

    if (clearApiKey) {
      provider.encryptedApiKey = null;
    } else if (apiKey && String(apiKey).trim()) {
      provider.encryptedApiKey = encryptSecret(String(apiKey).trim());
    }

    const effectiveKey = provider.encryptedApiKey ? decryptSecret(provider.encryptedApiKey) : null;
    const requestedModelId = String(manualModelId || '').trim().slice(0, 180);
    const savedModels = await AIModel.find({ userId: req.userId, providerId: provider.id }).sort({ createdAt: 1 });
    const settings = await UserAISetting.findOne({ userId: req.userId });
    const assistantRoute = settings?.taskRouting?.generalAssistant;
    const routedModel = Number(assistantRoute?.providerId) === Number(provider.id) ? assistantRoute.modelId : null;
    let probe = { available: false, error: null, models: [] };
    if (nextExecMode === 'backend') {
      probe = await testProviderConnection({
        providerType: nextType,
        baseUrl: ssrf.normalizedUrl,
        apiKey: effectiveKey,
        modelId: requestedModelId || routedModel || provider.verifiedModelId || savedModels[0]?.modelId,
      });
      provider.status = probe.available ? 'connected' : 'disconnected';
      provider.lastCheckedAt = new Date();
      provider.lastError = probe.error ? String(probe.error).slice(0, 490) : null;
    } else {
      provider.status = 'unknown';
      provider.lastError = null;
    }

    const promoteToDefault = isDefault === true && !provider.isDefault &&
      (probe.available || nextExecMode === 'browser-direct');
    if (promoteToDefault || isDefault === false) provider.isDefault = promoteToDefault;
    provider.verifiedModelId = probe.verifiedModelId || null;
    await provider.save();

    if (requestedModelId) {
      const cleanModelId = requestedModelId;
      if (!savedModels.some((m) => m.modelId === cleanModelId)) {
        await AIModel.create({
          userId: req.userId,
          providerId: provider.id,
          modelId: cleanModelId,
          displayName: cleanModelId,
          capabilities: inferModelCapabilities(cleanModelId),
          contextLength: 16384,
          isAvailable: cleanModelId === probe.verifiedModelId,
        });
      }
    }

    if (promoteToDefault) {
      await AIProvider.updateMany({ userId: req.userId, id: { $ne: provider.id } }, { isDefault: false });
      const preferredModel = probe.verifiedModelId || requestedModelId || savedModels[0]?.modelId;
      await syncDefaultTaskRouting(req.userId, provider.id, preferredModel);
    } else if (routedModel && requestedModelId && probe.available && requestedModelId !== routedModel) {
      settings.taskRouting = {
        ...settings.taskRouting,
        generalAssistant: { providerId: provider.id, modelId: requestedModelId },
      };
      await settings.save();
    }
    const models = await AIModel.find({ userId: req.userId, providerId: provider.id });
    if (provider.isDefault && manualModelId.trim()) {
      await syncDefaultTaskRouting(req.userId, provider.id, manualModelId.trim());
    }
    res.json({
      success: true,
      message:
        nextExecMode === 'browser-direct'
          ? 'Provider updated for Browser-Direct mode.'
          : probe.available
          ? 'Provider updated and validated.'
          : 'Provider updated, but connection validation failed.',
      data: {
        provider: serializeProvider(provider),
        models,
        probe,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Unable to update AI provider.' });
  }
};

router.put('/:id(\\d+)', protect, updateProviderHandler);
router.put('/configurations/:id', protect, updateProviderHandler);

/**
 * @route   POST /api/ai-providers/:id/test
 * @desc    Test connection and refresh available models for a saved provider
 * @access  Private
 */
router.post('/:id/test', protect, providerTestLimiter, async (req, res) => {
  try {
    const provider = await AIProvider.findOne({ id: req.params.id, userId: req.userId });
    if (!provider) {
      return res.status(404).json({ success: false, message: 'AI provider not found.' });
    }

    if (provider.executionMode === 'browser-direct') {
      return res.status(400).json({ success: false, message: 'Browser-Direct providers cannot be tested by the backend.' });
    }
    const apiKey = provider.encryptedApiKey ? decryptSecret(provider.encryptedApiKey) : null;
    const { settings } = await ensureUserAIDefaults(req.userId);
    const savedModels = await AIModel.find({ userId: req.userId, providerId: provider.id }).sort({ createdAt: 1 });
    const route = settings.taskRouting?.generalAssistant;
    const modelId = String(req.body?.manualModelId || '').trim().slice(0, 180) || (Number(route?.providerId) === Number(provider.id) ? route.modelId : null)
      || provider.verifiedModelId || savedModels[0]?.modelId;
    const probe = await testProviderConnection({
      providerType: provider.providerType, baseUrl: provider.baseUrl, apiKey, modelId,
    });

    await recordProviderInference(provider, probe.verifiedModelId, probe.error);
    const refreshedProvider = await AIProvider.findOne({ id: provider.id, userId: req.userId });
    if (!refreshedProvider) {
      return res.status(404).json({ success: false, message: 'AI provider not found.' });
    }
    for (const model of probe.models.slice(0, 30)) {
      if (savedModels.some((saved) => saved.modelId === model.modelId)) continue;
      await AIModel.create({
        userId: req.userId, providerId: provider.id, modelId: model.modelId, displayName: model.displayName,
        capabilities: model.capabilities, contextLength: model.contextLength || 8192,
        isAvailable: model.modelId === probe.verifiedModelId,
      });
    }

    const models = await AIModel.find({ userId: req.userId, providerId: provider.id });

    res.json({
      success: true,
      data: {
        provider: serializeProvider(refreshedProvider),
        models,
        probe,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Unable to test the saved provider.' });
  }
});

/**
 * @route   PUT /api/ai-providers/:id/default
 * @desc    Set default AI provider for user
 * @access  Private
 */
router.put('/:id/default', protect, async (req, res) => {
  try {
    const provider = await AIProvider.findOne({ id: req.params.id, userId: req.userId });
    if (!provider) {
      return res.status(404).json({ success: false, message: 'AI provider not found.' });
    }
    if (
      process.env.NODE_ENV === 'production' &&
      provider.executionMode !== 'browser-direct' &&
      isLocalOrPrivateUrl(provider.baseUrl)
    ) {
      return res.status(400).json({
        success: false,
        message: 'Localhost/private LAN providers cannot be set as the backend default in production. Use Browser-Direct mode or a public HTTPS endpoint.',
      });
    }
    await AIProvider.updateMany({ userId: req.userId, id: { $ne: provider.id } }, { isDefault: false });
    provider.isDefault = true;
    await provider.save();

    const providerModels = await AIModel.find({ userId: req.userId, providerId: provider.id }).sort({ createdAt: 1 });
    const adapter = getProviderAdapter(provider.providerType, provider.baseUrl);
    await syncDefaultTaskRouting(req.userId, provider.id, provider.verifiedModelId || providerModels[0]?.modelId || adapter.defaultModel);

    res.json({
      success: true,
      message: `${provider.name} is now your default provider.`,
      data: { provider: serializeProvider(provider) },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Unable to complete this request. Please try again.' });
  }
});

/**
 * @route   PUT /api/ai-providers/routing
 * @desc    Update task-specific model routing & fallback settings
 * @access  Private
 */
router.put('/routing', protect, async (req, res) => {
  try {
    const { settings } = await ensureUserAIDefaults(req.userId);
    const { taskRouting, allowFallback, requestTimeoutMs } = req.body;

    if (taskRouting && typeof taskRouting === 'object') {
      const sanitizedRouting = { ...(settings.taskRouting || {}) };
      for (const key of TASK_KEYS) {
        if (taskRouting[key]) {
          const pid = taskRouting[key].providerId ? Number(taskRouting[key].providerId) : null;
          if (pid) {
            const owned = await AIProvider.findOne({ id: pid, userId: req.userId });
            if (!owned) {
              return res.status(403).json({
                success: false,
                message: `Provider ${pid} does not belong to your account.`,
              });
            }
          }
          sanitizedRouting[key] = {
            providerId: pid,
            modelId: String(taskRouting[key].modelId || 'nemotron-mini:4b').slice(0, 180),
          };
        }
      }
      settings.taskRouting = sanitizedRouting;
    }

    if (typeof allowFallback === 'boolean') {
      settings.allowFallback = allowFallback;
    }
    if (requestTimeoutMs !== undefined) {
      settings.requestTimeoutMs = Math.min(Math.max(Number(requestTimeoutMs) || 45000, 5000), 120000);
    }

    await settings.save();

    res.json({
      success: true,
      message: 'Task routing configuration updated.',
      data: {
        taskRouting: settings.taskRouting,
        allowFallback: Boolean(settings.allowFallback),
        requestTimeoutMs: settings.requestTimeoutMs,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Unable to complete this request. Please try again.' });
  }
});

router.put('/default', protect, async (req, res) => {
  try {
    const providerId = req.body?.providerId || req.body?.id;
    if (!providerId) {
      return res.status(400).json({ success: false, message: 'providerId is required.' });
    }
    const provider = await AIProvider.findOne({ id: providerId, userId: req.userId });
    if (!provider) {
      return res.status(404).json({ success: false, message: 'AI provider not found.' });
    }
    if (
      process.env.NODE_ENV === 'production' &&
      provider.executionMode !== 'browser-direct' &&
      isLocalOrPrivateUrl(provider.baseUrl)
    ) {
      return res.status(400).json({
        success: false,
        message: 'Localhost/private LAN providers cannot be set as the backend default in production. Use Browser-Direct mode or a public HTTPS endpoint.',
      });
    }
    await AIProvider.updateMany({ userId: req.userId, id: { $ne: provider.id } }, { isDefault: false });
    provider.isDefault = true;
    await provider.save();

    const providerModels = await AIModel.find({ userId: req.userId, providerId: provider.id }).sort({ createdAt: 1 });
    const adapter = getProviderAdapter(provider.providerType, provider.baseUrl);
    await syncDefaultTaskRouting(
      req.userId,
      provider.id,
      req.body?.modelId || provider.verifiedModelId || providerModels[0]?.modelId || adapter.defaultModel
    );

    res.json({
      success: true,
      message: `${provider.name} is now your default provider.`,
      data: { provider: serializeProvider(provider) },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Unable to update default provider.' });
  }
});

router.get('/:provider/models', protect, async (req, res) => {
  try {
    const providerType = String(req.params.provider || '').trim();
    if (!VALID_PROVIDER_TYPES.includes(providerType)) {
      return res.status(400).json({ success: false, message: 'Unsupported provider type.' });
    }
    const adapter = getProviderAdapter(providerType);
    const savedModels = await AIModel.find({ userId: req.userId }).sort({ createdAt: 1 });
    const userProviders = await AIProvider.find({ userId: req.userId, providerType });
    const providerIds = new Set(userProviders.map((p) => Number(p.id)));
    const userModels = savedModels.filter((m) => providerIds.has(Number(m.providerId)));

    res.json({
      success: true,
      data: {
        provider: providerType,
        defaultModel: adapter.defaultModel,
        curatedModels: adapter.curatedModels || [],
        configuredModels: userModels,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Unable to load models for provider.' });
  }
});

/**
 * @route   DELETE /api/ai-providers/:id
 * @desc    Remove an AI provider (owned by user)
 * @access  Private
 */
const deleteProviderHandler = async (req, res) => {
  try {
    const provider = await AIProvider.findOne({ id: req.params.id, userId: req.userId });
    if (!provider) {
      return res.status(404).json({ success: false, message: 'AI provider not found.' });
    }
    await AIModel.destroy({ userId: req.userId, providerId: provider.id });
    await AIProvider.destroy({ id: provider.id, userId: req.userId });

    res.json({ success: true, message: 'Provider removed.' });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Unable to remove AI provider.' });
  }
};

router.delete('/:id', protect, deleteProviderHandler);
router.delete('/configurations/:id', protect, deleteProviderHandler);

export default router;
