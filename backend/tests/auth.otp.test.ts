import test from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import {
  generateOtp,
  getOtpExpiry,
  isOtpExpired,
  canResendOtp,
  resendCooldownRemainingSec,
  hashOtp,
  verifyOtpHash,
  generateResetToken,
  hashResetToken,
  verifyResetTokenHash,
  MAX_OTP_ATTEMPTS,
} from '../services/otpService.js';

interface MemUser {
  id: number;
  name: string;
  email: string;
  password: string;
  isVerified: boolean;
  otpLastSentAt: Date | null;
  passwordChangedAt: Date | null;
}

interface MemOtp {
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
}

function createIsolatedOtpAuthHarness() {
  const users: MemUser[] = [];
  const otps: MemOtp[] = [];
  const sentEmails: Array<{ to: string; otp: string; purpose: string }> = [];
  const jwtSecret = 'test-otp-jwt-secret';
  let userSeq = 1;
  let otpSeq = 1;

  const invalidateActive = (email: string, purpose: 'email_verification' | 'password_reset') => {
    for (const rec of otps) {
      if (rec.email === email && rec.purpose === purpose && !rec.consumedAt && !rec.invalidatedAt) {
        rec.invalidatedAt = new Date();
      }
    }
  };

  const register = async (name: string, email: string, password: string) => {
    const cleanEmail = email.trim().toLowerCase();
    const existing = users.find((u) => u.email === cleanEmail);
    if (existing?.isVerified) return { status: 409 };
    if (existing && !canResendOtp(existing.otpLastSentAt)) {
      return { status: 429, retryAfterSec: resendCooldownRemainingSec(existing.otpLastSentAt) };
    }
    const passwordHash = await bcrypt.hash(password, 10);
    const user =
      existing ||
      (() => {
        const u: MemUser = {
          id: userSeq++,
          name: name.trim(),
          email: cleanEmail,
          password: passwordHash,
          isVerified: false,
          otpLastSentAt: new Date(),
          passwordChangedAt: null,
        };
        users.push(u);
        return u;
      })();
    user.password = passwordHash;
    user.otpLastSentAt = new Date();

    invalidateActive(cleanEmail, 'email_verification');
    const otp = generateOtp();
    otps.push({
      id: otpSeq++,
      userId: user.id,
      email: cleanEmail,
      purpose: 'email_verification',
      otpHash: hashOtp(cleanEmail, 'email_verification', otp),
      resetTokenHash: null,
      attempts: 0,
      expiresAt: getOtpExpiry(),
      consumedAt: null,
      invalidatedAt: null,
    });
    sentEmails.push({ to: cleanEmail, otp, purpose: 'email_verification' });
    return { status: 201, requiresVerification: true };
  };

  const verifyOtp = (email: string, otp: string, purpose: 'email_verification' | 'password_reset' = 'email_verification') => {
    const cleanEmail = email.trim().toLowerCase();
    const rec = [...otps]
      .reverse()
      .find((o) => o.email === cleanEmail && o.purpose === purpose && !o.consumedAt && !o.invalidatedAt);
    if (!rec) return { status: 400, code: 'NO_OTP' };
    if (isOtpExpired(rec.expiresAt)) {
      rec.invalidatedAt = new Date();
      return { status: 400, code: 'OTP_EXPIRED' };
    }
    if (rec.attempts >= MAX_OTP_ATTEMPTS) {
      rec.invalidatedAt = new Date();
      return { status: 429, code: 'OTP_MAX_ATTEMPTS' };
    }
    if (!verifyOtpHash(cleanEmail, purpose, otp, rec.otpHash)) {
      rec.attempts += 1;
      if (rec.attempts >= MAX_OTP_ATTEMPTS) rec.invalidatedAt = new Date();
      return { status: rec.attempts >= MAX_OTP_ATTEMPTS ? 429 : 400, code: 'OTP_INVALID' };
    }
    if (purpose === 'email_verification') {
      rec.consumedAt = new Date();
      const user = users.find((u) => u.email === cleanEmail)!;
      user.isVerified = true;
      return { status: 200 };
    }
    const resetToken = generateResetToken();
    rec.resetTokenHash = hashResetToken(resetToken);
    return { status: 200, resetToken };
  };

  const login = async (email: string, password: string) => {
    const cleanEmail = email.trim().toLowerCase();
    const user = users.find((u) => u.email === cleanEmail);
    if (!user || !(await bcrypt.compare(password, user.password))) {
      return { status: 401 };
    }
    if (!user.isVerified) return { status: 403, code: 'EMAIL_NOT_VERIFIED' };
    const token = jwt.sign({ userId: user.id }, jwtSecret, { expiresIn: '7d' });
    return { status: 200, token };
  };

  const forgotPassword = (email: string) => {
    const cleanEmail = email.trim().toLowerCase();
    const user = users.find((u) => u.email === cleanEmail);
    if (user) {
      invalidateActive(cleanEmail, 'password_reset');
      const otp = generateOtp();
      otps.push({
        id: otpSeq++,
        userId: user.id,
        email: cleanEmail,
        purpose: 'password_reset',
        otpHash: hashOtp(cleanEmail, 'password_reset', otp),
        resetTokenHash: null,
        attempts: 0,
        expiresAt: getOtpExpiry(),
        consumedAt: null,
        invalidatedAt: null,
      });
      sentEmails.push({ to: cleanEmail, otp, purpose: 'password_reset' });
    }
    return { status: 200 };
  };

  const resetPassword = async (email: string, resetToken: string, newPassword: string) => {
    const cleanEmail = email.trim().toLowerCase();
    const rec = [...otps]
      .reverse()
      .find((o) => o.email === cleanEmail && o.purpose === 'password_reset' && !o.consumedAt && !o.invalidatedAt);
    if (!rec || !rec.resetTokenHash || !verifyResetTokenHash(resetToken, rec.resetTokenHash)) {
      return { status: 400 };
    }
    const user = users.find((u) => u.email === cleanEmail)!;
    user.password = await bcrypt.hash(newPassword, 10);
    user.passwordChangedAt = new Date();
    rec.consumedAt = new Date();
    invalidateActive(cleanEmail, 'password_reset');
    return { status: 200 };
  };

  return { users, otps, sentEmails, register, verifyOtp, login, forgotPassword, resetPassword };
}

