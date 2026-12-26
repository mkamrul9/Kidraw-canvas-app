import { SaveQueue, outcomeForStatus, type SaveOutcome, type SaveStatus } from '@/shared/lib/save-queue';
import { deleteDraft, getDraft, putDraft } from '@/shared/lib/drafts';
import { diffLayers, mergeBoards, type BoardContent, type LayerChanges } from './board-merge';

type Draft = { revision: number; base: BoardContent; content: BoardContent };

type Host = {
    read: () => BoardContent;
    /** Show merged content. `changes` is what differs from what is on screen now. */
    write: (content: BoardContent, changes: LayerChanges) => void;
    onStatus: (status: SaveStatus) => void;
    onBlocked: (message: string) => void;
    thumbnail: () => string | null;
    clientId: string;
};

const THUMBNAIL_EVERY_MS = 30_000;
const DRAFT_DELAY_MS = 400;

/** Keeps one open board in step with the server. Create one per board visit. */
export class BoardSync {
    private revision = 0;
    private base: BoardContent = { layers: [], backgroundColor: '#ffffff', bgPattern: 'dotted' };
    private userId: string | null = null;
    private frozen: BoardContent | null = null;
    private lastThumbnailAt = 0;
    private draftTimer: ReturnType<typeof setTimeout> | null = null;
    private pullTimer: ReturnType<typeof setTimeout> | null = null;
    private readonly queue: SaveQueue;

    constructor(private readonly boardId: string, private readonly host: Host) {
        this.queue = new SaveQueue({
            save: () => this.save(),
            onStatus: (status) => {
                if (status === 'saved') this.clearDraft();
                if (!this.frozen) host.onStatus(status);
            },
        });
    }

    get dirty() {
        return this.queue.dirty;
    }

    private get draftKey() {
        return `board:${this.boardId}`;
    }

    /** Begin from what the server returned, adding back any work this browser never managed to save. */
    async start(remote: BoardContent, revision: number, userId: string | null, canEdit: boolean): Promise<{ content: BoardContent; recovered: boolean }> {
        this.revision = revision;
        this.base = remote;
        this.userId = userId;
        if (!canEdit || !userId) return { content: remote, recovered: false };
        const draft = await getDraft<Draft>(this.draftKey, userId);
        if (!draft) return { content: remote, recovered: false };
        const content = mergeBoards(draft.base, draft.content, remote);
        const { upserts, removes } = diffLayers(remote.layers, content.layers);
        const recovered = upserts.length + removes.length > 0 ||
            content.backgroundColor !== remote.backgroundColor || content.bgPattern !== remote.bgPattern;
        if (!recovered) this.clearDraft();
        return { content, recovered };
    }

    touch() {
        this.queue.touch();
        if (!this.userId || this.draftTimer) return;
        this.draftTimer = setTimeout(() => {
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

    /** Someone else saved. Wait briefly so a burst of saves causes one download. */
    noticeRevision(revision: number) {
        if (revision <= this.revision || this.pullTimer) return;
        this.pullTimer = setTimeout(() => {
            this.pullTimer = null;
            void this.pull();
        }, 800);
    }

    /** Fetch newer content, if there is any, and merge it in. */
    async pull() {
        // With unsaved work the next save merges anyway.
        if (this.frozen || this.queue.dirty) return;
        try {
            const response = await fetch(`/api/board/${this.boardId}?since=${this.revision}`, { cache: 'no-store' });
            if (!response.ok) return;
            const data = await response.json();
            if (!data.unchanged) this.absorb(data);
        } catch {
            // Offline. The next check or save will catch up.
        }
    }

    /** Stop following the store and finish saving in the background. */
    close() {
        if (this.frozen) return;
        this.frozen = this.host.read();
        if (this.pullTimer) clearTimeout(this.pullTimer);
        if (this.queue.dirty) this.writeDraft();
        void this.queue.flush().finally(() => this.queue.dispose());
    }

    private content() {
        return this.frozen ?? this.host.read();
    }

    private absorb(remote: BoardContent & { revision: number }) {
        if (remote.revision < this.revision) return;
        const incoming = { layers: remote.layers ?? [], backgroundColor: remote.backgroundColor, bgPattern: remote.bgPattern };
        const current = this.content();
        const merged = mergeBoards(this.base, current, incoming);
        this.base = incoming;
        this.revision = remote.revision;
        if (this.frozen) this.frozen = merged;
        else this.host.write(merged, diffLayers(current.layers, merged.layers));
    }

    private async save(): Promise<SaveOutcome> {
        const content = this.content();
        const thumbnail = !this.frozen && Date.now() - this.lastThumbnailAt > THUMBNAIL_EVERY_MS ? this.host.thumbnail() : null;
        let response: Response;
        try {
            response = await fetch(`/api/board/${this.boardId}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ...content, baseRevision: this.revision, clientId: this.host.clientId, ...(thumbnail ? { thumbnail } : {}) }),
            });
        } catch {
            return 'offline';
        }
        if (response.ok) {
            const { revision } = await response.json();
            // A pull that finished meanwhile may already have moved us further ahead.
            if (revision > this.revision) {
                this.revision = revision;
                this.base = content;
            }
            if (thumbnail) this.lastThumbnailAt = Date.now();
            return 'saved';
        }
        const body = await response.json().catch(() => null);
        if (response.status === 409 && Number.isInteger(body?.revision)) {
            this.absorb(body);
            return 'again';
        }
        const outcome = outcomeForStatus(response.status);
        if (outcome === 'blocked' && !this.frozen) {
            this.host.onBlocked(response.status === 413
                ? 'This board is too large to save. Remove a few images or PDFs and try again.'
                : body?.error ?? 'This board could not be saved.');
        }
        return outcome;
    }

    private writeDraft() {
        if (!this.userId) return;
        void putDraft<Draft>(this.draftKey, this.userId, { revision: this.revision, base: this.base, content: this.content() });
    }

    private clearDraft() {
        if (this.draftTimer) clearTimeout(this.draftTimer);
        this.draftTimer = null;
        void deleteDraft(this.draftKey);
    }
}
