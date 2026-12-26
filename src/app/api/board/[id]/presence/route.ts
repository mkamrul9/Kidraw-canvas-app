import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/features/auth/config';
import { getBoardAccess } from '@/features/board/services/board-access';
import { listenerCount, publish, subscribe, type BoardEvent } from '@/features/realtime/bus';
import { handle, HttpError, readJson } from '@/shared/server/http';

export const dynamic = 'force-dynamic';
// Streams end at this limit on serverless hosts; EventSource reconnects by itself.
export const maxDuration = 300;

type Context = { params: Promise<{ id: string }> };

const DRAWING_TYPES = new Set(['draw-add', 'draw-update-batch', 'draw-remove', 'draw-sync']);
const PING_MS = 15_000;
const RECHECK_EVERY = 4; // pings, so revoked viewers are cut off within a minute
const MAX_LISTENERS_PER_BOARD = 200;
const MAX_EVENT_BYTES = 500_000;

type Viewer = { key: string; name: string; image: string | null; canRead: boolean; canEdit: boolean; found: boolean };

// Cursor updates arrive several times a second per person. Remembering the access decision for a
// few seconds avoids repeating the same session and board queries for each of them.
const ACCESS_TTL_MS = 10_000;
const accessCache = new Map<string, { viewer: Viewer; expires: number }>();

async function resolveViewer(request: Request, boardId: string, fresh = false): Promise<Viewer> {
    const clientId = (new URL(request.url).searchParams.get('clientId') ?? '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40);
    if (!clientId) throw new HttpError(400, 'Missing clientId');
    const cookie = request.headers.get('cookie') ?? '';
    const token = cookie.match(/(?:__Secure-)?next-auth\.session-token=([^;]+)/)?.[1] ?? '';
    const cacheKey = `${boardId}|${clientId}|${token}`;
    const cached = accessCache.get(cacheKey);
    if (!fresh && cached && cached.expires > Date.now()) return cached.viewer;

    const session = await getServerSession(authOptions);
    const access = await getBoardAccess(boardId, session?.user ?? null);
    const viewer: Viewer = {
        // Bound to the account, so nobody can send updates under someone else's identity.
        key: `${session?.user?.id ?? 'guest'}:${clientId}`,
        name: session?.user?.name || 'Guest',
        image: session?.user?.image ?? null,
        found: Boolean(access.board),
        canRead: access.capabilities.canRead,
        canEdit: access.capabilities.canEdit,
    };
    if (accessCache.size > 5000) accessCache.clear();
    accessCache.set(cacheKey, { viewer, expires: Date.now() + ACCESS_TTL_MS });
    return viewer;
}

function assertCanRead(viewer: Viewer) {
    if (!viewer.found) throw new HttpError(404, 'Board not found');
    if (!viewer.canRead) throw new HttpError(403, 'Forbidden');
}

export const GET = handle('presence.stream', async (request: Request, { params }: Context) => {
    const { id: boardId } = await params;
    const viewer = await resolveViewer(request, boardId, true);
    assertCanRead(viewer);
    const user = (await getServerSession(authOptions))?.user ?? null;
    if (listenerCount(boardId) >= MAX_LISTENERS_PER_BOARD) throw new HttpError(503, 'This board is full right now');

    const encoder = new TextEncoder();
    let cleanup = () => {};
    const stream = new ReadableStream({
        async start(controller) {
            let closed = false;
            const send = (text: string) => {
                if (closed) return;
                try {
                    controller.enqueue(encoder.encode(text));
                } catch {
                    cleanup();
                }
            };
            const unsubscribe = await subscribe(boardId, (event: BoardEvent) => {
                if (event.userId !== viewer.key) send(`data: ${JSON.stringify(event)}\n\n`);
            });
            let pings = 0;
            const timer = setInterval(async () => {
                send(': ping\n\n');
                if (++pings % RECHECK_EVERY === 0) {
                    try {
                        if (!(await getBoardAccess(boardId, user)).capabilities.canRead) cleanup();
                    } catch {
                        // Keep the stream through a brief database problem.
                    }
                }
            }, PING_MS);
            cleanup = () => {
                if (closed) return;
                closed = true;
                clearInterval(timer);
                unsubscribe();
                void publish(boardId, { type: 'leave', userId: viewer.key });
                try {
                    controller.close();
                } catch {
                    // Already closed by the client.
                }
            };
            request.signal.addEventListener('abort', () => cleanup());
            if (request.signal.aborted) return cleanup();
            send('retry: 3000\n\n');
            void publish(boardId, { type: 'join', userId: viewer.key, name: viewer.name, image: viewer.image });
        },
        cancel() {
            cleanup();
        },
    });

    return new Response(stream, {
        headers: {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache, no-transform',
            Connection: 'keep-alive',
            'X-Accel-Buffering': 'no',
        },
    });
});

export const POST = handle('presence.send', async (request: Request, { params }: Context) => {
    const { id: boardId } = await params;
    const viewer = await resolveViewer(request, boardId);
    assertCanRead(viewer);
    const body = await readJson(request, MAX_EVENT_BYTES);

    let event: BoardEvent;
    if (body.type === undefined || body.type === 'cursor') {
        event = {
            type: 'cursor',
            x: Number(body.x) || 0,
            y: Number(body.y) || 0,
            hasCursor: body.hasCursor !== false,
            text: typeof body.text === 'string' ? body.text.slice(0, 200) : '',
        };
    } else if (typeof body.type === 'string' && DRAWING_TYPES.has(body.type)) {
        if (!viewer.canEdit) throw new HttpError(403, 'Viewers cannot change the board');
        event = body;
    } else {
        throw new HttpError(400, 'Unknown event');
    }
    await publish(boardId, { ...event, userId: viewer.key, name: viewer.name, image: viewer.image });
    return NextResponse.json({ success: true });
});
