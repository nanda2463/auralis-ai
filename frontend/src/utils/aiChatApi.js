import axios from 'axios';
import { creatorAnswer, identity } from './identity.js';

export const AI_CHAT_TIMEOUT_MS = 90000;

export async function sendTutor(history, signal, quick = false) {
  const answer = creatorAnswer(history);
  if (answer) return answer;
  const messages = [];
  const encoder = new TextEncoder();
  for (const { role, content } of history.slice(-8).reverse()) {
    if (messages.length && encoder.encode(JSON.stringify([{ role, content }, ...messages])).length > 6000) break;
    messages.unshift({ role, content });
  }
  if (messages[0]?.role === 'assistant') messages.shift();
  const headers = { 'Content-Type': 'application/json' };
  const token = axios.defaults.headers.common.Authorization;
  if (token) headers.Authorization = token;
  const response = await fetch('/api/tutor', {
    method: 'POST', headers, redirect: 'error', credentials: 'omit',
    signal: AbortSignal.any([signal, AbortSignal.timeout(AI_CHAT_TIMEOUT_MS)]),
    body: JSON.stringify({ messages, quick, query: history.at(-1)?.query }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.reply) {
    const message = response.status === 429 ? 'Free tutor limit reached. Try later or change mode in AI Assistant.' :
      response.status === 401 ? 'Please sign in again.' :
      response.status === 413 ? 'Send a shorter excerpt.' : data.message || 'Cloud tutor unavailable. Try another mode.';
    throw Object.assign(new Error(message), { response: { status: response.status, data: { message } } });
  }
  return data;
}

export function formatAiChatError(err, fallbackMsg = 'Unable to reach Auralis AI right now.') {
  if (!err) return fallbackMsg;
  if (err.code === 'ERR_CANCELED') return 'Request cancelled.';
  if (err.name === 'TimeoutError') return 'The tutor took too long. Please retry.';
  if (err.code === 'ECONNABORTED' || String(err.message).toLowerCase().includes('timeout')) {
    return 'The AI model took too long to respond. Please retry or check AI Model Manager.';
  }
  const status = err.response?.status;
  const serverMsg = err.response?.data?.message;
  if (status === 429) {
    return serverMsg || 'AI rate or daily quota limit reached. Please wait a moment and try again.';
  }
  if (!err.response) {
    return 'Cannot connect to the Auralis backend server. Check your network connection.';
  }
  return serverMsg || fallbackMsg;
}

/**
 * General AI Assistant -> POST /api/ai/chat
 */
export async function sendGeneralChat({ messages, model, providerId, signal, systemPrompt }) {
  const answer = creatorAnswer(messages);
  if (answer) return answer;
  const res = await axios.post(
    '/api/ai/chat',
    {
      messages,
      systemPrompt: identity + ' ' + (systemPrompt || ''),
      model: model || undefined,
      providerId: providerId || undefined,
    },
    { timeout: AI_CHAT_TIMEOUT_MS, signal }
  );
  return res.data?.data || {};
}

/**
 * Study Chat Assistant -> POST /api/study-chat/message & GET /api/study-chat/history
 */
export async function sendStudyChat({ message, history = [], sessionId = null, signal, client = axios }) {
  const http = client || axios;
  const res = await http.post(
    '/api/study-chat/message',
    {
      message,
      history,
      sessionId: sessionId || undefined,
    },
    { timeout: AI_CHAT_TIMEOUT_MS, signal }
  );
  return res.data?.data || {};
}

export async function fetchStudyChatHistory({ sessionId = null, client = axios } = {}) {
  const http = client || axios;
  const params = sessionId ? { sessionId } : undefined;
  const res = await http.get('/api/study-chat/history', { params, timeout: 15000 });
  return res.data?.data?.messages || [];
}

/**
 * Wellness Companion -> POST /api/chat/message & POST /api/chat/end-session
 */
export async function sendWellnessChat({ message, history = [], signal }) {
  const res = await axios.post(
    '/api/chat/message',
    {
      message,
      history,
    },
    { timeout: AI_CHAT_TIMEOUT_MS, signal }
  );
  return res.data?.data || {};
}

export async function endWellnessChatSession({ messages }) {
  const res = await axios.post(
    '/api/chat/end-session',
    { messages },
    { timeout: 30000 }
  );
  return res.data?.data || {};
}
