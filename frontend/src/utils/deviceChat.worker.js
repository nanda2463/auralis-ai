import { env, pipeline } from '@huggingface/transformers';
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import mjs from 'onnxruntime-web/ort-wasm-simd-threaded.mjs?url';
import { deviceReply } from './deviceChat.js';

env.allowLocalModels = false;
env.backends.onnx.wasm.numThreads = 1;
env.backends.onnx.wasm.wasmPaths = {
  wasm: new URL(wasm, self.location.href).href,
  mjs: new URL(mjs, self.location.href).href,
};
let generate;
let lastMB = 0;

self.onmessage = async ({ data }) => {
  try {
    if (data.type === 'load') {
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
      self.postMessage({ type: 'testing' });
      deviceReply(await generate([{ role: 'user', content: 'Say hello.' }], { max_new_tokens: 6, do_sample: false }));
      self.postMessage({ type: 'ready' });
    } else if (data.type === 'ask') {
      const result = await generate(data.messages, { max_new_tokens: 256, do_sample: false });
      self.postMessage({ type: 'reply', reply: deviceReply(result) });
    }
  } catch {
    self.postMessage({ type: 'error' });
  }
};
