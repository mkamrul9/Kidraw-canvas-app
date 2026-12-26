import { getRedis, getRedisSubscriber } from '@/shared/server/redis';

export type BoardEvent = Record<string, unknown> & { type?: string; userId?: string };
type Listener = (event: BoardEvent) => void;

const globalForBus = globalThis as unknown as { kidrawBus?: Map<string, Set<Listener>>; kidrawBusWired?: boolean };
const listeners = (globalForBus.kidrawBus ??= new Map());
const channelOf = (boardId: string) => `kidraw:board:${boardId}`;

function deliver(boardId: string, event: BoardEvent) {
    listeners.get(boardId)?.forEach((listener: Listener) => {
        try {
            listener(event);
        } catch {
            // A closed stream must not stop delivery to the others.
        }
    });
}

function wireRedis() {
    const subscriber = getRedisSubscriber();
    if (!subscriber || globalForBus.kidrawBusWired) return subscriber;
    globalForBus.kidrawBusWired = true;
    subscriber.on('message', (channel: string, message: string) => {
        try {
            deliver(channel.slice(channelOf('').length), JSON.parse(message));
        } catch {
            // Ignore malformed messages.
        }
    });
    return subscriber;
}

/** Listen for events on a board. Works across instances when REDIS_URL is set. */
export async function subscribe(boardId: string, listener: Listener): Promise<() => void> {
    let set = listeners.get(boardId);
    if (!set) listeners.set(boardId, (set = new Set()));
    set.add(listener);
    const subscriber = wireRedis();
    if (subscriber && set.size === 1) {
        await subscriber.subscribe(channelOf(boardId)).catch((error: Error) => console.error('[bus] subscribe', error.message));
    }
    return () => {
        set.delete(listener);
        if (set.size === 0 && listeners.get(boardId) === set) {
            listeners.delete(boardId);
            subscriber?.unsubscribe(channelOf(boardId)).catch(() => {});
        }
    };
}

export async function publish(boardId: string, event: BoardEvent): Promise<void> {
    const redis = getRedis();
    if (redis) {
        try {
            await redis.publish(channelOf(boardId), JSON.stringify(event));
            return;
        } catch {
            // Redis unavailable: at least reach viewers on this instance.
        }
    }
    deliver(boardId, event);
}

export const listenerCount = (boardId: string) => listeners.get(boardId)?.size ?? 0;
