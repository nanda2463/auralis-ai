const attempts = new Map();
const WINDOW_MS = 60 * 1000;
const MAX_PER_WINDOW = 5;

export const rateLimitResend = (req, res, next) => {
  const email = String(req.body?.email || '').toLowerCase().trim();
  if (!email) return next();

  const key = `resend:${email}`;
  const now = Date.now();

  if (attempts.size > 1000) {
    for (const [entryKey, entryVal] of attempts.entries()) {
      if (now - entryVal.windowStart > WINDOW_MS) {
        attempts.delete(entryKey);
      }
    }
  }

  const record = attempts.get(key) || { count: 0, windowStart: now };

  if (now - record.windowStart > WINDOW_MS) {
    record.count = 0;
    record.windowStart = now;
  }

  record.count += 1;
  attempts.set(key, record);

  if (record.count > MAX_PER_WINDOW) {
    return res.status(429).json({
      success: false,
      message: 'Too many resend requests. Please try again later.',
    });
  }

  next();
};
