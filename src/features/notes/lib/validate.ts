import { safeUrl } from '../../../shared/lib/safe-url.ts';

const MAX_STROKES = 10_000;
const MAX_POINTS = 30_000;
const MAX_DEPTH = 30;

type JsonObject = Record<string, unknown>;
const isObject = (value: unknown): value is JsonObject => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

/** Returns well-formed strokes, or null when the input is not a list of strokes. */
export function cleanStrokes(value: unknown): JsonObject[] | null {
    if (!Array.isArray(value) || value.length > MAX_STROKES) return null;
    const strokes: JsonObject[] = [];
    for (const item of value) {
        if (!isObject(item)) return null;
        const { id, tool, color, size, points } = item;
        if (typeof id !== 'string' || id.length > 64) return null;
        if (tool !== 'pen' && tool !== 'highlighter') return null;
        if (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color)) return null;
        if (typeof size !== 'number' || !(size > 0 && size <= 100)) return null;
        if (!Array.isArray(points) || points.length % 3 !== 0 || points.length > MAX_POINTS) return null;
        if (!points.every((point) => typeof point === 'number' && Number.isFinite(point))) return null;
        strokes.push({ id, tool, color, size, points });
    }
    return strokes;
}

/** Checks a Tiptap document, dropping unsafe links. Unknown node types are ignored by the editor. */
export function cleanDocument(value: unknown): JsonObject | null | undefined {
    if (value === null) return null;
    if (!isObject(value) || value.type !== 'doc') return undefined;
    const visit = (node: JsonObject, depth: number): JsonObject | null => {
        if (typeof node.type !== 'string' || depth > MAX_DEPTH) return null;
        const next: JsonObject = { type: node.type };
        if (typeof node.text === 'string') next.text = node.text;
        if (isObject(node.attrs)) next.attrs = node.attrs;
        if (Array.isArray(node.marks)) {
            next.marks = node.marks.filter(
                (mark) => isObject(mark) && typeof mark.type === 'string' &&
                    (mark.type !== 'link' || (isObject(mark.attrs) && safeUrl(mark.attrs.href)))
            );
        }
        if (Array.isArray(node.content)) {
            next.content = node.content.map((child) => (isObject(child) ? visit(child, depth + 1) : null)).filter(Boolean);
        }
        return next;
    };
    return visit(value, 0) ?? undefined;
}

/** Text of a document, for search and previews. */
export function documentText(node: unknown): string {
    if (!isObject(node)) return '';
    if (typeof node.text === 'string') return node.text;
    if (node.type === 'hardBreak') return '\n';
    if (!Array.isArray(node.content)) return '';
    const isBlockList = node.content.some((child) => isObject(child) && child.type !== 'text' && child.type !== 'hardBreak');
    return node.content.map(documentText).join(isBlockList ? '\n' : '');
}
