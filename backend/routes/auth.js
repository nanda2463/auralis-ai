import express from 'express';
import jwt from 'jsonwebtoken';
import { sequelize } from '../src/db/connection.js';
import User from '../models/User.js';
import AuthOtp from '../models/AuthOtp.js';
import {
  isValidEmail,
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
  OTP_TTL_MINUTES,
  RESEND_COOLDOWN_SECONDS,
} from '../services/otpService.js';
import { sendOtpEmail, isEmailConfigured } from '../services/emailService.js';
import { protect } from '../middleware/auth.js';
import { authLimiter } from '../middleware/security.js';
import { rateLimitResend } from '../middleware/rateLimitResend.js';

const router = express.Router();

const validatePasswordStrength = (password) => {
  if (!password || typeof password !== 'string') {
    return { valid: false, message: 'Password is required' };
  }
  if (Buffer.byteLength(password, 'utf8') > 72) return { valid: false, message: 'Password must be at most 72 UTF-8 bytes.' };
  if (password.length < 8) {
    return { valid: false, message: 'Password must be at least 8 characters long' };
  }
  if (!/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
    return { valid: false, message: 'Password must contain at least one letter and one number' };
  }
  return { valid: true };
};

const getJwtSecret = () => {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('JWT_SECRET must be set in production.');
    }
    return 'mindmirror-super-secret-jwt-key-2026';
  }
  return secret;
};

const generateToken = (userId) => {
  const secret = getJwtSecret();
  const expiresIn = process.env.JWT_EXPIRES_IN || '7d';
  return jwt.sign({ userId }, secret, { expiresIn });
};

const formatUser = (user) => ({
  id: user._id ?? user.id,
  name: user.name,
  email: user.email,
  xp: user.xp || 0,
  streak: user.streak || 0,
  totalSessions: user.totalSessions || 0,
  totalMinutes: user.totalMinutes || 0,
  currentMood: user.currentMood || 'calm',
  isVerified: Boolean(user.isVerified),
});

const logAuthError = (context, error) => {
  const errCode = error?.parent?.code || error?.original?.code || error?.code || null;
  const errno = error?.parent?.errno || error?.original?.errno || null;
  const sqlState = error?.parent?.sqlState || error?.original?.sqlState || null;
  console.error(`[auth] ${context} failed:`, {
    name: error?.name || 'Error',
    statusCode: error?.statusCode || null,
    code: errCode,
    errno,
    sqlState,
  });
};

const classifyDatabaseError = (error) => {
  const errName = String(error?.name || '');
  const errCode = error?.parent?.code || error?.original?.code || error?.code || '';
  if (errName === 'SequelizeUniqueConstraintError') {
    return { status: 409, message: 'An account with this email already exists' };
  }
  if (
    errName.startsWith('SequelizeConnection') ||
    ['ECONNREFUSED', 'ETIMEDOUT', 'PROTOCOL_CONNECTION_LOST', 'ECONNRESET', 'ENOTFOUND'].includes(errCode)
  ) {
    return { status: 503, message: 'Database service is unavailable. Please try again shortly.' };
  }
  if (
    errName === 'SequelizeDatabaseError' &&
    ['ER_NO_SUCH_TABLE', 'ER_BAD_FIELD_ERROR'].includes(errCode)
  ) {
    return { status: 503, message: 'Database schema is not ready. Please contact support.' };
  }
  return null;
};

