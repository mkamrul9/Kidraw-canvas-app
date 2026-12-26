'use client';

import { ViewTransition, startTransition, useEffect, useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Ellipsis, FileText, Loader2, NotebookPen, PenTool, Pencil, Plus, RotateCcw, Search, Shapes, Trash2, Users } from 'lucide-react';
import { toast } from 'sonner';
import AppHeader from '@/shared/components/AppHeader';
import { Opens } from '@/shared/components/Opens';
import { ConfirmDialog } from '@/shared/components/ConfirmDialog';
import { Button } from '@/shared/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/shared/components/ui/dropdown-menu';
import { Input } from '@/shared/components/ui/input';
import { cn } from '@/shared/lib/utils';
import { createNewBoard } from '@/features/dashboard/actions/board-actions';
import type { PageHit } from '@/app/api/search/route';
import type { Cover } from '@/features/notes/types';
import { formatSize, isNearlyFull, type Usage } from '@/features/notes/limits';
import type { LibraryItem } from './library';

const TABS = [
    { id: 'recent', label: 'Recent' },
    { id: 'notebooks', label: 'Notebooks' },
    { id: 'boards', label: 'Boards' },
    { id: 'shared', label: 'Shared with me' },
    { id: 'trash', label: 'Trash' },
] as const;
type Tab = (typeof TABS)[number]['id'];

const belongs: Record<Tab, (item: LibraryItem) => boolean> = {
    recent: (item) => !item.deleted,
    notebooks: (item) => !item.deleted && item.kind === 'notebook',
    boards: (item) => !item.deleted && item.kind === 'board' && !item.shared,
    shared: (item) => !item.deleted && item.shared,
    trash: (item) => item.deleted,
};

const COVER_COLORS: Record<Cover, string> = {
    violet: 'bg-violet-500', blue: 'bg-blue-500', green: 'bg-emerald-500', amber: 'bg-amber-500', rose: 'bg-rose-500', slate: 'bg-slate-500',
};
const COVER_ORDER = Object.keys(COVER_COLORS) as Cover[];

const apiUrl = (item: LibraryItem) => (item.kind === 'board' ? `/api/board/${item.id}` : `/api/notebooks/${item.id}`);
const pageUrl = (item: LibraryItem) => (item.kind === 'board' ? `/board/${item.id}` : `/notes/${item.id}`);

async function send(url: string, method: string, body?: unknown) {
    const response = await fetch(url, { method, ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) });
    const data = await response.json().catch(() => null);
    if (!response.ok) throw new Error(data?.error ?? 'Something went wrong. Please try again.');
    return data;
}
const report = (error: unknown) => void toast.error(error instanceof TypeError ? 'No connection. Please try again.' : (error as Error).message);

