import prisma from '@/shared/lib/prisma';
import { requireNotebook } from '@/features/notes/services/notebooks';
import { HttpError, handle } from '@/shared/server/http';

export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string; pageId: string }> };

// The imported PDF page behind the notes. It never changes, so browsers may keep it.
export const GET = handle('page.background', async (_request: Request, { params }: Context) => {
    const { id, pageId } = await params;
    await requireNotebook(id);
    const page = await prisma.notePage.findFirst({ where: { id: pageId, notebookId: id }, select: { background: true } });
    const match = page?.background?.match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/);
    if (!match) throw new HttpError(404, 'Not found');
    return new Response(Buffer.from(match[2], 'base64'), {
        headers: { 'Content-Type': match[1], 'Cache-Control': 'private, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' },
    });
});
