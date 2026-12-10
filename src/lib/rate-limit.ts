interface RateLimitBucket {
  count: number;
  resetAt: number;
}

const globalForRateLimit = globalThis as unknown as {
  __hostelFlowRateLimitStore?: Map<string, RateLimitBucket>;
};

function getStore(): Map<string, RateLimitBucket> {
  if (!globalForRateLimit.__hostelFlowRateLimitStore) {
    globalForRateLimit.__hostelFlowRateLimitStore = new Map();
  }
  return globalForRateLimit.__hostelFlowRateLimitStore;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

/**
 * Fixed-window in-memory rate limiter suitable for single-instance local LAN
 * and container deployments. Skipped automatically in NODE_ENV=test or when
 * RATE_LIMIT_ENABLED=false.
 */
export function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): RateLimitResult {
  if (
    process.env.NODE_ENV === 'test' ||
    process.env.RATE_LIMIT_ENABLED === 'false'
  ) {
    return { allowed: true, remaining: maxRequests, retryAfterSeconds: 0 };
  }

  const now = Date.now();
  const store = getStore();

  // Periodic cleanup if map grows
  if (store.size > 5000) {
    for (const [k, bucket] of store.entries()) {
      if (bucket.resetAt <= now) {
        store.delete(k);
      }
    }
  }

  const existing = store.get(key);
  if (!existing || existing.resetAt <= now) {
    store.set(key, { count: 1, resetAt: now + windowMs });
    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - 1),
      retryAfterSeconds: Math.ceil(windowMs / 1000),
    };
  }

  if (existing.count >= maxRequests) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(
        1,
        Math.ceil((existing.resetAt - now) / 1000)
      ),
    };
  }

  existing.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - existing.count),
    retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
  };
}
