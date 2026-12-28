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
  isNvidiaCloudUrl,
  TASK_KEYS,
} from '../services/aiProviderService.js';
import { getManagedCloudStatus, isManagedCloudConfigured } from '../services/aiInitService.js';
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
    const [{ settings }, cloudStatus, allProviders, allModels] = await Promise.all([
      ensureUserAIDefaults(req.userId),
      getManagedCloudStatus(),
      AIProvider.find({ userId: req.userId }).sort({ isDefault: -1, createdAt: 1 }),
      AIModel.find({ userId: req.userId }).sort({ createdAt: 1 }),
    ]);

    const providers = allProviders.filter((p) => !REMOVED_CLOUD_PROVIDERS.has(p.providerType));
    const activeProviderIds = new Set(providers.map((p) => p.id));
    const models = allModels.filter((m) => activeProviderIds.has(m.providerId));

    const combinedModels = [];
    if (cloudStatus.configured) {
      combinedModels.push({
        id: 'managed-cloud-nemotron',
        modelId: cloudStatus.defaultModel,
        displayName: `${cloudStatus.providerName} — ${cloudStatus.defaultModel}`,
        providerType: 'auralis-cloud',
        isManagedCloud: true,
        isAvailable: cloudStatus.available,
      });
    }
    combinedModels.push(...models);

    res.json({
      success: true,
      data: {
        providers: providers.map(serializeProvider),
        models: combinedModels,
        cloudStatus,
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
    const { providerType = 'ollama', provider, baseUrl, apiKey } = req.body || {};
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
const createProviderHandler = async (req, res) => {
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
    const usesManagedKey = providerType === 'nvidia-nemotron' &&
      isNvidiaCloudUrl(baseUrl) && isManagedCloudConfigured();
    const needsUserKey = (adapter.requiresApiKey || providerType === 'nvidia-nemotron') && !usesManagedKey;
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

    const encryptedKey = apiKey && String(apiKey).trim() ? encryptSecret(String(apiKey)) : null;

    // Auto-promote to default if requested OR if user has no existing default provider with an API key
    let shouldBeDefault = Boolean(isDefault);
    if (!shouldBeDefault && encryptedKey) {
      const existingDefaults = await AIProvider.find({ userId: req.userId, isDefault: true });
      const hasKeyedDefault = existingDefaults.some((p) => Boolean(p.encryptedApiKey));
      if (!hasKeyedDefault) {
        shouldBeDefault = true;
      }
    }

    if (shouldBeDefault) {
      await AIProvider.updateMany({ userId: req.userId }, { isDefault: false });
    }

    // Test connection if backend mode
    let probe = { available: false, error: null, models: [] };
    if (executionMode === 'backend') {
      probe = await testProviderConnection({
        providerType,
        baseUrl: ssrf.normalizedUrl,
        apiKey: apiKey ? String(apiKey).trim() : null,
      });
    }

    const created = await AIProvider.create({
      userId: req.userId,
      name: String(name).trim(),
      providerType,
      baseUrl: ssrf.normalizedUrl,
      encryptedApiKey: encryptedKey,
      executionMode: executionMode === 'browser-direct' ? 'browser-direct' : 'backend',
      isDefault: shouldBeDefault,
      status: executionMode === 'browser-direct' ? 'unknown' : probe.available ? 'connected' : 'disconnected',
      lastCheckedAt: executionMode === 'backend' ? new Date() : null,
      lastError: probe.error ? String(probe.error).slice(0, 490) : null,
    });

    const modelsToSave = [...(probe.models || [])];
    if (manualModelId && !modelsToSave.some((m) => m.modelId === manualModelId.trim())) {
      modelsToSave.unshift({
        modelId: manualModelId.trim(),
        displayName: manualModelId.trim(),
        capabilities: inferModelCapabilities(manualModelId.trim()),
        contextLength: 16384,
      });
    }

    const savedModels = [];
    for (const m of modelsToSave.slice(0, 30)) {
      const modelRow = await AIModel.create({
        userId: req.userId,
        providerId: created.id,
        modelId: m.modelId,
        displayName: m.displayName,
        capabilities: m.capabilities,
        contextLength: m.contextLength || 8192,
        isAvailable: true,
      });
      savedModels.push(modelRow);
    }

    if (created.isDefault) {
      const preferredModel = manualModelId?.trim() || savedModels[0]?.modelId || adapter.defaultModel;
      await syncDefaultTaskRouting(req.userId, created.id, preferredModel);
    }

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
    console.error('[ai-providers] Create error:', error?.message || error);
    res.status(500).json({ success: false, message: 'Unable to save AI provider configuration.' });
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

    provider.providerType = nextType;
    provider.baseUrl = ssrf.normalizedUrl;
    provider.executionMode = nextExecMode;

    if (clearApiKey) {
      provider.encryptedApiKey = null;
    } else if (apiKey && String(apiKey).trim()) {
      provider.encryptedApiKey = encryptSecret(String(apiKey).trim());
    }

    if (typeof isDefault === 'boolean') {
      if (isDefault) {
        await AIProvider.updateMany({ userId: req.userId }, { isDefault: false });
      }
      provider.isDefault = isDefault;
    }

    const effectiveKey = provider.encryptedApiKey ? decryptSecret(provider.encryptedApiKey) : null;
    let probe = { available: false, error: null, models: [] };
    if (nextExecMode === 'backend') {
      probe = await testProviderConnection({
        providerType: nextType,
        baseUrl: ssrf.normalizedUrl,
        apiKey: effectiveKey,
      });
      provider.status = probe.available ? 'connected' : 'disconnected';
      provider.lastCheckedAt = new Date();
      provider.lastError = probe.error ? String(probe.error).slice(0, 490) : null;
    } else {
      provider.status = 'unknown';
      provider.lastError = null;
    }

    await provider.save();

    if (manualModelId && String(manualModelId).trim()) {
      const cleanModelId = String(manualModelId).trim();
      const existingModels = await AIModel.find({ userId: req.userId, providerId: provider.id });
      if (!existingModels.some((m) => m.modelId === cleanModelId)) {
        await AIModel.create({
          userId: req.userId,
          providerId: provider.id,
          modelId: cleanModelId,
          displayName: cleanModelId,
          capabilities: inferModelCapabilities(cleanModelId),
          contextLength: 16384,
          isAvailable: true,
        });
      }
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

    const apiKey = provider.encryptedApiKey ? decryptSecret(provider.encryptedApiKey) : null;
    const probe = await testProviderConnection({
      providerType: provider.providerType,
      baseUrl: provider.baseUrl,
      apiKey,
    });

    provider.status = probe.available ? 'connected' : 'error';
    provider.lastCheckedAt = new Date();
    provider.lastError = probe.error || null;
    await provider.save();

    if (probe.available && probe.models.length > 0) {
      await AIModel.destroy({ userId: req.userId, providerId: provider.id });
      for (const m of probe.models.slice(0, 30)) {
        await AIModel.create({
          userId: req.userId,
          providerId: provider.id,
          modelId: m.modelId,
          displayName: m.displayName,
          capabilities: m.capabilities,
          contextLength: m.contextLength || 8192,
          isAvailable: true,
        });
      }
    }

    const models = await AIModel.find({ userId: req.userId, providerId: provider.id });

    res.json({
      success: true,
      data: {
        provider: serializeProvider(provider),
        models,
        probe,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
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
    await AIProvider.updateMany({ userId: req.userId }, { isDefault: false });
    provider.isDefault = true;
    await provider.save();

    const providerModels = await AIModel.find({ userId: req.userId, providerId: provider.id }).sort({ createdAt: 1 });
    const adapter = getProviderAdapter(provider.providerType, provider.baseUrl);
    await syncDefaultTaskRouting(req.userId, provider.id, providerModels[0]?.modelId || adapter.defaultModel);

    res.json({
      success: true,
      message: `${provider.name} is now your default provider.`,
      data: { provider: serializeProvider(provider) },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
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
    res.status(500).json({ success: false, message: error.message });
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
    await AIProvider.updateMany({ userId: req.userId }, { isDefault: false });
    provider.isDefault = true;
    await provider.save();

    const providerModels = await AIModel.find({ userId: req.userId, providerId: provider.id }).sort({ createdAt: 1 });
    const adapter = getProviderAdapter(provider.providerType, provider.baseUrl);
    await syncDefaultTaskRouting(
      req.userId,
      provider.id,
      req.body?.modelId || providerModels[0]?.modelId || adapter.defaultModel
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
