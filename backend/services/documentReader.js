import { fork } from 'node:child_process';

let active = 0;

// Keep native parser failures and CPU-bound documents off the API event loop.
export async function readDocument(filePath, fileType) {
  if (active >= 2) throw new Error('Document processing busy', { cause: 'busy' });
  active++;
  try {
    return await new Promise((resolve, reject) => {
      const worker = fork(new URL('./documentWorker.js', import.meta.url), [], {
        execArgv: ['--max-old-space-size=128'],
        env: { SystemRoot: process.env.SystemRoot, TEMP: process.env.TEMP, TMPDIR: process.env.TMPDIR },
        stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      });
      let result;
      const timeout = setTimeout(() => worker.kill('SIGKILL'), 30_000);
      worker.once('message', message => {
        result = message.text;
        worker.kill();
      });
      worker.once('error', () => worker.kill());
      worker.once('close', () => {
        clearTimeout(timeout);
        if (typeof result === 'string') resolve(result);
        else reject(new Error('Document processing failed', { cause: 'invalid' }));
      });
      worker.send({ filePath, fileType });
    });
  } finally {
    active--;
  }
}
