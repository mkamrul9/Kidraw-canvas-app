import { NextResponse } from 'next/server';
import { getRedis } from './redis';

type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();
const MAX_BUCKETS = 20_000;

function hitMemory(key: string, windowMs: number): Bucket {
    const now = Date.now();
    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
        if (buckets.size >= MAX_BUCKETS) {
            for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k);
            if (buckets.size >= MAX_BUCKETS) buckets.clear();
        }
        bucket = { count: 0, resetAt: now + windowMs };
        buckets.set(key, bucket);
    }
    bucket.count += 1;
    return bucket;
}

/** Fixed-window limiter. Shared through Redis when configured, per process otherwise. */
export async function isRateLimited(key: string, limit: number, windowSeconds: number): Promise<boolean> {
    const redis = getRedis();
    if (redis) {
        try {
            const redisKey = `kidraw:rl:${key}:${Math.floor(Date.now() / 1000 / windowSeconds)}`;
            const count = await redis.incr(redisKey);
            if (count === 1) await redis.expire(redisKey, windowSeconds);
            return count > limit;
        } catch {
            // Fall back to the local counter if Redis is briefly unavailable.
        }
    }
    return hitMemory(key, windowSeconds * 1000).count > limit;
}

export async function rateLimit(key: string, limit: number, windowSeconds: number): Promise<NextResponse | null> {
    if (!(await isRateLimited(key, limit, windowSeconds))) return null;
    return NextResponse.json(
        { error: 'You are doing that too often. Please wait a moment and try again.' },
        { status: 429, headers: { 'Retry-After': String(windowSeconds) } }
    );
}
