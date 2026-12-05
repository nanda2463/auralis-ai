import test from 'node:test';
import assert from 'node:assert/strict';
import { validateProviderEndpoint } from '../utils/cryptoAndSsrf.js';

test('validateProviderEndpoint blocks bracketed IPv6 loopback, link-local, and metadata IPs', () => {
  const metadataIpv6 = validateProviderEndpoint('http://[::ffff:169.254.169.254]/latest/meta-data/', {
    allowLocal: true,
  });
  assert.equal(metadataIpv6.valid, false);

  const linkLocalIpv6 = validateProviderEndpoint('http://[fe80::1]:8080/v1', {
    allowLocal: true,
  });
  assert.equal(linkLocalIpv6.valid, false);

  const loopbackProd = validateProviderEndpoint('http://[::1]:11434', {
    allowLocal: false,
  });
  assert.equal(loopbackProd.valid, false);

  const cgnatProd = validateProviderEndpoint('http://100.64.0.1:8000', {
    allowLocal: false,
  });
  assert.equal(cgnatProd.valid, false);

  const publicHttps = validateProviderEndpoint('https://integrate.api.nvidia.com/v1/', {
    allowLocal: false,
  });
  assert.equal(publicHttps.valid, true);
  assert.equal(publicHttps.normalizedUrl, 'https://integrate.api.nvidia.com/v1');
});
