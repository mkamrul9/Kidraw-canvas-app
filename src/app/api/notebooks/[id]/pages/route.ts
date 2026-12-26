import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import prisma from '@/shared/lib/prisma';
import { requireNotebook, touchNotebook } from '@/features/notes/services/notebooks';
import { PAPERS, type Paper } from '@/features/notes/types';
import { MAX_PAGES } from '@/features/notes/limits';
import { requirePageSpace } from '@/features/notes/services/storage';
import { isPageImage } from '@/features/notes/lib/page-image';
import { HttpError, handle, readJson } from '@/shared/server/http';
import { rateLimit } from '@/shared/server/rate-limit';

type Context = { params: Promise<{ id: string }> };

// Adds a page after `afterId` (or at the end), optionally copying a page or using an imported PDF page.
export const POST = handle('page.create', async (request: Request, { params }: Context) => {
    const { id: notebookId } = await params;
    const { user } = await requireNotebook(notebookId);
    const limited = await rateLimit(`page:${user.id}`, 600, 3600);
    if (limited) return limited;
    const body = await readJson(request, 3_000_000);
    if (body.background !== undefined && !isPageImage(body.background)) throw new HttpError(400, 'Invalid page image');

    const page = await prisma.$transaction(async (tx) => {
        // Lock the notebook so two tabs adding pages do not pick the same position.
        await tx.$queryRaw`SELECT "id" FROM "Notebook" WHERE "id" = ${notebookId} FOR UPDATE`;
        const pages = await tx.notePage.findMany({ where: { notebookId }, orderBy: [{ position: 'asc' }, { createdAt: 'asc' }], select: { id: true, position: true, paper: true } });
        if (pages.length >= MAX_PAGES) throw new HttpError(400, `A notebook can have up to ${MAX_PAGES} pages`);
        await requirePageSpace(user.id, typeof body.background === 'string' ? body.background.length : 0, pages.find((item) => item.id === body.copyOf)?.id ?? null, tx);
        const after = pages.find((item) => item.id === body.afterId) ?? pages.at(-1);
        const position = after ? after.position + 1 : 0;
        await tx.notePage.updateMany({ where: { notebookId, position: { gte: position } }, data: { position: { increment: 1 } } });

        const source = typeof body.copyOf === 'string' ? await tx.notePage.findFirst({ where: { id: body.copyOf, notebookId } }) : null;
        const paper = PAPERS.includes(body.paper as Paper) ? (body.paper as Paper) : after?.paper ?? 'lined';
        return tx.notePage.create({
            data: {
                notebookId,
                position,
                paper: source?.paper ?? paper,
                content: (source?.content as Prisma.InputJsonValue) ?? Prisma.DbNull,
                plainText: source?.plainText ?? '',
                strokes: (source?.strokes as Prisma.InputJsonValue) ?? [],
                background: source?.background ?? (body.background as string | undefined) ?? null,
            },
            select: { id: true, position: true, paper: true, revision: true, plainText: true, background: true },
        });
    }, { timeout: 15_000 });
    await touchNotebook(notebookId);
    const { background, plainText, ...rest } = page;
    return NextResponse.json({ ...rest, hasBackground: Boolean(background), preview: plainText.slice(0, 80) }, { status: 201 });
});
