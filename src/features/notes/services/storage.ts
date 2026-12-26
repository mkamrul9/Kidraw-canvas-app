import type { Prisma } from '@prisma/client';
import prisma from '@/shared/lib/prisma';
import { HttpError } from '@/shared/server/http';
import { MAX_NOTEBOOKS, formatSize, type Usage } from '../limits';

const DEFAULT_MB = 100;
const configured = Number(process.env.NOTES_STORAGE_MB);
/** Notebook storage per person. Set NOTES_STORAGE_MB to change it. */
const MAX_BYTES = (configured > 0 ? configured : DEFAULT_MB) * 1_000_000;

type Db = Prisma.TransactionClient;

/** Space a person's pages take up in the database. Reads stored sizes only, never the contents. */
async function usedBytes(userId: string, db: Db = prisma): Promise<number> {
    const [{ bytes }] = await db.$queryRaw<{ bytes: number }[]>`
        SELECT COALESCE(SUM(COALESCE(pg_column_size(p."content"), 0) + pg_column_size(p."plainText") + pg_column_size(p."strokes") + COALESCE(pg_column_size(p."background"), 0)), 0)::float8 AS "bytes"
        FROM "NotePage" p JOIN "Notebook" n ON n."id" = p."notebookId" WHERE n."ownerId" = ${userId}`;
    return bytes;
}

export async function getUsage(userId: string): Promise<Usage> {
    const [bytes, notebooks] = await Promise.all([usedBytes(userId), prisma.notebook.count({ where: { ownerId: userId } })]);
    return { notebooks, maxNotebooks: MAX_NOTEBOOKS, bytes, maxBytes: MAX_BYTES };
}

const full = () => new HttpError(403, `Your ${formatSize(MAX_BYTES)} of notebook storage is full. Delete pages or empty Trash to make room.`);

export async function requireNotebookSlot(userId: string) {
    if ((await prisma.notebook.count({ where: { ownerId: userId } })) >= MAX_NOTEBOOKS) {
        throw new HttpError(403, `You can have up to ${MAX_NOTEBOOKS} notebooks, including those in Trash. Delete one forever to make room.`);
    }
    if ((await usedBytes(userId)) >= MAX_BYTES) throw full();
}

/** Room for a new page: an imported image of `bytes`, or a copy of the page `copyOf`. */
export async function requirePageSpace(userId: string, bytes: number, copyOf: string | null, db: Db) {
    let extra = bytes;
    if (copyOf) {
        const [source] = await db.$queryRaw<{ bytes: number }[]>`
            SELECT (COALESCE(pg_column_size("content"), 0) + pg_column_size("plainText") + pg_column_size("strokes") + COALESCE(pg_column_size("background"), 0))::float8 AS "bytes"
            FROM "NotePage" WHERE "id" = ${copyOf}`;
        extra += source?.bytes ?? 0;
    }
    const used = await usedBytes(userId, db);
    if (used >= MAX_BYTES || used + extra > MAX_BYTES) throw full();
}

/**
 * Once storage is full, a page can still be saved if that does not make it larger, so erasing and
 * shortening always work. A page that changed elsewhere passes too: the save answers with a conflict,
 * and the merged page is checked when it comes back.
 */
export async function requireSaveSpace(userId: string, page: { id: string; revision: number; content: unknown; strokes: unknown }) {
    if ((await usedBytes(userId)) < MAX_BYTES) return;
    const [current] = await prisma.$queryRaw<{ grows: boolean }[]>`
        SELECT octet_length((${JSON.stringify(page.content)}::jsonb)::text) + octet_length((${JSON.stringify(page.strokes)}::jsonb)::text)
             > octet_length(COALESCE("content", 'null'::jsonb)::text) + octet_length("strokes"::text) AS "grows"
        FROM "NotePage" WHERE "id" = ${page.id} AND "revision" = ${page.revision}`;
    if (current?.grows) throw full();
}
