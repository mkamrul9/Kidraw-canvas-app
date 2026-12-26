import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/features/auth/config';
import prisma from '@/shared/lib/prisma';
import { getBoardAccess } from '@/features/board/services/board-access';
import { isThumbnail } from '@/features/board/services/board-content';
import { HttpError, handle, readJson, requireUser } from '@/shared/server/http';

export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

// Serves the preview as a real image so library pages stay small and browsers can cache it.
export const GET = handle('thumbnail.get', async (_request: Request, { params }: Context) => {
    const session = await getServerSession(authOptions);
    const { id } = await params;
    const access = await getBoardAccess(id, session?.user || null, undefined, { includeDeleted: true });
    if (!access.board || !access.capabilities.canRead) throw new HttpError(404, 'Not found');
    const board = await prisma.board.findUnique({ where: { id }, select: { thumbnail: true } });
    const match = board?.thumbnail?.match(/^data:(image\/(?:png|jpeg|webp));base64,(.+)$/);
    if (!match) throw new HttpError(404, 'Not found');
    return new Response(Buffer.from(match[2], 'base64'), {
        headers: {
            'Content-Type': match[1],
            'Cache-Control': 'private, max-age=86400',
            'X-Content-Type-Options': 'nosniff',
        },
    });
});

export const PATCH = handle('thumbnail.save', async (request: Request, { params }: Context) => {
    const user = await requireUser();
    const { id } = await params;
    const { thumbnail } = await readJson(request, 700_000);
    if (!isThumbnail(thumbnail)) throw new HttpError(400, 'Invalid thumbnail');
    const access = await getBoardAccess(id, user);
    if (!access.board) throw new HttpError(404, 'Board not found');
    if (!access.capabilities.canEdit) throw new HttpError(403, 'Forbidden');
    await prisma.board.update({ where: { id }, data: { thumbnail } });
    return NextResponse.json({ success: true });
});
