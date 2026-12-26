import { create } from 'zustand';
import { toast } from 'sonner';
import type { SaveStatus } from '@/shared/lib/save-queue';
import { PageSync } from '../lib/page-sync';
import type { NotebookDetails, PageContent, PageSummary, Paper } from '../types';

export type NotebookLoadState = 'loading' | 'ready' | 'missing' | 'signed-out' | 'error';

/** `merged` goes up when content changed from outside, which tells the text editor to reload it. */
export type OpenPage = PageContent & { merged: number };

type NewPage = { paper?: Paper; copyOf?: string; afterId?: string; background?: string };

type NotebookStore = {
    loadState: NotebookLoadState;
    notebook: Omit<NotebookDetails, 'pages'> | null;
    pages: PageSummary[];
    activePageId: string | null;
    open: Record<string, OpenPage>;
    status: SaveStatus;

    load: (id: string, userId: string) => Promise<void>;
    leave: () => void;
    suspend: () => void;
    refresh: () => void;
    hasUnsavedChanges: () => boolean;
    flush: () => Promise<void>;
    select: (pageId: string) => void;
    openPage: (pageId: string) => Promise<void>;
    update: (pageId: string, patch: Partial<PageContent>) => void;
    addPage: (options?: NewPage) => Promise<PageSummary | null>;
    deletePage: (pageId: string) => Promise<void>;
    movePage: (pageId: string, toIndex: number) => Promise<void>;
    rename: (title: string) => Promise<void>;
};

const syncs = new Map<string, PageSync>();
const opening = new Map<string, Promise<void>>();
let owner = '';

// The most urgent state of any open page is what the person needs to see.
const URGENCY: SaveStatus[] = ['signed-out', 'blocked', 'offline', 'saving', 'unsaved', 'saved'];
const overallStatus = () => URGENCY.find((status) => [...syncs.values()].some((sync) => sync.status === status)) ?? 'saved';