export default function HomeView({ items: initial, usage }: { items: LibraryItem[]; usage: Usage }) {
    const router = useRouter();
    const [items, setItems] = useState(initial);
    const [tab, setTab] = useState<Tab>('recent');
    const [query, setQuery] = useState('');
    const [renaming, setRenaming] = useState<LibraryItem | null>(null);
    const [deleting, setDeleting] = useState<LibraryItem | null>(null);
    const [creating, startCreating] = useTransition();
    const hits = usePageSearch(query);

    // The server list is fresh after navigation or refresh.
    const [seen, setSeen] = useState(initial);
    if (seen !== initial) {
        setSeen(initial);
        setItems(initial);
    }

    const visible = useMemo(() => {
        const text = query.trim().toLowerCase();
        return items.filter((item) => belongs[tab](item) && (!text || item.title.toLowerCase().includes(text)));
    }, [items, tab, query]);

    // Inside a transition, so cards glide to their new places.
    const patch = (target: LibraryItem, values: Partial<LibraryItem>) =>
        startTransition(() => setItems((all) => all.map((item) => (item.id === target.id ? { ...item, ...values } : item))));

    const createNotebook = () => startCreating(async () => {
        try {
            const cover = COVER_ORDER[items.filter((item) => item.kind === 'notebook').length % COVER_ORDER.length];
            const { id } = await send('/api/notebooks', 'POST', { cover });
            router.push(`/notes/${id}`);
        } catch (error) {
            report(error);
        }
    });
    const createBoard = (template = 'blank') => startCreating(async () => {
        const form = new FormData();
        form.set('template', template);
        const result = await createNewBoard(form);
        if (result?.error) toast.error(result.error);
    });

    const restore = (item: LibraryItem) => send(apiUrl(item), 'PATCH', { restore: true }).then(() => patch(item, { deleted: false })).catch(report);
    const moveToTrash = async (item: LibraryItem) => {
        try {
            await send(apiUrl(item), 'DELETE');
            patch(item, { deleted: true });
            toast(`“${item.title}” moved to Trash`, { action: { label: 'Undo', onClick: () => void restore(item) } });
        } catch (error) {
            report(error);
        }
    };
    const deleteForever = (item: LibraryItem) =>
        send(`${apiUrl(item)}?permanent=1`, 'DELETE').then(() => {
            startTransition(() => setItems((all) => all.filter((other) => other.id !== item.id)));
            router.refresh(); // Brings the storage numbers up to date.
        }).catch(report);
    const rename = async (item: LibraryItem, title: string) => {
        setRenaming(null);
        if (!title || title === item.title) return;
        patch(item, { title });
        try {
            await send(item.kind === 'board' ? `/api/board/${item.id}/title` : apiUrl(item), 'PATCH', { title });
        } catch (error) {
            patch(item, { title: item.title });
            report(error);
        }
    };

    const isEmpty = !items.some((item) => !item.deleted);
    return (
        <div className="min-h-dvh">
            <AppHeader />
            <main className="mx-auto max-w-6xl px-4 pt-6 pb-24 sm:px-6">
                <div className="flex items-center gap-3">
                    <div className="relative min-w-0 flex-1 sm:max-w-sm">
                        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                        <Input type="search" aria-label="Search" placeholder="Search names and typed notes" value={query} onChange={(event) => setQuery(event.target.value)} className="h-10 pl-9" />
                    </div>
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button className="ml-auto h-10" disabled={creating}>{creating ? <Loader2 className="animate-spin" /> : <Plus />}New</Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-60">
                            <DropdownMenuItem onSelect={createNotebook} className="py-2"><NotebookPen />Notebook</DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => createBoard()} className="py-2"><Shapes />Board</DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuLabel className="text-xs text-muted-foreground">Board from a template</DropdownMenuLabel>
                            <DropdownMenuItem onSelect={() => createBoard('flowchart')}>Flowchart</DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => createBoard('wireframe')}>Wireframe</DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => createBoard('architecture')}>System diagram</DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>
                </div>

                <nav aria-label="Library" className="mt-5 flex gap-1 overflow-x-auto border-b [scrollbar-width:none]">
                    {TABS.map(({ id, label }) => (
                        <button key={id} type="button" aria-current={tab === id ? 'page' : undefined} onClick={() => startTransition(() => setTab(id))} className={cn('relative px-3 py-2.5 text-sm whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground', tab === id && 'font-medium text-foreground')}>
                            {label}
                            {tab === id && <ViewTransition name="library-tab" share="glide" default="none"><span className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-primary" /></ViewTransition>}
                        </button>
                    ))}
                </nav>
                <UsageNote usage={usage} always={tab === 'notebooks' || tab === 'trash'} />

                {hits.length > 0 && tab !== 'trash' && (
                    <section className="mt-6">
                        <h2 className="mb-2 text-sm font-medium text-muted-foreground">In your notes</h2>
                        <ul className="divide-y rounded-xl border bg-card">
                            {hits.map((hit) => (
                                <li key={hit.pageId}>
                                    <Link href={`/notes/${hit.notebookId}`} onClick={() => localStorage.setItem(`kidraw:last-page:${hit.notebookId}`, hit.pageId)} className="flex items-start gap-3 px-4 py-3 hover:bg-accent">
                                        <FileText className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                                        <span className="min-w-0">
                                            <span className="block text-sm font-medium">{hit.notebookTitle} <span className="font-normal text-muted-foreground">page {hit.page}</span></span>
                                            <span className="block truncate text-sm text-muted-foreground">{hit.snippet}</span>
                                        </span>
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    </section>
                )}

                {visible.length > 0 ? (
                    <ul className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-6 lg:grid-cols-4">
                        {visible.map((item) => (
                            <ViewTransition key={`${item.kind}-${item.id}`} enter="card" exit="card" update="glide" default="none">
                                <Card item={item} onRename={setRenaming} onTrash={moveToTrash} onRestore={restore} onDelete={setDeleting} />
                            </ViewTransition>
                        ))}
                    </ul>
                ) : isEmpty && tab !== 'trash' && tab !== 'shared' && !query ? (
                    <div className="mx-auto mt-16 grid max-w-2xl gap-4 sm:grid-cols-2">
                        <StartCard icon={NotebookPen} title="Take notes" text="Type and write by hand on pages, or mark up a PDF." disabled={creating} onClick={createNotebook} />
                        <StartCard icon={PenTool} title="Draw on a board" text="Sketch, diagram and brainstorm on an endless canvas." disabled={creating} onClick={() => createBoard()} />
                    </div>
                ) : hits.length === 0 && (
                    <p className="mt-20 text-center text-sm text-muted-foreground">
                        {query ? `Nothing found for “${query}”.` : tab === 'trash' ? 'Trash is empty.' : tab === 'shared' ? 'Boards that others share with you appear here.' : 'Nothing here yet. Use New to start one.'}
                    </p>
                )}
            </main>

            <Dialog open={renaming !== null} onOpenChange={(open) => !open && setRenaming(null)}>
                <DialogContent className="sm:max-w-sm" aria-describedby={undefined}>
                    <form onSubmit={(event) => { event.preventDefault(); if (renaming) void rename(renaming, String(new FormData(event.currentTarget).get('title')).trim()); }}>
                        <DialogHeader><DialogTitle>Rename</DialogTitle></DialogHeader>
                        <Input name="title" aria-label="Name" defaultValue={renaming?.title} maxLength={200} required className="my-4" onFocus={(event) => event.target.select()} />
                        <DialogFooter>
                            <Button type="button" variant="outline" onClick={() => setRenaming(null)}>Cancel</Button>
                            <Button type="submit">Save</Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
            <ConfirmDialog
                open={deleting !== null}
                title={`Delete “${deleting?.title}” forever?`}
                description="This cannot be undone."
                action="Delete forever"
                onClose={() => setDeleting(null)}
                onConfirm={() => deleting && void deleteForever(deleting)}
            />
        </div>
    );
}

/** Text inside pages is searched on the server, once typing pauses. */
function usePageSearch(query: string): PageHit[] {
    const [result, setResult] = useState<{ query: string; hits: PageHit[] }>({ query: '', hits: [] });
    const text = query.trim();
    useEffect(() => {
        if (text.length < 2) return;
        const controller = new AbortController();
        const timer = setTimeout(() => {
            fetch(`/api/search?q=${encodeURIComponent(text)}`, { signal: controller.signal })
                .then((response) => (response.ok ? response.json() : { hits: [] }))
                .then(({ hits }) => setResult({ query: text, hits }))
                .catch(() => {});
        }, 250);
        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [text]);
    return text.length >= 2 && result.query === text ? result.hits : [];
}

/** Storage in use: always on the tabs about notebooks, elsewhere only when it is running out. */
function UsageNote({ usage, always }: { usage: Usage; always: boolean }) {
    const warn = isNearlyFull(usage);
    if (!always && !warn) return null;
    return (
        <p className={cn('mt-3 text-xs text-muted-foreground', warn && 'text-amber-700 dark:text-amber-400')}>
            {warn && 'Almost full: '}
            {usage.notebooks} of {usage.maxNotebooks} notebooks, {formatSize(usage.bytes)} of {formatSize(usage.maxBytes)} used
            {warn && '. Delete items forever from Trash to make room.'}
        </p>
    );
}

function StartCard({ icon: Icon, title, text, ...button }: { icon: typeof Plus; title: string; text: string; disabled: boolean; onClick: () => void }) {
    return (
        <button type="button" {...button} className="rounded-2xl border bg-card p-6 text-left transition duration-200 ease-out hover:-translate-y-0.5 hover:border-primary hover:shadow-lg disabled:opacity-60">
            <Icon className="size-7 text-primary" />
            <span className="mt-4 block font-semibold">{title}</span>
            <span className="mt-1 block text-sm text-muted-foreground">{text}</span>
        </button>
    );
}

type CardProps = {
    item: LibraryItem;
    onRename: (item: LibraryItem) => void;
    onTrash: (item: LibraryItem) => void;
    onRestore: (item: LibraryItem) => void;
    onDelete: (item: LibraryItem) => void;
};

function Card({ item, onRename, onTrash, onRestore, onDelete }: CardProps) {
    const isBoard = item.kind === 'board';
    const picture = isBoard ? (
        <span className="flex aspect-[8/5] items-center justify-center overflow-hidden rounded-xl border bg-white text-slate-300 transition duration-200 ease-out group-hover:shadow-lg">
            {item.hasThumbnail
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={`/api/board/${item.id}/thumbnail?v=${Date.parse(item.updatedAt)}`} alt="" loading="lazy" className="size-full object-cover" />
                : <Shapes className="size-8" />}
        </span>
    ) : (
        <span className="flex aspect-[8/5] items-center justify-center rounded-xl bg-muted">
            <span className={cn('relative flex h-[82%] w-[42%] items-end rounded-r-lg rounded-l-sm p-2 shadow-md transition duration-200 ease-out group-hover:-translate-y-1 group-hover:-rotate-1 group-hover:shadow-xl', COVER_COLORS[item.cover])}>
                <span className="absolute inset-y-0 left-2 w-px bg-white/40" />
                <NotebookPen className="ml-auto size-4 text-white/80" />
            </span>
        </span>
    );
    const caption = (
        <>
            <span className="block truncate pr-8 text-sm font-medium">{item.title}</span>
            <span className="flex items-center gap-1 text-xs text-muted-foreground">
                {item.shared && <Users className="size-3" />}
                {isBoard ? 'Board' : `${item.pageCount} ${item.pageCount === 1 ? 'page' : 'pages'}`} · <EditedAt date={item.updatedAt} />
            </span>
        </>
    );
    return (
        <li className="group relative">
            {item.deleted
                ? <div className="opacity-70">{picture}<span className="mt-2 block">{caption}</span></div>
                : <Link href={pageUrl(item)} className="block rounded-xl outline-offset-4"><Opens id={item.id}>{picture}</Opens><span className="mt-2 block">{caption}</span></Link>}
            {!item.shared && (
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" aria-label={`Options for ${item.title}`} className="absolute right-0 bottom-1.5 size-8 text-muted-foreground"><Ellipsis className="size-4" /></Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                        {item.deleted ? (
                            <>
                                <DropdownMenuItem onSelect={() => onRestore(item)}><RotateCcw />Restore</DropdownMenuItem>
                                <DropdownMenuItem variant="destructive" onSelect={() => onDelete(item)}><Trash2 />Delete forever</DropdownMenuItem>
                            </>
                        ) : (
                            <>
                                <DropdownMenuItem onSelect={() => onRename(item)}><Pencil />Rename</DropdownMenuItem>
                                <DropdownMenuItem variant="destructive" onSelect={() => onTrash(item)}><Trash2 />Move to Trash</DropdownMenuItem>
                            </>
                        )}
                    </DropdownMenuContent>
                </DropdownMenu>
            )}
        </li>
    );
}

const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
function EditedAt({ date }: { date: string }) {
    // The server and the browser can disagree by a minute or a time zone.
    return <time dateTime={date} suppressHydrationWarning>{describe(new Date(date))}</time>;
}
function describe(date: Date): string {
    const minutes = Math.round((date.getTime() - Date.now()) / 60_000);
    if (minutes > -1) return 'just now';
    if (minutes > -60) return relative.format(minutes, 'minute');
    if (minutes > -24 * 60) return relative.format(Math.round(minutes / 60), 'hour');
    if (minutes > -7 * 24 * 60) return relative.format(Math.round(minutes / 60 / 24), 'day');
    return date.toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric' });
}
