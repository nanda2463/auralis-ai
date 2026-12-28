import express from 'express';
import { protect, protectOptional } from '../middleware/auth.js';
import { getSoundRecommendation } from '../services/recommendationService.js';
import {
  getLlmStatus,
  checkOllamaStatus,
  generateText,
  chatWithLlm,
} from '../services/llmService.js';
import {
  initializeUserAiWorkspace,
  assessDeviceCompatibility,
  detectLocalRuntimes,
  startLocalModelInstall,
  cancelLocalModelInstall,
  checkUserDailyQuota,
  LOCAL_MODEL_CATALOG,
} from '../services/aiInitService.js';
import { ensureUserAIDefaults } from '../services/aiProviderService.js';
import DeviceProfile from '../models/DeviceProfile.js';
import ModelInstallation from '../models/ModelInstallation.js';
import AIUsageRecord from '../models/AIUsageRecord.js';
import AIConnectionHistory from '../models/AIConnectionHistory.js';

const router = express.Router();

/**
 * @route   GET /api/ai/status
 * @desc    Check local LLM connection status, active model, and capabilities
 * @access  Public / Optional Auth
 */
router.get('/status', protectOptional, async (req, res) => {
  try {
    const status = await getLlmStatus(req.userId || null);
    res.json({ success: true, data: status });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Unable to complete this request. Please try again.' });
  }
});

/**
 * @route   GET /api/ai/models
 * @desc    List available local Ollama models
 * @access  Public
 */
