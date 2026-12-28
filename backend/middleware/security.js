import rateLimit from 'express-rate-limit';

/**
 * Rate Limiter for Authentication endpoints (login, register).
 * Prevents brute-force credential stuffing and password guessing.
 */
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 30, // 30 requests per IP per window
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    code: 'RATE_LIMIT_EXCEEDED',
    message: 'Too many authentication attempts. Please wait 15 minutes before trying again.',
  },
});

/**
 * Rate Limiter for AI and Local LLM generation endpoints.
 * Prevents GPU/CPU exhaustion from excessive concurrent inference.
 */
export const aiLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 60, // 60 requests per minute
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    code: 'AI_RATE_LIMIT_EXCEEDED',
    message: 'AI inference rate limit reached. Please wait a moment before sending another prompt.',
  },
});

/**
 * Global API rate limiter.
 */
export const apiLimiter = rateLimit({
  windowMs: Number(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
  max: Number(process.env.RATE_LIMIT_MAX) || 600,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    code: 'TOO_MANY_REQUESTS',
    message: 'Too many requests. Please slow down.',
  },
});

/**
 * Deep sanitization of request bodies to protect against prototype pollution
 * and strip null-byte injections.
 */
export const sanitizeInput = (req, res, next) => {
  if (!req.body || typeof req.body !== 'object') return next();
  const stack = [{ value: req.body, depth: 0 }];
  let fields = 0;
  while (stack.length) {
    const { value, depth } = stack.pop();
    const keys = Object.keys(value);
    fields += keys.length;
    if (depth > 32 || fields > 50000) {
      return res.status(400).json({ success: false, message: 'Request structure exceeds supported limits.' });
    }
    for (const key of keys) {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
        delete value[key];
      } else if (value[key] && typeof value[key] === 'object') {
        stack.push({ value: value[key], depth: depth + 1 });
      } else if (typeof value[key] === 'string' && !['password', 'confirmPassword', 'newPassword', 'currentPassword', 'apiKey'].includes(key)) {
        value[key] = value[key].replace(/\0/g, '');
      }
    }
  }
  next();
};

/**
 * Configurable CORS origin validator.
 */
export const getCorsOptions = () => {
  const allowedOriginsEnv = process.env.CORS_ORIGIN || '';
  const defaultOrigins = [
    'http://localhost:3000',
    'http://localhost:5173',
    'http://127.0.0.1:3000',
    'http://127.0.0.1:5173',
  ];

  const allowedOrigins = allowedOriginsEnv
    ? allowedOriginsEnv
        .split(',')
        .map((o) => o.trim().replace(/\/+$/, ''))
        .filter(Boolean)
    : process.env.NODE_ENV === 'production' ? [] : defaultOrigins;

  return {
    origin: (origin, callback) => {
      // Allow requests with no origin (like curl, mobile apps, server-to-server)
      if (!origin) return callback(null, true);
      if (allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      if (allowedOrigins.includes('*') && process.env.NODE_ENV !== 'production') {
        return callback(null, true);
      }
      if (process.env.NODE_ENV === 'production') {
        return callback(Object.assign(new Error('Origin not allowed'), { status: 403 }), false);
      }
      return callback(null, true);
    },
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
    credentials: true,
  };
};

export default {
  authLimiter,
  aiLimiter,
  apiLimiter,
  sanitizeInput,
  getCorsOptions,
};
