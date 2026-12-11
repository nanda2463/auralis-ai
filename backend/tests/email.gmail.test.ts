import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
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

test('Gmail SMTP configuration and OTP email delivery via Nodemailer', async (t) => {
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

  assert.equal(result.deliveredVia, 'gmail');
  assert.ok(capturedTransportConfig);
  assert.equal(capturedTransportConfig.host, 'smtp.gmail.com');
  assert.equal(capturedTransportConfig.port, 587);
  assert.equal(capturedTransportConfig.secure, false);
  assert.equal(capturedTransportConfig.requireTLS, true);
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
  // Change user slightly so transport key is recreated with mock
  process.env.SMTP_USER = 'auralis.fail@gmail.com';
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
