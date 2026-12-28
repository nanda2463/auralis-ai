import './config/env.js';
import { createSecurityMonitor } from '../services/securityMonitor.js';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Server } from 'node:http';
import { ensureByokColumn } from './db/byokColumn.js';
import { connectDB, isDbConnected } from './config/db.js';
import {
  isEmailConfigured,
  isGmailApiConfigured,
  isResendConfigured,
  isSmtpConfigured,
} from '../services/emailService.js';
import {
  apiLimiter,
  aiLimiter,
  sanitizeInput,
  getCorsOptions,
} from '../middleware/security.js';
import authRoutes from '../routes/auth.js';
import sessionRoutes from '../routes/sessions.js';
import userRoutes from '../routes/user.js';
import focusRoutes from '../routes/focus.js';
import analyticsRoutes from '../routes/analytics.js';
import reflectionRoutes from '../routes/reflections.js';
import chatRoutes from '../routes/chat.js';
import voiceRoutes from '../routes/voice.js';
import aiRoutes from '../routes/ai.js';
import achievementRoutes from '../routes/achievements.js';
import sleepRoutes from '../routes/sleep.js';
import studyRoutes from '../routes/study.js';
import studyChatRoutes from '../routes/studyChat.js';
import moodRoutes from '../routes/mood.js';
import aiProviderRoutes from '../routes/aiProviders.js';
import studyPlanRoutes from '../routes/studyPlans.js';
import environmentRoutes from '../routes/environments.js';
import diagnosticsRoutes from '../routes/diagnostics.js';

const app = express();
const PORT = Number(process.env.PORT) || 5000;

let httpServer: Server | null = null;

// Trust first reverse proxy hop (Render / load balancers) for accurate rate-limiting IP
app.set('trust proxy', 1);

// Security: Disable Express fingerprinting
app.disable('x-powered-by');

// Security: HTTP headers via Helmet
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    contentSecurityPolicy: {
      useDefaults: false,
      directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"], baseUri: ["'none'"] },
    },
  })
);

const monitor = createSecurityMonitor();
app.use('/api', (req, res, next) => {
  const auth = req.path.startsWith('/auth/') && req.method === 'POST';
  res.once('finish', () => monitor.record(res.statusCode, auth));
  next();
});

// Never cache account data, including failed requests. Apply quotas before decoding.
app.use('/api', (_req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  next();
});
app.use(cors(getCorsOptions()));
app.use('/api/', apiLimiter);

// Security: AI inference rate limiting
app.use('/api/ai', aiLimiter);
app.use('/api/chat', aiLimiter);
app.use('/api/study', aiLimiter);
app.use('/api/study-chat', aiLimiter);
app.use('/api/mood', aiLimiter);

// Keep document and audio multipart limits in their dedicated upload handlers.
app.use('/api/auth', express.json({ limit: '64kb' }), express.urlencoded({
  extended: false, limit: '64kb', parameterLimit: 32,
}));
app.use(express.json({ limit: '10mb' }));
// The bundled body-parser supports depth, which Express 4's types omit.
const formLimits: NonNullable<Parameters<typeof express.urlencoded>[0]> & { depth: number } = {
  extended: true, limit: '10mb', parameterLimit: 256, depth: 16,
};
app.use(express.urlencoded(formLimits));
app.use(sanitizeInput);

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/sessions', sessionRoutes);
app.use('/api/user', userRoutes);
app.use('/api/focus', focusRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/reflections', reflectionRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/voice', voiceRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/achievements', achievementRoutes);
app.use('/api/sleep', sleepRoutes);
app.use('/api/study', studyRoutes);
app.use('/api/study-chat', studyChatRoutes);
app.use('/api/mood', moodRoutes);
app.use('/api/ai-providers', aiProviderRoutes);
app.use('/api/study-plans', studyPlanRoutes);
app.use('/api/environments', environmentRoutes);
app.use('/api/diagnostics', diagnosticsRoutes);
app.use('/uploads/environments', (req, res, next) => {
  if (!/^\/[\w-]+\.(?:jpe?g|png|webp|avif)$/i.test(req.path)) {
    res.sendStatus(404);
    return;
  }
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Content-Security-Policy', "default-src 'none'; sandbox");
  next();
}, express.static(path.resolve(process.cwd(), 'uploads/environments'), { index: false }));

// Health check endpoint
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'OK',
    message: 'Auralis AI API is running',
    database: isDbConnected ? 'connected' : 'disconnected',
    timestamp: new Date().toISOString(),
  });
});

// Centralized error handler to avoid leaking stack traces
app.use(
  (
    err: any,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction
  ) => {
    if (res.headersSent) return _next(err);
    if (err.name === 'MulterError') {
      const large = err.code === 'LIMIT_FILE_SIZE';
      res.status(large ? 413 : 400).json({
        success: false, message: large ? 'File exceeds upload limit' : 'Invalid upload',
      });
      return;
    }
    const requestedStatus = Number(err.status || err.statusCode);
    const status = Number.isInteger(requestedStatus) && requestedStatus >= 400 && requestedStatus <= 599
      ? requestedStatus : 500;
    if (status >= 500) console.error('API request failed', status);
    const message = status === 413 ? 'Request body too large.'
      : status === 415 ? 'Unsupported request format.'
      : status === 403 ? 'Request forbidden.'
      : status >= 500 ? 'Internal Server Error' : 'Invalid request.';

    res.status(status).json({
      success: false,
      message,
    });
  }
);

