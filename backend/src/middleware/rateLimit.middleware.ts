import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import type { Request } from 'express';
import jwt from 'jsonwebtoken';

const ONE_MINUTE = 60 * 1000;

/**
 * Who a request counts against.
 *
 * Signed-in requests are counted per user, not per IP: during class testing
 * many people share one campus network (one public IP), and per-IP limits
 * would make them throttle each other. The token is verified, so a forged
 * token can't pick someone else's bucket; anything without a valid token
 * falls back to the client IP (correct behind Render's proxy because
 * server.ts sets `trust proxy`).
 */
function clientKey(req: Request): string {
  const header = req.headers.authorization;
  const token = header?.startsWith('Bearer ') ? header.slice(7) : undefined;
  if (token) {
    try {
      const decoded: any = jwt.verify(token, process.env.JWT_SECRET || 'default-secret-key');
      const userId = decoded?.id || decoded?.userId || decoded?.sub;
      if (userId) return `user:${userId}`;
    } catch {
      // invalid or expired token: count by IP
    }
  }
  return `ip:${ipKeyGenerator(req.ip || '')}`;
}

/**
 * General API limiter: 300 requests per minute per user (or per IP when not
 * signed in). Server-sent-event streams (/api/sse/*) are long-lived
 * connections, not request bursts, so they are not counted.
 */
export const apiLimiter = rateLimit({
  windowMs: ONE_MINUTE,
  limit: 300,
  keyGenerator: clientKey,
  skip: (req) => req.path.startsWith('/sse'),
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please wait a minute and try again.' },
});

/**
 * Auth limiter: 30 per minute per IP, counting only failed attempts. It exists
 * to stop password/token guessing; successful sign-ins are not counted, so a
 * whole class signing in at once from one network is not locked out.
 */
export const authLimiter = rateLimit({
  windowMs: ONE_MINUTE,
  limit: 30,
  keyGenerator: (req) => `ip:${ipKeyGenerator(req.ip || '')}`,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many sign-in attempts. Please wait a minute and try again.' },
});

/** AI analysis limiter: 20 per minute per user (protects paid LLM calls). */
export const aiLimiter = rateLimit({
  windowMs: ONE_MINUTE,
  limit: 20,
  keyGenerator: clientKey,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'AI request limit reached. Please wait a minute and try again.' },
});