async function request(url: string, method: string, body?: unknown) {
    const response = await fetch(url, {
        method,
        ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) throw new Error(data?.error ?? 'Something went wrong. Please try again.');
    return data;
}
const report = (error: unknown) => void toast.error(error instanceof TypeError || !(error instanceof Error) ? 'No connection. Please try again.' : error.message);

export const useNotebookStore = create<NotebookStore>((set, get) => ({
    loadState: 'loading',
    notebook: null,
    pages: [],
    activePageId: null,
    open: {},
    status: 'saved',

    load: async (id, userId) => {
        get().leave();
        owner = userId;
        set({ loadState: 'loading', notebook: null, pages: [], activePageId: null, open: {}, status: 'saved' });
        const visit = {};
        currentVisit = visit;
        try {
            const response = await fetch(`/api/notebooks/${id}`, { cache: 'no-store' });
            if (currentVisit !== visit) return;
            if (!response.ok) {
                return set({ loadState: response.status === 401 ? 'signed-out' : response.status === 404 ? 'missing' : 'error' });
            }
            const { pages, ...notebook } = (await response.json()) as NotebookDetails;
            if (currentVisit !== visit) return;
            const last = localStorage.getItem(`kidraw:last-page:${id}`);
            const activePageId = pages.find((page) => page.id === last)?.id ?? pages[0]?.id ?? null;
            set({ loadState: 'ready', notebook, pages, activePageId });
        } catch {
            if (currentVisit === visit) set({ loadState: 'error' });
        }
    },

    leave: () => {
        currentVisit = null;
        for (const sync of syncs.values()) void sync.close();
        syncs.clear();
        opening.clear();
    },
    suspend: () => syncs.forEach((sync) => sync.suspend()),
    refresh: () => {
        const { activePageId } = get();
        if (activePageId) void syncs.get(activePageId)?.pull();
    },
    hasUnsavedChanges: () => [...syncs.values()].some((sync) => sync.dirty),
    flush: async () => void (await Promise.all([...syncs.values()].map((sync) => sync.flush()))),

    select: (activePageId) => {
        const { notebook } = get();
        set({ activePageId });
        if (notebook) localStorage.setItem(`kidraw:last-page:${notebook.id}`, activePageId);
    },

    openPage: (pageId) => {
        const { notebook, open } = get();
        const visit = currentVisit;
        if (!notebook || open[pageId]) return Promise.resolve();
        const pending = opening.get(pageId);
        if (pending) return pending;
        const task = PageSync.open(notebook.id, pageId, owner, {
            onMerged: (content) => set((state) => ({ open: { ...state.open, [pageId]: { ...content, merged: (state.open[pageId]?.merged ?? 0) + 1 } } })),
            onStatus: () => currentVisit === visit && set({ status: overallStatus() }),
            onBlocked: (message) => void toast.error(message, { id: 'save-blocked' }),
        }).then(({ sync, content, recovered }) => {
            if (currentVisit !== visit) return void sync.close();
            syncs.set(pageId, sync);
            set((state) => ({ open: { ...state.open, [pageId]: { ...content, merged: 0 } } }));
            if (recovered) toast.info('Restored changes that had not been saved yet.');
        }).finally(() => opening.delete(pageId));
        opening.set(pageId, task);
        return task;
    },

    update: (pageId, patch) => {
        const current = get().open[pageId];
        if (!current) return;
        const { merged, ...content } = { ...current, ...patch };
        set((state) => ({
            open: { ...state.open, [pageId]: { ...content, merged } },
            pages: patch.paper ? state.pages.map((page) => (page.id === pageId ? { ...page, paper: patch.paper! } : page)) : state.pages,
        }));
        syncs.get(pageId)?.update(content);
    },

    addPage: async (options = {}) => {
        const { notebook, activePageId } = get();
        if (!notebook) return null;
        try {
            // A copy is made on the server, so it needs the latest version first.
            if (options.copyOf) await syncs.get(options.copyOf)?.flush();
            const afterId = options.afterId ?? activePageId;
            const page = (await request(`/api/notebooks/${notebook.id}/pages`, 'POST', { ...options, afterId })) as PageSummary;
            set((state) => {
                const pages = [...state.pages];
                pages.splice(pages.findIndex((item) => item.id === afterId) + 1 || pages.length, 0, page);
                return { pages };
            });
            get().select(page.id);
            return page;
        } catch (error) {
            report(error);
            return null;
        }
    },

    deletePage: async (pageId) => {
        const { notebook, pages, activePageId } = get();
        if (!notebook) return;
        try {
            await request(`/api/notebooks/${notebook.id}/pages/${pageId}`, 'DELETE');
        } catch (error) {
            return report(error);
        }
        syncs.get(pageId)?.discard();
        syncs.delete(pageId);
        const index = pages.findIndex((page) => page.id === pageId);
        const left = get().pages.filter((page) => page.id !== pageId);
        set((state) => {
            const open = { ...state.open };
            delete open[pageId];
            return { pages: left, open, status: overallStatus() };
        });
        if (activePageId === pageId && left.length) get().select(left[Math.min(index, left.length - 1)].id);
    },

    movePage: async (pageId, toIndex) => {
        const { notebook, pages } = get();
        const from = pages.findIndex((page) => page.id === pageId);
        if (!notebook || from < 0 || toIndex < 0 || toIndex >= pages.length || from === toIndex) return;
        const next = [...pages];
        next.splice(toIndex, 0, ...next.splice(from, 1));
        set({ pages: next });
        try {
            await request(`/api/notebooks/${notebook.id}`, 'PATCH', { pageOrder: next.map((page) => page.id) });
        } catch (error) {
            set({ pages });
            report(error);
        }
    },

    rename: async (title) => {
        const { notebook } = get();
        const next = title.trim();
        if (!notebook || !next || next === notebook.title) return;
        set({ notebook: { ...notebook, title: next } });
        try {
            await request(`/api/notebooks/${notebook.id}`, 'PATCH', { title: next });
        } catch (error) {
            set({ notebook });
            report(error);
        }
    },
}));

/** Results that arrive after the notebook was left are dropped. */
let currentVisit: object | null = null;
