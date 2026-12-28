import { resolveAndValidateEndpoint } from '../../utils/cryptoAndSsrf.js';

export function sanitizeProviderError(message, fallback = 'Provider request failed') {
  const raw = String(message || fallback);
  return raw
    .replace(/Bearer\s+\S+/gi, 'Bearer [REDACTED]')
    .replace(/nvapi-\S+/gi, '[REDACTED]')
    .replace(/sk-ant-\S+/gi, '[REDACTED]')
    .replace(/sk-[a-zA-Z0-9_-]{12,}/g, '[REDACTED]')
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED]')
    .replace(/gsk_[0-9A-Za-z_-]{16,}/g, '[REDACTED]')
    .slice(0, 480);
}

export function redactProviderKey(value, apiKey) {
  return typeof value === 'string' && apiKey ? value.replaceAll(apiKey, '[REDACTED]') : value;
}

function inferenceHttpError(label, status) {
  const details = {
    401: 'The provider rejected your API key. Check it in AI Model Manager.',
    403: 'Your API key does not have permission to use this model.',
    404: 'The model or inference endpoint is unavailable for this account.',
    429: 'The provider rate limit or quota was reached.',
  };
  return new Error(`${label} HTTP ${status}. ${details[status] || 'The provider request failed.'}`);
}

function providerRequestError(err) {
  return new Error(err.name === 'AbortError' || err.name === 'TimeoutError'
    ? 'Provider request timed out.'
    : 'Unable to complete the provider request.');
}

export function inferModelCapabilities(modelId = '') {
  const lower = String(modelId).toLowerCase();
  const isVision =
    lower.includes('vision') ||
    lower.includes('llava') ||
    lower.includes('vl');
  const isToolCapable =
    lower.includes('qwen') ||
    lower.includes('nemotron') ||
    lower.includes('llama3.1') ||
    lower.includes('llama3.2') ||
    lower.includes('llama-3.1') ||
    lower.includes('llama-3.3') ||
    lower.includes('mistral');

  return {
    textGeneration: true,
    imageUnderstanding: isVision,
    documentProcessing: true,
    structuredOutput: true,
    toolCalling: isToolCapable,
  };
}

function normalizeOpenAiBaseUrl(baseUrl) {
  const clean = String(baseUrl || '').trim().replace(/\/+$/, '');
  return clean;
}

function openAiEndpoint(baseUrl, pathSuffix) {
  const clean = normalizeOpenAiBaseUrl(baseUrl);
  if (clean.endsWith('/v1') || /\/openai\/v1$/i.test(clean) || /\/api\/v1$/i.test(clean)) {
    return `${clean}${pathSuffix}`;
  }
  return `${clean}/v1${pathSuffix}`;
}

function parseOpenAiModelList(data) {
  const list = Array.isArray(data?.data) ? data.data : Array.isArray(data) ? data : [];
  return list
    .map((m) => {
      const id = typeof m === 'string' ? m : m?.id;
      if (typeof id !== 'string' || !id.trim() || id.length > 180) return null;
      return {
        modelId: id,
        displayName: typeof m?.name === 'string' && m.name.length <= 180 ? m.name : id,
        capabilities: inferModelCapabilities(id),
        contextLength: Number(m?.context_length || m?.contextLength || 16384),
      };
    })
    .filter(Boolean);
}

async function readSseStream(res, onLine) {
  const reader = res.body?.getReader();
  if (!reader) return;
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() || '';
    for (const line of lines) {
      onLine(line);
    }
  }
  if (buffer.trim()) {
    onLine(buffer);
  }
}

