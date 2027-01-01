import { tutorPrompt } from './studyGuide.js';
import { identity } from './identity.js';
export const MAX_DEVICE_CHARS = 3200;

const terms = text => new Set(text.toLowerCase().match(/[\p{L}\p{N}_]{2,}/gu) || []);

// Keep CPU inference bounded while searching the entire input, including its end.
export function prepareDeviceInput(input, file) {
  const question = input.trim() || 'Summarize the attached text.';
  const label = file ? '\n\n[Attached File: ' + file.name.slice(0, 180) + ']\n' : '';
  const full = question + label + (file?.content || '');
  if (full.length <= MAX_DEVICE_CHARS) return { content: full };

  const prompt = question.length <= 2200 ? question
    : question.slice(0, 1100) + '\n…\n' + question.slice(-1100);
  const prefix = prompt + label + '\nSelected excerpts:\n';
  const source = (question.length > 2200 ? question + '\n' : '') + (file?.content || '');
  const keywords = terms(question.length <= 2200 ? question : question.slice(-250));
  for (const word of 'the and for what where when which how does this that from explain summarize summary please text attached'.split(' ')) keywords.delete(word);
  const width = Math.floor((MAX_DEVICE_CHARS - prefix.length - 20) / 5);
  const chunks = [];
  for (let start = 0; start < source.length; start += width - 50) {
    const text = source.slice(start, start + width);
    let score = 0;
    for (const term of terms(text)) if (keywords.has(term)) score++;
    chunks.push({ start, text, score });
    if (start + width >= source.length) break;
  }
  const selected = new Set(chunks.filter(c => c.score).sort((a,b) => b.score - a.score).slice(0, 5));
  for (const fraction of [0, 1, .5, .25, .75]) {
    if (selected.size === 5) break;
    selected.add(chunks[Math.round(fraction * (chunks.length - 1))]);
  }
  const excerpts = [...selected].sort((a,b) => a.start - b.start).map(c => c.text);
  return { content: prefix + excerpts.join('\n…\n'), excerpted: true };
}

export const deviceFailures = {
  worker: 'The browser could not open the AI worker. Refresh Auralis and retry in a current Chrome or Edge tab.',
  wasm: 'WebAssembly with SIMD is unavailable in this browser. Try a current Chrome or Edge browser that supports WebAssembly.',
  network: 'The browser could not download the model from Hugging Face. Check access to huggingface.co and its file servers, then retry.',
  runtime: 'The browser could not load the Auralis CPU runtime. Refresh this page to pick up the latest files.',
  limited: 'The model host is limiting downloads. Please wait a few minutes before retrying.',
  storage: 'The browser could not cache the model. Retry without caching to run it in memory.',
  memory: 'The model ran out of memory. Close other tabs or try a device with more available RAM.',
  timeout: 'No progress for three minutes. Retry on a stable connection with this tab open.',
  testing: 'The model loaded but did not generate a test answer. Retry without caching to get a fresh copy.',
  model: 'The browser could not initialize the downloaded model. Retry without caching to get a fresh copy.',
  generation: 'The model stopped generating. Reload it and retry with a shorter question.',
};

// Only fixed categories cross the worker boundary. Never surface URLs, prompts or exception bodies.
export function deviceFailure(error, stage) {
  const details = String(error?.message || '');
  if (error?.name === 'QuotaExceededError' || /CacheStorage|quota exceeded/i.test(details)) return 'storage';
  if (/out of memory|allocation failed|cannot allocate|memory access out of bounds|array buffer allocation/i.test(details)) return 'memory';
  if (/429|too many requests/i.test(details)) return 'limited';
  if (/wasm|webassembly|backend available|dynamically imported module/i.test(details)) return 'runtime';
  if (/failed to fetch|networkerror|network error|fetch failed|load failed|remote file/i.test(details)) return 'network';
  return stage;
}

export function deviceMessages(messages) {
  const last = messages.at(-1);
  if (last?.role !== 'user' || !last.content?.trim()) throw new Error('Enter a question.');
  const current = prepareDeviceInput(last.content);
  const turns = [{ role: 'user', content: current.content }];
  let remaining = MAX_DEVICE_CHARS - current.content.length;
  for (let i = messages.length - 3; i >= 0; i -= 2) {
    const question = messages[i];
    const answer = messages[i + 1];
    if (question.role !== 'user' || answer.role !== 'assistant' || !answer.content) break;
    remaining -= question.content.length + answer.content.length;
    if (remaining < 0) break;
    turns.unshift(question, answer);
  }
  let instruction = 'You are Auralis, a study tutor. Answer directly in plain language. Follow the requested format and number of examples exactly. Build on prior turns. If unsure, say so.';
  const duration = current.content.match(/\b(\d{1,3})\s*(?:minutes?|mins?)\b/i);
  if (duration && /\b(plan|schedule|revise|revision)\b/i.test(current.content) && Number(duration[1]) >= 5
    && !/\b\d+\s*(?:minutes?|mins?)\b/i.test(current.content.slice(duration.index + duration[0].length))) {
    const total = Number(duration[1]);
    const review = Math.round(total / 5);
    instruction += ' For a timed study session use these three intervals in minutes: 0–' + review + ' recall, ' + review + '–' + (total - review) + ' practice, ' + (total - review) + '–' + total + ' check. Give a specific task for each.';
  }
  return [
    { role: 'system', content: identity + ' ' + instruction + ' ' + tutorPrompt(messages) },
    ...turns.map(({ role, content }) => ({ role, content })),
  ];
}

export function onlyAcknowledgement(reply) {
  return reply.length < 220 && !/[?\d\n:]/.test(reply)
    && /^(?:sure[!,. ]+|of course[!,. ]+|absolutely[!,. ]+)?(?:i[’']?m here to help|i(?: can|[’']d be happy to) help|(?:now that .{1,60}, )?let[’']s (?:get started|start|begin)\b)/i.test(reply.trim())
    && !/[.!]\s+\w/.test(reply.trim().replace(/^(sure|of course|absolutely)[!.]\s+/i, ''));
}

export function deviceReply(output) {
  const reply = output?.[0]?.generated_text?.at(-1);
  if (reply?.role !== 'assistant' || typeof reply.content !== 'string' || !reply.content.trim()) {
    throw new Error('No local answer');
  }
  return reply.content.trim();
}
