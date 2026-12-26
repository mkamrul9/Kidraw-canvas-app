import prisma from '@/shared/lib/prisma';
import type { Cover } from '@/features/notes/types';

export type LibraryItem = {
    kind: 'board' | 'notebook';
    id: string;
    title: string;
    updatedAt: string;
    deleted: boolean;
    /** Someone else's board. */
    shared: boolean;
    hasThumbnail: boolean;
    cover: Cover;
    pageCount: number;
};

const MAX_ITEMS = 500;

/** Everything the home page lists. Never loads drawings or page contents, which can be megabytes each. */
export async function getLibrary(user: { id: string; email?: string | null }): Promise<LibraryItem[]> {
    const boardFields = { id: true, title: true, updatedAt: true, deletedAt: true, authorId: true } as const;
    const newestFirst = { orderBy: { updatedAt: 'desc' }, take: MAX_ITEMS } as const;
    const [own, shared, notebooks] = await Promise.all([
        prisma.board.findMany({ where: { authorId: user.id }, select: boardFields, ...newestFirst }),
        user.email
            ? prisma.board.findMany({
                where: { deletedAt: null, collaborators: { some: { email: { equals: user.email, mode: 'insensitive' } } }, NOT: { authorId: user.id } },
                select: boardFields,
                ...newestFirst,
            })
            : [],
        prisma.notebook.findMany({
            where: { ownerId: user.id },
            select: { id: true, title: true, cover: true, updatedAt: true, deletedAt: true, _count: { select: { pages: true } } },
            ...newestFirst,
        }),
    ]);
    const boards = [...own, ...shared];
    const withThumbnail = new Set(
        (await prisma.board.findMany({ where: { id: { in: boards.map((board) => board.id) }, thumbnail: { not: null } }, select: { id: true } })).map((board) => board.id)
    );
    const items: LibraryItem[] = [
        ...boards.map((board) => ({
            kind: 'board' as const,
            id: board.id,
            title: board.title,
            updatedAt: board.updatedAt.toISOString(),
            deleted: board.deletedAt !== null,
            shared: board.authorId !== user.id,
            hasThumbnail: withThumbnail.has(board.id),
            cover: 'violet' as const,
            pageCount: 0,
        })),
        ...notebooks.map((notebook) => ({
            kind: 'notebook' as const,
            id: notebook.id,
            title: notebook.title,
            updatedAt: notebook.updatedAt.toISOString(),
            deleted: notebook.deletedAt !== null,
            shared: false,
            hasThumbnail: false,
            cover: notebook.cover as Cover,
            pageCount: notebook._count.pages,
        })),
    ];
    return items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}