function createOpenAiCompatibleAdapter({
  id,
  label,
  defaultBaseUrl,
  defaultModel,
  requiresApiKey = true,
  supportsCustomBaseUrl = true,
  isLocal = false,
  curatedModels = [],
  extraHeaders = () => ({}),
}) {
  return {
    id,
    label,
    protocol: 'openai-compatible',
    defaultBaseUrl,
    defaultModel,
    requiresApiKey,
    supportsCustomBaseUrl,
    isLocal,
    curatedModels,

    async testConnection({ baseUrl, apiKey, timeoutMs = 15000 }) {
      const targetUrl = baseUrl || defaultBaseUrl;
      const ssrf = await resolveAndValidateEndpoint(targetUrl, {
        allowLocal: process.env.NODE_ENV !== 'production',
      });
      if (!ssrf.valid) {
        return {
          available: false,
          error: ssrf.reason,
          isLocalEndpoint: Boolean(ssrf.isLocalEndpoint),
          models: [],
        };
      }

      const headers = {
        'Content-Type': 'application/json',
        ...extraHeaders(),
        ...(apiKey ? { Authorization: `Bearer ${String(apiKey).trim()}` } : {}),
      };

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetch(openAiEndpoint(ssrf.normalizedUrl, '/models'), {
          method: 'GET',
          headers,
          signal: controller.signal,
          redirect: 'error',
        });
        if (!res.ok) {
          return {
            available: false,
            error: inferenceHttpError(label, res.status).message,
            models: [],
          };
        }
        const data = await res.json().catch(() => ({}));
        const discovered = parseOpenAiModelList(data).filter((model) =>
          !apiKey || !(String(model.modelId).includes(apiKey) || String(model.displayName).includes(apiKey))
        );
        return {
          available: true,
          error: null,
          normalizedUrl: ssrf.normalizedUrl,
          models: discovered.length > 0 ? discovered : curatedModels.map((m) => ({
            modelId: m,
            displayName: m,
            capabilities: inferModelCapabilities(m),
            contextLength: 16384,
          })),
        };
      } catch (err) {
        return {
          available: false,
          error: providerRequestError(err).message,
          models: [],
        };
      } finally {
        clearTimeout(timer);
      }
    },

    async chatCompletion({ baseUrl, apiKey, modelId, messages, temperature = 0.4, timeoutMs = 45000, maxTokens }) {
      const targetUrl = baseUrl || defaultBaseUrl;
      const ssrf = await resolveAndValidateEndpoint(targetUrl, {
        allowLocal: process.env.NODE_ENV !== 'production',
      });
      if (!ssrf.valid) throw new Error(ssrf.reason);

      const headers = {
        'Content-Type': 'application/json',
        ...extraHeaders(),
        ...(apiKey ? { Authorization: `Bearer ${String(apiKey).trim()}` } : {}),
      };

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetch(openAiEndpoint(ssrf.normalizedUrl, '/chat/completions'), {
          method: 'POST',
          headers,
          body: JSON.stringify({
            model: modelId || defaultModel,
            messages,
            temperature,
            stream: false,
            ...(maxTokens ? { max_tokens: maxTokens } : {}),
          }),
          signal: controller.signal,
          redirect: 'error',
        });
        if (!res.ok) {
          throw inferenceHttpError(label, res.status);
        }
        const data = await res.json().catch(() => ({}));
        const content = data?.choices?.[0]?.message?.content;
        if (typeof content !== 'string' || !content.trim()) throw new Error(`${label} returned an empty response.`);
        return {
          content: content.trim(),
          modelUsed: typeof data.model === 'string' ? data.model : modelId || defaultModel,
          promptTokens: Number(data.usage?.prompt_tokens || 0),
          completionTokens: Number(data.usage?.completion_tokens || 0),
        };
      } finally {
        clearTimeout(timer);
      }
    },

    async streamChatCompletion({ baseUrl, apiKey, modelId, messages, temperature = 0.4, timeoutMs = 60000, onToken }) {
      const targetUrl = baseUrl || defaultBaseUrl;
      const ssrf = await resolveAndValidateEndpoint(targetUrl, {
        allowLocal: process.env.NODE_ENV !== 'production',
      });
      if (!ssrf.valid) throw new Error(ssrf.reason);

      const headers = {
        'Content-Type': 'application/json',
        ...extraHeaders(),
        ...(apiKey ? { Authorization: `Bearer ${String(apiKey).trim()}` } : {}),
      };

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetch(openAiEndpoint(ssrf.normalizedUrl, '/chat/completions'), {
          method: 'POST',
          headers,
          body: JSON.stringify({
            model: modelId || defaultModel,
            messages,
            temperature,
            stream: true,
          }),
          signal: controller.signal,
          redirect: 'error',
        });
        if (!res.ok) {
          throw inferenceHttpError(label, res.status);
        }

        let fullText = '';
        let resolvedModel = modelId || defaultModel;
        await readSseStream(res, (line) => {
          const trimmed = line.trim();
          if (!trimmed.startsWith('data:')) return;
          const payload = trimmed.slice(5).trim();
          if (!payload || payload === '[DONE]') return;
          try {
            const parsed = JSON.parse(payload);
            if (typeof parsed.model === 'string') resolvedModel = parsed.model;
            const delta = parsed.choices?.[0]?.delta?.content || '';
            if (delta) {
              fullText += delta;
              if (onToken) onToken(delta);
            }
          } catch {
            // Ignore malformed partial SSE frames
          }
        });
        return { content: fullText.trim(), modelUsed: resolvedModel, promptTokens: 0, completionTokens: 0 };
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

const ollamaAdapter = {
  id: 'ollama',
  label: 'Ollama (Local / Tunnel)',
  protocol: 'ollama-native',
  defaultBaseUrl: 'http://127.0.0.1:11434',
  defaultModel: 'nemotron-mini:4b',
  requiresApiKey: false,
  supportsCustomBaseUrl: true,
  isLocal: true,
  curatedModels: ['nemotron-mini:4b', 'llama3.2:3b', 'qwen2.5:3b'],

  async testConnection({ baseUrl, apiKey, timeoutMs = 6000 }) {
    const ssrf = await resolveAndValidateEndpoint(baseUrl || this.defaultBaseUrl, {
      allowLocal: process.env.NODE_ENV !== 'production',
    });
    if (!ssrf.valid) {
      return {
        available: false,
        error: ssrf.reason,
        isLocalEndpoint: Boolean(ssrf.isLocalEndpoint),
        models: [],
      };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${ssrf.normalizedUrl}/api/tags`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          ...(apiKey ? { Authorization: `Bearer ${String(apiKey).trim()}` } : {}),
        },
        signal: controller.signal,
        redirect: 'error',
      });
      if (!res.ok) {
        return { available: false, error: `Ollama returned HTTP ${res.status}`, models: [] };
      }
      const data = await res.json().catch(() => ({}));
      const discovered = Array.isArray(data.models)
        ? data.models.filter((m) => typeof m?.name === 'string' && m.name.length <= 180).map((m) => ({
            modelId: m.name,
            displayName: m.name,
            capabilities: inferModelCapabilities(m.name),
            contextLength: 8192,
          }))
        : [];
      return { available: true, error: null, normalizedUrl: ssrf.normalizedUrl, models: discovered };
    } catch (err) {
      return {
        available: false,
        error: providerRequestError(err).message,
        models: [],
      };
    } finally {
      clearTimeout(timer);
    }
  },

  async chatCompletion({ baseUrl, apiKey, modelId, messages, temperature = 0.4, timeoutMs = 45000, maxTokens }) {
    const ssrf = await resolveAndValidateEndpoint(baseUrl || this.defaultBaseUrl, {
      allowLocal: process.env.NODE_ENV !== 'production',
    });
    if (!ssrf.valid) throw new Error(ssrf.reason);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${ssrf.normalizedUrl}/api/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(apiKey ? { Authorization: `Bearer ${String(apiKey).trim()}` } : {}),
        },
        body: JSON.stringify({
          model: modelId || this.defaultModel,
          messages,
          stream: false,
          options: { temperature, ...(maxTokens ? { num_predict: maxTokens } : {}) },
        }),
        signal: controller.signal,
        redirect: 'error',
      });
      if (!res.ok) {
        throw inferenceHttpError('Ollama', res.status);
      }
      const data = await res.json().catch(() => ({}));
      const content = data?.message?.content || data?.response;
      if (typeof content !== 'string' || !content.trim()) throw new Error('Ollama returned an empty response.');
      return {
        content: content.trim(),
        modelUsed: modelId || this.defaultModel,
        promptTokens: Number(data.prompt_eval_count || 0),
        completionTokens: Number(data.eval_count || 0),
      };
    } finally {
      clearTimeout(timer);
    }
  },

  async streamChatCompletion({ baseUrl, apiKey, modelId, messages, temperature = 0.4, timeoutMs = 60000, onToken }) {
    const ssrf = await resolveAndValidateEndpoint(baseUrl || this.defaultBaseUrl, {
      allowLocal: process.env.NODE_ENV !== 'production',
    });
    if (!ssrf.valid) throw new Error(ssrf.reason);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${ssrf.normalizedUrl}/api/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(apiKey ? { Authorization: `Bearer ${String(apiKey).trim()}` } : {}),
        },
        body: JSON.stringify({
          model: modelId || this.defaultModel,
          messages,
          stream: true,
          options: { temperature },
        }),
        signal: controller.signal,
        redirect: 'error',
      });
      if (!res.ok) {
        throw inferenceHttpError('Ollama', res.status);
      }
      let fullText = '';
      await readSseStream(res, (line) => {
        const trimmed = line.trim();
        if (!trimmed) return;
        try {
          const parsed = JSON.parse(trimmed);
          const delta = parsed.message?.content || parsed.response || '';
          if (delta) {
            fullText += delta;
            if (onToken) onToken(delta);
          }
        } catch {
          // Ignore malformed NDJSON chunk
        }
      });
      return { content: fullText.trim(), modelUsed: modelId || this.defaultModel, promptTokens: 0, completionTokens: 0 };
    } finally {
      clearTimeout(timer);
    }
  },
};

export const PROVIDER_ADAPTERS = {
  'nvidia-nemotron': createOpenAiCompatibleAdapter({
    id: 'nvidia-nemotron',
    label: 'NVIDIA NIM',
    defaultBaseUrl: 'https://integrate.api.nvidia.com/v1',
    defaultModel: 'nvidia/nemotron-3-ultra-550b-a55b',
    requiresApiKey: true,
    curatedModels: [],
  }),
  ollama: ollamaAdapter,
  lmstudio: createOpenAiCompatibleAdapter({
    id: 'lmstudio',
    label: 'LM Studio',
    defaultBaseUrl: 'http://127.0.0.1:1234',
    defaultModel: 'local-model',
    requiresApiKey: false,
    isLocal: true,
  }),
  'openai-compatible': createOpenAiCompatibleAdapter({
    id: 'openai-compatible',
    label: 'NVIDIA NIM / OpenAI-Compatible',
    defaultBaseUrl: 'https://integrate.api.nvidia.com/v1',
    defaultModel: 'nvidia/nemotron-3-ultra-550b-a55b',
    requiresApiKey: true,
  }),
  custom: createOpenAiCompatibleAdapter({
    id: 'custom',
    label: 'Custom Endpoint',
    defaultBaseUrl: 'https://integrate.api.nvidia.com/v1',
    defaultModel: 'nvidia/nemotron-3-ultra-550b-a55b',
    requiresApiKey: false,
  }),
};

export const VALID_PROVIDER_TYPES = Object.keys(PROVIDER_ADAPTERS);

export function getProviderAdapter(providerType, baseUrl = '') {
  if (
    providerType === 'nvidia-nemotron' &&
    baseUrl &&
    !/integrate\.api\.nvidia\.com/i.test(baseUrl) &&
    !String(baseUrl).trim().replace(/\/+$/, '').endsWith('/v1')
  ) {
    return ollamaAdapter;
  }
  return PROVIDER_ADAPTERS[providerType] || PROVIDER_ADAPTERS.custom;
}

export function getSupportedProvidersCatalog() {
  return Object.values(PROVIDER_ADAPTERS)
    .map((a) => ({
      id: a.id,
      label: a.label,
      protocol: a.protocol,
      defaultBaseUrl: a.defaultBaseUrl,
      defaultModel: a.defaultModel,
      requiresApiKey: a.requiresApiKey,
      supportsCustomBaseUrl: a.supportsCustomBaseUrl,
      isLocal: a.isLocal,
      curatedModels: a.curatedModels || [],
    }));
}
