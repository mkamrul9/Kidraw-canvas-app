export type SaveStatus = 'saved' | 'unsaved' | 'saving' | 'offline' | 'signed-out' | 'blocked';

/**
 * What one save attempt achieved:
 * - saved:      the server has what we sent
 * - again:      the server had newer content, it was merged locally, send the result now
 * - offline:    could not reach the server, keep trying
 * - signed-out / blocked: retrying cannot help until the person acts or edits again
 */
export type SaveOutcome = 'saved' | 'again' | 'offline' | 'signed-out' | 'blocked';

type Options = {
    save: () => Promise<SaveOutcome>;
    onStatus: (status: SaveStatus) => void;
    /** Wait this long after the last change... */
    delay?: number;
    /** ...but never hold a change back longer than this. */
    maxDelay?: number;
    retryBase?: number;
};

const MAX_IMMEDIATE_RETRIES = 8;
const MAX_RETRY_DELAY = 30_000;

/** Debounced, single-flight autosave with retry. Knows nothing about what is being saved. */
export class SaveQueue {
    private changes = 0;
    private savedChanges = 0;
    private firstUnsavedAt = 0;
    private timer: ReturnType<typeof setTimeout> | null = null;
    private running: Promise<void> | null = null;
    private failures = 0;
    private disposed = false;
    private readonly options: Required<Options>;

    constructor(options: Options) {
        this.options = { delay: 1000, maxDelay: 6000, retryBase: 2000, ...options };
    }

    get dirty() {
        return this.changes !== this.savedChanges;
    }

    /** Record that there is something new to save. */
    touch() {
        if (this.disposed) return;
        if (!this.dirty) this.firstUnsavedAt = Date.now();
        this.changes += 1;
        this.failures = 0;
        if (!this.running) this.options.onStatus('unsaved');
        const left = this.firstUnsavedAt + this.options.maxDelay - Date.now();
        this.schedule(Math.max(0, Math.min(this.options.delay, left)));
    }

    /** Save now if needed. Resolves when the current attempt is over. */
    flush(): Promise<void> {
        this.clearTimer();
        if (this.disposed || (!this.dirty && !this.running)) return Promise.resolve();
        return (this.running ??= this.run().finally(() => {
            this.running = null;
            // Changes made while the last request was in flight.
            if (!this.disposed && this.dirty && !this.timer && this.failures === 0) this.schedule(this.options.delay);
        }));
    }

    dispose() {
        this.disposed = true;
        this.clearTimer();
    }

    private async run() {
        for (let attempt = 0; attempt < MAX_IMMEDIATE_RETRIES && !this.disposed; attempt++) {
            const sending = this.changes;
            this.options.onStatus('saving');
            let outcome: SaveOutcome;
            try {
                outcome = await this.options.save();
            } catch (error) {
                console.error('Save failed', error);
                outcome = 'offline';
            }
            if (this.disposed) return;
            if (outcome === 'again') {
                // Spread out clients that keep colliding on the same document.
                if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, Math.random() * 100 * 2 ** attempt));
                continue;
            }
            if (outcome === 'saved') {
                this.failures = 0;
                this.savedChanges = sending;
                this.firstUnsavedAt = Date.now();
                this.options.onStatus(this.dirty ? 'unsaved' : 'saved');
                return;
            }
            this.failures += 1;
            this.options.onStatus(outcome);
            if (outcome === 'offline') this.retryLater();
            return;
        }
        if (this.disposed) return;
        this.failures += 1;
        this.options.onStatus('unsaved');
        this.retryLater();
    }

    private retryLater() {
        this.schedule(Math.min(MAX_RETRY_DELAY, this.options.retryBase * 2 ** (this.failures - 1)));
    }

    private schedule(delay: number) {
        this.clearTimer();
        this.timer = setTimeout(() => {
            this.timer = null;
            void this.flush();
        }, delay);
    }

    private clearTimer() {
        if (this.timer) clearTimeout(this.timer);
        this.timer = null;
    }
}

/** Maps a failed response to a save outcome. */
export function outcomeForStatus(status: number): SaveOutcome {
    if (status === 401) return 'signed-out';
    // Rate limits and server errors pass; other client errors will not fix themselves.
    if (status === 429 || status >= 500) return 'offline';
    return 'blocked';
}
