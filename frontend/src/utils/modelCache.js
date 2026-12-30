import { modelBase } from './localModels.js';

// Keep existing Transformers.js downloads, including versioned tokenizer metadata.
export const cacheName = 'transformers-cache';
export const weights = 'onnx/model_int8.onnx';
const files = [weights, 'config.json', 'generation_config.json', 'tokenizer.json',
  'tokenizer_config.json?__transformersjs_cache_version=1'];

export async function savedFiles(model) {
  try {
    const cache = await caches.open(cacheName);
    const urls = new Set((await cache.keys()).map(request => request.url));
    const has = file => urls.has(modelBase(model) + file);
    return { complete: files.every(has), weights: has(weights) };
  } catch {
    return { complete: false, weights: false, unavailable: true };
  }
}

export function modelFetcher(fetchFile, model, { fresh, savedOnly }, onDownload) {
  const prefix = modelBase(model);
  return async (url, options = {}) => {
    const file = String(url).startsWith(prefix) ? String(url).slice(prefix.length) : '';
    if (!file) return fetchFile(url, options);
    if (savedOnly) throw new Error('CacheStorage miss');
    const probe = new Headers(options.headers).get('range') === 'bytes=0-0';
    if (!probe && file === weights) onDownload();
    let response = await fetchFile(url, fresh ? { ...options, cache: 'reload' } : options).catch(() => null);
    if (!response || [401, 403, 500, 502, 503, 504].includes(response.status)) {
      const path = '/device-model/' + model.path + file;
      response = await fetchFile(new URL(path, self.location.href), {
        credentials: 'omit', cache: fresh ? 'reload' : 'default', signal: options.signal,
        headers: probe ? { Range: 'bytes=0-0' } : {},
      }).catch(() => null);
    }
    if (!response) throw new Error('Failed to fetch');
    if (response.status === 429) throw new Error('429');
    if (response.status >= 500 || response.status === 403 || response.status === 401) throw new Error('Failed to fetch');
    return response;
  };
}
