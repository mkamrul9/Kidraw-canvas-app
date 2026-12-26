import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import type { Prisma } from '@prisma/client';
import { authOptions } from '@/features/auth/config';
import prisma from '@/shared/lib/prisma';
import { getBoardAccess } from '@/features/board/services/board-access';
import { BG_PATTERNS, MAX_BOARD_BYTES, cleanLayers, isColor, isThumbnail } from '@/features/board/services/board-content';
import { STUDY_BOARD_ID } from '@/features/canvas/lib/study-board';
import { publish } from '@/features/realtime/bus';
import { HttpError, handle, readJson, requireUser } from '@/shared/server/http';
import { rateLimit } from '@/shared/server/rate-limit';

export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };
const CONTENT = { layers: true, backgroundColor: true, bgPattern: true, revision: true } as const;

// GET ?since=<revision> answers { unchanged: true } without sending the canvas again.
export const GET = handle('board.get', async (request: Request, { params }: Context) => {
    const session = await getServerSession(authOptions);
    const { id } = await params;
    const access = await getBoardAccess(id, session?.user || null);
    if (!access.board) throw new HttpError(404, 'Board not found');
    if (!access.capabilities.canRead) {
        throw session?.user?.id ? new HttpError(403, 'Forbidden') : new HttpError(401, 'Unauthorized');
    }

    const since = new URL(request.url).searchParams.get('since');
    if (since !== null && Number(since) === access.board.revision) {
        return NextResponse.json({ unchanged: true, revision: access.board.revision });
    }

    const content = await prisma.board.findUnique({ where: { id }, select: CONTENT });
    if (!content) throw new HttpError(404, 'Board not found');
    const { title, description, authorId, isPublic, publicRole, createdAt, updatedAt } = access.board;
    // Collaborator emails are deliberately left out: only owners may list them.
    return NextResponse.json({
        id, title, description, authorId, isPublic, publicRole, createdAt, updatedAt,
        ...content,
        viewerId: session?.user?.id ?? null,
        isReadOnly: !access.capabilities.canEdit,
        role: access.role,
        capabilities: access.capabilities,
    });
});

// Saves a complete board. `baseRevision` is the revision the client last saw: if someone else
// saved in between, nothing is written and the client gets the current board to merge with.
export const POST = handle('board.save', async (request: Request, { params }: Context) => {
    const user = await requireUser();
    const { id } = await params;
    if (id === STUDY_BOARD_ID && process.env.STUDY_AUTOSAVE_ENABLED === 'true') {
        throw new HttpError(409, 'This study board requires revision-checked saves.');
    }
    const limited = await rateLimit(`save:${user.id}`, 240, 60);
    if (limited) return limited;

    const body = await readJson(request, MAX_BOARD_BYTES);
    const access = await getBoardAccess(id, user);
    if (!access.board) throw new HttpError(404, 'Board not found');
    if (!access.capabilities.canEdit) throw new HttpError(403, 'Forbidden');

    const data: Prisma.BoardUpdateManyMutationInput = {};
    if (body.layers !== undefined) {
        const layers = cleanLayers(body.layers);
        if (!layers) throw new HttpError(400, 'Invalid board content');
        data.layers = layers as Prisma.InputJsonValue;
    }
    if (body.backgroundColor !== undefined) {
        if (!isColor(body.backgroundColor)) throw new HttpError(400, 'Invalid background color');
        data.backgroundColor = body.backgroundColor;
    }
    if (body.bgPattern !== undefined) {
        if (!(BG_PATTERNS as readonly unknown[]).includes(body.bgPattern)) throw new HttpError(400, 'Invalid background pattern');
        data.bgPattern = body.bgPattern as string;
    }
    if (isThumbnail(body.thumbnail)) data.thumbnail = body.thumbnail;

    // Tabs opened before this version do not send a base revision. Let them save as they
    // did before; the bump still makes every current client notice and merge.
    const base = Number.isSafeInteger(body.baseRevision) ? (body.baseRevision as number) : null;
    let saved: number | null;
    if (base === null) {
        saved = (await prisma.board.update({ where: { id }, data: { ...data, revision: { increment: 1 } }, select: { revision: true } })).revision;
    } else {
        // One conditional UPDATE, so two simultaneous saves can never both win.
        const { count } = await prisma.board.updateMany({
            where: { id, revision: base, deletedAt: null },
            data: { ...data, revision: base + 1 },
        });
        saved = count ? base + 1 : null;
    }
    if (saved === null) {
        const current = await prisma.board.findUnique({ where: { id }, select: CONTENT });
        if (!current) throw new HttpError(404, 'Board not found');
        return NextResponse.json({ error: 'conflict', ...current }, { status: 409 });
    }

    await publish(id, { type: 'saved', revision: saved, clientId: typeof body.clientId === 'string' ? body.clientId : undefined });
    return NextResponse.json({ revision: saved });
});

// Moves the board to Trash. ?permanent=1 deletes a board that is already in Trash.
export const DELETE = handle('board.delete', async (request: Request, { params }: Context) => {
    const user = await requireUser();
    const { id } = await params;
    const access = await getBoardAccess(id, user, undefined, { includeDeleted: true });
    if (!access.board) throw new HttpError(404, 'Board not found');
    if (!access.capabilities.canDelete) throw new HttpError(403, 'Forbidden');

    if (new URL(request.url).searchParams.get('permanent') === '1') {
        if (!access.board.deletedAt) throw new HttpError(400, 'Move the board to Trash first');
        await prisma.board.delete({ where: { id } });
    } else {
        await prisma.board.update({ where: { id }, data: { deletedAt: new Date() } });
    }
    return NextResponse.json({ success: true });
});

// Restores a board from Trash.
export const PATCH = handle('board.restore', async (request: Request, { params }: Context) => {
    const user = await requireUser();
    const { id } = await params;
    const body = await readJson(request);
    if (body.restore !== true) throw new HttpError(400, 'Nothing to change');
    const access = await getBoardAccess(id, user, undefined, { includeDeleted: true });
    if (!access.board) throw new HttpError(404, 'Board not found');
    if (!access.capabilities.canDelete) throw new HttpError(403, 'Forbidden');
    await prisma.board.update({ where: { id }, data: { deletedAt: null } });
    return NextResponse.json({ success: true });
});
