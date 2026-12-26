'use client';

import { useCallback, useEffect, useRef } from 'react';
import { usePresenceStore } from '../store/usePresenceStore';
import { useCanvasStore } from '../store/useCanvasStore';
import { useCommentStore } from '../store/useCommentStore';
import { getClientId } from '../lib/client-id';

const CURSOR_INTERVAL_MS = 120;
const HEARTBEAT_MS = 25_000;
const REFRESH_MS = 30_000;

export function usePresence(boardId: string | null) {
    const latest = useRef({ x: 0, y: 0, text: '', hasCursor: false });
    const lastSent = useRef(0);
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

    const send = useCallback(() => {
        if (!boardId) return;
        lastSent.current = Date.now();
        fetch(`/api/board/${boardId}/presence?clientId=${getClientId()}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ type: 'cursor', ...latest.current }),
        }).catch(() => {
            // Cursors are best effort.
        });
    }, [boardId]);

    useEffect(() => {
        if (!boardId) return;
        const presence = usePresenceStore.getState();
        const canvas = useCanvasStore.getState;
        const source = new EventSource(`/api/board/${boardId}/presence?clientId=${getClientId()}`);

        // Anything sent while the stream was down is gone, so catch up on every (re)connect.
        source.onopen = () => {
            send();
            canvas().refreshFromCloud();
        };

        source.onmessage = (message) => {
            let event;
            try {
                event = JSON.parse(message.data);
            } catch {
                return;
            }
            switch (event.type) {
                case 'join':
                    presence.updatePresence(event.userId, { name: event.name, image: event.image });
                    send(); // Introduce ourselves to the newcomer.
                    break;
                case 'leave':
                    presence.removePresence(event.userId);
                    break;
                case 'draw-add':
                    canvas().applyRemote({ upserts: [event.layer], removes: [] });
                    break;
                case 'draw-remove':
                    canvas().applyRemote({ upserts: [], removes: [event.id] });
                    break;
                case 'draw-sync':
                    canvas().applyRemote({ upserts: event.upserts ?? [], removes: event.removes ?? [] });
                    break;
                case 'draw-update-batch':
                    canvas().applyRemotePatches(event.updates ?? []);
                    break;
                case 'saved':
                    if (event.clientId !== getClientId()) canvas().refreshFromCloud(event.revision);
                    break;
                case 'comment-update':
                    useCommentStore.getState().fetchComments(boardId);
                    break;
                case 'cursor': {
                    presence.updatePresence(event.userId, event);
                    const { followedUserId, setCamera, zoom } = canvas();
                    if (followedUserId === event.userId && event.hasCursor) {
                        setCamera({ x: window.innerWidth / 2 - event.x * zoom, y: window.innerHeight / 2 - event.y * zoom });
                    }
                }
            }
        };

        const heartbeat = setInterval(() => {
            send();
            presence.pruneInactive(HEARTBEAT_MS * 3);
        }, HEARTBEAT_MS);
        // Safety net for hosts where live events cannot cross servers.
        const refresh = setInterval(() => {
            if (document.visibilityState === 'visible') canvas().refreshFromCloud();
        }, REFRESH_MS);

        return () => {
            source.close();
            clearInterval(heartbeat);
            clearInterval(refresh);
            if (timer.current) clearTimeout(timer.current);
            timer.current = null;
            presence.clearPresence();
        };
    }, [boardId, send]);

    const updateMyPresence = useCallback((x: number, y: number, text: string) => {
        latest.current = { x, y, text, hasCursor: true };
        // Alone on the board: nobody to show the cursor to.
        if (timer.current || Object.keys(usePresenceStore.getState().others).length === 0) return;
        timer.current = setTimeout(() => {
            timer.current = null;
            send();
        }, Math.max(0, CURSOR_INTERVAL_MS - (Date.now() - lastSent.current)));
    }, [send]);

    return { updateMyPresence };
}
