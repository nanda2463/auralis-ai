/**
 * Auralis AI LLM Service - Unified Multi-Model & NVIDIA Nemotron Integration
 * Defaults to NVIDIA Nemotron (nemotron-mini:4b), supports per-user provider routing.
 */
import { executeRoutedTask } from './aiProviderService.js';
import { getManagedCloudStatus } from './aiInitService.js';

export const OLLAMA_DEFAULT_URL = process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434';
export const OLLAMA_DEFAULT_MODEL = process.env.OLLAMA_MODEL || 'nemotron-mini:4b';
const MAX_OUTPUT_CHARS = 20000;

/**
 * Checks if local Ollama server is reachable and verifies NVIDIA Nemotron models
 */
export const checkOllamaStatus = async () => {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2500);
    const res = await fetch(`${OLLAMA_DEFAULT_URL}/api/tags`, {
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!res.ok) {
      return { available: false, error: `Ollama returned HTTP ${res.status}` };
    }

    const data = await res.json();
    const models = Array.isArray(data.models) ? data.models.map((m) => m.name) : [];

    // Prioritize NVIDIA Nemotron models
    let activeModel = OLLAMA_DEFAULT_MODEL;
    const nemotronVariant = models.find((m) => m.toLowerCase().includes('nemotron'));
    if (nemotronVariant) {
      activeModel = nemotronVariant;
    }

    return {
      available: true,
      provider: 'nvidia-nemotron',
      baseUrl: OLLAMA_DEFAULT_URL,
      activeModel,
      models,
    };
  } catch (err) {
    return {
      available: false,
      provider: 'nvidia-nemotron',
      baseUrl: OLLAMA_DEFAULT_URL,
      error: err.name === 'AbortError' ? 'Connection timeout' : err.message,
    };
  }
};

/**
 * Returns overall LLM status distinguishing Managed Cloud AI and Local Ollama
 */
export const getLlmStatus = async (userId = null) => {
  const [cloud, ollama] = await Promise.all([
    getManagedCloudStatus(),
    checkOllamaStatus(),
  ]);

  let byokProvider = null;
  if (userId) {
    try {
      const { default: AIProvider } = await import('../models/AIProvider.js');
      const providers = await AIProvider.find({ userId }).sort({ isDefault: -1, createdAt: 1 });
      byokProvider =
        providers.find((p) => Boolean(p.encryptedApiKey) && p.status === 'connected') ||
        null;
    } catch {
      byokProvider = null;
    }
  }

  const activeSource = byokProvider
    ? 'provider'
    : cloud.available
    ? 'cloud'
    : ollama.available
    ? 'local'
    : 'none';
  const primaryModel = byokProvider
    ? cloud.defaultModel
    : cloud.available
    ? cloud.defaultModel
    : ollama.available
    ? ollama.activeModel || OLLAMA_DEFAULT_MODEL
    : null;
  const provider = byokProvider
    ? byokProvider.name
    : cloud.available
    ? cloud.providerName
    : ollama.available
    ? 'Ollama (Local)'
    : 'Unavailable';

  return {
    provider,
    activeSource,
    primaryModel,
    cloud: {
      configured: Boolean(cloud.configured),
      available: Boolean(cloud.available),
      providerName: cloud.providerName,
      activeModel: cloud.defaultModel,
      fallbackModel: cloud.fallbackModel || null,
      reason: cloud.reason || null,
    },
    localLlm: {
      available: ollama.available,
      baseUrl: OLLAMA_DEFAULT_URL,
      activeModel: ollama.activeModel || OLLAMA_DEFAULT_MODEL,
      models: ollama.models || [],
      error: ollama.error || null,
    },
  };
};

/**
 * Generates text using the unified AI router and preserves metadata.
 */