const issueAndSendOtp = async ({ user, email, name, purpose, previousOtpLastSentAt = null }) => {
  if (!isEmailConfigured()) {
    const err = new Error(
      'Email verification service is not configured on this server. Configure SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, and SMTP_FROM (or RESEND_API_KEY).'
    );
    err.statusCode = 503;
    throw err;
  }

  const otp = generateOtp();
  const otpRecord = await sequelize.transaction(async (transaction) => {
    await AuthOtp.invalidateActive(email, purpose, { transaction });
    return AuthOtp.create(
      {
        userId: user._id ?? user.id,
        email,
        purpose,
        otpHash: hashOtp(email, purpose, otp),
        attempts: 0,
        expiresAt: getOtpExpiry(),
      },
      { transaction }
    );
  });

  try {
    await sendOtpEmail({ to: email, name, otp, purpose });
  } catch (deliveryErr) {
    otpRecord.invalidatedAt = new Date();
    await otpRecord.save().catch(() => {});
    if (previousOtpLastSentAt !== undefined) {
      user.otpLastSentAt = previousOtpLastSentAt;
      await user.save().catch(() => {});
    }
    const err = new Error('Unable to deliver verification email. Please try again shortly.');
    err.statusCode = 503;
    err.cause = deliveryErr;
    throw err;
  }
};

const validateOtpRecord = async ({ email, otp, purpose }) => {
  const cleanOtp = String(otp || '').trim();
  if (!/^\d{6}$/.test(cleanOtp)) {
    return { ok: false, status: 400, message: 'Please enter a valid 6-digit verification code.' };
  }

  const record = await AuthOtp.findOne({
    email,
    purpose,
    consumedAt: null,
    invalidatedAt: null,
  }).sort({ createdAt: -1 });

  if (!record) {
    return {
      ok: false,
      status: 400,
      message: 'No active verification code found. Please request a new code.',
    };
  }

  if (isOtpExpired(record.expiresAt)) {
    record.invalidatedAt = new Date();
    await record.save();
    return {
      ok: false,
      status: 400,
      code: 'OTP_EXPIRED',
      message: 'Verification code has expired. Please request a new code.',
    };
  }

  if (record.attempts >= MAX_OTP_ATTEMPTS) {
    record.invalidatedAt = new Date();
    await record.save();
    return {
      ok: false,
      status: 429,
      code: 'OTP_MAX_ATTEMPTS',
      message: 'Too many invalid attempts. Please request a new verification code.',
    };
  }

  if (!verifyOtpHash(email, purpose, cleanOtp, record.otpHash)) {
    record.attempts += 1;
    const exhausted = record.attempts >= MAX_OTP_ATTEMPTS;
    if (exhausted) {
      record.invalidatedAt = new Date();
    }
    await record.save();

    const remaining = Math.max(0, MAX_OTP_ATTEMPTS - record.attempts);
    return {
      ok: false,
      status: exhausted ? 429 : 400,
      code: exhausted ? 'OTP_MAX_ATTEMPTS' : 'OTP_INVALID',
      message: exhausted
        ? 'Maximum verification attempts exceeded. Please request a new code.'
        : `Incorrect verification code. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`,
    };
  }

  return { ok: true, record };
};

/**
 * @route   POST /api/auth/register (or /signup)
 * @desc    Create unverified registration & send 6-digit Email OTP
 * @access  Public
 */
