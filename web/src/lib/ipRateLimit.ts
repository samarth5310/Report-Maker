import type { NextRequest } from 'next/server';

interface Bucket {
  windowStart: number;
  count: number;
}

const ipStore = new Map<string, Bucket>();

export function extractClientIp(request: NextRequest | Request): string {
  const xff = request.headers.get('x-forwarded-for');
  if (xff) {
    const first = xff.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  return '127.0.0.1';
}

export interface IpLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: Date;
  retryAfterSeconds: number;
}

export function checkIpRateLimit(
  request: NextRequest | Request,
  scope: string,
  maxRequests: number,
  windowMs: number
): IpLimitResult {
  const ip = extractClientIp(request);
  const key = `${scope}:${ip}`;
  const now = Date.now();

  const existing = ipStore.get(key);
  if (!existing || now - existing.windowStart >= windowMs) {
    ipStore.set(key, { windowStart: now, count: 1 });
    const resetAt = new Date(now + windowMs);
    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - 1),
      resetAt,
      retryAfterSeconds: 0,
    };
  }

  if (existing.count >= maxRequests) {
    const resetAt = new Date(existing.windowStart + windowMs);
    return {
      allowed: false,
      remaining: 0,
      resetAt,
      retryAfterSeconds: Math.max(1, Math.ceil((resetAt.getTime() - now) / 1000)),
    };
  }

  existing.count += 1;
  const resetAt = new Date(existing.windowStart + windowMs);
  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - existing.count),
    resetAt,
    retryAfterSeconds: 0,
  };
}

export function clearIpRateLimitForTest() {
  ipStore.clear();
}
