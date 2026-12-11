import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import dns from 'node:dns/promises';
import nodemailer from 'nodemailer';
import {
  isEmailConfigured,
  isSmtpConfigured,
  sendOtpEmail,
} from '../services/emailService.js';

const ENV_KEYS = [
  'EMAIL_PROVIDER',
  'SMTP_HOST',
  'SMTP_PORT',
  'SMTP_SECURE',
  'SMTP_USER',
  'SMTP_PASS',
  'SMTP_FROM',
  'RESEND_API_KEY',
  'RESEND_FROM',
];

function snapshotEnv() {
  const saved: Record<string, string | undefined> = {};
  for (const key of ENV_KEYS) {
    saved[key] = process.env[key];
  }
  return () => {
    for (const key of ENV_KEYS) {
      if (saved[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = saved[key];
      }
    }
  };
}

test('Gmail SMTP resolves IPv4 via dns.resolve4, preserves TLS servername/validation, and delivers OTP', async (t) => {
  const restoreEnv = snapshotEnv();
  t.after(() => {
    restoreEnv();
    mock.restoreAll();
  });

  delete process.env.RESEND_API_KEY;
  process.env.EMAIL_PROVIDER = 'gmail';
  process.env.SMTP_HOST = 'smtp.gmail.com';
  process.env.SMTP_PORT = '587';
  process.env.SMTP_SECURE = 'false';
  process.env.SMTP_USER = 'auralis.sender@gmail.com';
  process.env.SMTP_PASS = 'test-app-password-only';
  process.env.SMTP_FROM = 'Auralis AI <auralis.sender@gmail.com>';

  assert.equal(isSmtpConfigured(), true);
  assert.equal(isEmailConfigured(), true);

  let resolvedHostname: string | null = null;
  mock.method(dns, 'resolve4', async (hostname: string) => {
    resolvedHostname = hostname;
    return ['142.250.107.108'];
  });

  let capturedTransportConfig: Record<string, unknown> | null = null;
  let capturedMail: Record<string, unknown> | null = null;

  mock.method(nodemailer, 'createTransport', (config: Record<string, unknown>) => {
    capturedTransportConfig = config;
    return {
      sendMail: async (mail: Record<string, unknown>) => {
        capturedMail = mail;
        return { messageId: 'gmail-msg-1' };
      },
    };
  });

  const result = await sendOtpEmail({
    to: 'User@Example.com',
    name: 'Alex',
    otp: '482913',
    purpose: 'email_verification',
  });

  assert.equal(resolvedHostname, 'smtp.gmail.com');
  assert.equal(result.deliveredVia, 'gmail');
  assert.ok(capturedTransportConfig);
  assert.equal(capturedTransportConfig.host, '142.250.107.108');
  assert.equal(capturedTransportConfig.port, 587);
  assert.equal(capturedTransportConfig.secure, false);
  assert.equal(capturedTransportConfig.requireTLS, true);
  assert.deepEqual(capturedTransportConfig.tls, {
    minVersion: 'TLSv1.2',
    rejectUnauthorized: true,
    servername: 'smtp.gmail.com',
  });
  assert.deepEqual(capturedTransportConfig.auth, {
    user: 'auralis.sender@gmail.com',
    pass: 'test-app-password-only',
  });

  assert.ok(capturedMail);
  assert.equal(capturedMail.from, 'Auralis AI <auralis.sender@gmail.com>');
  assert.equal(capturedMail.to, 'user@example.com');
  assert.match(String(capturedMail.subject), /Verify Your Email Address/);
  assert.match(String(capturedMail.html), /482913/);
});

test('Gmail SMTP handles DNS resolution failures and empty IPv4 results safely without leaking secrets', async (t) => {
  const restoreEnv = snapshotEnv();
  t.after(() => {
    restoreEnv();
    mock.restoreAll();
  });

  delete process.env.RESEND_API_KEY;
  process.env.EMAIL_PROVIDER = 'gmail';
  process.env.SMTP_HOST = 'smtp.gmail.com';
  process.env.SMTP_PORT = '587';
  process.env.SMTP_SECURE = 'false';
  process.env.SMTP_USER = 'auralis.dnsfail@gmail.com';
  process.env.SMTP_PASS = 'secret-app-pass-should-not-leak';

  mock.method(dns, 'resolve4', async () => {
    const err = new Error('queryA ENOTFOUND smtp.gmail.com') as Error & { code?: string };
    err.code = 'ENOTFOUND';
    throw err;
  });

  await assert.rejects(
    () =>
      sendOtpEmail({
        to: 'user@example.com',
        name: 'Alex',
        otp: '123456',
        purpose: 'email_verification',
      }),
    (err: Error & { code?: string }) => {
      assert.equal(err.code, 'ENOTFOUND');
      assert.ok(!err.message.includes('secret-app-pass-should-not-leak'));
      return true;
    }
  );

  mock.restoreAll();
  mock.method(dns, 'resolve4', async () => []);

  await assert.rejects(
    () =>
      sendOtpEmail({
        to: 'user@example.com',
        name: 'Alex',
        otp: '123456',
        purpose: 'email_verification',
      }),
    (err: Error & { code?: string }) => {
      assert.equal(err.code, 'SMTP_DNS_EMPTY');
      assert.ok(!err.message.includes('secret-app-pass-should-not-leak'));
      return true;
    }
  );
});

test('Gmail SMTP rejects missing credentials and sanitizes SMTP delivery errors', async (t) => {
  const restoreEnv = snapshotEnv();
  t.after(() => {
    restoreEnv();
    mock.restoreAll();
  });

  delete process.env.RESEND_API_KEY;
  process.env.EMAIL_PROVIDER = 'gmail';
  process.env.SMTP_HOST = 'smtp.gmail.com';
  process.env.SMTP_PORT = '587';
  process.env.SMTP_SECURE = 'false';
  process.env.SMTP_USER = 'auralis.sender@gmail.com';
  delete process.env.SMTP_PASS;

  assert.equal(isSmtpConfigured(), false);
  assert.equal(isEmailConfigured(), false);

  process.env.SMTP_PASS = 'secret-app-pass-should-not-leak';
  process.env.SMTP_USER = 'auralis.fail@gmail.com';

  mock.method(dns, 'resolve4', async () => ['142.250.107.108']);
  mock.method(nodemailer, 'createTransport', () => ({
    sendMail: async () => {
      const err = new Error('Invalid login: secret-app-pass-should-not-leak') as Error & {
        code?: string;
        responseCode?: number;
      };
      err.code = 'EAUTH';
      err.responseCode = 535;
      throw err;
    },
  }));

  await assert.rejects(
    () =>
      sendOtpEmail({
        to: 'user@example.com',
        name: 'Alex',
        otp: '123456',
        purpose: 'email_verification',
      }),
    (err: Error & { code?: string }) => {
      assert.equal(err.code, 'EAUTH');
      assert.ok(!err.message.includes('secret-app-pass-should-not-leak'));
      return true;
    }
  );
});
