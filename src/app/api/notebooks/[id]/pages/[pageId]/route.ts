import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import prisma from '@/shared/lib/prisma';
import { requireNotebook, touchNotebook } from '@/features/notes/services/notebooks';
import { requireSaveSpace } from '@/features/notes/services/storage';
import { cleanDocument, cleanStrokes, documentText } from '@/features/notes/lib/validate';
import { PAPERS, type Paper } from '@/features/notes/types';
import { HttpError, handle, readJson } from '@/shared/server/http';
import { rateLimit } from '@/shared/server/rate-limit';

export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string; pageId: string }> };
const CONTENT = { content: true, strokes: true, paper: true, revision: true } as const;

export const GET = handle('page.get', async (_request: Request, { params }: Context) => {
    const { id, pageId } = await params;
    await requireNotebook(id);
    const page = await prisma.notePage.findFirst({ where: { id: pageId, notebookId: id }, select: CONTENT });
    if (!page) throw new HttpError(404, 'Page not found');
    return NextResponse.json(page);
});

// Saves a page if nobody saved it since `baseRevision`; otherwise answers 409 with the current page.
export const PUT = handle('page.save', async (request: Request, { params }: Context) => {
    const { id, pageId } = await params;
    const { user } = await requireNotebook(id);
    const limited = await rateLimit(`save:${user.id}`, 240, 60);
    if (limited) return limited;
    const body = await readJson(request, 4_000_000);
    const base = body.baseRevision;
    const content = cleanDocument(body.content);
    const strokes = cleanStrokes(body.strokes);
    if (!Number.isSafeInteger(base) || content === undefined || !strokes || !PAPERS.includes(body.paper as Paper)) {
        throw new HttpError(400, 'Invalid page content');
    }

    await requireSaveSpace(user.id, { id: pageId, revision: base as number, content, strokes });
    const revision = (base as number) + 1;
    const { count } = await prisma.notePage.updateMany({
        where: { id: pageId, notebookId: id, revision: base as number },
        data: {
            content: content === null ? Prisma.DbNull : (content as Prisma.InputJsonValue),
            strokes: strokes as Prisma.InputJsonValue,
            paper: body.paper as Paper,
            plainText: documentText(content).slice(0, 200_000),
            revision,
        },
    });
    if (count === 0) {
        const current = await prisma.notePage.findFirst({ where: { id: pageId, notebookId: id }, select: CONTENT });
        if (!current) throw new HttpError(404, 'This page was deleted');
        return NextResponse.json({ error: 'conflict', ...current }, { status: 409 });
    }
    await touchNotebook(id);
    return NextResponse.json({ revision });
});

export const DELETE = handle('page.delete', async (_request: Request, { params }: Context) => {
    const { id, pageId } = await params;
    await requireNotebook(id);
    await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "Notebook" WHERE "id" = ${id} FOR UPDATE`;
        if ((await tx.notePage.count({ where: { notebookId: id } })) <= 1) throw new HttpError(400, 'A notebook needs at least one page');
        await tx.notePage.deleteMany({ where: { id: pageId, notebookId: id } });
    });
    await touchNotebook(id);
    return NextResponse.json({ success: true });
});