router.get('/models', async (_req, res) => {
  try {
    const ollama = await checkOllamaStatus();
    res.json({
      success: true,
      data: {
        available: ollama.available,
        activeModel: ollama.activeModel,
        models: ollama.models || [],
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Unable to complete this request. Please try again.' });
  }
});

/**
 * @route   POST /api/ai/chat
 * @desc    Chat with local LLM assistant
 * @access  Private
 */
router.post('/chat', protect, async (req, res) => {
  try {
    const { messages = [], systemPrompt, model, providerId } = req.body;
    if (!messages.length && !req.body.prompt) {
      return res.status(400).json({ success: false, message: 'Message or prompt is required' });
    }

    const chatMessages = messages.length
      ? messages
      : [{ role: 'user', content: req.body.prompt }];

    const defaultSystem =
      systemPrompt ||
      'You are Auralis AI, an intelligent cognitive load and focus companion. Help the user optimize their focus, reduce stress, and maintain deep work habits. Be concise, actionable, and encouraging.';

    const result = await chatWithLlm(chatMessages, defaultSystem, {
      model,
      providerId: providerId || null,
      userId: req.userId,
      taskKey: 'generalAssistant',
      returnMeta: true,
    });

    if (result.executionSource === 'none') {
      return res.status(503).json({
        success: false,
        message: result.error || 'Configured AI provider is unreachable.',
        data: result,
      });
    }

    res.json({
      success: true,
      data: {
        reply: result.content,
        model: result.modelUsed,
        provider: result.providerName,
        providerType: result.providerType,
        executionSource: result.executionSource,
        fallbackUsed: result.fallbackUsed,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Unable to complete this request. Please try again.' });
  }
});

/**
 * @route   POST /api/ai/generate
 * @desc    Generate text using local LLM
 * @access  Private
 */
router.post('/generate', protect, async (req, res) => {
  try {
    const { prompt, systemPrompt, model } = req.body;
    if (!prompt) {
      return res.status(400).json({ success: false, message: 'Prompt is required' });
    }

    const result = await generateText(systemPrompt || '', prompt, {
      model,
      userId: req.userId,
      taskKey: 'generalAssistant',
      returnMeta: true,
    });
    if (result.executionSource === 'none') {
      return res.status(503).json({
        success: false,
        message: result.error || 'Configured AI provider is unreachable.',
        data: result,
      });
    }
    res.json({
      success: true,
      data: {
        text: result.content,
        model: result.modelUsed,
        provider: result.providerName,
        providerType: result.providerType,
        executionSource: result.executionSource,
        fallbackUsed: result.fallbackUsed,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Unable to complete this request. Please try again.' });
  }
});

/**
 * @route   GET /api/ai/recommend-sound
 * @desc    Get sound recommendation based on recent user sessions
 * @access  Private
 */
router.get('/recommend-sound', protect, async (req, res) => {
  try {
    const recommendation = await getSoundRecommendation(req.userId);
    res.json({ success: true, data: { recommendation } });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Unable to complete this request. Please try again.' });
  }
});

/**
 * @route   POST /api/ai/initialize
 * @desc    Automatically initialize user AI workspace (Cloud AI + Local detection + optional inference verify)
 * @access  Private
 */
router.post('/initialize', protect, async (req, res) => {
  try {
    const { verifyInference = false } = req.body || {};
    const status = await initializeUserAiWorkspace(req.userId, { verifyInference: Boolean(verifyInference) });
    res.json({ success: true, data: status });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Unable to complete this request. Please try again.' });
  }
});

/**
 * @route   GET /api/ai/readiness
 * @desc    Get AI readiness, quota, recent usage, and connection history
 * @access  Private
 */
router.get('/readiness', protect, async (req, res) => {
  try {
    const [status, recentUsage, connectionHistory] = await Promise.all([
      initializeUserAiWorkspace(req.userId, { verifyInference: false }),
      AIUsageRecord.find({ userId: req.userId }).sort({ createdAt: -1 }).limit(15),
      AIConnectionHistory.find({ userId: req.userId }).sort({ createdAt: -1 }).limit(10),
    ]);
    res.json({
      success: true,
      data: {
        ...status,
        recentUsage,
        connectionHistory: connectionHistory.map((event) => {
          const { detail, ...publicEvent } = event.toJSON();
          return publicEvent;
        }),
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Unable to complete this request. Please try again.' });
  }
});

/**
 * @route   POST /api/ai/device-assessment
 * @desc    Evaluate browser/desktop device compatibility and save DeviceProfile
 * @access  Private
 */
router.post('/device-assessment', protect, async (req, res) => {
  try {
    const assessment = assessDeviceCompatibility(req.body || {});
    let profile = await DeviceProfile.findOne({ userId: req.userId });
    const fields = {
      platform: assessment.platform,
      osName: assessment.osName,
      tier: assessment.tier,
      cpuCores: assessment.cpuCores,
      approxMemoryGb: assessment.approxMemoryGb,
      storageFreeGb: assessment.storageFreeGb,
      webglSupported: assessment.webglSupported,
      webgpuSupported: assessment.webgpuSupported,
      gpuName: assessment.gpuName,
      gpuVramGb: assessment.gpuVramGb,
      gpuComputeReady: assessment.gpuComputeReady,
      recommendedMode: assessment.recommendedMode,
      assessmentNotes: assessment.notes,
    };

    if (profile) {
      Object.assign(profile, fields);
      await profile.save();
    } else {
      profile = await DeviceProfile.create({ userId: req.userId, ...fields });
    }

    res.json({
      success: true,
      data: {
        profile,
        assessment,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Unable to complete this request. Please try again.' });
  }
});

/**
 * @route   GET /api/ai/device-profile
 * @desc    Get saved device compatibility profile
 * @access  Private
 */
router.get('/device-profile', protect, async (req, res) => {
  try {
    const profile = await DeviceProfile.findOne({ userId: req.userId });
    res.json({ success: true, data: { profile } });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Unable to complete this request. Please try again.' });
  }
});

/**
 * @route   DELETE /api/ai/device-profile
 * @desc    Delete stored device compatibility profile
 * @access  Private
 */
router.delete('/device-profile', protect, async (req, res) => {
  try {
    await DeviceProfile.destroy({ userId: req.userId });
    res.json({ success: true, message: 'Device profile deleted.' });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Unable to complete this request. Please try again.' });
  }
});

/**
 * @route   PUT /api/ai/mode
 * @desc    Switch AI execution mode (auto | cloud | local), privacy, fallback, and onboarding status
 * @access  Private
 */
router.put('/mode', protect, async (req, res) => {
  try {
    const { settings } = await ensureUserAIDefaults(req.userId);
    const { aiMode, allowCloudForPrivateDocs, allowFallback, onboardingCompleted } = req.body || {};

    if (aiMode !== undefined) {
      if (!['auto', 'cloud', 'local'].includes(aiMode)) {
        return res.status(400).json({ success: false, message: 'Invalid aiMode. Use auto, cloud, or local.' });
      }
      settings.aiMode = aiMode;
    }
    if (allowCloudForPrivateDocs !== undefined) {
      settings.allowCloudForPrivateDocs = Boolean(allowCloudForPrivateDocs);
    }
    if (allowFallback !== undefined) {
      settings.allowFallback = Boolean(allowFallback);
    }
    if (onboardingCompleted !== undefined) {
      settings.onboardingCompleted = Boolean(onboardingCompleted);
    }
    await settings.save();

    const quota = await checkUserDailyQuota(req.userId, settings.dailyRequestLimit);
    res.json({
      success: true,
      data: {
        aiMode: settings.aiMode,
        allowCloudForPrivateDocs: Boolean(settings.allowCloudForPrivateDocs),
        allowFallback: Boolean(settings.allowFallback),
        onboardingCompleted: Boolean(settings.onboardingCompleted),
        quota,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Unable to complete this request. Please try again.' });
  }
});

/**
 * @route   GET /api/ai/local/catalog
 * @desc    List verified local models, installation progress, and detected local runtimes
 * @access  Private
 */
router.get('/local/catalog', protect, async (req, res) => {
  try {
    const [runtimes, installations, profile] = await Promise.all([
      detectLocalRuntimes(req.userId),
      ModelInstallation.find({ userId: req.userId }).sort({ createdAt: -1 }),
      DeviceProfile.findOne({ userId: req.userId }),
    ]);
    const compatibility = assessDeviceCompatibility(profile || {});
    res.json({
      success: true,
      data: {
        runtimes,
        installations,
        catalog: compatibility.modelRecommendations || LOCAL_MODEL_CATALOG,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Unable to complete this request. Please try again.' });
  }
});

/**
 * @route   POST /api/ai/local/install
 * @desc    Download, verify, and test a compatible local model via Ollama
 * @access  Private
 */
router.post('/local/install', protect, async (req, res) => {
  try {
    const { modelId } = req.body || {};
    if (!modelId) {
      return res.status(400).json({ success: false, message: 'modelId is required.' });
    }
    const installation = await startLocalModelInstall(req.userId, modelId);
    res.status(202).json({ success: true, data: { installation } });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

/**
 * @route   POST /api/ai/local/cancel
 * @desc    Cancel an active local model download
 * @access  Private
 */
router.post('/local/cancel', protect, async (req, res) => {
  try {
    const { modelId } = req.body || {};
    if (!modelId) {
      return res.status(400).json({ success: false, message: 'modelId is required.' });
    }
    const result = await cancelLocalModelInstall(req.userId, modelId);
    res.json({ success: true, data: result });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Unable to complete this request. Please try again.' });
  }
});

/**
 * @route   DELETE /api/ai/local/installations/:id
 * @desc    Remove a local model installation record
 * @access  Private
 */
router.delete('/local/installations/:id', protect, async (req, res) => {
  try {
    await ModelInstallation.destroy({ id: Number(req.params.id), userId: req.userId });
    res.json({ success: true, message: 'Installation record removed.' });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Unable to complete this request. Please try again.' });
  }
});

export default router;
