import { forEachPDFPage } from '@/features/canvas/lib/pdf';
import { readImageFile } from '@/shared/lib/image';
import type { PageSummary } from '../types';

type AddPage = (page: { background: string; afterId?: string }) => Promise<PageSummary | null>;

/** Twice the page width would be sharper, but this keeps a scanned page well below the upload limit. */
const IMPORT_WIDTH = 1240;

/** Adds a PDF (one page each) or an image as pages to write on. Returns how many were added. */
export async function importPages(file: File, addPage: AddPage, onProgress: (page: number, total: number) => void): Promise<number> {
    let added = 0;
    let afterId: string | undefined;
    const add = async (background: string) => {
        const page = await addPage({ background, afterId });
        // addPage already told the person why.
        if (!page) throw new Error(added ? `Stopped after ${added} pages.` : 'Nothing was added.');
        afterId = page.id;
        added++;
    };
    if (file.type === 'application/pdf') {
        await forEachPDFPage(file, IMPORT_WIDTH, async (image, number, total) => {
            onProgress(number, total);
            await add(image);
        });
    } else if (file.type.startsWith('image/')) await add((await readImageFile(file, 1600)).src);
    else throw new Error('Choose a PDF or an image.');
    return added;
}
