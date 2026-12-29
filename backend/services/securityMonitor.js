const thresholds = { limit: 20, auth: 30, server: 5 };

// Bounded per-process timestamps. No request bodies, IPs, account IDs or URLs.
export function createSecurityMonitor(now = Date.now) {
  const events = new Map();
  const cooldown = new Map();
  return {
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
        cooldown.set(category, time + 30 * 60_000);
        console.warn('[security] event', category);
      }
    },
  };
}
