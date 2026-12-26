import { SaveQueue, outcomeForStatus, type SaveOutcome, type SaveStatus } from '@/shared/lib/save-queue';
import { deleteDraft, getDraft, putDraft } from '@/shared/lib/drafts';
import type { PageContent } from '../types';
import { mergePages, samePage } from './page-merge';

type Draft = { base: PageContent; content: PageContent };
type Host = {
    /** Content changed by a merge rather than by the person at this screen. */
    onMerged: (content: PageContent) => void;
    onStatus: (status: SaveStatus) => void;
    onBlocked: (message: string) => void;
};

const DRAFT_DELAY_MS = 400;

/** Keeps one notebook page in step with the server, one per page that has been opened. */
export class PageSync {
    status: SaveStatus = 'saved';
    private readonly queue: SaveQueue;
    private readonly url: string;
    private readonly draftKey: string;
    private draftTimer: ReturnType<typeof setTimeout> | null = null;

    private constructor(
        notebookId: string,
        pageId: string,
        private readonly userId: string,
        private base: PageContent,
        private content: PageContent,
        private revision: number,
        private readonly host: Host
    ) {
        this.url = `/api/notebooks/${notebookId}/pages/${pageId}`;
        this.draftKey = `note:${pageId}`;
        this.queue = new SaveQueue({
            save: () => this.save(),
            onStatus: (status) => {
                this.status = status;
                if (status === 'saved') this.clearDraft();
                host.onStatus(status);
            },
        });
    }

    /** Loads a page, adding back work this browser never managed to save. */
    static async open(notebookId: string, pageId: string, userId: string, host: Host): Promise<{ sync: PageSync; content: PageContent; recovered: boolean }> {
        const response = await fetch(`/api/notebooks/${notebookId}/pages/${pageId}`, { cache: 'no-store' });
        if (!response.ok) throw new Error(response.status === 404 ? 'This page was deleted.' : 'This page could not be opened.');
        const { revision, ...remote } = (await response.json()) as PageContent & { revision: number };
        const draft = await getDraft<Draft>(`note:${pageId}`, userId);
        const content = draft ? mergePages(draft.base, draft.content, remote) : remote;
        const recovered = Boolean(draft) && !samePage(content, remote);
        const sync = new PageSync(notebookId, pageId, userId, remote, content, revision, host);
        if (recovered) sync.queue.touch();
        else if (draft) sync.clearDraft();
        return { sync, content, recovered };
    }

    get dirty() {
        return this.queue.dirty;
    }

    update(content: PageContent) {
        this.content = content;
        this.queue.touch();
        this.draftTimer ??= setTimeout(() => {
            this.draftTimer = null;
            this.writeDraft();
        }, DRAFT_DELAY_MS);
    }

    flush() {
        return this.queue.flush();
    }

    /** The page is being hidden or closed: store a draft now and try to save. */
    suspend() {
        if (!this.queue.dirty) return;
        this.writeDraft();
        void this.queue.flush();
    }

    /** Pick up changes made on another device. With unsaved work the next save merges anyway. */
    async pull() {
        if (this.queue.dirty) return;
        try {
            const response = await fetch(this.url, { cache: 'no-store' });
            if (response.ok) this.absorb(await response.json());
        } catch {
            // Offline. The next check or save will catch up.
        }
    }

    async close() {
        this.suspend();
        await this.queue.flush();
        this.queue.dispose();
    }

    /** The page was deleted, so there is nothing left to save. */
    discard() {
        this.queue.dispose();
        this.clearDraft();
    }

    private absorb({ revision, content, strokes, paper }: PageContent & { revision: number }) {
        if (revision <= this.revision) return;
        const remote = { content, strokes, paper };
        const merged = mergePages(this.base, this.content, remote);
        const changed = !samePage(merged, this.content);
        this.base = remote;
        this.revision = revision;
        this.content = merged;
        if (changed) this.host.onMerged(merged);
    }

    private async save(): Promise<SaveOutcome> {
        const content = this.content;
        let response: Response;
        try {
            response = await fetch(this.url, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ...content, baseRevision: this.revision }),
            });
        } catch {
            return 'offline';
        }
        const body = await response.json().catch(() => null);
        if (response.ok) {
            if (body.revision > this.revision) {
                this.revision = body.revision;
                this.base = content;
            }
            return 'saved';
        }
        if (response.status === 409 && Number.isInteger(body?.revision)) {
            this.absorb(body);
            return 'again';
        }
        const outcome = outcomeForStatus(response.status);
        if (outcome === 'blocked') {
            this.host.onBlocked(response.status === 413 ? 'This page is too full to save. Continue on a new page.' : body?.error ?? 'This page could not be saved.');
        }
        return outcome;
    }

    private writeDraft() {
        void putDraft<Draft>(this.draftKey, this.userId, { base: this.base, content: this.content });
    }

    private clearDraft() {
        if (this.draftTimer) clearTimeout(this.draftTimer);
        this.draftTimer = null;
        void deleteDraft(this.draftKey);
    }
}