const registerHandler = async (req, res) => {
  try {
    const { name, email, password } = req.body || {};
    const normalizedEmail = String(email || '').trim().toLowerCase();
    const trimmedName = String(name || '').trim();

    if (!trimmedName || !normalizedEmail || !password) {
      return res.status(400).json({
        success: false,
        message: 'Please provide name, email, and password',
      });
    }

    if (trimmedName.length < 2 || trimmedName.length > 50) {
      return res.status(400).json({
        success: false,
        message: 'Name must be between 2 and 50 characters',
      });
    }

    if (!isValidEmail(normalizedEmail)) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid email address',
      });
    }

    const passwordCheck = validatePasswordStrength(password);
    if (!passwordCheck.valid) {
      return res.status(400).json({
        success: false,
        message: passwordCheck.message,
      });
    }

    if (!isEmailConfigured()) {
      return res.status(503).json({
        success: false,
        code: 'EMAIL_SERVICE_UNCONFIGURED',
        message: 'Email verification service is not configured on this server. Please contact support.',
      });
    }

    const { user, previousOtpLastSentAt } = await sequelize.transaction(async (transaction) => {
      const existingUser = await User.findOne({ email: normalizedEmail }, { transaction });

      if (existingUser?.isVerified) {
        const conflictErr = new Error('An account with this email already exists');
        conflictErr.statusCode = 409;
        throw conflictErr;
      }

      if (existingUser && !canResendOtp(existingUser.otpLastSentAt)) {
        const retryAfterSec = resendCooldownRemainingSec(existingUser.otpLastSentAt);
        const cooldownErr = new Error(
          `Please wait ${retryAfterSec}s before requesting another verification code.`
        );
        cooldownErr.statusCode = 429;
        cooldownErr.code = 'RESEND_COOLDOWN';
        cooldownErr.retryAfterSec = retryAfterSec;
        throw cooldownErr;
      }

      const prevSentAt = existingUser ? existingUser.otpLastSentAt ?? null : null;
      let savedUser;
      if (existingUser) {
        existingUser.name = trimmedName;
        existingUser.password = password;
        existingUser.isVerified = false;
        existingUser.otp = null;
        existingUser.otpExpires = null;
        existingUser.otpLastSentAt = new Date();
        savedUser = await existingUser.save({ transaction });
      } else {
        savedUser = await User.create(
          {
            name: trimmedName,
            email: normalizedEmail,
            password,
            isVerified: false,
            otp: null,
            otpExpires: null,
            otpLastSentAt: new Date(),
          },
          { transaction }
        );
      }

      return { user: savedUser, previousOtpLastSentAt: prevSentAt };
    });

    await issueAndSendOtp({
      user,
      email: normalizedEmail,
      name: trimmedName,
      purpose: 'email_verification',
      previousOtpLastSentAt,
    });

    return res.status(201).json({
      success: true,
      requiresVerification: true,
      message: 'Verification code sent to your email. Please verify to complete registration.',
      data: {
        email: normalizedEmail,
        expiresInSeconds: OTP_TTL_MINUTES * 60,
        resendCooldownSeconds: RESEND_COOLDOWN_SECONDS,
      },
    });
  } catch (error) {
    if (error?.statusCode === 409) {
      return res.status(409).json({
        success: false,
        message: error.message,
      });
    }
    if (error?.statusCode === 429) {
      return res.status(429).json({
        success: false,
        code: error.code || 'RESEND_COOLDOWN',
        retryAfterSec: error.retryAfterSec,
        message: error.message,
      });
    }
    logAuthError('register', error);
    if (error?.statusCode === 503) {
      return res.status(503).json({
        success: false,
        message: error.message,
      });
    }
    const dbErr = classifyDatabaseError(error);
    if (dbErr) {
      return res.status(dbErr.status).json({
        success: false,
        message: dbErr.message,
      });
    }
    res.status(500).json({
      success: false,
      message: 'Registration failed due to an unexpected server error. Please try again.',
    });
  }
};

/**
 * @route   POST /api/auth/verify-otp
 * @desc    Verify registration Email OTP and activate account
 * @access  Public
 */
router.post('/verify-otp', authLimiter, async (req, res) => {
  try {
    const normalizedEmail = String(req.body?.email || '').trim().toLowerCase();
    const otp = req.body?.otp;

    if (!isValidEmail(normalizedEmail)) {
      return res.status(400).json({ success: false, message: 'Please provide a valid email address.' });
    }

    const user = await User.findOne({ email: normalizedEmail });
    if (!user) {
      return res.status(400).json({ success: false, message: 'Invalid verification request.' });
    }

    if (user.isVerified) {
      return res.json({
        success: true,
        message: 'Email is already verified. You can sign in.',
      });
    }

    const validation = await validateOtpRecord({
      email: normalizedEmail,
      otp,
      purpose: 'email_verification',
    });

    if (!validation.ok) {
      return res.status(validation.status).json({
        success: false,
        code: validation.code,
        message: validation.message,
      });
    }

    await sequelize.transaction(async (transaction) => {
      validation.record.consumedAt = new Date();
      await validation.record.save({ transaction });
      user.isVerified = true;
      user.otp = null;
      user.otpExpires = null;
      await user.save({ transaction });
    });

    res.json({
      success: true,
      message: 'Email verified successfully. You can now sign in.',
    });
  } catch (error) {
    logAuthError('verify-otp', error);
    const dbErr = classifyDatabaseError(error);
    if (dbErr) {
      return res.status(dbErr.status).json({ success: false, message: dbErr.message });
    }
    res.status(500).json({ success: false, message: 'Unable to verify code. Please try again.' });
  }
});

