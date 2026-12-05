/**
 * AI Service adapter
 * Proxies to the unified llmService which prioritizes local Ollama (qwen2.5:1.5b)
 * and falls back to Google Gemini when configured.
 */
import {
  generateText as llmGenerateText,
  generateJson as llmGenerateJson,
  getLlmStatus as llmGetStatus,
  chatWithLlm as llmChat,
} from './llmService.js';

export const generateText = async (systemInstruction, userPrompt, options = {}) => {
  return llmGenerateText(systemInstruction, userPrompt, options);
};

export const generateJson = async (systemInstruction, userPrompt, options = {}) => {
  return llmGenerateJson(systemInstruction, userPrompt, options);
};

export const chat = async (messages, systemInstruction, options = {}) => {
  return llmChat(messages, systemInstruction, options);
};

export const getStatus = async () => {
  return llmGetStatus();
};

export default {
  generateText,
  generateJson,
  chat,
  getStatus,
};
