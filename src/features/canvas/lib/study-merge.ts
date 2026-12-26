import type { Layer } from '@/features/canvas/types';
import type { StudySnapshot } from './study-journal';

export type Choice = 'local' | 'cloud';
export type MergeIssue = { key: string; label: string };
export type MergeResult = { snapshot: StudySnapshot; issues: MergeIssue[] };

function canonical(value: unknown): string {
    if (value === undefined) return 'undefined';
    if (value === null || typeof value !== 'object') return JSON.stringify(value);
    if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
    const object = value as Record<string, unknown>;
    return '{' + Object.keys(object).filter(key => object[key] !== undefined).sort().map(key => JSON.stringify(key) + ':' + canonical(object[key])).join(',') + '}';
}

// Layers are atomic. Concurrent changes to the same layer require a choice.
export function mergeStudySnapshots(base: StudySnapshot | undefined, local: StudySnapshot, cloud: StudySnapshot,
    choices: Record<string, Choice> = {}): MergeResult {
    const issues: MergeIssue[] = [];
    const pick = <T,>(key: string, label: string, before: T, ours: T, theirs: T): T => {
        if (canonical(ours) === canonical(theirs)) return ours;
        if (canonical(ours) === canonical(before)) return theirs;
        if (canonical(theirs) === canonical(before)) return ours;
        issues.push({ key, label });
        return choices[key] === 'cloud' ? theirs : ours;
    };
    const valid = (layers: Layer[]) => new Set(layers.map(layer => layer.id)).size === layers.length;
    if (!base || !valid(base.layers) || !valid(local.layers) || !valid(cloud.layers)) {
        return { snapshot: choices.document === 'cloud' ? cloud : local,
            issues: [{ key: 'document', label: 'Whole board (common base unavailable or duplicate layer IDs)' }] };
    }
    const map = (snapshot: StudySnapshot) => new Map(snapshot.layers.map(layer => [layer.id, layer]));
    const b = map(base), l = map(local), c = map(cloud);
    const ids = new Set([...b.keys(), ...l.keys(), ...c.keys()]);
    const merged = new Map<string, Layer>();
    for (const id of ids) {
        const layer = pick('layer:' + id, 'Layer ' + id, b.get(id), l.get(id), c.get(id));
        if (layer) merged.set(id, layer);
    }
    // Compare relative order of surviving common layers. New layers follow cloud order,
    // then local-only layers. Concurrent incompatible reorderings need a choice.
    const common = new Set([...b.keys()].filter(id => l.has(id) && c.has(id) && merged.has(id)));
    const order = (s: StudySnapshot) => s.layers.map(x => x.id).filter(id => common.has(id));
    const chosen = pick('order', 'Layer order', order(base), order(local), order(cloud));
    let preferred = choices.order === 'local' && issues.some(x => x.key === 'order') ? local :
        canonical(chosen) === canonical(order(local)) && canonical(order(local)) !== canonical(order(cloud)) ? local : cloud;
    const buildOrder = (first: StudySnapshot) => {
        const all = [...first.layers.map(x => x.id), ...cloud.layers.map(x => x.id), ...local.layers.map(x => x.id)];
        const seen = new Set<string>();
        return all.filter(id => {
            if (seen.has(id) || !merged.has(id)) return false;
            seen.add(id);
            return true;
        });
    };
    let mergedOrder = buildOrder(preferred);
    const preservesInsertionOrder = (side: StudySnapshot) => {
        const sideOrder = side.layers.map(layer => layer.id).filter(id => merged.has(id));
        const positions = new Map(mergedOrder.map((id, index) => [id, index]));
        let maximum = -1;
        let maximumInserted = -1;
        for (const id of sideOrder) {
            const position = positions.get(id)!;
            const inserted = !b.has(id);
            if ((inserted ? maximum : maximumInserted) > position) return false;
            maximum = Math.max(maximum, position);
            if (inserted) maximumInserted = Math.max(maximumInserted, position);
        }
        return true;
    };
    // Newly inserted layers can carry a stacking position that the other side
    // does not know. Ask before changing any surviving layer's relative order.
    if ((!preservesInsertionOrder(local) || !preservesInsertionOrder(cloud)) && !issues.some(issue => issue.key === 'order')) {
        issues.push({ key: 'order', label: 'Layer order' });
    }
    if (issues.some(issue => issue.key === 'order')) {
        preferred = choices.order === 'local' ? local : cloud;
        mergedOrder = buildOrder(preferred);
    }
    const layers = mergedOrder.map(id => merged.get(id)!);
    return { snapshot: { layers, backgroundColor: pick('background', 'Background color',
        base.backgroundColor, local.backgroundColor, cloud.backgroundColor) }, issues };
}
