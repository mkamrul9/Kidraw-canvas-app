/** What one person can keep. Items in Trash count until they are deleted forever. */
export const MAX_NOTEBOOKS = 100;
export const MAX_PAGES = 500;

export type Usage = { notebooks: number; maxNotebooks: number; bytes: number; maxBytes: number };

/** From here on people are told that space is running out. */
export const NEARLY_FULL = 0.8;
export const isNearlyFull = ({ notebooks, maxNotebooks, bytes, maxBytes }: Usage) =>
    notebooks >= maxNotebooks * NEARLY_FULL || bytes >= maxBytes * NEARLY_FULL;

export function formatSize(bytes: number): string {
    const mb = bytes / 1_000_000;
    if (mb >= 1000) return `${+(mb / 1000).toFixed(1)} GB`;
    if (mb >= 10) return `${Math.round(mb)} MB`;
    return bytes > 0 ? `${Math.max(0.1, +mb.toFixed(1))} MB` : '0 MB';
}
