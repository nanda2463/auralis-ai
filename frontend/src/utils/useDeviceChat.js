import { useEffect, useRef, useState } from 'react';
import { deviceMessages, deviceFailures } from './deviceChat';
import { localModels } from './localModels';
import { savedFiles } from './modelCache';
import { creatorAnswer } from './identity.js';

export function useDeviceChat(enabled) {
  const worker = useRef(null);
  const timer = useRef(null);
  const pending = useRef(null);
  const [status, setStatus] = useState('idle');
  const [progress, setProgress] = useState('');
  const [failure, setFailure] = useState('');
  const [partial, setPartial] = useState('');
  const [saved, setSaved] = useState(null);
  const [restored, setRestored] = useState(false);
  const [model, setModel] = useState(() => {
    try { return localStorage.getItem('auralis.localModel') === 'compact' ? 'compact' : 'tutor'; }
    catch { return 'tutor'; }
  });

  function selectModel(next) {
    if (pending.current || !Object.hasOwn(localModels, next)) return;
    stop();
    setSaved(null);
    setModel(next);
    try { localStorage.setItem('auralis.localModel', next); } catch { /* Session only */ }
  }

  function stop(reason = '') {
    clearTimeout(timer.current);
    worker.current?.terminate();
    worker.current = null;
    pending.current?.reject(Object.assign(new Error('Local generation stopped'), {
      code: reason ? 'DEVICE_FAILED' : 'ERR_CANCELED',
    }));
    pending.current = null;
    setFailure(reason);
    setPartial('');
    setStatus(reason ? 'failed' : 'idle');
  }

  useEffect(() => () => {
    clearTimeout(timer.current);
    worker.current?.terminate();
    worker.current = null;
    pending.current?.reject(Object.assign(new Error('Closed'), { code: 'ERR_CANCELED' }));
    pending.current = null;
  }, []);

  useEffect(() => {
    if (!enabled) return;
    let disposed = false;
    savedFiles(localModels[model]).then(files => {
      if (disposed || worker.current) return;
      setSaved(files);
      if (files.complete) load(false, true);
    });
    return () => { disposed = true; };
  }, [enabled, model]);

  function load(fresh = false, savedOnly = false) {
    if (worker.current) return;
    setStatus('loading');
    setProgress('Starting AI worker…');
    try {
      const instance = new Worker(new URL('./deviceChat.worker.js', import.meta.url), { type: 'module' });
      worker.current = instance;
      const deadline = () => {
        clearTimeout(timer.current);
        timer.current = setTimeout(() => stop('timeout'), 180000);
      };
      instance.onerror = () => { if (worker.current === instance) stop('worker'); };
      instance.onmessage = ({ data }) => {
        if (worker.current !== instance) return;
        clearTimeout(timer.current);
        if (data.type === 'starting') {
          deadline();
          setProgress(savedOnly ? 'Opening saved model…' : fresh ? 'Downloading a fresh copy…' : 'Checking saved files…');
        } else if (data.type === 'progress' || data.type === 'testing') {
          deadline();
          setProgress(data.type === 'testing' ? 'Testing a short local reply…'
            : data.downloading ? 'Downloading model · ' + data.mb + ' MB' : 'Opening model on this device…');
        } else if (data.type === 'ready') {
          setSaved({ complete: data.saved, weights: data.saved });
          setRestored(!data.downloading);
          setStatus('ready');
        } else if (data.type === 'chunk') {
          deadline();
          setPartial(value => data.reset ? '' : value + data.text);
        } else if (data.type === 'reply') {
          setPartial('');
          pending.current?.resolve({ reply: data.reply, executionSource: 'browser', model: data.planner ? 'Auralis revision planner' : localModels[model].label });
          pending.current = null;
        } else stop(Object.hasOwn(deviceFailures, data.reason) ? data.reason : 'worker');
      };
      deadline();
      instance.postMessage({ type: 'load', fresh, model, savedOnly });
    } catch { stop('worker'); }
  }

  function ask(messages, signal) {
    const answer = creatorAnswer(messages);
    if (answer) return Promise.resolve(answer);
    const turns = deviceMessages(messages);
    if (status !== 'ready' || !worker.current || pending.current) throw new Error('Load the on-device model first.');
    const abort = () => stop();
    signal.addEventListener('abort', abort, { once: true });
    return new Promise((resolve, reject) => {
      pending.current = { resolve, reject };
      timer.current = setTimeout(() => stop('timeout'), 180000);
      worker.current.postMessage({ type: 'ask', messages: turns });
    }).finally(() => signal.removeEventListener('abort', abort));
  }

  return { status, progress, load, stop, ask, failure, message: deviceFailures[failure], model, selectModel, partial, saved, restored };
}
