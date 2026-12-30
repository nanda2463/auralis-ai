import { useEffect, useRef, useState } from 'react';
import { deviceMessages } from './deviceChat';

export function useDeviceChat() {
  const worker = useRef(null);
  const timer = useRef(null);
  const pending = useRef(null);
  const [status, setStatus] = useState('idle');
  const [progress, setProgress] = useState('');

  function stop(failed = false) {
    clearTimeout(timer.current);
    worker.current?.terminate();
    worker.current = null;
    pending.current?.reject(Object.assign(new Error('Local generation stopped'), {
      code: failed ? 'DEVICE_FAILED' : 'ERR_CANCELED',
    }));
    pending.current = null;
    setStatus(failed ? 'failed' : 'idle');
  }

  useEffect(() => () => {
    clearTimeout(timer.current);
    worker.current?.terminate();
    worker.current = null;
    pending.current?.reject(Object.assign(new Error('Closed'), { code: 'ERR_CANCELED' }));
    pending.current = null;
  }, []);

  function load() {
    if (worker.current) return;
    setStatus('loading');
    setProgress('Checking browser cache and loading model…');
    try {
      const instance = new Worker(new URL('./deviceChat.worker.js', import.meta.url), { type: 'module' });
      worker.current = instance;
      const deadline = () => {
        clearTimeout(timer.current);
        timer.current = setTimeout(() => stop(true), 180000);
      };
      instance.onerror = () => { if (worker.current === instance) stop(true); };
      instance.onmessage = ({ data }) => {
        if (worker.current !== instance) return;
        clearTimeout(timer.current);
        if (data.type === 'progress' || data.type === 'testing') {
          deadline();
          setProgress(data.type === 'testing' ? 'Testing a short local reply…' : 'Loading model · ' + data.mb + ' MB');
        } else if (data.type === 'ready') {
          setStatus('ready');
        } else if (data.type === 'reply') {
          pending.current?.resolve({ reply: data.reply, executionSource: 'browser', model: 'SmolLM2-360M' });
          pending.current = null;
        } else stop(true);
      };
      deadline();
      instance.postMessage({ type: 'load' });
    } catch { stop(true); }
  }

  function ask(messages, signal) {
    const turns = deviceMessages(messages);
    if (status !== 'ready' || !worker.current || pending.current) throw new Error('Load the on-device model first.');
    const abort = () => stop();
    signal.addEventListener('abort', abort, { once: true });
    return new Promise((resolve, reject) => {
      pending.current = { resolve, reject };
      timer.current = setTimeout(() => stop(true), 180000);
      worker.current.postMessage({ type: 'ask', messages: turns });
    }).finally(() => signal.removeEventListener('abort', abort));
  }

  return { status, progress, load, stop, ask };
}
