import crypto from 'node:crypto';
import dns from 'node:dns';
import net from 'node:net';

const ALGO = 'aes-256-gcm';

function getEncryptionKey() {
  const isProd = process.env.NODE_ENV === 'production';
  const rawSecret = isProd
    ? process.env.AI_CREDENTIAL_SECRET
    : process.env.AI_CREDENTIAL_SECRET || process.env.JWT_SECRET;
  if (!rawSecret) {
    if (isProd) {
      throw new Error('AI_CREDENTIAL_SECRET must be set in production.');
    }
    return crypto
      .createHash('sha256')
      .update('auralis-dev-credential-key-change-in-prod')
      .digest();
  }
  return crypto.createHash('sha256').update(rawSecret).digest();
}

/**
 * Encrypts an API key using AES-256-GCM before storing in MySQL.
 */
export function encryptSecret(plaintext) {
  if (!plaintext || typeof plaintext !== 'string') return null;
  const trimmed = plaintext.trim();
  if (!trimmed) return null;

  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGO, key, iv);
  let encrypted = cipher.update(trimmed, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const tag = cipher.getAuthTag().toString('hex');
  return `${iv.toString('hex')}:${tag}:${encrypted}`;
}

/**
 * Decrypts an AES-256-GCM encrypted API key on the backend only.
 * Never send decrypted keys to the frontend.
 */
