import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/features/auth/config';
import { getBoardAccess } from '@/features/board/services/board-access';
import { STUDY_BOARD_ID } from '@/features/canvas/lib/study-board';
import prisma from '@/shared/lib/prisma';
import { Prisma } from '@prisma/client';

type JournalRow = { version: number; lastOperation: string | null; lastPayload: unknown };
type Context = { params: Promise<{ id: string }> };

async function authorize(id: string) {
    if (id !== STUDY_BOARD_ID || process.env.STUDY_AUTOSAVE_ENABLED !== 'true') return false;
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return false;
    const access = await getBoardAccess(id, session.user);
    return access.isOwner;
}

export async function GET(_request: Request, { params }: Context) {
    const { id } = await params;
    if (!await authorize(id)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    const rows = await prisma.$queryRaw<Array<JournalRow & { layers: unknown; backgroundColor: string }>>`
        SELECT s.version, s."lastOperation", s."lastPayload", b.layers, b."backgroundColor"
        FROM "StudyAutosave" s JOIN "Board" b ON b.id = s."boardId" WHERE s."boardId" = ${id}`;
    if (!rows.length) return NextResponse.json({ error: 'Journal is not initialized' }, { status: 503 });
    return NextResponse.json({ version: rows[0].version, operation: rows[0].lastOperation,
        snapshot: { layers: rows[0].layers, backgroundColor: rows[0].backgroundColor } });
}

export async function PUT(request: Request, { params }: Context) {
    const { id } = await params;
    if (!await authorize(id)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    let body: { baseVersion?: unknown; operation?: unknown; snapshot?: { layers?: unknown; backgroundColor?: unknown } };
    try { body = await request.json(); } catch { return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 }); }
    const { baseVersion, operation, snapshot } = body;
    if (!Number.isSafeInteger(baseVersion) || (baseVersion as number) < 0 ||
        typeof operation !== 'string' || !/^[a-f0-9-]{36}$/i.test(operation) ||
        !snapshot || !Array.isArray(snapshot.layers) || typeof snapshot.backgroundColor !== 'string') {
        return NextResponse.json({ error: 'Invalid snapshot' }, { status: 400 });
    }
    const payload = JSON.stringify({ layers: snapshot.layers, backgroundColor: snapshot.backgroundColor });
    try {
        const result = await prisma.$transaction(async (tx) => {
            const updated = await tx.$queryRaw<JournalRow[]>`
                UPDATE "StudyAutosave" SET version = version + 1, "lastOperation" = ${operation}, "lastPayload" = ${payload}::jsonb
                WHERE "boardId" = ${id} AND version = ${baseVersion as number}
                RETURNING version, "lastOperation", "lastPayload"`;
            if (updated.length) {
                await tx.board.update({ where: { id }, data: {
                    layers: snapshot.layers as Prisma.InputJsonValue,
                    backgroundColor: snapshot.backgroundColor as string,
                } });
                return { ok: true, version: updated[0].version };
            }
            const current = await tx.$queryRaw<Array<{ version: number; same: boolean }>>`
                SELECT version, ("lastOperation" = ${operation} AND "lastPayload" = ${payload}::jsonb) AS same
                FROM "StudyAutosave" WHERE "boardId" = ${id}`;
            if (current[0]?.same) return { ok: true, version: current[0].version };
            return { ok: false, version: current[0]?.version ?? null };
        });
        return NextResponse.json(result, { status: result.ok ? 200 : 409 });
    } catch (error) {
        console.error('Study journal save failed', error);
        return NextResponse.json({ error: 'Could not save' }, { status: 500 });
    }
}
