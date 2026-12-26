import { NextResponse } from 'next/server';
import prisma from '@/shared/lib/prisma';
import { handle, requireUser } from '@/shared/server/http';
import { rateLimit } from '@/shared/server/rate-limit';

export const dynamic = 'force-dynamic';

export type PageHit = { notebookId: string; notebookTitle: string; pageId: string; page: number; snippet: string };

// Finds typed text inside the signed-in user's notebooks. Titles are filtered on the home page itself.
export const GET = handle('search', async (request: Request) => {
    const user = await requireUser();
    const limited = await rateLimit(`search:${user.id}`, 120, 60);
    if (limited) return limited;
    const query = (new URL(request.url).searchParams.get('q') ?? '').trim().slice(0, 100);
    if (query.length < 2) return NextResponse.json({ hits: [] });
    const pattern = `%${query.replace(/[\\%_]/g, '\\$&')}%`;
    const hits = await prisma.$queryRaw<PageHit[]>`
        SELECT n."id" AS "notebookId", n."title" AS "notebookTitle", p."id" AS "pageId", p."page",
               SUBSTRING(p."plainText" FROM GREATEST(1, POSITION(LOWER(${query}) IN LOWER(p."plainText")) - 40) FOR 120) AS "snippet"
        FROM (
            SELECT "id", "notebookId", "plainText", (ROW_NUMBER() OVER (PARTITION BY "notebookId" ORDER BY "position", "createdAt"))::int AS "page"
            FROM "NotePage" WHERE "notebookId" IN (SELECT "id" FROM "Notebook" WHERE "ownerId" = ${user.id} AND "deletedAt" IS NULL)
        ) p JOIN "Notebook" n ON n."id" = p."notebookId"
        WHERE p."plainText" ILIKE ${pattern}
        ORDER BY n."updatedAt" DESC, p."page" LIMIT 20`;
    return NextResponse.json({ hits });
});
