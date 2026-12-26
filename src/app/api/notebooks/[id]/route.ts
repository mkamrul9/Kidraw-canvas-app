import { NextResponse } from 'next/server';
import type { Prisma } from '@prisma/client';
import prisma from '@/shared/lib/prisma';
import { getNotebook, requireNotebook } from '@/features/notes/services/notebooks';
import { COVERS, type Cover } from '@/features/notes/types';
import { HttpError, handle, readJson } from '@/shared/server/http';

export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

export const GET = handle('notebook.get', async (_request: Request, { params }: Context) => {
    return NextResponse.json(await getNotebook((await params).id));
});

// Rename, change cover, reorder pages or restore from Trash.
export const PATCH = handle('notebook.update', async (request: Request, { params }: Context) => {
    const { id } = await params;
    const body = await readJson(request);
    await requireNotebook(id, { includeDeleted: body.restore === true });

    const data: Prisma.NotebookUpdateInput = {};
    if (typeof body.title === 'string') {
        const title = body.title.trim();
        if (!title || title.length > 200) throw new HttpError(400, 'Enter a name of up to 200 characters');
        data.title = title;
    }
    if (body.cover !== undefined) {
        if (!COVERS.includes(body.cover as Cover)) throw new HttpError(400, 'Unknown cover');
        data.cover = body.cover as Cover;
    }
    if (body.restore === true) data.deletedAt = null;

    const order = body.pageOrder;
    if (order !== undefined) {
        if (!Array.isArray(order) || !order.every((item) => typeof item === 'string')) throw new HttpError(400, 'Invalid page order');
        const ids = order as string[];
        // Pages missing from the list (added in another tab) keep their old position.
        await prisma.$transaction(ids.map((pageId, position) => prisma.notePage.updateMany({ where: { id: pageId, notebookId: id }, data: { position } })));
    }
    await prisma.notebook.update({ where: { id }, data: { ...data, updatedAt: new Date() }, select: { id: true } });
    return NextResponse.json({ success: true });
});

// Moves to Trash. ?permanent=1 deletes a notebook that is already in Trash.
export const DELETE = handle('notebook.delete', async (request: Request, { params }: Context) => {
    const { id } = await params;
    const { notebook } = await requireNotebook(id, { includeDeleted: true });
    if (new URL(request.url).searchParams.get('permanent') === '1') {
        if (!notebook.deletedAt) throw new HttpError(400, 'Move the notebook to Trash first');
        await prisma.notebook.delete({ where: { id } });
    } else {
        await prisma.notebook.update({ where: { id }, data: { deletedAt: new Date() }, select: { id: true } });
    }
    return NextResponse.json({ success: true });
});