/**
 * @route   POST /api/auth/resend-otp
 * @desc    Resend verification or password-reset OTP with 60s cooldown
 * @access  Public
 */
router.post('/resend-otp', authLimiter, rateLimitResend, async (req, res) => {
  try {
    const normalizedEmail = String(req.body?.email || '').trim().toLowerCase();
    const purpose = req.body?.purpose === 'password_reset' ? 'password_reset' : 'email_verification';

    if (!isValidEmail(normalizedEmail)) {
      return res.status(400).json({ success: false, message: 'Please provide a valid email address.' });
    }

    const user = await User.findOne({ email: normalizedEmail });

    if (purpose === 'password_reset') {
      if (!isEmailConfigured()) {
        return res.status(503).json({
          success: false,
          message: 'Email delivery is not configured on this server.',
        });
      }
      if (user && user.isVerified) {
        if (!canResendOtp(user.otpLastSentAt)) {
          const retryAfterSec = resendCooldownRemainingSec(user.otpLastSentAt);
          return res.status(429).json({
            success: false,
            code: 'RESEND_COOLDOWN',
            retryAfterSec,
            message: `Please wait ${retryAfterSec}s before requesting another code.`,
          });
        }
        const prevSentAt = user.otpLastSentAt ?? null;
        user.otpLastSentAt = new Date();
        await user.save();
        await issueAndSendOtp({
          user,
          email: normalizedEmail,
          name: user.name,
          purpose: 'password_reset',
          previousOtpLastSentAt: prevSentAt,
        });
      }
      return res.json({
        success: true,
        message: 'If an account with that email exists, a reset code has been sent.',
        data: { resendCooldownSeconds: RESEND_COOLDOWN_SECONDS },
      });
    }

    if (!user) {
      return res.status(404).json({ success: false, message: 'No pending registration found for this email.' });
    }
    if (user.isVerified) {
      return res.status(400).json({ success: false, message: 'This email is already verified. Please sign in.' });
    }
    if (!isEmailConfigured()) {
      return res.status(503).json({
        success: false,
        message: 'Email delivery is not configured on this server.',
      });
    }
    if (!canResendOtp(user.otpLastSentAt)) {
      const retryAfterSec = resendCooldownRemainingSec(user.otpLastSentAt);
      return res.status(429).json({
        success: false,
        code: 'RESEND_COOLDOWN',
        retryAfterSec,
        message: `Please wait ${retryAfterSec}s before requesting another verification code.`,
      });
    }

    const prevSentAt = user.otpLastSentAt ?? null;
    user.otpLastSentAt = new Date();
    await user.save();
    await issueAndSendOtp({
      user,
      email: normalizedEmail,
      name: user.name,
      purpose: 'email_verification',
      previousOtpLastSentAt: prevSentAt,
    });

    res.json({
      success: true,
      message: 'A new verification code has been sent to your email.',
      data: {
        expiresInSeconds: OTP_TTL_MINUTES * 60,
        resendCooldownSeconds: RESEND_COOLDOWN_SECONDS,
      },
    });
  } catch (error) {
    logAuthError('resend-otp', error);
    const dbErr = classifyDatabaseError(error);
    if (dbErr) {
      return res.status(dbErr.status).json({ success: false, message: dbErr.message });
    }
    res.status(error?.statusCode || 500).json({
      success: false,
      message: error?.statusCode ? error.message : 'Failed to resend verification code.',
    });
  }
});