export const generateTextWithMeta = async (systemInstruction, userPrompt, options = {}) => {
  const messages = [];
  if (systemInstruction) {
    messages.push({ role: 'system', content: systemInstruction });
  }
  messages.push({ role: 'user', content: userPrompt });

  let lastError = null;
  try {
    const routed = await executeRoutedTask({
      userId: options.userId || null,
      taskKey: options.taskKey || 'generalAssistant',
      messages,
      temperature: options.temperature ?? 0.4,
      overrideModel: options.model || null,
      providerId: options.providerId || null,
      requiresImage: Boolean(options.requiresImage),
      requiresDocument: Boolean(options.requiresDocument),
    });
    if (routed?.content) {
      return {
        content: routed.content.slice(0, MAX_OUTPUT_CHARS),
        providerName: routed.providerName || 'Unknown',
        providerType: routed.providerType || 'unknown',
        executionSource: routed.executionSource || 'local',
        modelUsed: routed.modelUsed || options.model || OLLAMA_DEFAULT_MODEL,
        fallbackUsed: Boolean(routed.fallbackUsed),
        error: null,
      };
    }
  } catch (err) {
    lastError = err.message || 'AI generation failed.';
    console.warn(`AI generation error (${options.taskKey || 'generalAssistant'}): ${lastError}`);
    if (options.throwOnError) throw err;
  }

  return {
    content: lastError || 'AI provider is currently unavailable. Please verify your configured model in AI Model Manager or ensure Ollama is running.',
    providerName: 'Unavailable',
    providerType: 'none',
    executionSource: 'none',
    modelUsed: null,
    fallbackUsed: false,
    error: lastError,
  };
};

/**
 * Generates text using NVIDIA Nemotron (string-compatible wrapper)
 */
export const generateText = async (systemInstruction, userPrompt, options = {}) => {
  const result = await generateTextWithMeta(systemInstruction, userPrompt, options);
  if (options.returnMeta) return result;
  return result.content;
};

/**
 * Generates valid JSON using NVIDIA Nemotron with extraction and sanitization
 */
export const generateJson = async (systemInstruction, userPrompt, options = {}) => {
  const jsonSystem = `${systemInstruction || ''}\n\nIMPORTANT: You must output ONLY a valid JSON object. Do not include markdown code blocks, conversational introductions, or commentary.`;
  const raw = await generateText(jsonSystem, userPrompt, options);

  const cleaned = raw
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch {
    // Attempt regex extraction for embedded JSON objects or arrays
    const match = cleaned.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
    if (match) {
      try {
        return JSON.parse(match[0]);
      } catch {
        // Continue
      }
    }
    console.error('NVIDIA Nemotron returned invalid JSON.');
    throw new Error('NVIDIA Nemotron response was not valid JSON format.');
  }
};

/**
 * Multi-turn chat via unified AI router preserving provider, model, and execution-source metadata.
 */
export const chatWithLlmWithMeta = async (messages = [], systemInstruction = '', options = {}) => {
  const formattedMessages = [];
  if (systemInstruction) {
    formattedMessages.push({ role: 'system', content: systemInstruction });
  }

  const firstUser = messages.findIndex((message) => message?.role === 'user');
  for (const m of firstUser < 0 ? [] : messages.slice(firstUser)) {
    if (m && m.role && m.content) {
      formattedMessages.push({
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: String(m.content),
      });
    }
  }

  let lastError = null;
  try {
    const routed = await executeRoutedTask({
      userId: options.userId || null,
      taskKey: options.taskKey || 'generalAssistant',
      messages: formattedMessages,
      temperature: options.temperature ?? 0.5,
      overrideModel: options.model || null,
      providerId: options.providerId || null,
    });
    if (routed?.content) {
      return {
        content: routed.content,
        providerName: routed.providerName || 'Unknown',
        providerType: routed.providerType || 'unknown',
        executionSource: routed.executionSource || 'local',
        modelUsed: routed.modelUsed || options.model || OLLAMA_DEFAULT_MODEL,
        fallbackUsed: Boolean(routed.fallbackUsed),
        error: null,
      };
    }
  } catch (err) {
    lastError = err.message || 'AI chat failed.';
    console.warn(`AI chat error: ${lastError}`);
    if (options.throwOnError) throw err;
  }

  return {
    content: lastError || 'AI provider is currently offline or unreachable. Check your active provider in AI Model Manager.',
    providerName: 'Unavailable',
    providerType: 'none',
    executionSource: 'none',
    modelUsed: null,
    fallbackUsed: false,
    error: lastError,
  };
};

/**
 * Multi-turn chat with NVIDIA Nemotron (string-compatible wrapper)
 */
export const chatWithLlm = async (messages = [], systemInstruction = '', options = {}) => {
  const result = await chatWithLlmWithMeta(messages, systemInstruction, options);
  if (options.returnMeta) return result;
  return result.content;
};

export default {
  OLLAMA_DEFAULT_URL,
  OLLAMA_DEFAULT_MODEL,
  checkOllamaStatus,
  getLlmStatus,
  generateText,
  generateTextWithMeta,
  generateJson,
  chatWithLlm,
  chatWithLlmWithMeta,
};