export function decryptSecret(payload) {
  if (!payload || typeof payload !== 'string') return null;
  const parts = payload.split(':');
  if (parts.length !== 3) return null;

  try {
    const [ivHex, tagHex, encryptedHex] = parts;
    const key = getEncryptionKey();
    const decipher = crypto.createDecipheriv(ALGO, key, Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    let decrypted = decipher.update(encryptedHex, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
  } catch {
    return null;
  }
}

/**
 * Masks an API key for safe display in the UI.
 */
export function maskSecret(plaintext) {
  if (!plaintext || plaintext.length < 8) return plaintext ? '••••••••' : '';
  return `${plaintext.slice(0, 4)}••••${plaintext.slice(-4)}`;
}

function checkIpv4Address(ipv4) {
  const [a, b] = ipv4.split('.').map(Number);
  if (a === 169 && b === 254) return { isPrivate: true, isLoopback: false, isMetadata: true };
  if (a === 127) return { isPrivate: true, isLoopback: true, isMetadata: false };
  if (a === 0) return { isPrivate: true, isLoopback: true, isMetadata: false };
  if (a === 10) return { isPrivate: true, isLoopback: false, isMetadata: false };
  if (a === 172 && b >= 16 && b <= 31) return { isPrivate: true, isLoopback: false, isMetadata: false };
  if (a === 192 && b === 168) return { isPrivate: true, isLoopback: false, isMetadata: false };
  if (a === 100 && b >= 64 && b <= 127) return { isPrivate: true, isLoopback: false, isMetadata: false };
  return { isPrivate: false, isLoopback: false, isMetadata: false };
}

function extractMappedIpv4(cleanIpv6) {
  if (!cleanIpv6.startsWith('::ffff:')) return null;
  const suffix = cleanIpv6.slice('::ffff:'.length);
  if (net.isIPv4(suffix)) return suffix;

  const hexParts = suffix.split(':');
  if (hexParts.length === 2 && hexParts.every((p) => /^[0-9a-f]{1,4}$/i.test(p))) {
    const hi = parseInt(hexParts[0], 16);
    const lo = parseInt(hexParts[1], 16);
    return `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
  }
  return null;
}

/**
 * Checks whether an IPv4/IPv6 address or hostname is private, loopback, or cloud metadata.
 */
function isPrivateOrMetadataHost(hostname) {
  const lower = String(hostname || '').trim().replace(/^\[|\]$/g, '').toLowerCase();
  if (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '::1' ||
    lower === '::' ||
    lower === '0.0.0.0' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return { isPrivate: true, isLoopback: true, isMetadata: false };
  }

  // Cloud metadata endpoints (AWS/GCP/Azure)
  if (lower === '169.254.169.254' || lower === 'metadata.google.internal' || lower === 'metadata.goog') {
    return { isPrivate: true, isLoopback: false, isMetadata: true };
  }

  if (net.isIPv4(lower)) {
    return checkIpv4Address(lower);
  }

  if (net.isIPv6(lower)) {
    const mappedIpv4 = extractMappedIpv4(lower);
    if (mappedIpv4) {
      return checkIpv4Address(mappedIpv4);
    }
    if (lower === '::1' || lower === '::') {
      return { isPrivate: true, isLoopback: true, isMetadata: false };
    }
    if (/^fe[89ab][0-9a-f]:/i.test(lower) || lower.startsWith('fe80:')) {
      return { isPrivate: true, isLoopback: false, isMetadata: true };
    }
    if (lower.startsWith('fc') || lower.startsWith('fd')) {
      return { isPrivate: true, isLoopback: false, isMetadata: false };
    }
  }

  return { isPrivate: false, isLoopback: false, isMetadata: false };
}

/**
 * Validates an AI provider endpoint URL with SSRF protection.
 * Blocks cloud metadata IPs unconditionally, and blocks private/loopback server-side
 * SSRF targets in production unless explicitly permitted for local development.
 */
export function validateProviderEndpoint(rawUrl, options = {}) {
  const { allowLocal = process.env.NODE_ENV !== 'production' } = options;
  if (!rawUrl || typeof rawUrl !== 'string') {
    return { valid: false, reason: 'Endpoint URL is required.' };
  }

  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { valid: false, reason: 'Invalid URL format.' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { valid: false, reason: 'Only HTTP and HTTPS protocols are permitted.' };
  }

  if (parsed.username || parsed.password) {
    return { valid: false, reason: 'Embedded URL credentials are not allowed.' };
  }

  const hostCheck = isPrivateOrMetadataHost(parsed.hostname);

  if (hostCheck.isMetadata) {
    return {
      valid: false,
      reason: 'Blocked by SSRF protection: cloud metadata and link-local addresses are prohibited.',
    };
  }

  if (hostCheck.isPrivate && !allowLocal) {
    return {
      valid: false,
      isLocalEndpoint: true,
      reason:
        'In a deployed cloud environment (e.g., Render), the backend server cannot reach localhost or private LAN addresses on your device. Use Browser-Direct mode or a secure tunnel.',
    };
  }

  // Strip trailing slash for clean normalization
  const normalizedUrl = parsed.toString().replace(/\/+$/, '');
  return {
    valid: true,
    normalizedUrl,
    isLocalEndpoint: hostCheck.isPrivate,
  };
}

/**
 * Resolves DNS for non-IP hostnames and enforces SSRF checks against every resolved IP.
 */
export async function resolveAndValidateEndpoint(rawUrl, options = {}) {
  const baseCheck = validateProviderEndpoint(rawUrl, options);
  if (!baseCheck.valid) return baseCheck;

  const { allowLocal = process.env.NODE_ENV !== 'production' } = options;
  const cleanHost = new URL(baseCheck.normalizedUrl).hostname.replace(/^\[|\]$/g, '').toLowerCase();

  if (net.isIP(cleanHost)) {
    return baseCheck;
  }

  try {
    const records = await dns.promises.lookup(cleanHost, { all: true });
    for (const rec of records) {
      const ipCheck = isPrivateOrMetadataHost(rec.address);
      if (ipCheck.isMetadata) {
        return {
          valid: false,
          reason: 'Blocked by SSRF protection: DNS resolves to a cloud metadata or link-local address.',
        };
      }
      if (ipCheck.isPrivate && !allowLocal) {
        return {
          valid: false,
          isLocalEndpoint: true,
          reason: 'Blocked by SSRF protection: DNS resolves to a private or loopback network address.',
        };
      }
    }
  } catch {
    // Allow normal fetch error handling when DNS lookup itself fails
  }

  return baseCheck;
}