/**
 * @route   POST /api/auth/login
 * @desc    Authenticate verified user & issue JWT
 * @access  Public
 */
const loginHandler = async (req, res) => {
  try {
    const { email, password } = req.body || {};
    const normalizedEmail = String(email || '').trim().toLowerCase();

    if (!normalizedEmail || !password) {
      return res.status(400).json({
        success: false,
        message: 'Please provide email and password',
      });
    }

    if (!isValidEmail(normalizedEmail)) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid email address',
      });
    }

    const user = await User.findOne({ email: normalizedEmail });
    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password',
      });
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password',
      });
    }

    if (!user.isVerified) {
      return res.status(403).json({
        success: false,
        code: 'EMAIL_NOT_VERIFIED',
        requiresVerification: true,
        email: user.email,
        message: 'Please verify your email address before signing in.',
      });
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const lastActive = user.lastActiveDate ? new Date(user.lastActiveDate) : null;
    lastActive?.setHours(0, 0, 0, 0);

    if (!lastActive || lastActive.getTime() !== today.getTime()) {
      const yesterday = new Date(today);
      yesterday.setDate(yesterday.getDate() - 1);

      if (lastActive && lastActive.getTime() === yesterday.getTime()) {
        user.streak = (user.streak || 0) + 1;
      } else {
        user.streak = 1;
      }
      user.lastActiveDate = new Date();
      await user.save();
    }

    const token = generateToken(user._id ?? user.id);

    res.json({
      success: true,
      message: 'Login successful',
      data: {
        token,
        user: formatUser(user),
      },
    });
  } catch (error) {
    logAuthError('login', error);
    const dbErr = classifyDatabaseError(error);
    if (dbErr) {
      return res.status(dbErr.status).json({ success: false, message: dbErr.message });
    }
    res.status(500).json({
      success: false,
      message: 'Server error during login',
    });
  }
};

/**
 * @route   POST /api/auth/forgot-password
 * @desc    Send password reset OTP to registered accounts (generic response prevents enumeration)
 * @access  Public
 */
router.post('/forgot-password', authLimiter, rateLimitResend, async (req, res) => {
  try {
    const normalizedEmail = String(req.body?.email || '').trim().toLowerCase();
    if (!isValidEmail(normalizedEmail)) {
      return res.status(400).json({ success: false, message: 'Please provide a valid email address.' });
    }

    if (!isEmailConfigured()) {
      return res.status(503).json({
        success: false,
        message: 'Email delivery is not configured on this server.',
      });
    }

    const user = await User.findOne({ email: normalizedEmail });
    if (user && canResendOtp(user.otpLastSentAt)) {
      const prevSentAt = user.otpLastSentAt ?? null;
      user.otpLastSentAt = new Date();
      await user.save();
      await issueAndSendOtp({
        user,
        email: normalizedEmail,
        name: user.name,
        purpose: 'password_reset',
        previousOtpLastSentAt: prevSentAt,
      });
    }

    res.json({
      success: true,
      message: 'If an account with that email exists, a password reset code has been sent.',
      data: { resendCooldownSeconds: RESEND_COOLDOWN_SECONDS },
    });
  } catch (error) {
    logAuthError('forgot-password', error);
    const dbErr = classifyDatabaseError(error);
    if (dbErr) {
      return res.status(dbErr.status).json({ success: false, message: dbErr.message });
    }
    res.status(error?.statusCode || 500).json({
      success: false,
      message: error?.statusCode ? error.message : 'Unable to process password reset request.',
    });
  }
});

