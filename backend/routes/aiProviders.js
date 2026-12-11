import express from 'express';
import { protect } from '../middleware/auth.js';
import AIProvider from '../models/AIProvider.js';
import AIModel from '../models/AIModel.js';
import UserAISetting from '../models/UserAISetting.js';
import {
  ensureUserAIDefaults,
  serializeProvider,
  testProviderConnection,
  inferModelCapabilities,
  TASK_KEYS,
} from '../services/aiProviderService.js';
import { getManagedCloudStatus } from '../services/aiInitService.js';
import {
  encryptSecret,
  decryptSecret,
  resolveAndValidateEndpoint,
} from '../utils/cryptoAndSsrf.js';

const router = express.Router();

const VALID_PROVIDER_TYPES = [
  'nvidia-nemotron',
  'ollama',
  'lmstudio',
  'openai-compatible',
  'custom',
];

/**
 * @route   GET /api/ai-providers
 * @desc    List user's AI providers, models, and task routing settings
 * @access  Private
 */
router.get('/', protect, async (req, res) => {
  try {
    const [{ settings }, cloudStatus, providers, models] = await Promise.all([
      ensureUserAIDefaults(req.userId),
      getManagedCloudStatus(),
      AIProvider.find({ userId: req.userId }).sort({ isDefault: -1, createdAt: 1 }),
      AIModel.find({ userId: req.userId }).sort({ createdAt: 1 }),
    ]);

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
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

/**
 * @route   POST /api/ai-providers/probe
 * @desc    Test an arbitrary endpoint configuration (SSRF-guarded) before saving
 * @access  Private
 */
router.post('/probe', protect, async (req, res) => {
  try {
    const { providerType = 'ollama', baseUrl, apiKey } = req.body || {};
    if (!VALID_PROVIDER_TYPES.includes(providerType)) {
      return res.status(400).json({ success: false, message: 'Invalid provider type.' });
    }
    if (!baseUrl || !String(baseUrl).trim()) {
      return res.status(400).json({ success: false, message: 'Base endpoint URL is required.' });
    }
    const probe = await testProviderConnection({
      providerType,
      baseUrl: String(baseUrl).trim(),
      apiKey: apiKey ? String(apiKey).trim() : null,
    });
    res.json({ success: true, data: probe });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to test provider endpoint.' });
  }
});

/**
 * @route   POST /api/ai-providers
 * @desc    Add a new AI provider for the authenticated user
 * @access  Private
 */
router.post('/', protect, async (req, res) => {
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
    if (providerType === 'openai-compatible' && !String(apiKey || '').trim()) {
      return res.status(400).json({ success: false, message: 'API key is required for OpenAI-Compatible Cloud providers.' });
    }

    const ssrf = await resolveAndValidateEndpoint(baseUrl, {
      allowLocal: executionMode === 'browser-direct' || process.env.NODE_ENV !== 'production',
    });
    if (!ssrf.valid) {
      return res.status(400).json({ success: false, message: ssrf.reason });
    }

    if (isDefault) {
      await AIProvider.updateMany({ userId: req.userId }, { isDefault: false });
    }

    const encryptedKey = apiKey && String(apiKey).trim() ? encryptSecret(String(apiKey)) : null;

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
      isDefault: Boolean(isDefault),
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
    res.status(500).json({ success: false, message: 'Unable to save AI provider configuration.' });
  }
});

/**
 * @route   POST /api/ai-providers/:id/test
 * @desc    Test connection and refresh available models for a saved provider
 * @access  Private
 */
router.post('/:id/test', protect, async (req, res) => {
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
    await AIProvider.updateMany({ userId: req.userId }, { isDefault: false });
    provider.isDefault = true;
    await provider.save();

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

/**
 * @route   DELETE /api/ai-providers/:id
 * @desc    Remove an AI provider (owned by user)
 * @access  Private
 */
router.delete('/:id', protect, async (req, res) => {
  try {
    const provider = await AIProvider.findOne({ id: req.params.id, userId: req.userId });
    if (!provider) {
      return res.status(404).json({ success: false, message: 'AI provider not found.' });
    }
    await AIModel.destroy({ userId: req.userId, providerId: provider.id });
    await AIProvider.destroy({ id: provider.id, userId: req.userId });

    res.json({ success: true, message: 'Provider removed.' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

export default router;
