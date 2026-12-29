import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { google } from 'googleapis';
import {
  isEmailConfigured,
  isGmailApiConfigured,
  sendOtpEmail,
} from '../services/emailService.js';

const ENV_KEYS = [
  'EMAIL_PROVIDER',
  'GOOGLE_CLIENT_ID',
  'GOOGLE_CLIENT_SECRET',
  'GOOGLE_REFRESH_TOKEN',
  'SMTP_USER',
  'SMTP_FROM',
  'SMTP_HOST',
  'SMTP_PASS',
  'RESEND_API_KEY',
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

test('Gmail API sends OTP email via users.messages.send with OAuth2 and preserves HTML template', async (t) => {
  const restoreEnv = snapshotEnv();
  t.after(() => {
    restoreEnv();
    mock.restoreAll();
  });

  delete process.env.SMTP_HOST;
  delete process.env.SMTP_PASS;
  delete process.env.RESEND_API_KEY;
  process.env.EMAIL_PROVIDER = 'gmail-api';
  process.env.GOOGLE_CLIENT_ID = 'test-google-client-id.apps.googleusercontent.com';
  process.env.GOOGLE_CLIENT_SECRET = 'test-google-client-secret-never-log';
  process.env.GOOGLE_REFRESH_TOKEN = 'test-google-refresh-token-never-log';
  process.env.SMTP_USER = 'sender@gmail.com';
  process.env.SMTP_FROM = 'Auralis AI <sender@gmail.com>';

  assert.equal(isGmailApiConfigured(), true);
  assert.equal(isEmailConfigured(), true);

  let capturedSendParams: { userId?: string; requestBody?: { raw?: string } } | null = null;
  let capturedRefreshToken: string | null = null;

  mock.method(google.auth, 'OAuth2', function OAuth2Mock(this: Record<string, unknown>) {
    return {
      setCredentials: (creds: { refresh_token?: string }) => {
        capturedRefreshToken = creds.refresh_token || null;
      },
    };
  } as unknown as typeof google.auth.OAuth2);

  mock.method(google, 'gmail', () => ({
    users: {
      messages: {
        send: async (params: { userId?: string; requestBody?: { raw?: string } }) => {
          capturedSendParams = params;
          return { data: { id: 'gmail-api-msg-1' } };
        },
      },
    },
  }));

  const result = await sendOtpEmail({
    to: 'Recipient@Example.com',
    name: 'Alex',
    otp: '739104',
    purpose: 'email_verification',
  });

  assert.equal(result.deliveredVia, 'gmail-api');
  assert.equal(capturedRefreshToken, 'test-google-refresh-token-never-log');
  assert.ok(capturedSendParams);
  assert.equal(capturedSendParams.userId, 'me');
  assert.ok(capturedSendParams.requestBody?.raw);

  const decodedRaw = Buffer.from(capturedSendParams.requestBody.raw, 'base64url').toString('utf8');
  assert.match(decodedRaw, /^From: Auralis AI <sender@gmail\.com>/m);
  assert.match(decodedRaw, /^To: recipient@example\.com/m);
  assert.match(decodedRaw, /^Content-Type: text\/html; charset="UTF-8"/m);

  const bodyB64 = decodedRaw.split('\r\n\r\n')[1];
  const decodedHtml = Buffer.from(bodyB64, 'base64').toString('utf8');
  assert.match(decodedHtml, /Auralis AI Security/);
  assert.match(decodedHtml, /739104/);
});

test('Gmail API handles OAuth2 auth errors and API failures safely without exposing secrets', async (t) => {
  const restoreEnv = snapshotEnv();
  t.after(() => {
    restoreEnv();
    mock.restoreAll();
  });

  process.env.EMAIL_PROVIDER = 'gmail-api';
  process.env.GOOGLE_CLIENT_ID = 'test-client-id';
  process.env.GOOGLE_CLIENT_SECRET = 'secret-client-value-must-not-leak';
  process.env.GOOGLE_REFRESH_TOKEN = 'secret-refresh-token-must-not-leak';
  process.env.SMTP_USER = 'sender@gmail.com';

  mock.method(google.auth, 'OAuth2', function OAuth2Mock() {
    return { setCredentials: () => {} };
  } as unknown as typeof google.auth.OAuth2);

  const logs: unknown[][] = [];
  mock.method(console, 'error', (...args: unknown[]) => { logs.push(args); });
  // Token refresh may return 400 with the reason only in the response body.
  mock.method(google, 'gmail', () => ({
    users: {
      messages: {
        send: async () => {
          throw Object.assign(new Error('secret-refresh-token-must-not-leak'), {
            response: { status: 400, data: { error: 'invalid_grant' } },
            errors: [{ reason: 'secret-client-value-must-not-leak' }],
          });
        },
      },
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
      assert.equal(err.code, 'GMAIL_API_AUTH_ERROR');
      assert.ok(!err.message.includes('secret-refresh-token-must-not-leak'));
      assert.ok(!err.message.includes('secret-client-value-must-not-leak'));
      return true;
    }
  );

  assert.match(JSON.stringify(logs), /"reason":"invalid_grant"/);
  assert.doesNotMatch(JSON.stringify(logs), /must-not-leak/);
  // 2. General Gmail API failure (500)
  mock.restoreAll();
  mock.method(google.auth, 'OAuth2', function OAuth2Mock() {
    return { setCredentials: () => {} };
  } as unknown as typeof google.auth.OAuth2);
  mock.method(google, 'gmail', () => ({
    users: {
      messages: {
        send: async () => {
          const err = new Error('Backend Error') as Error & { code?: number };
          err.code = 500;
          throw err;
        },
      },
    },
  }));

  await assert.rejects(
    () =>
      sendOtpEmail({
        to: 'user@example.com',
        name: 'Alex',
        otp: '123456',
        purpose: 'password_reset',
      }),
    (err: Error & { code?: string }) => {
      assert.equal(err.code, 'GMAIL_API_DELIVERY_FAILED');
      return true;
    }
  );
});
