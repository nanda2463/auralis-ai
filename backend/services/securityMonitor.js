import { sendSecurityEmail } from './emailService.js';

const thresholds = { limit: 20, auth: 30, server: 5 };

// Bounded per-process timestamps. No request bodies, IPs, account IDs or URLs.
export function createSecurityMonitor(send = sendSecurityEmail, now = Date.now) {
  const events = new Map();
  const cooldown = new Map();
  const notify = category => {
    const time = now();
    if (time < (cooldown.get(category) || 0)) return;
    cooldown.set(category, time + 30 * 60_000);
    console.warn('[security] event', category);
    if (send === sendSecurityEmail && !process.env.SECURITY_ALERT_EMAIL) return;
    Promise.resolve().then(() => send(category)).then(
      () => console.info('[security] email accepted', category),
      () => {
        cooldown.set(category, now() + 5 * 60_000);
        console.error('[security] email failed', category);
      }
    );
  };
  return {
    notify,
    record(status, auth) {
      const category = status === 429 ? 'limit' : status >= 500 ? 'server'
        : auth && (status === 401 || status === 403) ? 'auth' : null;
      if (!category) return;
      const time = now();
      if (time < (cooldown.get(category) || 0)) return;
      const recent = (events.get(category) || []).filter(t => t > time - 300_000);
      recent.push(time);
      events.set(category, recent);
      if (recent.length >= thresholds[category]) {
        events.delete(category);
        notify(category);
      }
    },
  };
}
