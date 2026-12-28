export function apiOrigin(configured, origin) {
  const explicit = String(configured || '').trim();
  if (!explicit) {
    return origin === 'https://auralis-ai.cb6824.workers.dev'
      ? 'https://auralisai.onrender.com'
      : '';
  }
  const url = new URL(explicit);
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password ||
      url.search || url.hash || (origin.startsWith('https:') && url.protocol !== 'https:')) {
    throw new Error('Invalid API endpoint');
  }
  return url.href.replace(/\/+$/, '').replace(/\/api$/i, '');
}
