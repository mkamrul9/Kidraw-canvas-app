import { NextResponse } from 'next/server';
import prisma from '@/shared/lib/prisma';
import { COVERS, PAPERS, type Cover, type Paper } from '@/features/notes/types';
import { requireNotebookSlot } from '@/features/notes/services/storage';
import { handle, readJson, requireUser } from '@/shared/server/http';
import { rateLimit } from '@/shared/server/rate-limit';

// Creates a notebook with one empty page.
export const POST = handle('notebooks.create', async (request: Request) => {
    const user = await requireUser();
    const limited = await rateLimit(`create:${user.id}`, 60, 3600);
    if (limited) return limited;
    const body = await readJson(request);
    await requireNotebookSlot(user.id);
    const title = typeof body.title === 'string' && body.title.trim() ? body.title.trim().slice(0, 200) : 'Untitled notebook';
    const cover = COVERS.includes(body.cover as Cover) ? (body.cover as Cover) : 'violet';
    const paper = PAPERS.includes(body.paper as Paper) ? (body.paper as Paper) : 'lined';
    const notebook = await prisma.notebook.create({
        data: { title, cover, ownerId: user.id, pages: { create: { position: 0, paper } } },
        select: { id: true },
    });
    return NextResponse.json(notebook, { status: 201 });
});