const pathsReferToSameFile = (a: string, b: string): boolean => {
  const resolvedA = path.resolve(a);
  const resolvedB = path.resolve(b);
  if (process.platform === 'win32') {
    return resolvedA.toLowerCase() === resolvedB.toLowerCase();
  }
  return resolvedA === resolvedB;
};

const assertProductionSecurityConfig = (): void => {
  if (process.env.NODE_ENV !== 'production') return;

  const jwtSecret = process.env.JWT_SECRET?.trim() || '';
  if (jwtSecret.length < 32) {
    throw new Error('Production startup aborted: JWT_SECRET must be at least 32 characters.');
  }

  if (!process.env.AI_CREDENTIAL_SECRET?.trim()) {
    throw new Error('Production startup aborted: AI_CREDENTIAL_SECRET must be set.');
  }

  const corsOrigin = process.env.CORS_ORIGIN?.trim() || '';
  if (!corsOrigin || corsOrigin === '*') {
    throw new Error('Production startup aborted: CORS_ORIGIN must list explicit frontend origin(s), not "*".');
  }

  if (!isEmailConfigured()) {
    console.warn(
      '[startup] WARNING: Neither SMTP (SMTP_HOST/SMTP_USER/SMTP_PASS) nor RESEND_API_KEY is configured. Account registration and OTP emails will return 503 until email delivery is configured.'
    );
  } else {
    const activeProviders = [
      isGmailApiConfigured() ? 'Gmail API' : null,
      isSmtpConfigured() ? 'SMTP' : null,
      isResendConfigured() ? 'Resend' : null,
    ].filter(Boolean);
    console.log(`[startup] Email delivery enabled via: ${activeProviders.join(' + ')}`);

    if (
      isResendConfigured() &&
      !process.env.RESEND_FROM?.trim() &&
      !process.env.SMTP_FROM?.trim()
    ) {
      console.warn(
        '[startup] WARNING: RESEND_API_KEY is set without RESEND_FROM or SMTP_FROM. Falling back to onboarding@resend.dev, which only delivers to your Resend account email.'
      );
    }
  }
};

export const startServer = async (): Promise<Server> => {
  assertProductionSecurityConfig();
  const db = await connectDB();
  // This Render service starts directly without a pre-deploy migration command.
  if (process.env.NODE_ENV === 'production' && process.env.RENDER_EXTERNAL_HOSTNAME === 'auralisai.onrender.com'
      && process.env.RENDER_GIT_BRANCH === 'main') {
    try {
      await ensureByokColumn(db);
    } catch {
      throw new Error('BYOK column check failed. Verify database permissions and run db:migrate -- --byok-only.');
    }
  }

  if (httpServer) {
    await new Promise<void>((resolve) => httpServer!.close(() => resolve()));
    httpServer = null;
  }

  return new Promise((resolve, reject) => {
    const server = app.listen(PORT, () => {
      httpServer = server;
      const testTime = Number(process.env.SECURITY_ALERT_TEST_AT);
      const age = Date.now() - testTime;
      if (process.env.SECURITY_ALERT_EMAIL && age >= 0 && age < 600_000) monitor.notify('test');
      console.log(`Server running on port ${PORT}`);
      console.log(`API: http://localhost:${PORT}/api`);
      console.log(`Security: Helmet, Rate-Limiting, and Input Sanitization active`);
      resolve(server);
    });

    // Bound incoming transfers independently of the time needed for AI replies.
    server.headersTimeout = 15_000;
    server.requestTimeout = 120_000;
    server.keepAliveTimeout = 5_000;
    server.maxHeadersCount = 100;
    server.maxRequestsPerSocket = 1_000;

    server.on('error', (error: NodeJS.ErrnoException) => {
      if (error.code === 'EADDRINUSE') {
        console.error(
          `\nPort ${PORT} is already in use. Stop the other backend process:\n` +
            `  netstat -ano | findstr :${PORT}\n` +
            `  taskkill /PID <pid> /F\n` +
            `Or set PORT=5001 in backend/.env\n`
        );
      }
      reject(error);
    });
  });
};

const shutdown = () => {
  if (httpServer) {
    httpServer.close(() => process.exit(0));
  } else {
    process.exit(0);
  }
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

const isMainModule =
  Boolean(process.argv[1]) &&
  pathsReferToSameFile(fileURLToPath(import.meta.url), process.argv[1]);

if (isMainModule) {
  startServer().catch((error: unknown) => {
    const message =
      error instanceof Error ? error.message : 'Server startup failed';
    console.error(message);
    process.exit(1);
  });
}

export default app;
