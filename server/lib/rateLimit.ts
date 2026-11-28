import { securityStore } from './persistentStore';

export interface RateLimitDecision {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export function checkSlidingWindowRateLimit(
  bucketKey: string,
  maxRequests: number,
  windowMs: number,
  nowMs = Date.now()
): RateLimitDecision {
  return securityStore.mutate((db) => {
    const cutoff = nowMs - windowMs;
    const prev = db.rateLimits[bucketKey]?.timestamps || [];
    const active = prev.filter((ts) => ts > cutoff);

    if (active.length >= maxRequests) {
      const oldestActive = active[0] || nowMs;
      const retryAfterMs = Math.max(1000, oldestActive + windowMs - nowMs);
      db.rateLimits[bucketKey] = { timestamps: active };
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
      };
    }

    active.push(nowMs);
    db.rateLimits[bucketKey] = { timestamps: active };
    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - active.length),
      retryAfterSeconds: 0,
    };
  });
}

export function getRateLimitStatus(
  bucketKey: string,
  maxRequests: number,
  windowMs: number,
  nowMs = Date.now()
): RateLimitDecision {
  const db = securityStore.read();
  const cutoff = nowMs - windowMs;
  const active = (db.rateLimits[bucketKey]?.timestamps || []).filter((ts) => ts > cutoff);
  if (active.length >= maxRequests) {
    const oldestActive = active[0] || nowMs;
    const retryAfterMs = Math.max(1000, oldestActive + windowMs - nowMs);
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
    };
  }
  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - active.length),
    retryAfterSeconds: 0,
  };
}