test('full Email OTP registration, security controls, login, and forgot-password flow', async () => {
  const h = createIsolatedOtpAuthHarness();

  // 1 & 7. Register pending unverified account -> login before verification rejected (403)
  const reg = await h.register('Alex', 'alex@example.com', 'Pass1234');
  assert.equal(reg.status, 201);
  assert.equal(h.users[0].isVerified, false);
  assert.equal((await h.login('alex@example.com', 'Pass1234')).status, 403);

  const otp1 = h.sentEmails[0].otp;
  assert.match(otp1, /^\d{6}$/);
  assert.notEqual(h.otps[0].otpHash, otp1);

  // 6. Resend cooldown (< 60s) blocks immediate resend
  assert.equal((await h.register('Alex', 'alex@example.com', 'Pass1234')).status, 429);

  // 2 & 5. Incorrect OTP increments attempts and locks after 5 attempts
  for (let i = 0; i < 4; i += 1) {
    assert.equal(h.verifyOtp('alex@example.com', '000000').status, 400);
  }
  assert.equal(h.verifyOtp('alex@example.com', '000000').status, 429);
  assert.equal(h.verifyOtp('alex@example.com', otp1).status, 400); // invalidated after 5 attempts

  // 3. Expired OTP rejected
  h.users[0].otpLastSentAt = new Date(Date.now() - 61_000);
  await h.register('Alex', 'alex@example.com', 'Pass1234');
  const otp2 = h.sentEmails[1].otp;
  h.otps[1].expiresAt = new Date(Date.now() - 1000);
  assert.equal(h.verifyOtp('alex@example.com', otp2).code, 'OTP_EXPIRED');

  // 1, 4, 8. Fresh OTP verifies -> reused OTP fails -> login succeeds
  h.users[0].otpLastSentAt = new Date(Date.now() - 61_000);
  await h.register('Alex', 'alex@example.com', 'Pass1234');
  const otp3 = h.sentEmails[2].otp;
  assert.equal(h.verifyOtp('alex@example.com', otp3).status, 200);
  assert.equal(h.verifyOtp('alex@example.com', otp3).status, 400); // single-use
  assert.equal((await h.login('alex@example.com', 'Pass1234')).status, 200);

  // 9 & 10. Invalid password & non-existent email rejected
  assert.equal((await h.login('alex@example.com', 'WrongPass1')).status, 401);
  assert.equal((await h.login('nobody@example.com', 'Pass1234')).status, 401);

  // 11 & 12. Forgot password (anti-enumeration on unknown email) + reset + login
  assert.equal(h.forgotPassword('nobody@example.com').status, 200);
  assert.equal(h.sentEmails.length, 3); // no email sent for unknown account

  assert.equal(h.forgotPassword('alex@example.com').status, 200);
  const resetOtp = h.sentEmails[3].otp;
  const verifiedReset = h.verifyOtp('alex@example.com', resetOtp, 'password_reset');
  assert.equal(verifiedReset.status, 200);
  assert.ok(verifiedReset.resetToken);

  assert.equal((await h.resetPassword('alex@example.com', verifiedReset.resetToken!, 'NewPass99')).status, 200);
  assert.equal((await h.resetPassword('alex@example.com', verifiedReset.resetToken!, 'Other999')).status, 400); // token invalidated
  assert.equal((await h.login('alex@example.com', 'Pass1234')).status, 401);
  assert.equal((await h.login('alex@example.com', 'NewPass99')).status, 200);
});
