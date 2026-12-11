import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import cors from 'cors';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import nodemailer from 'nodemailer';
import authRoutes from '../routes/auth.js';
import { sanitizeInput, getCorsOptions } from '../middleware/security.js';
import { sequelize } from '../src/db/connection.js';
import { UserRecord, AuthOtpRecord } from '../src/db/schema.js';

interface FakeUserRow {
  id: number;
  name: string;
  email: string;
  password: string;
  isVerified: boolean;
  otp: string | null;
  otpExpires: Date | null;
  otpLastSentAt: Date | null;
  xp: number;
  streak: number;
  lastActiveDate: Date | null;
  totalSessions: number;
  totalMinutes: number;
  currentMood: string;
  passwordChangedAt: Date | null;
  save: () => Promise<FakeUserRow>;
  get: () => Record<string, unknown>;
  comparePassword: (candidate: string) => Promise<boolean>;
}

interface FakeOtpRow {
  id: number;
  userId: number;
  email: string;
  purpose: 'email_verification' | 'password_reset';
  otpHash: string;
  resetTokenHash: string | null;
  attempts: number;
  expiresAt: Date;
  consumedAt: Date | null;
  invalidatedAt: Date | null;
  createdAt: Date;
  save: () => Promise<FakeOtpRow>;
  get: () => Record<string, unknown>;
}

function createMockedAuthApp() {
  const users: FakeUserRow[] = [];
  const otps: FakeOtpRow[] = [];
  const sentEmails: Array<{ to: string; subject: string; html: string }> = [];
  let userSeq = 1;
  let otpSeq = 1;
  let shouldFailSmtp = false;

  const makeUserInstance = (row: Omit<FakeUserRow, 'save' | 'get' | 'comparePassword'>): FakeUserRow => {
    const obj: FakeUserRow = {
      ...row,
      get() {
        return { ...this };
      },
      async save() {
        if (!this.password.startsWith('$2')) {
          this.password = await bcrypt.hash(this.password, 10);
        }
        return this;
      },
      async comparePassword(candidate: string) {
        return bcrypt.compare(candidate, this.password);
      },
    };
    return obj;
  };

  const makeOtpInstance = (row: Omit<FakeOtpRow, 'save' | 'get'>): FakeOtpRow => {
    const obj: FakeOtpRow = {
      ...row,
      get() {
        return { ...this };
      },
      async save() {
        return this;
      },
    };
    return obj;
  };

  mock.method(sequelize, 'transaction', async (fn: (tx: unknown) => Promise<unknown>) => fn({}));

  mock.method(UserRecord, 'findOne', async (opts: { where?: { email?: string } }) => {
    const email = String(opts?.where?.email || '').toLowerCase();
    return users.find((u) => u.email === email) || null;
  });

  mock.method(UserRecord, 'create', async (data: Record<string, unknown>) => {
    const hashedPassword = await bcrypt.hash(String(data.password), 10);
    const created = makeUserInstance({
      id: userSeq++,
      name: String(data.name),
      email: String(data.email).toLowerCase(),
      password: hashedPassword,
      isVerified: Boolean(data.isVerified ?? false),
      otp: null,
      otpExpires: null,
      otpLastSentAt: (data.otpLastSentAt as Date) || null,
      xp: 0,
      streak: 0,
      lastActiveDate: null,
      totalSessions: 0,
      totalMinutes: 0,
      currentMood: 'calm',
      passwordChangedAt: null,
    });
    users.push(created);
    return created;
  });

  mock.method(AuthOtpRecord, 'update', async (values: Record<string, unknown>, opts: { where?: Record<string, unknown> }) => {
    const email = String(opts?.where?.email || '').toLowerCase();
    const purpose = opts?.where?.purpose;
    for (const rec of otps) {
      if (rec.email === email && rec.purpose === purpose && !rec.consumedAt && !rec.invalidatedAt) {
        Object.assign(rec, values);
      }
    }
    return [1];
  });

  mock.method(AuthOtpRecord, 'create', async (data: Record<string, unknown>) => {
    const created = makeOtpInstance({
      id: otpSeq++,
      userId: Number(data.userId),
      email: String(data.email).toLowerCase(),
      purpose: (data.purpose as 'email_verification' | 'password_reset') || 'email_verification',
      otpHash: String(data.otpHash),
      resetTokenHash: null,
      attempts: Number(data.attempts || 0),
      expiresAt: data.expiresAt as Date,
      consumedAt: null,
      invalidatedAt: null,
      createdAt: new Date(),
    });
    otps.push(created);
    return created;
  });

  mock.method(AuthOtpRecord, 'findOne', async (opts: { where?: Record<string, unknown> }) => {
    const where = opts?.where || {};
    const matches = otps.filter((o) => {
      if (where.email && o.email !== String(where.email).toLowerCase()) return false;
      if (where.purpose && o.purpose !== where.purpose) return false;
      if ('consumedAt' in where && where.consumedAt === null && o.consumedAt !== null) return false;
      if ('invalidatedAt' in where && where.invalidatedAt === null && o.invalidatedAt !== null) return false;
      return true;
    });
    return matches.length > 0 ? matches[matches.length - 1] : null;
  });

  mock.method(nodemailer, 'createTransport', () => ({
    sendMail: async (mail: { to: string; subject: string; html: string }) => {
      if (shouldFailSmtp) {
        const err = new Error('Simulated SMTP timeout') as Error & { code?: string };
        err.code = 'ETIMEDOUT';
        throw err;
      }
      sentEmails.push(mail);
      return { messageId: 'mock-msg-id' };
    },
  }));

  const app = express();
  app.use(cors(getCorsOptions()));
  app.use(express.json());
  app.use(sanitizeInput);
  app.use('/api/auth', authRoutes);

  return {
    app,
    users,
    otps,
    sentEmails,
    setFailSmtp: (val: boolean) => {
      shouldFailSmtp = val;
    },
  };
}

