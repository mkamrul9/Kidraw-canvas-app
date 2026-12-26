import test from 'node:test';
import assert from 'node:assert';
import { applyChanges, diffLayers, mergeBoards, sameValue, type BoardContent } from '../board-merge.ts';
import type { Layer } from '../../types.ts';

const layer = (id: string, extra: Partial<Layer> = {}): Layer =>
    ({ id, type: 'rectangle', x: 0, y: 0, width: 10, height: 10, fill: '#000', ...extra });
const board = (...layers: Layer[]): BoardContent => ({ layers, backgroundColor: '#fff', bgPattern: 'dotted' });
const ids = (b: BoardContent) => b.layers.map((l) => l.id);

test('shapes added by two people are both kept', () => {
    const merged = mergeBoards(board(layer('a')), board(layer('a'), layer('mine')), board(layer('a'), layer('theirs')));
    assert.deepStrictEqual(ids(merged), ['a', 'theirs', 'mine']);
});

test('different fields of one shape are combined, and the same field keeps the local value', () => {
    const merged = mergeBoards(board(layer('a')), board(layer('a', { x: 5, fill: '#111' })), board(layer('a', { text: 'hi', fill: '#222' })));
    assert.strictEqual(merged.layers[0].x, 5);
    assert.strictEqual(merged.layers[0].text, 'hi');
    assert.strictEqual(merged.layers[0].fill, '#111');
});

test('a deletion applies unless the other side edited the shape', () => {
    const base = board(layer('a'), layer('b'));
    assert.deepStrictEqual(ids(mergeBoards(base, board(layer('b')), base)), ['b']);
    assert.deepStrictEqual(ids(mergeBoards(base, base, board(layer('b')))), ['b']);
    assert.deepStrictEqual(ids(mergeBoards(base, board(layer('b')), board(layer('a', { x: 9 }), layer('b')))), ['a', 'b']);
});

test('merging the same remote twice changes nothing (lost response, then retry)', () => {
    const base = board(layer('a'));
    const local = board(layer('a'), layer('mine'));
    const once = mergeBoards(base, local, local);
    assert.ok(sameValue(once, local));
});

test('key order and undefined fields do not count as changes', () => {
    assert.ok(sameValue({ a: 1, b: [1, { c: 2 }] }, { b: [1, { c: 2 }], a: 1, d: undefined }));
    assert.ok(!sameValue({ a: 1 }, { a: 2 }));
});

test('background follows whoever changed it', () => {
    const base = board();
    assert.strictEqual(mergeBoards(base, base, { ...base, backgroundColor: '#123456' }).backgroundColor, '#123456');
    assert.strictEqual(mergeBoards(base, { ...base, bgPattern: 'grid' }, base).bgPattern, 'grid');
});

test('diff then apply reproduces the target', () => {
    const from = [layer('a'), layer('b'), layer('c')];
    const to = [layer('a', { x: 3 }), layer('c'), layer('d')];
    const changes = diffLayers(from, to);
    assert.deepStrictEqual(changes.removes, ['b']);
    assert.deepStrictEqual(applyChanges(from, changes), to);
});
