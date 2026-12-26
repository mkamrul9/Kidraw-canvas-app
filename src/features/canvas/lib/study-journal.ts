import { mergeStudySnapshots, type Choice, type MergeIssue } from './study-merge';
import type { Layer } from '@/features/canvas/types';

export type StudySnapshot = { layers: Layer[]; backgroundColor: string };
export type StudyStatus = 'opening' | 'pending' | 'local' | 'synced' | 'conflict' | 'error';
type Entry = { operation: string; baseVersion: number; snapshot: StudySnapshot; synced: boolean; baseSnapshot?: StudySnapshot };
export type ConflictReview = { operation: string; version: number; local: StudySnapshot; cloud: StudySnapshot; base?: StudySnapshot; issues: MergeIssue[] };

function openJournal(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open('kidraw-study-journal', 1);
        request.onupgradeneeded = () => request.result.createObjectStore('boards');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

function readJournal(db: IDBDatabase, boardId: string): Promise<Entry | null> {
    return new Promise((resolve, reject) => {
        const tx = db.transaction('boards');
        const request = tx.objectStore('boards').get(boardId);
        tx.oncomplete = () => resolve(request.result ?? null);
        tx.onabort = () => reject(tx.error);
    });
}

function writeJournal(db: IDBDatabase, boardId: string, entry: Entry | null): Promise<void> {
    return new Promise((resolve, reject) => {
        const tx = db.transaction('boards', 'readwrite', { durability: 'strict' });
        const store = tx.objectStore('boards');
        if (entry) store.put(entry, boardId);
        else store.delete(boardId);
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error ?? new Error('Journal transaction aborted'));
    });
}

// One instance per open study board. The service rejects concurrent writers.
export class StudyJournal {
    private db!: IDBDatabase;
    private version = 0;
    private baseSnapshot: StudySnapshot | undefined;
    private latest: Entry | null = null;
    private saving = false;
    private blocked = false;
    private writes: Promise<void> = Promise.resolve();
    private committedOperation: string | null = null;
    private unlock: (() => void) | null = null;
    private closed = false;
    private activeRequest: AbortController | null = null;
    private readonly onOnline = () => { void this.sync(); };

    constructor(private readonly boardId: string, private readonly report: (status: StudyStatus) => void) {}

    async open(): Promise<StudySnapshot> {
        this.report('opening');
        if (!navigator.locks) throw new Error('Study journal requires browser locking');
        const acquired = Promise.withResolvers<boolean>();
        const held = Promise.withResolvers<void>();
        this.unlock = held.resolve;
        void navigator.locks.request(`kidraw-study-${this.boardId}`, { ifAvailable: true }, async (lock) => {
            acquired.resolve(Boolean(lock));
            if (lock) await held.promise;
        }).catch(acquired.reject);
        if (!await acquired.promise) throw new Error('Study board is already open in another tab');
        if (this.closed) throw new Error('Study journal was closed');
        window.addEventListener('online', this.onOnline);
        this.db = await openJournal();
        if (this.closed) { this.db.close(); throw new Error('Study journal was closed'); }
        const local = await readJournal(this.db, this.boardId);
        let response: Response;
        try {
            response = await fetch(`/api/board/${this.boardId}/journal`, { cache: 'no-store' });
        } catch (error) {
            if (!local) throw error;
            this.latest = local.synced ? null : local;
            this.version = local.baseVersion;
            this.baseSnapshot = local.synced ? structuredClone(local.snapshot) : local.baseSnapshot;
            this.committedOperation = local.operation;
            this.report('local');
            return local.snapshot;
        }
        if (!response.ok) throw new Error('Study board unavailable');
        const remote = await response.json() as { version: number; operation: string | null; snapshot: StudySnapshot };
        this.version = remote.version;
        this.baseSnapshot = structuredClone(remote.snapshot);
        if (!local) {
            await writeJournal(this.db, this.boardId, { operation: remote.operation ?? '', baseVersion: remote.version,
                snapshot: remote.snapshot, synced: true });
            this.report('synced');
            return remote.snapshot;
        }
        if (local.synced || local.operation === remote.operation) {
            await writeJournal(this.db, this.boardId, { operation: remote.operation ?? '', baseVersion: remote.version,
                snapshot: remote.snapshot, synced: true });
            this.report('synced');
            return remote.snapshot;
        }
        this.latest = local;
        this.baseSnapshot = local.baseSnapshot ?? (local.baseVersion === remote.version ? remote.snapshot : undefined);
        this.committedOperation = local.operation;
        if (local.baseVersion !== remote.version) {
            this.blocked = true;
            this.report('conflict');
        } else {
            this.report('local');
            void this.sync();
        }
        return local.snapshot;
    }