function extractOtpFromHtml(html: string): string {
  const match = html.match(/font-family:\s*monospace[^>]*>\s*(\d{6})\s*</i);
  assert.ok(match, 'Expected 6-digit OTP in email HTML');
  return match[1];
}

test('auth routes end-to-end: signup, OTP delivery, verification, rejection cases, and login', async (t) => {
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = 'integration-test-jwt-secret-32-chars-min';
  process.env.OTP_SECRET = 'integration-test-otp-secret-32-chars-min';
  process.env.SMTP_HOST = 'smtp.example.test';
  process.env.SMTP_PORT = '587';
  process.env.SMTP_USER = 'mailer@example.test';
  process.env.SMTP_PASS = 'super-secret-pass';
  process.env.SMTP_FROM = 'Auralis AI <mailer@example.test>';
  process.env.CORS_ORIGIN = 'https://auralis-ai.netlify.app/';

  const ctx = createMockedAuthApp();
  const server = ctx.app.listen(0);
  t.after(() => {
    server.close();
    mock.restoreAll();
  });

  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}/api/auth`;

  // 0. CORS origin with trailing slash normalized
  const preflight = await fetch(`${baseUrl}/register`, {
    method: 'OPTIONS',
    headers: {
      Origin: 'https://auralis-ai.netlify.app',
      'Access-Control-Request-Method': 'POST',
    },
  });
  assert.equal(preflight.headers.get('access-control-allow-origin'), 'https://auralis-ai.netlify.app');

  // 1 & 2. New account registration + OTP email delivery
  const regRes = await fetch(`${baseUrl}/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Alex Morgan',
      email: 'Alex@Example.com',
      password: 'Password123',
    }),
  });
  assert.equal(regRes.status, 201);
  const regBody = (await regRes.json()) as Record<string, unknown>;
  assert.equal(regBody.success, true);
  assert.equal(regBody.requiresVerification, true);
  assert.equal(ctx.sentEmails.length, 1);
  assert.equal(ctx.users[0].isVerified, false);

  const otp1 = extractOtpFromHtml(ctx.sentEmails[0].html);

  // Login before verification rejected (403)
  const unverifiedLogin = await fetch(`${baseUrl}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'alex@example.com', password: 'Password123' }),
  });
  assert.equal(unverifiedLogin.status, 403);

  // 4. Incorrect OTP rejection
  const wrongOtpRes = await fetch(`${baseUrl}/verify-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'alex@example.com', otp: otp1 === '000000' ? '111111' : '000000' }),
  });
  assert.equal(wrongOtpRes.status, 400);
  const wrongOtpBody = (await wrongOtpRes.json()) as Record<string, unknown>;
  assert.equal(wrongOtpBody.code, 'OTP_INVALID');

  // 5. Expired OTP rejection
  ctx.otps[0].expiresAt = new Date(Date.now() - 1000);
  const expiredOtpRes = await fetch(`${baseUrl}/verify-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'alex@example.com', otp: otp1 }),
  });
  assert.equal(expiredOtpRes.status, 400);
  const expiredOtpBody = (await expiredOtpRes.json()) as Record<string, unknown>;
  assert.equal(expiredOtpBody.code, 'OTP_EXPIRED');

  // SMTP failure rolls back otpLastSentAt so user isn't stuck in cooldown
  ctx.users[0].otpLastSentAt = new Date(Date.now() - 61_000);
  ctx.setFailSmtp(true);
  const smtpFailRes = await fetch(`${baseUrl}/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Alex Morgan', email: 'alex@example.com', password: 'Password123' }),
  });
  assert.equal(smtpFailRes.status, 503);

  // Retry immediately after SMTP recovers (should NOT be blocked by 429 cooldown)
  ctx.setFailSmtp(false);
  const retryRes = await fetch(`${baseUrl}/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Alex Morgan', email: 'alex@example.com', password: 'Password123' }),
  });
  assert.equal(retryRes.status, 201);
  assert.equal(ctx.sentEmails.length, 2);
  const otp2 = extractOtpFromHtml(ctx.sentEmails[1].html);

  // 3. Correct OTP verification
  const verifyRes = await fetch(`${baseUrl}/verify-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'alex@example.com', otp: otp2 }),
  });
  assert.equal(verifyRes.status, 200);
  assert.equal(ctx.users[0].isVerified, true);

  // 6. Duplicate email rejection
  const dupRes = await fetch(`${baseUrl}/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Alex Two', email: 'alex@example.com', password: 'Password123' }),
  });
  assert.equal(dupRes.status, 409);

  // 7. Login after successful verification
  const loginRes = await fetch(`${baseUrl}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'alex@example.com', password: 'Password123' }),
  });
  assert.equal(loginRes.status, 200);
  const loginBody = (await loginRes.json()) as { data?: { token?: string } };
  assert.ok(loginBody.data?.token);
  const decoded = jwt.verify(loginBody.data.token, process.env.JWT_SECRET) as { userId: number };
  assert.equal(decoded.userId, ctx.users[0].id);

  // 8. Login with nonexistent email rejection
  const missingUserLogin = await fetch(`${baseUrl}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'nobody@example.com', password: 'Password123' }),
  });
  assert.equal(missingUserLogin.status, 401);
});
