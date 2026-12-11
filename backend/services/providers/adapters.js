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

export function inferModelCapabilities(modelId = '') {
  const lower = String(modelId).toLowerCase();
  const isVision =
    lower.includes('vision') ||
    lower.includes('llava') ||
    lower.includes('vl') ||
    lower.includes('gpt-4o') ||
    lower.includes('gpt-4.1') ||
    lower.includes('claude-3') ||
    lower.includes('claude-sonnet-4') ||
    lower.includes('claude-opus-4') ||
    lower.includes('gemini');
  const isToolCapable =
    lower.includes('gpt-4') ||
    lower.includes('qwen') ||
    lower.includes('nemotron') ||
    lower.includes('llama3.1') ||
    lower.includes('llama3.2') ||
    lower.includes('llama-3.3') ||
    lower.includes('mistral') ||
    lower.includes('claude') ||
    lower.includes('gemini');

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
      if (!id) return null;
      return {
        modelId: id,
        displayName: m?.name || id,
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

    async testConnection({ baseUrl, apiKey, timeoutMs = 8000 }) {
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
        });
        if (!res.ok) {
          const text = await res.text().catch(() => '');
          return {
            available: false,
            error: sanitizeProviderError(`Endpoint returned HTTP ${res.status}: ${text.slice(0, 120)}`),
            models: [],
          };
        }
        const data = await res.json().catch(() => ({}));
        const discovered = parseOpenAiModelList(data);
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
          error: err.name === 'AbortError' ? 'Connection timed out' : sanitizeProviderError(err.message),
          models: [],
        };
      } finally {
        clearTimeout(timer);
      }
    },

    async chatCompletion({ baseUrl, apiKey, modelId, messages, temperature = 0.4, timeoutMs = 45000 }) {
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
          }),
          signal: controller.signal,
        });
        if (!res.ok) {
          const text = await res.text().catch(() => '');
          throw new Error(sanitizeProviderError(`${label} HTTP ${res.status}: ${text.slice(0, 160)}`));
        }
        const data = await res.json();
        const content = data.choices?.[0]?.message?.content || '';
        if (!content.trim()) throw new Error(`${label} returned an empty response.`);
        return {
          content: content.trim(),
          modelUsed: data.model || modelId || defaultModel,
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
        });
        if (!res.ok) {
          const text = await res.text().catch(() => '');
          throw new Error(sanitizeProviderError(`${label} HTTP ${res.status}: ${text.slice(0, 160)}`));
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
            if (parsed.model) resolvedModel = parsed.model;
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

const geminiAdapter = {
  id: 'gemini',
  label: 'Google Gemini',
  protocol: 'google-gemini',
  defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta',
  defaultModel: 'gemini-2.5-flash',
  requiresApiKey: true,
  supportsCustomBaseUrl: true,
  isLocal: false,
  curatedModels: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash'],

  async testConnection({ baseUrl, apiKey, timeoutMs = 8000 }) {
    const cleanKey = String(apiKey || '').trim();
    if (!cleanKey) {
      return { available: false, error: 'Google Gemini API key is required.', models: [] };
    }
    const ssrf = await resolveAndValidateEndpoint(baseUrl || this.defaultBaseUrl, {
      allowLocal: process.env.NODE_ENV !== 'production',
    });
    if (!ssrf.valid) return { available: false, error: ssrf.reason, models: [] };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${ssrf.normalizedUrl}/models`, {
        method: 'GET',
        headers: { 'x-goog-api-key': cleanKey },
        signal: controller.signal,
      });
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        return {
          available: false,
          error: sanitizeProviderError(`Gemini HTTP ${res.status}: ${text.slice(0, 120)}`),
          models: [],
        };
      }
      const data = await res.json().catch(() => ({}));
      const discovered = Array.isArray(data.models)
        ? data.models
            .filter((m) => !m.supportedGenerationMethods || m.supportedGenerationMethods.includes('generateContent'))
            .map((m) => {
              const id = String(m.name || '').replace(/^models\//, '');
              return {
                modelId: id,
                displayName: m.displayName || id,
                capabilities: inferModelCapabilities(id),
                contextLength: Number(m.inputTokenLimit || 32768),
              };
            })
            .filter((m) => m.modelId)
        : [];
      return { available: true, error: null, normalizedUrl: ssrf.normalizedUrl, models: discovered };
    } catch (err) {
      return {
        available: false,
        error: err.name === 'AbortError' ? 'Connection timed out' : sanitizeProviderError(err.message),
        models: [],
      };
    } finally {
      clearTimeout(timer);
    }
  },

  _buildBody(messages, temperature) {
    const systemParts = [];
    const contents = [];
    for (const msg of messages || []) {
      const text = String(msg?.content || '');
      if (!text) continue;
      if (msg.role === 'system') {
        systemParts.push({ text });
      } else {
        contents.push({
          role: msg.role === 'assistant' ? 'model' : 'user',
          parts: [{ text }],
        });
      }
    }
    return {
      ...(systemParts.length > 0 ? { systemInstruction: { parts: systemParts } } : {}),
      contents,
      generationConfig: { temperature },
    };
  },

  async chatCompletion({ baseUrl, apiKey, modelId, messages, temperature = 0.4, timeoutMs = 45000 }) {
    const cleanKey = String(apiKey || '').trim();
    if (!cleanKey) throw new Error('Google Gemini API key is required.');
    const ssrf = await resolveAndValidateEndpoint(baseUrl || this.defaultBaseUrl, {
      allowLocal: process.env.NODE_ENV !== 'production',
    });
    if (!ssrf.valid) throw new Error(ssrf.reason);

    const model = String(modelId || this.defaultModel).replace(/^models\//, '');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${ssrf.normalizedUrl}/models/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': cleanKey,
        },
        body: JSON.stringify(this._buildBody(messages, temperature)),
        signal: controller.signal,
      });
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(sanitizeProviderError(`Gemini HTTP ${res.status}: ${text.slice(0, 160)}`));
      }
      const data = await res.json();
      const parts = data.candidates?.[0]?.content?.parts || [];
      const content = parts.map((p) => p.text || '').join('');
      if (!content.trim()) throw new Error('Google Gemini returned an empty response.');
      return {
        content: content.trim(),
        modelUsed: model,
        promptTokens: Number(data.usageMetadata?.promptTokenCount || 0),
        completionTokens: Number(data.usageMetadata?.candidatesTokenCount || 0),
      };
    } finally {
      clearTimeout(timer);
    }
  },

  async streamChatCompletion({ baseUrl, apiKey, modelId, messages, temperature = 0.4, timeoutMs = 60000, onToken }) {
    const cleanKey = String(apiKey || '').trim();
    if (!cleanKey) throw new Error('Google Gemini API key is required.');
    const ssrf = await resolveAndValidateEndpoint(baseUrl || this.defaultBaseUrl, {
      allowLocal: process.env.NODE_ENV !== 'production',
    });
    if (!ssrf.valid) throw new Error(ssrf.reason);

    const model = String(modelId || this.defaultModel).replace(/^models\//, '');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${ssrf.normalizedUrl}/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': cleanKey,
        },
        body: JSON.stringify(this._buildBody(messages, temperature)),
        signal: controller.signal,
      });
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(sanitizeProviderError(`Gemini HTTP ${res.status}: ${text.slice(0, 160)}`));
      }
      let fullText = '';
      await readSseStream(res, (line) => {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) return;
        try {
          const parsed = JSON.parse(trimmed.slice(5).trim());
          const delta = (parsed.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');
          if (delta) {
            fullText += delta;
            if (onToken) onToken(delta);
          }
        } catch {
          // Ignore partial SSE frames
        }
      });
      return { content: fullText.trim(), modelUsed: model, promptTokens: 0, completionTokens: 0 };
    } finally {
      clearTimeout(timer);
    }
  },
};

const anthropicAdapter = {
  id: 'anthropic',
  label: 'Anthropic Claude',
  protocol: 'anthropic-messages',
  defaultBaseUrl: 'https://api.anthropic.com/v1',
  defaultModel: 'claude-sonnet-4-20250514',
  requiresApiKey: true,
  supportsCustomBaseUrl: true,
  isLocal: false,
  curatedModels: ['claude-sonnet-4-20250514', 'claude-3-5-sonnet-20241022', 'claude-3-5-haiku-20241022'],

  async testConnection({ baseUrl, apiKey, timeoutMs = 8000 }) {
    const cleanKey = String(apiKey || '').trim();
    if (!cleanKey) {
      return { available: false, error: 'Anthropic API key is required.', models: [] };
    }
    const ssrf = await resolveAndValidateEndpoint(baseUrl || this.defaultBaseUrl, {
      allowLocal: process.env.NODE_ENV !== 'production',
    });
    if (!ssrf.valid) return { available: false, error: ssrf.reason, models: [] };

    const base = ssrf.normalizedUrl.endsWith('/v1') ? ssrf.normalizedUrl : `${ssrf.normalizedUrl}/v1`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${base}/models`, {
        method: 'GET',
        headers: {
          'x-api-key': cleanKey,
          'anthropic-version': '2023-06-01',
        },
        signal: controller.signal,
      });
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        return {
          available: false,
          error: sanitizeProviderError(`Anthropic HTTP ${res.status}: ${text.slice(0, 120)}`),
          models: [],
        };
      }
      const data = await res.json().catch(() => ({}));
      const discovered = Array.isArray(data.data)
        ? data.data.map((m) => ({
            modelId: m.id,
            displayName: m.display_name || m.id,
            capabilities: inferModelCapabilities(m.id),
            contextLength: 200000,
          }))
        : [];
      return { available: true, error: null, normalizedUrl: ssrf.normalizedUrl, models: discovered };
    } catch (err) {
      return {
        available: false,
        error: err.name === 'AbortError' ? 'Connection timed out' : sanitizeProviderError(err.message),
        models: [],
      };
    } finally {
      clearTimeout(timer);
    }
  },

  _buildBody(modelId, messages, temperature, stream = false) {
    const systemText = (messages || [])
      .filter((m) => m.role === 'system')
      .map((m) => String(m.content || ''))
      .filter(Boolean)
      .join('\n\n');
    const chatMessages = (messages || [])
      .filter((m) => m.role !== 'system')
      .map((m) => ({
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: String(m.content || ''),
      }));

    return {
      model: modelId || this.defaultModel,
      max_tokens: 2048,
      temperature,
      ...(systemText ? { system: systemText } : {}),
      messages: chatMessages,
      ...(stream ? { stream: true } : {}),
    };
  },

  async chatCompletion({ baseUrl, apiKey, modelId, messages, temperature = 0.4, timeoutMs = 45000 }) {
    const cleanKey = String(apiKey || '').trim();
    if (!cleanKey) throw new Error('Anthropic API key is required.');
    const ssrf = await resolveAndValidateEndpoint(baseUrl || this.defaultBaseUrl, {
      allowLocal: process.env.NODE_ENV !== 'production',
    });
    if (!ssrf.valid) throw new Error(ssrf.reason);

    const base = ssrf.normalizedUrl.endsWith('/v1') ? ssrf.normalizedUrl : `${ssrf.normalizedUrl}/v1`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${base}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': cleanKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify(this._buildBody(modelId, messages, temperature, false)),
        signal: controller.signal,
      });
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(sanitizeProviderError(`Anthropic HTTP ${res.status}: ${text.slice(0, 160)}`));
      }
      const data = await res.json();
      const content = (data.content || [])
        .filter((b) => b.type === 'text')
        .map((b) => b.text || '')
        .join('');
      if (!content.trim()) throw new Error('Anthropic Claude returned an empty response.');
      return {
        content: content.trim(),
        modelUsed: data.model || modelId || this.defaultModel,
        promptTokens: Number(data.usage?.input_tokens || 0),
        completionTokens: Number(data.usage?.output_tokens || 0),
      };
    } finally {
      clearTimeout(timer);
    }
  },

  async streamChatCompletion({ baseUrl, apiKey, modelId, messages, temperature = 0.4, timeoutMs = 60000, onToken }) {
    const cleanKey = String(apiKey || '').trim();
    if (!cleanKey) throw new Error('Anthropic API key is required.');
    const ssrf = await resolveAndValidateEndpoint(baseUrl || this.defaultBaseUrl, {
      allowLocal: process.env.NODE_ENV !== 'production',
    });
    if (!ssrf.valid) throw new Error(ssrf.reason);

    const base = ssrf.normalizedUrl.endsWith('/v1') ? ssrf.normalizedUrl : `${ssrf.normalizedUrl}/v1`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${base}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': cleanKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify(this._buildBody(modelId, messages, temperature, true)),
        signal: controller.signal,
      });
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(sanitizeProviderError(`Anthropic HTTP ${res.status}: ${text.slice(0, 160)}`));
      }
      let fullText = '';
      await readSseStream(res, (line) => {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) return;
        try {
          const parsed = JSON.parse(trimmed.slice(5).trim());
          if (parsed.type === 'content_block_delta' && parsed.delta?.text) {
            fullText += parsed.delta.text;
            if (onToken) onToken(parsed.delta.text);
          }
        } catch {
          // Ignore partial SSE frames
        }
      });
      return { content: fullText.trim(), modelUsed: modelId || this.defaultModel, promptTokens: 0, completionTokens: 0 };
    } finally {
      clearTimeout(timer);
    }
  },
};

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
      });
      if (!res.ok) {
        return { available: false, error: `Ollama returned HTTP ${res.status}`, models: [] };
      }
      const data = await res.json().catch(() => ({}));
      const discovered = Array.isArray(data.models)
        ? data.models.map((m) => ({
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
        error: err.name === 'AbortError' ? 'Connection timed out' : sanitizeProviderError(err.message),
        models: [],
      };
    } finally {
      clearTimeout(timer);
    }
  },

  async chatCompletion({ baseUrl, apiKey, modelId, messages, temperature = 0.4, timeoutMs = 45000 }) {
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
          options: { temperature },
        }),
        signal: controller.signal,
      });
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(sanitizeProviderError(`Ollama HTTP ${res.status}: ${text.slice(0, 160)}`));
      }
      const data = await res.json();
      const content = data.message?.content || data.response || '';
      if (!content.trim()) throw new Error('Ollama returned an empty response.');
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
      });
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(sanitizeProviderError(`Ollama HTTP ${res.status}: ${text.slice(0, 160)}`));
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
    requiresApiKey: false, // Can use backend NVIDIA_API_KEY or user-supplied key
    curatedModels: ['nvidia/nemotron-3-ultra-550b-a55b', 'nvidia/nemotron-mini-4b-instruct', 'meta/llama-3.1-8b-instruct'],
  }),
  openai: createOpenAiCompatibleAdapter({
    id: 'openai',
    label: 'OpenAI',
    defaultBaseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    requiresApiKey: true,
    curatedModels: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini'],
  }),
  gemini: geminiAdapter,
  anthropic: anthropicAdapter,
  openrouter: createOpenAiCompatibleAdapter({
    id: 'openrouter',
    label: 'OpenRouter',
    defaultBaseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'openai/gpt-4o-mini',
    requiresApiKey: true,
    curatedModels: ['openai/gpt-4o-mini', 'anthropic/claude-3.5-sonnet', 'google/gemini-2.5-flash'],
    extraHeaders: () => ({
      'HTTP-Referer': process.env.CORS_ORIGIN?.split(',')[0]?.trim() || 'https://auralis-ai.netlify.app',
      'X-Title': 'Auralis AI',
    }),
  }),
  groq: createOpenAiCompatibleAdapter({
    id: 'groq',
    label: 'Groq',
    defaultBaseUrl: 'https://api.groq.com/openai/v1',
    defaultModel: 'llama-3.3-70b-versatile',
    requiresApiKey: true,
    curatedModels: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'mixtral-8x7b-32768'],
  }),
  together: createOpenAiCompatibleAdapter({
    id: 'together',
    label: 'Together AI',
    defaultBaseUrl: 'https://api.together.xyz/v1',
    defaultModel: 'meta-llama/Llama-3.3-70B-Instruct-Turbo',
    requiresApiKey: true,
    curatedModels: ['meta-llama/Llama-3.3-70B-Instruct-Turbo', 'Qwen/Qwen2.5-72B-Instruct-Turbo'],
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
    label: 'OpenAI-Compatible Cloud',
    defaultBaseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    requiresApiKey: true,
  }),
  custom: createOpenAiCompatibleAdapter({
    id: 'custom',
    label: 'Custom OpenAI-Compatible',
    defaultBaseUrl: 'https://api.example.com/v1',
    defaultModel: 'custom-model',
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
  return Object.values(PROVIDER_ADAPTERS).map((a) => ({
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
