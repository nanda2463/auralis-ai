import { env, pipeline, TextStreamer } from '@huggingface/transformers';
import { localModels, modelBase } from './localModels.js';
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import mjs from 'onnxruntime-web/ort-wasm-simd-threaded.mjs?url';
import { deviceFailure, deviceReply, onlyAcknowledgement } from './deviceChat.js';
import { revisionPlan, studyTask } from './revisionPlan.js';

env.allowLocalModels = false;
// Use the versioned, same-origin runtime directly instead of creating a blob module.
env.useWasmCache = false;
env.backends.onnx.wasm.numThreads = 1;
env.backends.onnx.wasm.wasmPaths = {
  wasm: new URL(wasm, self.location.href).href,
  mjs: new URL(mjs, self.location.href).href,
};
let generate;
let tokenizerOptions;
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
      const model = data.model === 'tutor' ? localModels.tutor : localModels.compact;
      tokenizerOptions = model === localModels.tutor ? { tokenizer_encode_kwargs: { enable_thinking: false } } : {};
      const fetchModel = env.fetch;
      env.fetch = async (url, options) => {
        const request = () => fetchModel(url, { ...options, cache: data.fresh ? 'reload' : 'default' });
        let response = await request().catch(() => null);
        const prefix = modelBase(model);
        if ((!response || [401, 403, 500, 502, 503, 504].includes(response.status)) && String(url).startsWith(prefix)) {
          const path = '/device-model/' + model.path + String(url).slice(prefix.length);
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
      generate = await pipeline('text-generation', model.repo, {
        revision: model.revision,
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
      deviceReply(await generate([{ role: 'user', content: 'Say hello.' }], { ...tokenizerOptions, max_new_tokens: 12, do_sample: false }));
      self.postMessage({ type: 'ready' });
    } else if (data.type === 'ask') {
      const plan = revisionPlan(data.messages);
      if (plan) {
        self.postMessage({ type: 'reply', reply: plan, planner: true });
        return;
      }
      const task = studyTask(data.messages);
      if (task) {
        self.postMessage({ type: 'chunk', text: task.prefix });
        const complete = async prompt => deviceReply(await generate([{ role: 'user', content: prompt }], {
          ...tokenizerOptions, max_new_tokens: task.limit, do_sample: false, repetition_penalty: 1.1,
        }));
        let exercise = await complete(task.prompt);
        if (task.hint && exercise.includes('?')) {
          exercise = await complete(task.prompt + '\nStart with “Remember that” and state a useful fact.');
        }
        if (!task.hint && exercise.includes('?')) exercise = exercise.slice(0, exercise.indexOf('?') + 1);
        self.postMessage({ type: 'reply', reply: task.prefix + exercise });
        return;
      }
      const options = {
        ...tokenizerOptions, max_new_tokens: 320, do_sample: false, repetition_penalty: 1.1,
        no_repeat_ngram_size: 8,
        streamer: new TextStreamer(generate.tokenizer, {
          skip_prompt: true, skip_special_tokens: true,
          callback_function: text => self.postMessage({ type: 'chunk', text }),
        }),
      };
      let reply = deviceReply(await generate(data.messages, options));
      if (onlyAcknowledgement(reply)) {
        self.postMessage({ type: 'chunk', reset: true });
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
