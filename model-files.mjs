import { localModels, modelBase } from './frontend/src/utils/localModels.js';
import { tutor } from './tutor.mjs';
export { ChatBudget } from './tutor.mjs';
const files = new Set(['config.json', 'generation_config.json', 'tokenizer.json', 'tokenizer_config.json', 'onnx/model_int8.onnx']);

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === '/api/tutor') return tutor(request, env);
    if (!pathname.startsWith('/device-model/')) return env.ASSETS.fetch(request);
    const path = pathname.slice('/device-model/'.length);
    const model = path.startsWith(localModels.tutor.path) ? localModels.tutor : localModels.compact;
    const file = path.slice(model.path.length);
    if (!files.has(file)) return new Response(null, { status: 404 });
    if (request.method !== 'GET') return new Response(null, { status: 405 });
    // No client headers, cookies, query parameters or request bodies go upstream.
    const probe = request.headers.get('range') === 'bytes=0-0';
    const source = await fetch(modelBase(model) + file, {
      redirect: 'follow', ...(probe && { headers: { Range: 'bytes=0-0' } }),
    });
    if (probe && source.status === 206) {
      return new Response(source.body, { status: 206, headers: {
        'Content-Range': source.headers.get('content-range'),
        'Cache-Control': 'no-store',
        'Content-Type': 'application/octet-stream',
        'Cross-Origin-Resource-Policy': 'same-origin',
      } });
    }
    if (source.status !== 200) return new Response(null, { status: source.status === 429 ? 429 : 502 });
    return new Response(source.body, { headers: {
      'Content-Type': file.endsWith('.json') ? 'application/json' : 'application/octet-stream',
      'Cache-Control': 'public, max-age=86400',
      'Cross-Origin-Resource-Policy': 'same-origin',
      'X-Content-Type-Options': 'nosniff',
    } });
  },
};
