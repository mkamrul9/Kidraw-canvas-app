'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import { ArrowLeft, ChevronLeft, ChevronRight, Ellipsis, FileUp, Loader2, PanelLeft, Printer, ZoomIn, ZoomOut } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/shared/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/shared/components/ui/dropdown-menu';
import { TooltipProvider } from '@/shared/components/ui/tooltip';
import { LoadingScreen } from '@/shared/components/LoadingScreen';
import { ConfirmDialog } from '@/shared/components/ConfirmDialog';
import { SaveIndicator } from '@/shared/components/SaveIndicator';
import { ToolButton } from '@/shared/components/ToolButton';
import { cn } from '@/shared/lib/utils';
import { useNotebookStore } from '../store/useNotebookStore';
import { useNoteTools } from '../store/useNoteTools';
import { importPages } from '../lib/import-pages';
import { PAGE_WIDTH, PAPERS, type PageSummary, type Paper } from '../types';
import NoteToolbar, { TOOL_KEYS } from './NoteToolbar';
import PageEditor, { type PageControls } from './PageEditor';
import PageSidebar from './PageSidebar';

const PAPER_NAMES: Record<Paper, string> = { lined: 'Lined', blank: 'Blank', grid: 'Grid', dotted: 'Dotted' };
const MIN_ZOOM = 0.35;
const MAX_ZOOM = 4;
const clampZoom = (zoom: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
const isNarrow = () => window.matchMedia('(max-width: 767px)').matches;

const PROBLEMS = {
    missing: ['Notebook not found', 'It may have been deleted, or it belongs to another account.'],
    'signed-out': ['Sign in to open your notebook', 'Your notebooks are only visible to you.'],
    error: ['The notebook could not be opened', 'Check your connection and try again.'],
} as const;

export default function NotebookEditor({ id }: { id: string }) {
    const { data: session, status: auth } = useSession();
    const store = useNotebookStore();
    const { loadState, notebook, pages, activePageId, open, status, load, leave, suspend, refresh, select, openPage, update, addPage, deletePage } = store;
    const { sidebarOpen, set } = useNoteTools();
    const [controls, setControls] = useState<PageControls | null>(null);
    const [deleting, setDeleting] = useState<PageSummary | null>(null);
    const [failure, setFailure] = useState<{ pageId: string; message: string } | null>(null);
    const [importing, setImporting] = useState<string | null>(null);
    const fileInput = useRef<HTMLInputElement>(null);
    const userId = session?.user?.id;

    useEffect(() => {
        if (!userId) return;
        void load(id, userId);
        return leave;
    }, [id, userId, load, leave]);
    useEffect(() => {
        if (isNarrow()) set({ sidebarOpen: false });
    }, [set]);
    useEffect(() => {
        if (notebook) document.title = `${notebook.title} – Kidraw`;
    }, [notebook]);

    useEffect(() => {
        const onVisibility = () => (document.visibilityState === 'hidden' ? suspend() : refresh());
        const onOnline = () => void useNotebookStore.getState().flush();
        const onUnload = (event: BeforeUnloadEvent) => {
            const { hasUnsavedChanges, status } = useNotebookStore.getState();
            suspend();
            // Ordinary changes are kept as a draft. Only warn when saving is not working.
            if (hasUnsavedChanges() && status !== 'unsaved' && status !== 'saving') event.preventDefault();
        };
        document.addEventListener('visibilitychange', onVisibility);
        window.addEventListener('online', onOnline);
        window.addEventListener('beforeunload', onUnload);
        return () => {
            document.removeEventListener('visibilitychange', onVisibility);
            window.removeEventListener('online', onOnline);
            window.removeEventListener('beforeunload', onUnload);
        };
    }, [suspend, refresh]);

    const showPage = useCallback((pageId: string) => {
        openPage(pageId).catch((error) => setFailure({ pageId, message: error instanceof TypeError ? 'No connection. Check your internet and try again.' : error.message }));
    }, [openPage]);
    useEffect(() => {
        if (activePageId) showPage(activePageId);
    }, [activePageId, showPage]);

    // ── Zoom and scrolling ─────────────────────────────────
    const scroller = useRef<HTMLDivElement>(null);
    const sheet = useRef<HTMLDivElement>(null);
    const [fit, setFit] = useState(1);
    const [chosenZoom, setChosenZoom] = useState<number | null>(null);
    const [sheetHeight, setSheetHeight] = useState(0);
    const zoom = chosenZoom ?? fit;
    const zoomNow = useRef(zoom);
    useLayoutEffect(() => void (zoomNow.current = zoom), [zoom]);
    const isReady = loadState === 'ready';
    const page = activePageId ? open[activePageId] : undefined;

    useLayoutEffect(() => {
        if (!isReady || !scroller.current) return;
        const observer = new ResizeObserver(([entry]) => setFit(clampZoom(Math.min(1.25, (entry.contentRect.width - 32) / PAGE_WIDTH))));
        observer.observe(scroller.current);
        return () => observer.disconnect();
    }, [isReady]);
    useLayoutEffect(() => {
        if (!sheet.current) return;
        // The sheet is scaled with a transform, so its real size has to be reserved by hand.
        const observer = new ResizeObserver(() => sheet.current && setSheetHeight(sheet.current.offsetHeight));
        observer.observe(sheet.current);
        return () => observer.disconnect();
    }, [activePageId, page === undefined]); // eslint-disable-line react-hooks/exhaustive-deps

    const anchor = useRef<{ x: number; y: number; clientX: number; clientY: number } | null>(null);
    const viewport = useMemo(() => ({
        pan: (dx: number, dy: number) => scroller.current?.scrollBy(dx, dy),
        zoomBy: (factor: number, clientX: number, clientY: number) => {
            const rect = sheet.current?.getBoundingClientRect();
            if (!rect) return;
            // Keep the point under the fingers or cursor where it is.
            anchor.current = { x: (clientX - rect.left) / zoomNow.current, y: (clientY - rect.top) / zoomNow.current, clientX, clientY };
            zoomNow.current = clampZoom(zoomNow.current * factor);
            setChosenZoom(zoomNow.current);
        },
    }), []);
    useLayoutEffect(() => {
        const rect = sheet.current?.getBoundingClientRect();
        if (!anchor.current || !rect || !scroller.current) return;
        const { x, y, clientX, clientY } = anchor.current;
        anchor.current = null;
        scroller.current.scrollBy(rect.left + x * zoom - clientX, rect.top + y * zoom - clientY);
    }, [zoom]);
    useEffect(() => {
        const element = scroller.current;
        if (!isReady || !element) return;
        const onWheel = (event: WheelEvent) => {
            if (!event.ctrlKey && !event.metaKey) return;
            event.preventDefault();
            viewport.zoomBy(Math.exp(-event.deltaY * 0.004), event.clientX, event.clientY);
        };
        element.addEventListener('wheel', onWheel, { passive: false });
        return () => element.removeEventListener('wheel', onWheel);
    }, [isReady, viewport]);
    useEffect(() => {
        scroller.current?.scrollTo(0, 0);
    }, [activePageId]);
    const zoomStep = (factor: number) => {
        const rect = scroller.current?.getBoundingClientRect();
        if (rect) viewport.zoomBy(factor, rect.left + rect.width / 2, rect.top + rect.height / 2);
    };

    const index = pages.findIndex((item) => item.id === activePageId);
    // Pages slide in from the side they come from.
    const [shown, setShown] = useState({ index, pageId: activePageId, turn: 0 });
    if (shown.pageId !== activePageId) setShown({ index, pageId: activePageId, turn: shown.pageId === null || index === shown.index ? 0 : index - shown.index });
    else if (shown.index !== index) setShown({ ...shown, index });
    const { turn } = shown;
    const go = useCallback((step: number) => {
        const next = pages[index + step];
        if (next) select(next.id);
    }, [pages, index, select]);

    useEffect(() => {
        const onKey = (event: KeyboardEvent) => {
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
                event.preventDefault();
                return void useNotebookStore.getState().flush();
            }
            const target = event.target as HTMLElement;
            const { tool, setTool } = useNoteTools.getState();
            if (event.key === 'Escape' && target.closest('.note-text')) return void target.blur();
            if (event.ctrlKey || event.metaKey || event.altKey || target.isContentEditable || target.closest('input, textarea, select, [role="dialog"], [role="menu"]')) return;
            if (event.key === 'PageDown') { event.preventDefault(); return go(1); }
            if (event.key === 'PageUp') { event.preventDefault(); return go(-1); }
            if ((event.key === 'Delete' || event.key === 'Backspace') && tool === 'lasso' && controls?.selected.length && activePageId) {
                controls.changeInk(useNotebookStore.getState().open[activePageId].strokes.filter((stroke) => !controls.selected.includes(stroke.id)));
                return controls.setSelected([]);
            }
            const next = TOOL_KEYS[event.key.toLowerCase()];
            if (!next) return;
            event.preventDefault();
            setTool(next);
            if (next === 'type') setTimeout(() => controls?.editor.commands.focus());
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [controls, activePageId, go]);

    const onImport = async (file: File | undefined) => {
        if (!file) return;
        setImporting('Opening file…');
        try {
            const count = await importPages(file, addPage, (done, total) => setImporting(`Adding page ${done} of ${total}…`));
            toast.success(count === 1 ? 'Page added' : `${count} pages added`);
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'This file could not be added.');
        } finally {
            setImporting(null);
        }
    };

    const problem = auth === 'unauthenticated' ? 'signed-out' : loadState === 'loading' || loadState === 'ready' ? null : loadState;
    if (problem) {
        return (
            <main className="flex h-dvh flex-col items-center justify-center gap-2 p-6 text-center">
                <h1 className="text-xl font-semibold">{PROBLEMS[problem][0]}</h1>
                <p className="max-w-sm text-sm text-muted-foreground">{PROBLEMS[problem][1]}</p>
                <div className="mt-4 flex gap-2">
                    {problem === 'error' && userId && <Button onClick={() => load(id, userId)}>Try again</Button>}
                    {problem === 'signed-out' && <Button asChild><Link href={`/auth/signin?callbackUrl=/notes/${id}`}>Sign in</Link></Button>}
                    <Button asChild variant="outline"><Link href="/">Go to home</Link></Button>
                </div>
            </main>
        );
    }
    if (!isReady || !notebook || !activePageId) {
        return <main><LoadingScreen label="Opening notebook…" /></main>;
    }

    const summary = pages[index];
    return (
        <TooltipProvider delayDuration={300}>
            <main className="flex h-dvh animate-in fade-in duration-300 flex-col overflow-hidden bg-muted/60 overscroll-none dark:bg-background">
                <header className="z-30 flex h-13 shrink-0 items-center gap-1 border-b bg-background px-2">
                    <ToolButton size="sm" tooltipSide="bottom" icon={<PanelLeft className="size-4" />} label={sidebarOpen ? 'Hide pages' : 'Show pages'} onClick={() => set({ sidebarOpen: !sidebarOpen })} />
                    <Button asChild variant="ghost" size="icon" className="size-8 text-muted-foreground"><Link href="/" aria-label="Back to home"><ArrowLeft className="size-4" /></Link></Button>
                    <input
                        key={notebook.title}
                        defaultValue={notebook.title}
                        aria-label="Notebook name"
                        maxLength={200}
                        onBlur={(event) => { if (!event.target.value.trim()) event.target.value = notebook.title; void store.rename(event.target.value); }}
                        onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
                        className="field-sizing-content max-w-[40vw] min-w-20 truncate rounded-md px-2 py-1 text-sm font-semibold outline-none hover:bg-accent focus:bg-accent"
                    />
                    <SaveIndicator status={status} />
                    <div className="ml-auto flex items-center">
                        <ToolButton size="sm" tooltipSide="bottom" icon={<ChevronLeft className="size-4" />} label="Previous page" disabled={index <= 0} onClick={() => go(-1)} />
                        <span className="min-w-12 text-center text-xs whitespace-nowrap text-muted-foreground tabular-nums">{index + 1} / {pages.length}</span>
                        <ToolButton size="sm" tooltipSide="bottom" icon={<ChevronRight className="size-4" />} label="Next page" disabled={index >= pages.length - 1} onClick={() => go(1)} />
                        <span className="mx-1 hidden h-5 w-px bg-border sm:block" />
                        <span className="hidden items-center sm:flex">
                            <ToolButton size="sm" tooltipSide="bottom" icon={<ZoomOut className="size-4" />} label="Zoom out" onClick={() => zoomStep(1 / 1.2)} />
                            <Button variant="ghost" size="sm" title="Fit to width" className="w-14 px-0 text-xs text-muted-foreground tabular-nums" onClick={() => setChosenZoom(null)}>{Math.round(zoom * 100)}%</Button>
                            <ToolButton size="sm" tooltipSide="bottom" icon={<ZoomIn className="size-4" />} label="Zoom in" onClick={() => zoomStep(1.2)} />
                        </span>
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="icon" aria-label="Notebook menu" className="size-8 text-muted-foreground"><Ellipsis className="size-4" /></Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-56">
                                <DropdownMenuItem onSelect={() => fileInput.current?.click()}><FileUp />Import PDF or image</DropdownMenuItem>
                                <DropdownMenuItem onSelect={() => { void store.flush(); window.open(`/notes/${id}/print`, '_blank', 'noopener'); }}><Printer />Print or save as PDF</DropdownMenuItem>
                                {!summary.hasBackground && (
                                    <>
                                        <DropdownMenuSeparator />
                                        <DropdownMenuLabel className="text-xs text-muted-foreground">Paper for this page</DropdownMenuLabel>
                                        <DropdownMenuRadioGroup value={page?.paper ?? summary.paper} onValueChange={(paper) => update(activePageId, { paper: paper as Paper })}>
                                            {PAPERS.map((paper) => <DropdownMenuRadioItem key={paper} value={paper}>{PAPER_NAMES[paper]}</DropdownMenuRadioItem>)}
                                        </DropdownMenuRadioGroup>
                                    </>
                                )}
                            </DropdownMenuContent>
                        </DropdownMenu>
                    </div>
                </header>

                <div className="relative flex min-h-0 flex-1">
                    <PageSidebar open={sidebarOpen} onPick={() => isNarrow() && set({ sidebarOpen: false })} onDelete={setDeleting} />
                    <div className="relative min-w-0 flex-1">
                        <div ref={scroller} className="h-full overflow-auto overscroll-contain">
                            {page ? (
                                <div key={activePageId} className={cn('mx-auto mt-4 mb-36 animate-in fade-in duration-200 ease-out', turn < 0 ? 'slide-in-from-left-3' : turn > 0 && 'slide-in-from-right-3')} style={{ width: PAGE_WIDTH * zoom, height: sheetHeight * zoom }}>
                                    <div ref={sheet} className="origin-top-left" style={{ width: PAGE_WIDTH, transform: `scale(${zoom})` }}>
                                        <PageEditor
                                            key={activePageId}
                                            pageId={activePageId}
                                            page={page}
                                            backgroundUrl={summary.hasBackground ? `/api/notebooks/${id}/pages/${activePageId}/background` : undefined}
                                            viewport={viewport}
                                            onControls={setControls}
                                        />
                                    </div>
                                </div>
                            ) : (
                                <div className="flex h-full flex-col items-center justify-center gap-3 text-sm text-muted-foreground">
                                    {failure?.pageId === activePageId ? <>{failure.message}<Button variant="outline" onClick={() => { setFailure(null); showPage(activePageId); }}>Try again</Button></> : <Loader2 className="size-5 animate-spin" />}
                                </div>
                            )}
                        </div>
                        <div className="pointer-events-none absolute inset-x-1 bottom-2 z-10 flex flex-col items-center gap-2 pb-[env(safe-area-inset-bottom)] sm:bottom-3">
                            {importing && <p role="status" className="flex items-center gap-2 rounded-full border bg-popover px-3 py-1.5 text-xs shadow-sm"><Loader2 className="size-3.5 animate-spin" />{importing}</p>}
                            <NoteToolbar controls={controls} pageId={activePageId} />
                        </div>
                    </div>
                </div>
                <input ref={fileInput} type="file" accept="application/pdf,image/*" hidden onChange={(event) => { void onImport(event.target.files?.[0]); event.target.value = ''; }} />
                <ConfirmDialog
                    open={deleting !== null}
                    title={`Delete page ${pages.findIndex((item) => item.id === deleting?.id) + 1 || ''}?`}
                    description="Everything on this page is deleted for good. This cannot be undone."
                    action="Delete page"
                    onClose={() => setDeleting(null)}
                    onConfirm={() => deleting && void deletePage(deleting.id)}
                />
            </main>
        </TooltipProvider>
    );
}
