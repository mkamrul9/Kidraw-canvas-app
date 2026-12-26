'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/shared/components/ui/button';
import type { NotebookDetails, PageContent, PageSummary } from '../types';
import { StaticPage } from './StaticPage';

type Loaded = PageSummary & { page: PageContent };

/** All pages, ready for the browser's print dialog, which also saves as PDF. */
export default function PrintView({ id }: { id: string }) {
    const [pages, setPages] = useState<Loaded[]>([]);
    const [total, setTotal] = useState(0);
    const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');

    useEffect(() => {
        let cancelled = false;
        const get = async (url: string) => {
            const response = await fetch(url, { cache: 'no-store' });
            if (!response.ok) throw new Error(String(response.status));
            return response.json();
        };
        (async () => {
            const notebook = (await get(`/api/notebooks/${id}`)) as NotebookDetails;
            document.title = notebook.title;
            setTotal(notebook.pages.length);
            const loaded: Loaded[] = [];
            for (const summary of notebook.pages) {
                if (cancelled) return;
                loaded.push({ ...summary, page: await get(`/api/notebooks/${id}/pages/${summary.id}`) });
                setPages([...loaded]);
            }
            // Let React show the last page, then wait for the imported page images.
            await new Promise((resolve) => setTimeout(resolve, 100));
            await Promise.all([...document.images].map((image) => image.decode().catch(() => {})));
            if (cancelled) return;
            setState('ready');
            setTimeout(() => window.print(), 100);
        })().catch(() => !cancelled && setState('error'));
        return () => void (cancelled = true);
    }, [id]);

    return (
        <main className="min-h-dvh bg-muted print:min-h-0 print:bg-white">
            <style>{'@page { size: A4; margin: 0; }'}</style>
            <div className="sticky top-0 z-10 flex items-center justify-center gap-3 border-b bg-background p-3 text-sm print:hidden">
                {state === 'loading' && `Preparing page ${Math.min(pages.length + 1, total) || 1} of ${total || '…'}`}
                {state === 'error' && 'The notebook could not be loaded. Close this tab and try again.'}
                {state === 'ready' && <>To save a PDF, choose “Save as PDF” as the printer. <Button size="sm" onClick={() => window.print()}>Print</Button></>}
            </div>
            <div className="mx-auto w-[794px] space-y-4 py-4 print:m-0 print:space-y-0 print:p-0">
                {pages.map(({ id: pageId, hasBackground, page }) => (
                    <StaticPage key={pageId} page={page} backgroundUrl={hasBackground ? `/api/notebooks/${id}/pages/${pageId}/background` : undefined} />
                ))}
            </div>
        </main>
    );
}
