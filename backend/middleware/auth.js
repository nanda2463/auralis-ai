import jwt from 'jsonwebtoken';
import User from '../models/User.js';

export const protect = async (req, res, next) => {
  try {
    let token;

    if (
      req.headers.authorization &&
      req.headers.authorization.startsWith('Bearer ')
    ) {
      token = req.headers.authorization.split(' ')[1];
    }

    if (!token) {
      return res.status(401).json({
        success: false,
        message: 'Not authorized. No token provided.',
      });
    }

    const secret = process.env.JWT_SECRET || (
      process.env.NODE_ENV === 'production' ? null : 'mindmirror-super-secret-jwt-key-2026'
    );
    if (!secret) {
      return res.status(500).json({
        success: false,
        message: 'Authentication service misconfigured.',
      });
    }

    let decoded;
    try {
      decoded = jwt.verify(token, secret);
    } catch (err) {
      if (err.name === 'TokenExpiredError') {
        return res.status(401).json({
          success: false,
          code: 'TOKEN_EXPIRED',
          message: 'Session expired. Please log in again.',
        });
      }
      return res.status(401).json({
        success: false,
        code: 'TOKEN_INVALID',
        message: 'Invalid authentication token.',
      });
    }

    if (!decoded || !decoded.userId) {
      return res.status(401).json({
        success: false,
        message: 'Malformed token payload.',
      });
    }

    // Verify user exists in the database
    const user = await User.findById(decoded.userId);
    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'User belonging to this token no longer exists.',
      });
    }

    if (!user.isVerified) {
      return res.status(403).json({
        success: false,
        code: 'EMAIL_NOT_VERIFIED',
        message: 'Email address is not verified.',
      });
    }

    if (user.passwordChangedAt && decoded.iat) {
      const changedAtSec = Math.floor(new Date(user.passwordChangedAt).getTime() / 1000);
      if (decoded.iat < changedAtSec) {
        return res.status(401).json({
          success: false,
          code: 'TOKEN_INVALIDATED',
          message: 'Session invalidated after password change. Please log in again.',
        });
      }
    }

    req.userId = Number(decoded.userId);
    req.user = user;
    next();
  } catch (error) {
    console.error('Authentication middleware error:', error.name);
    res.status(500).json({
      success: false,
      message: 'Server error during authentication.',
    });
  }
};

export const protectOptional = async (req, _res, next) => {
  try {
    let token;
    if (
      req.headers.authorization &&
      req.headers.authorization.startsWith('Bearer ')
    ) {
      token = req.headers.authorization.split(' ')[1];
    }

    if (!token) {
      req.userId = null;
      req.user = null;
      return next();
    }

    const secret = process.env.JWT_SECRET;
    if (!secret) return next();

    try {
      const decoded = jwt.verify(token, secret);
      if (decoded && decoded.userId) {
        const user = await User.findById(decoded.userId);
        if (user?.isVerified && (!user.passwordChangedAt || decoded.iat >= Math.floor(new Date(user.passwordChangedAt).getTime() / 1000))) {
          req.userId = Number(decoded.userId);
          req.user = user;
        }
      }
    } catch {
      req.userId = null;
      req.user = null;
    }

    next();
  } catch {
    next();
  }
};

export default {
  protect,
  protectOptional,
};
