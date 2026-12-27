import { Request, Response, NextFunction } from 'express';

type Entry = { count: number; resetAt: number };

/**
 * Lightweight zero-dependency in-memory rate limiter for single-instance deploys.
 */
export function createRateLimiter(opts: { windowMs: number; max: number; message?: string }) {
  const hits = new Map<string, Entry>();

  return (req: Request, res: Response, next: NextFunction) => {
    if (process.env.NODE_ENV === 'test') return next();
    const key = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const existing = hits.get(key);

    if (!existing || existing.resetAt <= now) {
      hits.set(key, { count: 1, resetAt: now + opts.windowMs });
      return next();
    }

    if (existing.count >= opts.max) {
      const retryAfterSec = Math.ceil((existing.resetAt - now) / 1000);
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        error: true,
        message: opts.message || 'Too many requests. Please try again shortly.'
      });
    }

    existing.count += 1;
    return next();
  };
}
