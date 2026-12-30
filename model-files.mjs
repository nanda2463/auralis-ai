import { localModels, modelBase } from './frontend/src/utils/localModels.js';
const files = new Set(['config.json', 'generation_config.json', 'tokenizer.json', 'tokenizer_config.json', 'onnx/model_int8.onnx']);

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (!pathname.startsWith('/device-model/')) return env.ASSETS.fetch(request);
    const path = pathname.slice('/device-model/'.length);
    const model = path.startsWith(localModels.tutor.path) ? localModels.tutor : localModels.compact;
    const file = path.slice(model.path.length);
    if (!files.has(file)) return new Response(null, { status: 404 });
    if (request.method !== 'GET') return new Response(null, { status: 405 });
    // No client headers, cookies, query parameters or request bodies go upstream.
    const source = await fetch(modelBase(model) + file, { redirect: 'follow' });
    if (source.status !== 200) return new Response(null, { status: source.status === 429 ? 429 : 502 });
    return new Response(source.body, { headers: {
      'Content-Type': file.endsWith('.json') ? 'application/json' : 'application/octet-stream',
      'Cache-Control': 'public, max-age=86400',
      'Cross-Origin-Resource-Policy': 'same-origin',
      'X-Content-Type-Options': 'nosniff',
    } });
  },
};
