import Redis from 'ioredis';

// Redis is optional. Without REDIS_URL the app runs on in-process state, which is
// correct for one server process. Set REDIS_URL when running more than one instance.
const globalForRedis = globalThis as unknown as { kidrawRedis?: Redis; kidrawRedisSub?: Redis };

function connect(): Redis {
    const client = new Redis(process.env.REDIS_URL as string, {
        maxRetriesPerRequest: 1,
        connectTimeout: 5000,
        enableOfflineQueue: true,
    });
    client.on('error', (error) => console.error('[redis]', error.message));
    return client;
}

export const isRedisEnabled = () => Boolean(process.env.REDIS_URL);

/** Connection for commands (publish, counters). */
export function getRedis(): Redis | null {
    if (!isRedisEnabled()) return null;
    return (globalForRedis.kidrawRedis ??= connect());
}

/** Dedicated connection for subscriptions; Redis does not allow other commands on it. */
export function getRedisSubscriber(): Redis | null {
    if (!isRedisEnabled()) return null;
    return (globalForRedis.kidrawRedisSub ??= connect());
}
