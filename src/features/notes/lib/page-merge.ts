import type { PageContent, Stroke } from '../types';

/** The database returns object keys in its own order, so compare with sorted keys. */
const key = (value: unknown): string =>
    JSON.stringify(value, (_, item) =>
        item && typeof item === 'object' && !Array.isArray(item) ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => (a < b ? -1 : 1))) : item
    ) ?? '';
const same = (a: unknown, b: unknown) => a === b || key(a) === key(b);
type Doc = PageContent['content'];

/** Three-way merge by stroke: both sides keep what they drew, erased or moved. */
export function mergeStrokes(base: Stroke[], local: Stroke[], remote: Stroke[]): Stroke[] {
    const before = new Map(base.map((stroke) => [stroke.id, stroke]));
    const mine = new Map(local.map((stroke) => [stroke.id, stroke]));
    const theirs = new Set(remote.map((stroke) => stroke.id));
    const changedHere = (stroke: Stroke) => {
        const old = before.get(stroke.id);
        return !old || !same(old, stroke);
    };
    const merged = remote.flatMap((stroke) => {
        const own = mine.get(stroke.id);
        if (!own) return before.has(stroke.id) ? [] : [stroke];
        return changedHere(own) ? [own] : [stroke];
    });
    return [...merged, ...local.filter((stroke) => !theirs.has(stroke.id) && changedHere(stroke))];
}

/**
 * Text edited in two places at once: keep the saved text and add the paragraphs that were
 * only written here. A repeated line is easy to delete; a lost one cannot be brought back.
 */
export function mergeText(base: Doc, local: Doc, remote: Doc): Doc {
    if (same(local, base) || same(local, remote)) return remote;
    if (same(remote, base)) return local;
    const known = new Set([...(base?.content ?? []), ...(remote?.content ?? [])].map(key));
    const added = (local?.content ?? []).filter((block) => block.content?.length && !known.has(key(block)));
    return { type: 'doc', content: [...(remote?.content ?? []), ...added] };
}

export function mergePages(base: PageContent, local: PageContent, remote: PageContent): PageContent {
    return {
        content: mergeText(base.content, local.content, remote.content),
        strokes: mergeStrokes(base.strokes, local.strokes, remote.strokes),
        paper: local.paper !== base.paper ? local.paper : remote.paper,
    };
}

export const samePage = (a: PageContent, b: PageContent) => a.paper === b.paper && same(a.content, b.content) && same(a.strokes, b.strokes);
