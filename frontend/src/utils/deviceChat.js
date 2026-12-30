export const MAX_DEVICE_CHARS = 3200;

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
  if (last.content.length > MAX_DEVICE_CHARS) {
    throw new Error('On-device chat accepts up to 3,200 characters including attachments. Send a shorter excerpt.');
  }
  const turns = [last];
  let remaining = MAX_DEVICE_CHARS - last.content.length;
  for (let i = messages.length - 3; i >= 0; i -= 2) {
    const question = messages[i];
    const answer = messages[i + 1];
    if (question.role !== 'user' || answer.role !== 'assistant' || !answer.content) break;
    remaining -= question.content.length + answer.content.length;
    if (remaining < 0) break;
    turns.unshift(question, answer);
  }
  return [
    { role: 'system', content: 'You are Auralis, a study assistant. Answer briefly and clearly. If unsure, say so.' },
    ...turns.map(({ role, content }) => ({ role, content })),
  ];
}

export function deviceReply(output) {
  const reply = output?.[0]?.generated_text?.at(-1);
  if (reply?.role !== 'assistant' || typeof reply.content !== 'string' || !reply.content.trim()) {
    throw new Error('No local answer');
  }
  return reply.content.trim();
}
