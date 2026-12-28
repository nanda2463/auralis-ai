import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import { createSecurityMonitor } from '../services/securityMonitor.js';

test('alerts count only relevant responses, expire and cool down separately', async () => {
  let time = 100;
  const alerts: string[] = [];
  const monitor = createSecurityMonitor(async (category: string) => { alerts.push(category); }, () => time);
  for (let i = 0; i < 4; i++) monitor.record(503, false);
  time += 300001;
  monitor.record(500, false);
  for (let i = 0; i < 30; i++) monitor.record(401, false);
  await setImmediate();
  assert.deepEqual(alerts, []);
  for (let i = 0; i < 60; i++) {
    monitor.record(500, false);
    monitor.record(429, false);
    monitor.record(401, true);
  }
  await setImmediate();
  assert.deepEqual(alerts, ['server', 'limit', 'auth']);
  time += 1800001;
  for (let i = 0; i < 5; i++) monitor.record(503, false);
  await setImmediate();
  assert.equal(alerts.length, 4);
});
