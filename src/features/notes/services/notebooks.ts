import prisma from '@/shared/lib/prisma';
import { HttpError, requireUser } from '@/shared/server/http';
import type { Cover, NotebookDetails, Paper } from '../types';

/** The signed-in user's notebook. Someone else's notebook looks the same as one that does not exist. */
export async function requireNotebook(id: string, { includeDeleted = false } = {}) {
    const user = await requireUser();
    const notebook = await prisma.notebook.findFirst({
        where: { id, ownerId: user.id, ...(includeDeleted ? {} : { deletedAt: null }) },
        select: { id: true, title: true, cover: true, updatedAt: true, deletedAt: true },
    });
    if (!notebook) throw new HttpError(404, 'Notebook not found');
    return { user, notebook };
}

export async function getNotebook(id: string): Promise<NotebookDetails> {
    const { notebook } = await requireNotebook(id);
    // Page contents and backgrounds can be megabytes; they load page by page.
    const pages = await prisma.$queryRaw<{ id: string; position: number; paper: Paper; revision: number; hasBackground: boolean; preview: string }[]>`
        SELECT "id", "position", "paper", "revision", "background" IS NOT NULL AS "hasBackground", LEFT("plainText", 80) AS "preview"
        FROM "NotePage" WHERE "notebookId" = ${id} ORDER BY "position", "createdAt"`;
    return {
        id: notebook.id,
        title: notebook.title,
        cover: notebook.cover as Cover,
        updatedAt: notebook.updatedAt.toISOString(),
        pages,
    };
}

export const touchNotebook = (id: string) => prisma.notebook.update({ where: { id }, data: { updatedAt: new Date() }, select: { id: true } });
