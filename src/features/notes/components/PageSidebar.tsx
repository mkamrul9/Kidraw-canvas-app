'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Copy, Ellipsis, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/shared/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/shared/components/ui/dropdown-menu';
import { Reveal } from '@/shared/components/Reveal';
import { cn } from '@/shared/lib/utils';
import { useNotebookStore } from '../store/useNotebookStore';
import { PAGE_WIDTH, type PageSummary } from '../types';
import { StaticPage } from './StaticPage';

const THUMB_WIDTH = 124;

type Props = { open: boolean; onPick: () => void; onDelete: (page: PageSummary) => void };

export default function PageSidebar({ open, onPick, onDelete }: Props) {
    const { notebook, pages, activePageId, select, addPage, movePage } = useNotebookStore();
    const [dragged, setDragged] = useState<string | null>(null);
    const [target, setTarget] = useState<string | null>(null);
    if (!notebook) return null;

    return (
        <Reveal open={open} from="left" role="complementary" aria-label="Pages" className={cn('absolute inset-y-0 left-0 z-20 flex w-44 shrink-0 flex-col border-r bg-background shadow-lg md:shadow-none', open && 'md:static')}>
            <ol className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
                {pages.map((page, index) => (
                    <li
                        key={page.id}
                        draggable
                        onDragStart={() => setDragged(page.id)}
                        onDragEnd={() => { setDragged(null); setTarget(null); }}
                        onDragOver={(event) => { if (dragged) { event.preventDefault(); setTarget(page.id); } }}
                        onDrop={() => dragged && void movePage(dragged, index)}
                        className={cn('group relative', dragged === page.id && 'opacity-40', target === page.id && dragged !== page.id && 'outline-2 outline-offset-4 outline-primary')}
                    >
                        <button type="button" aria-current={page.id === activePageId ? 'page' : undefined} onClick={() => { select(page.id); onPick(); }} className="block w-full text-left">
                            <Thumbnail page={page} notebookId={notebook.id} active={page.id === activePageId} />
                            <span className={cn('mt-1 block text-center text-xs', page.id === activePageId ? 'font-medium text-foreground' : 'text-muted-foreground')}>{index + 1}</span>
                        </button>
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button variant="secondary" size="icon" aria-label={`Options for page ${index + 1}`} className="absolute top-1 right-2 size-7 opacity-0 shadow-sm group-hover:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100 pointer-coarse:opacity-100">
                                    <Ellipsis className="size-4" />
                                </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="start">
                                <DropdownMenuItem onSelect={() => void addPage({ afterId: page.id })}><Plus />Add page below</DropdownMenuItem>
                                <DropdownMenuItem onSelect={() => void addPage({ copyOf: page.id, afterId: page.id })}><Copy />Duplicate</DropdownMenuItem>
                                <DropdownMenuItem disabled={index === 0} onSelect={() => void movePage(page.id, index - 1)}><ArrowUp />Move up</DropdownMenuItem>
                                <DropdownMenuItem disabled={index === pages.length - 1} onSelect={() => void movePage(page.id, index + 1)}><ArrowDown />Move down</DropdownMenuItem>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem variant="destructive" disabled={pages.length === 1} onSelect={() => onDelete(page)}><Trash2 />Delete page</DropdownMenuItem>
                            </DropdownMenuContent>
                        </DropdownMenu>
                    </li>
                ))}
            </ol>
            <div className="border-t p-3">
                <Button variant="outline" className="w-full" onClick={() => void addPage({ afterId: pages.at(-1)?.id }).then((page) => page && onPick())}><Plus />Add page</Button>
            </div>
        </Reveal>
    );
}

/** Loads the page once its thumbnail is scrolled into view. */
function Thumbnail({ page, notebookId, active }: { page: PageSummary; notebookId: string; active: boolean }) {
    const ref = useRef<HTMLSpanElement>(null);
    const content = useNotebookStore((state) => state.open[page.id]);
    const openPage = useNotebookStore((state) => state.openPage);
    useEffect(() => {
        if (active) ref.current?.scrollIntoView({ block: 'nearest' });
    }, [active]);
    useEffect(() => {
        if (content || !ref.current) return;
        const observer = new IntersectionObserver(([entry]) => {
            if (!entry.isIntersecting) return;
            observer.disconnect();
            openPage(page.id).catch(() => {});
        });
        observer.observe(ref.current);
        return () => observer.disconnect();
    }, [content, openPage, page.id]);

    return (
        <span ref={ref} className={cn('relative mx-auto block h-[175px] overflow-hidden rounded-sm bg-white ring-1 ring-border', active && 'ring-2 ring-primary')} style={{ width: THUMB_WIDTH }}>
            {content && (
                <span aria-hidden inert className="pointer-events-none absolute top-0 left-0 block origin-top-left" style={{ transform: `scale(${THUMB_WIDTH / PAGE_WIDTH})` }}>
                    <StaticPage page={content} backgroundUrl={page.hasBackground ? `/api/notebooks/${notebookId}/pages/${page.id}/background` : undefined} />
                </span>
            )}
        </span>
    );
}