    save(snapshot: StudySnapshot): void {
        if (this.closed) return;
        const entry: Entry = { operation: crypto.randomUUID(), baseVersion: this.blocked && this.latest ? this.latest.baseVersion : this.version,
            snapshot: structuredClone(snapshot), synced: false, baseSnapshot: this.blocked ? this.latest?.baseSnapshot : this.baseSnapshot };
        this.latest = entry;
        this.report('pending');
        this.writes = this.writes.then(async () => {
            // A newer edit subsumes this complete snapshot.
            if (this.latest !== entry) return;
            if (!this.blocked) { entry.baseVersion = this.version; entry.baseSnapshot = this.baseSnapshot; }
            await writeJournal(this.db, this.boardId, entry);
            this.committedOperation = entry.operation;
            if (this.latest === entry) this.report(this.blocked ? 'conflict' : 'local');
            void this.sync();
        }).catch(() => { this.blocked = true; this.report('error'); });
    }

    private async sync(): Promise<void> {
        if (this.closed || this.saving || this.blocked || !this.latest) return;
        this.saving = true;
        try {
            while (this.latest && !this.blocked) {
                await this.writes;
                const entry = this.latest;
                if (!entry || this.blocked) break;
                this.activeRequest = new AbortController();
                const response = await fetch(`/api/board/${this.boardId}/journal`, {
                    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(entry),
                    signal: this.activeRequest.signal,
                });
                this.activeRequest = null;
                if (this.closed) break;
                if (response.status === 409) { this.blocked = true; this.report('conflict'); break; }
                if (!response.ok) { this.report(this.latest?.operation === this.committedOperation ? 'local' : 'pending'); break; }
                const receipt = await response.json() as { ok: boolean; version: number };
                if (!receipt.ok || receipt.version !== entry.baseVersion + 1) {
                    this.blocked = true; this.report('error'); break;
                }
                this.version = receipt.version;
                this.baseSnapshot = structuredClone(entry.snapshot);
                this.writes = this.writes.then(async () => {
                    if (this.latest === entry) {
                        await writeJournal(this.db, this.boardId, { ...entry, baseVersion: this.version, synced: true });
                        if (this.latest === entry) { this.latest = null; this.committedOperation = null; this.report('synced'); }
                    } else if (this.latest) {
                        const pending = this.latest;
                        pending.baseVersion = this.version;
                        pending.baseSnapshot = this.baseSnapshot;
                        await writeJournal(this.db, this.boardId, pending);
                        this.committedOperation = pending.operation;
                        this.report(this.latest === pending ? 'local' : 'pending');
                    }
                });
                await this.writes;
            }
        } catch {
            this.report(this.latest?.operation === this.committedOperation ? 'local' : 'pending');
        } finally {
            this.saving = false;
        }
    }

    async reviewConflict(): Promise<ConflictReview> {
        await this.writes;
        if (!this.blocked || !this.latest || this.closed) throw new Error('No conflict to review');
        const entry = this.latest;
        const response = await fetch(`/api/board/${this.boardId}/journal`, { cache: 'no-store' });
        if (!response.ok) throw new Error('Could not read the cloud board');
        const remote = await response.json() as { version: number; snapshot: StudySnapshot };
        if (this.latest !== entry || this.closed) throw new Error('Board changed. Open the review again.');
        const merge = mergeStudySnapshots(entry.baseSnapshot, entry.snapshot, remote.snapshot);
        return { operation: entry.operation, version: remote.version, local: structuredClone(entry.snapshot),
            cloud: remote.snapshot, base: entry.baseSnapshot, issues: merge.issues };
    }

    async resolveConflict(review: ConflictReview, choices: Record<string, Choice>): Promise<StudySnapshot> {
        await this.writes;
        if (!this.blocked || this.closed || this.latest?.operation !== review.operation) {
            throw new Error('Local board changed. Open the review again.');
        }
        const merged = mergeStudySnapshots(review.base, review.local, review.cloud, choices);
        if (merged.issues.some(issue => !choices[issue.key])) throw new Error('Choose a version for every conflict.');
        const response = await fetch(`/api/board/${this.boardId}/journal`, { cache: 'no-store' });
        if (!response.ok) throw new Error('Could not read the cloud board');
        const remote = await response.json() as { version: number; snapshot: StudySnapshot };
        if (remote.version !== review.version || this.latest?.operation !== review.operation || this.closed) {
            throw new Error('Board changed. Open the review again.');
        }
        this.version = remote.version;
        this.baseSnapshot = structuredClone(remote.snapshot);
        this.blocked = false;
        this.save(merged.snapshot);
        return merged.snapshot;
    }

    close(): void {
        this.closed = true;
        window.removeEventListener('online', this.onOnline);
        this.activeRequest?.abort();
        void this.writes.finally(() => {
            this.db?.close();
            this.unlock?.();
            this.unlock = null;
        });
    }
}
