import crypto from 'node:crypto';

export const OTP_TTL_MINUTES = 5;
export const OTP_TTL_MS = OTP_TTL_MINUTES * 60 * 1000;
export const RESEND_COOLDOWN_SECONDS = 60;
export const RESEND_COOLDOWN_MS = RESEND_COOLDOWN_SECONDS * 1000;
export const MAX_OTP_ATTEMPTS = 5;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const getOtpSecret = () => {
  const secret = process.env.OTP_SECRET || process.env.JWT_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('OTP_SECRET or JWT_SECRET must be set in production.');
    }
    return 'auralis-dev-otp-secret';
  }
  return secret;
};

export const isValidEmail = (email) => EMAIL_REGEX.test(String(email || '').trim());

export const generateOtp = () => String(crypto.randomInt(100000, 1000000));

export const getOtpExpiry = () => new Date(Date.now() + OTP_TTL_MS);

export const isOtpExpired = (otpExpires) => {
  if (!otpExpires) return true;
  return Date.now() > new Date(otpExpires).getTime();
};

export const canResendOtp = (otpLastSentAt) => {
  if (!otpLastSentAt) return true;
  return Date.now() - new Date(otpLastSentAt).getTime() >= RESEND_COOLDOWN_MS;
};

export const resendCooldownRemainingSec = (otpLastSentAt) => {
  if (!otpLastSentAt) return 0;
  const elapsed = Date.now() - new Date(otpLastSentAt).getTime();
  const remaining = RESEND_COOLDOWN_MS - elapsed;
  return remaining > 0 ? Math.ceil(remaining / 1000) : 0;
};

export const hashOtp = (email, purpose, otp) => {
  const normalized = `${purpose}:${String(email).trim().toLowerCase()}:${String(otp).trim()}`;
  return crypto.createHmac('sha256', getOtpSecret()).update(normalized).digest('hex');
};

export const verifyOtpHash = (email, purpose, candidateOtp, storedHash) => {
  if (!storedHash || !candidateOtp) return false;
  const expectedHex = hashOtp(email, purpose, candidateOtp);
  const a = Buffer.from(expectedHex, 'hex');
  const b = Buffer.from(String(storedHash), 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
};

export const generateResetToken = () => crypto.randomBytes(32).toString('hex');

export const hashResetToken = (token) =>
  crypto.createHmac('sha256', getOtpSecret()).update(`reset:${String(token || '')}`).digest('hex');

export const verifyResetTokenHash = (token, storedHash) => {
  if (!token || !storedHash) return false;
  const expectedHex = hashResetToken(token);
  const a = Buffer.from(expectedHex, 'hex');
  const b = Buffer.from(String(storedHash), 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
};
