import test from 'node:test';
import assert from 'node:assert/strict';
import { createSecurityMonitor } from '../services/securityMonitor.js';

test('security logs count only relevant responses, expire and cool down separately', (t) => {
  let time = 100;
  const alerts: string[] = [];
  t.mock.method(console, 'warn', (label: string, category: string) => {
    assert.equal(label, '[security] event');
    alerts.push(category);
  });
  const monitor = createSecurityMonitor(() => time);
  for (let i = 0; i < 4; i++) monitor.record(503, false);
  time += 300001;
  monitor.record(500, false);
  for (let i = 0; i < 30; i++) monitor.record(401, false);
  assert.deepEqual(alerts, []);
  for (let i = 0; i < 60; i++) {
    monitor.record(500, false);
    monitor.record(429, false);
    monitor.record(401, true);
  }
  assert.deepEqual(alerts, ['server', 'limit', 'auth']);
  time += 1800001;
  for (let i = 0; i < 5; i++) monitor.record(503, false);
  assert.equal(alerts.length, 4);
});