/**
 * @route   POST /api/auth/verify-reset-otp
 * @desc    Verify password reset OTP and issue a single-use reset token
 * @access  Public
 */
router.post('/verify-reset-otp', authLimiter, async (req, res) => {
  try {
    const normalizedEmail = String(req.body?.email || '').trim().toLowerCase();
    const otp = req.body?.otp;

    if (!isValidEmail(normalizedEmail)) {
      return res.status(400).json({ success: false, message: 'Please provide a valid email address.' });
    }

    const validation = await validateOtpRecord({
      email: normalizedEmail,
      otp,
      purpose: 'password_reset',
    });

    if (!validation.ok) {
      return res.status(validation.status).json({
        success: false,
        code: validation.code,
        message: validation.message,
      });
    }

    const resetToken = generateResetToken();
    validation.record.resetTokenHash = hashResetToken(resetToken);
    await validation.record.save();

    res.json({
      success: true,
      message: 'Reset code verified. You may now set a new password.',
      data: { resetToken },
    });
  } catch (error) {
    logAuthError('verify-reset-otp', error);
    res.status(500).json({ success: false, message: 'Unable to verify reset code.' });
  }
});

/**
 * @route   POST /api/auth/reset-password
 * @desc    Reset password with verified single-use reset token and invalidate tokens
 * @access  Public
 */
router.post('/reset-password', authLimiter, async (req, res) => {
  try {
    const normalizedEmail = String(req.body?.email || '').trim().toLowerCase();
    const resetToken = String(req.body?.resetToken || '').trim();
    const newPassword = req.body?.newPassword;

    if (!isValidEmail(normalizedEmail) || !resetToken) {
      return res.status(400).json({ success: false, message: 'Valid email and reset verification are required.' });
    }

    const passwordCheck = validatePasswordStrength(newPassword);
    if (!passwordCheck.valid) {
      return res.status(400).json({ success: false, message: passwordCheck.message });
    }

    const record = await AuthOtp.findOne({
      email: normalizedEmail,
      purpose: 'password_reset',
      consumedAt: null,
      invalidatedAt: null,
    }).sort({ createdAt: -1 });

    if (!record || !record.resetTokenHash || isOtpExpired(record.expiresAt)) {
      return res.status(400).json({
        success: false,
        message: 'Reset session has expired or is invalid. Please request a new reset code.',
      });
    }

    if (!verifyResetTokenHash(resetToken, record.resetTokenHash)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid reset token. Please verify your reset code again.',
      });
    }

    const user = await User.findOne({ email: normalizedEmail });
    if (!user) {
      return res.status(404).json({ success: false, message: 'Account not found.' });
    }

    user.password = newPassword;
    user.passwordChangedAt = new Date();
    user.isVerified = true;
    await user.save();

    record.consumedAt = new Date();
    await record.save();
    await AuthOtp.invalidateActive(normalizedEmail, 'password_reset');

    res.json({
      success: true,
      message: 'Password updated successfully. Please sign in with your new password.',
    });
  } catch (error) {
    logAuthError('reset-password', error);
    res.status(500).json({ success: false, message: 'Unable to reset password.' });
  }
});

/**
 * @route   GET /api/auth/me
 * @desc    Get authenticated user session details
 * @access  Private
 */
router.get('/me', protect, async (req, res) => {
  try {
    res.json({
      success: true,
      data: {
        user: formatUser(req.user),
      },
    });
  } catch (error) {
    logAuthError('me', error);
    res.status(500).json({ success: false, message: 'Unable to load user profile.' });
  }
});

/**
 * @route   POST /api/auth/logout
 * @desc    Client logout hook
 * @access  Public
 */
router.post('/logout', (_req, res) => {
  res.json({
    success: true,
    message: 'Logged out successfully',
  });
});

router.post('/register', authLimiter, registerHandler);
router.post('/signup', authLimiter, registerHandler);
router.post('/login', authLimiter, loginHandler);

export default router;
