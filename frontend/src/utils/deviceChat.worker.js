import { env, pipeline } from '@huggingface/transformers';
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import mjs from 'onnxruntime-web/ort-wasm-simd-threaded.mjs?url';
import { deviceFailure, deviceReply, onlyAcknowledgement } from './deviceChat.js';
import { revisionPlan } from './revisionPlan.js';

env.allowLocalModels = false;
// Use the versioned, same-origin runtime directly instead of creating a blob module.
env.useWasmCache = false;
env.backends.onnx.wasm.numThreads = 1;
env.backends.onnx.wasm.wasmPaths = {
  wasm: new URL(wasm, self.location.href).href,
  mjs: new URL(mjs, self.location.href).href,
};
let generate;
let lastMB = 0;

self.onmessage = async ({ data }) => {
  let stage = data.type === 'load' ? 'model' : 'generation';
  try {
    if (data.type === 'load') {
      if (typeof WebAssembly === 'undefined' || !WebAssembly.validate(new Uint8Array([
        0,97,115,109,1,0,0,0,1,5,1,96,0,1,123,3,2,1,0,10,10,1,8,0,65,0,253,15,253,98,11,
      ]))) {
        self.postMessage({ type: 'error', reason: 'wasm' });
        return;
      }
      if (data.fresh) env.useBrowserCache = false;
      const fetchModel = env.fetch;
      env.fetch = async (url, options) => {
        const request = () => fetchModel(url, { ...options, cache: data.fresh ? 'reload' : 'default' });
        let response = await request().catch(() => null);
        const prefix = 'https://huggingface.co/HuggingFaceTB/SmolLM2-360M-Instruct/resolve/a10cc1512eabd3dde888204e902eca88bddb4951/';
        if ((!response || [401, 403, 500, 502, 503, 504].includes(response.status)) && String(url).startsWith(prefix)) {
          const path = '/device-model/' + String(url).slice(prefix.length);
          response = await fetchModel(new URL(path, self.location.href), {
            credentials: 'omit', cache: 'reload', signal: options?.signal,
          }).catch(() => null);
        }
        if (!response) throw new Error('Failed to fetch');
        if (response.status === 429) throw new Error('429');
        if (response.status >= 500 || response.status === 403 || response.status === 401) {
          throw new Error('Failed to fetch');
        }
        return response;
      };
      self.postMessage({ type: 'starting' });
      generate = await pipeline('text-generation', 'HuggingFaceTB/SmolLM2-360M-Instruct', {
        revision: 'a10cc1512eabd3dde888204e902eca88bddb4951',
        device: 'wasm', dtype: 'int8',
        progress_callback(event) {
          const mb = Math.floor(event.loaded / 1e6);
          if (event.status === 'progress' && mb > lastMB) {
            lastMB = mb;
            self.postMessage({ type: 'progress', mb });
          }
        },
      });
      stage = 'testing';
      self.postMessage({ type: 'testing' });
      deviceReply(await generate([{ role: 'user', content: 'Say hello.' }], { max_new_tokens: 6, do_sample: false }));
      self.postMessage({ type: 'ready' });
    } else if (data.type === 'ask') {
      const plan = revisionPlan(data.messages);
      if (plan) {
        self.postMessage({ type: 'reply', reply: plan, planner: true });
        return;
      }
      const options = { max_new_tokens: 384, do_sample: false, repetition_penalty: 1.12 };
      let reply = deviceReply(await generate(data.messages, options));
      if (onlyAcknowledgement(reply)) {
        const retry = data.messages.map((turn, i) => i === data.messages.length - 1
          ? { ...turn, content: turn.content + '\nGive three concrete steps with an example. Begin with step 1.' }
          : turn);
        reply = deviceReply(await generate(retry, options));
        if (onlyAcknowledgement(reply)) reply = 'I couldn’t turn that into useful steps. Which specific topic should we tackle first?';
      }
      self.postMessage({ type: 'reply', reply });
    }
  } catch (error) {
    self.postMessage({ type: 'error', reason: deviceFailure(error, stage) });
  }
};
