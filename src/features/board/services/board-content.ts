import { safeUrl } from '../../../shared/lib/safe-url.ts';

export const MAX_BOARD_BYTES = 4_000_000; // Vercel rejects request bodies over 4.5 MB
export const MAX_LAYERS = 20_000;
export const BG_PATTERNS = ['solid', 'dotted', 'grid'] as const;

/** Checks the shape of incoming layers and removes links that could run script. Returns null if invalid. */
export function cleanLayers(value: unknown): Record<string, unknown>[] | null {
    if (!Array.isArray(value) || value.length > MAX_LAYERS) return null;
    const ids = new Set<string>();
    const layers: Record<string, unknown>[] = [];
    for (const item of value) {
        if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
        const layer = item as Record<string, unknown>;
        if (typeof layer.id !== 'string' || typeof layer.type !== 'string') return null;
        if (typeof layer.x !== 'number' || typeof layer.y !== 'number') return null;
        if (ids.has(layer.id)) continue;
        ids.add(layer.id);
        const next = { ...layer };
        if (next.link) next.link = safeUrl(next.link) ?? undefined;
        if (next.embedUrl) next.embedUrl = safeUrl(next.embedUrl, ['http:', 'https:']) ?? '';
        layers.push(next);
    }
    return layers;
}

export const isColor = (value: unknown): value is string =>
    typeof value === 'string' && (value === 'transparent' || /^#[0-9a-f]{3,8}$/i.test(value));

export const isThumbnail = (value: unknown): value is string =>
    typeof value === 'string' && value.length < 600_000 && /^data:image\/(png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(value);
