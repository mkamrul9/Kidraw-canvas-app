import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/features/auth/config';
import { getBoardAccess } from '@/features/board/services/board-access';
import { STUDY_BOARD_ID } from '@/features/canvas/lib/study-board';
import prisma from '@/shared/lib/prisma';

type Context = { params: Promise<{ id: string }> };
type HistoryRow = {
    startVersion: number; currentVersion: number; prunedThrough: bigint; lastEventId: bigint;
    enabledAt: Date; eventId: bigint | null; oldVersion: number | null; version: number | null;
    operation: string | null; recordedAt: Date | null;
    tipVersion: number | null; tipOperation: string | null; currentOperation: string | null; triggerEnabled: boolean;
};
const noStore = { 'Cache-Control': 'private, no-store' };

export async function GET(request: Request, { params }: Context) {
    const { id } = await params;
    if (id !== STUDY_BOARD_ID || process.env.STUDY_AUTOSAVE_ENABLED !== 'true') {
        return NextResponse.json({ error: 'Not found' }, { status: 404, headers: noStore });
    }
    const session = await getServerSession(authOptions);
    if (!session?.user?.id || !(await getBoardAccess(id, session.user)).isOwner) {
        return NextResponse.json({ error: 'Not found' }, { status: 404, headers: noStore });
    }
    const search = new URL(request.url).searchParams;
    const values = search.getAll('after');
    const limits = search.getAll('limit');
    const floors = search.getAll('floor');
    const raw = values[0] ?? '0';
    const limitRaw = limits[0] ?? '100';
    const floorRaw = floors[0];
    if (values.length > 1 || limits.length > 1 || floors.length > 1 || !/^(?:[1-9]|[1-9][0-9]|100)$/.test(limitRaw) ||
        (floorRaw !== undefined && (!/^(0|[1-9][0-9]{0,9})$/.test(floorRaw) || Number(floorRaw) > 2147483647)) ||
        !/^(0|[1-9][0-9]{0,18})$/.test(raw) || BigInt(raw) > BigInt('9223372036854775807')) {
        return NextResponse.json({ error: 'Invalid history parameters' }, { status: 400, headers: noStore });
    }
    const cursor = BigInt(raw);
    const limit = Number(limitRaw);
    try {
        // One statement gives metadata and events from one database snapshot.
        const rows = await prisma.$queryRaw<HistoryRow[]>`
            SELECT m."startVersion", s.version AS "currentVersion", s."lastOperation" AS "currentOperation",
                   m."prunedThrough", m."lastEventId", m."enabledAt", tip.version AS "tipVersion", tip.operation AS "tipOperation",
                   EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='public."StudyAutosave"'::regclass
                     AND tgname='study_record_commit_v1' AND NOT tgisinternal AND tgenabled IN ('O','A')) AS "triggerEnabled",
                   e.id AS "eventId", e."oldVersion", e.version, e.operation, e."recordedAt"
            FROM "StudyCommitObservation" m JOIN "StudyAutosave" s ON s."boardId"=m."boardId"
            LEFT JOIN "StudyCommitEvent" tip ON tip."boardId"=m."boardId" AND tip.id=m."lastEventId"
            LEFT JOIN LATERAL (
                SELECT id, "oldVersion", version, operation, "recordedAt" FROM "StudyCommitEvent"
                WHERE "boardId"=m."boardId" AND id > ${cursor} ORDER BY id LIMIT ${limit + 1}
            ) e ON true WHERE m."boardId"=${id} ORDER BY e.id`;
        if (!rows.length) return NextResponse.json({ error: 'Observation unavailable' }, { status: 503, headers: noStore });
        const state = rows[0];
        const anchorConsistent = state.lastEventId === BigInt(0)
            ? state.currentVersion === state.startVersion
            : state.tipVersion === state.currentVersion && state.tipOperation === state.currentOperation;
        if (!state.triggerEnabled || !anchorConsistent) {
            return NextResponse.json({ error: 'Observation unavailable' }, { status: 503, headers: noStore });
        }
        if (cursor > state.lastEventId) return NextResponse.json({ error: 'Cursor is ahead of history' }, { status: 400, headers: noStore });
        const found = rows.filter(row => row.eventId !== null);
        const events = found.slice(0,limit).map(row => ({ id: row.eventId!.toString(), oldVersion: row.oldVersion,
            version: row.version, operation: row.operation, recordedAt: row.recordedAt!.toISOString() }));
        const truncated = cursor < state.prunedThrough;
        const hasMore = found.length > limit;
        // A caller supplies a previously justified floor; the server cannot infer a UI claim.
        const monitor = floorRaw === undefined ? null : { floorVersion: Number(floorRaw),
            complete: !truncated && !hasMore, regressions: events.filter(event => event.version! < Number(floorRaw)) };
        return NextResponse.json({ startVersion: state.startVersion, currentVersion: state.currentVersion,
            enabledAt: state.enabledAt.toISOString(), prunedThrough: state.prunedThrough.toString(),
            lastEventId: state.lastEventId.toString(), truncated, events, hasMore,
            nextCursor: events.at(-1)?.id ?? raw, monitor }, { headers: noStore });
    } catch {
        return NextResponse.json({ error: 'Observation unavailable' }, { status: 503, headers: noStore });
    }
}
