import type { Layer } from '../types';

export type BoardContent = { layers: Layer[]; backgroundColor: string; bgPattern: string };

/** Deep equality that ignores key order (Postgres jsonb reorders keys) and undefined fields. */
export function sameValue(a: unknown, b: unknown): boolean {
    if (a === b) return true;
    if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
    if (Array.isArray(a) !== Array.isArray(b)) return false;
    if (Array.isArray(a) && Array.isArray(b)) {
        return a.length === b.length && a.every((item, i) => sameValue(item, b[i]));
    }
    const left = a as Record<string, unknown>;
    const right = b as Record<string, unknown>;
    for (const key of new Set([...Object.keys(left), ...Object.keys(right)])) {
        if (!sameValue(left[key], right[key])) return false;
    }
    return true;
}

function mergeLayer(base: Layer | undefined, local: Layer, remote: Layer): Layer {
    if (!base) return local;
    const b = base as Record<string, unknown>;
    const l = local as Record<string, unknown>;
    const merged = { ...(remote as Record<string, unknown>) };
    for (const key of new Set([...Object.keys(b), ...Object.keys(l)])) {
        if (sameValue(b[key], l[key])) continue;
        if (l[key] === undefined) delete merged[key];
        else merged[key] = l[key];
    }
    return merged as Layer;
}

/**
 * Three-way merge. `base` is the last content both sides agreed on.
 * - Changes made on one side only are always kept.
 * - If both sides changed one shape, the fields each changed are combined; a field both changed
 *   takes the local value.
 * - A shape deleted on one side but edited on the other is kept, so work is never lost.
 */
export function mergeBoards(base: BoardContent, local: BoardContent, remote: BoardContent): BoardContent {
    const byId = (layers: Layer[]) => new Map(layers.map((layer) => [layer.id, layer]));
    const b = byId(base.layers);
    const l = byId(local.layers);
    const r = byId(remote.layers);

    const resolve = (id: string): Layer | undefined => {
        const before = b.get(id);
        const ours = l.get(id);
        const theirs = r.get(id);
        if (sameValue(ours, theirs)) return ours;
        if (sameValue(before, ours)) return theirs;
        if (sameValue(before, theirs)) return ours;
        if (!ours) return theirs;
        if (!theirs) return ours;
        return mergeLayer(before, ours, theirs);
    };

    const layers: Layer[] = [];
    for (const id of new Set([...r.keys(), ...l.keys()])) {
        const layer = resolve(id);
        if (layer) layers.push(layer);
    }
    const pick = <K extends 'backgroundColor' | 'bgPattern'>(key: K) => (local[key] === base[key] ? remote[key] : local[key]);
    return { layers, backgroundColor: pick('backgroundColor'), bgPattern: pick('bgPattern') };
}

export type LayerChanges = { upserts: Layer[]; removes: string[] };

/** What has to change to turn `from` into `to`. */
export function diffLayers(from: Layer[], to: Layer[]): LayerChanges {
    const before = new Map(from.map((layer) => [layer.id, layer]));
    const after = new Set(to.map((layer) => layer.id));
    return {
        upserts: to.filter((layer) => !sameValue(before.get(layer.id), layer)),
        removes: from.filter((layer) => !after.has(layer.id)).map((layer) => layer.id),
    };
}

export function applyChanges(layers: Layer[], { upserts, removes }: LayerChanges): Layer[] {
    if (!upserts.length && !removes.length) return layers;
    const changed = new Map(upserts.map((layer) => [layer.id, layer]));
    const removed = new Set(removes);
    const next: Layer[] = [];
    for (const layer of layers) {
        if (removed.has(layer.id)) continue;
        next.push(changed.get(layer.id) ?? layer);
        changed.delete(layer.id);
    }
    return [...next, ...changed.values()];
}
