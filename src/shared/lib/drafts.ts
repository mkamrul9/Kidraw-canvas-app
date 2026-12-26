// Unsaved work, kept in this browser until the server confirms it. Drafts are tied to the
// account that made them and disappear once saved.
const DB_NAME = 'kidraw-drafts';
const STORE = 'drafts';
const MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;

type Stored<T> = { userId: string; at: number; value: T };

let opening: Promise<IDBDatabase> | null = null;
function open(): Promise<IDBDatabase> {
    return (opening ??= new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, 1);
        request.onupgradeneeded = () => request.result.createObjectStore(STORE);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    }).catch((error) => {
        opening = null;
        throw error;
    }));
}

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
    try {
        const db = await open();
        return await new Promise<T>((resolve, reject) => {
            const tx = db.transaction(STORE, mode);
            const request = action(tx.objectStore(STORE));
            tx.oncomplete = () => resolve(request.result);
            tx.onabort = () => reject(tx.error);
            tx.onerror = () => reject(tx.error);
        });
    } catch (error) {
        // Private browsing or a full disk: autosave still works, only recovery is lost.
        console.warn('Draft storage unavailable', error);
        return null;
    }
}

export const putDraft = <T>(key: string, userId: string, value: T) =>
    run('readwrite', (store) => store.put({ userId, at: Date.now(), value } satisfies Stored<T>, key));

export async function getDraft<T>(key: string, userId: string): Promise<T | null> {
    const stored = (await run('readonly', (store) => store.get(key))) as Stored<T> | null | undefined;
    if (!stored || stored.userId !== userId || Date.now() - stored.at > MAX_AGE_MS) return null;
    return stored.value;
}

export const deleteDraft = (key: string) => run('readwrite', (store) => store.delete(key));
