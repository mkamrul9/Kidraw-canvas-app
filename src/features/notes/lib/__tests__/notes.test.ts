import assert from 'node:assert/strict';
import test from 'node:test';
import type { PageContent, Stroke } from '../../types.ts';
import { addPoint, moveStroke, strokePath, strokesInLasso, touchesStroke } from '../ink.ts';
import { mergePages, mergeStrokes, mergeText } from '../page-merge.ts';
import { cleanDocument, cleanStrokes, documentText } from '../validate.ts';

const stroke = (id: string, points = [0, 0, 0.5, 100, 0, 0.5], extra: Partial<Stroke> = {}): Stroke => ({ id, tool: 'pen', color: '#000000', size: 4, points, ...extra });
const doc = (...lines: string[]) => ({ type: 'doc', content: lines.map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })) });

test('two devices drawing on one page keep every stroke', () => {
    const base = [stroke('a'), stroke('b')];
    const merged = mergeStrokes(base, [...base, stroke('mine')], [...base, stroke('theirs')]);
    assert.deepEqual(merged.map((item) => item.id), ['a', 'b', 'theirs', 'mine']);
});

test('strokes erased on either side stay erased', () => {
    const base = [stroke('a'), stroke('b'), stroke('c')];
    assert.deepEqual(mergeStrokes(base, [base[1], base[2]], [base[0], base[1]]).map((item) => item.id), ['b']);
});

test('a stroke moved here wins over the unchanged saved one', () => {
    const base = [stroke('a')];
    const moved = moveStroke(base[0], 10, 5);
    assert.deepEqual(mergeStrokes(base, [moved], [stroke('a')]), [moved]);
    assert.deepEqual(moved.points, [10, 5, 0.5, 110, 5, 0.5]);
});

test('text typed in two places is never lost', () => {
    const base = doc('Shared');
    assert.equal(documentText(mergeText(base, doc('Shared', 'Mine'), doc('Shared', 'Theirs'))), 'Shared\nTheirs\nMine');
    assert.deepEqual(mergeText(base, base, doc('Theirs')), doc('Theirs'));
    assert.deepEqual(mergeText(base, doc('Mine'), base), doc('Mine'));
});

test('the key order the database returns is not a change', () => {
    const reordered = { content: doc('Shared').content.map(({ type, content }) => ({ content, type })), type: 'doc' };
    assert.deepEqual(mergeText(doc('Shared'), doc('Shared, edited'), reordered), doc('Shared, edited'));
});

test('a paper change survives a merge', () => {
    const page = (paper: PageContent['paper']): PageContent => ({ content: null, strokes: [], paper });
    assert.equal(mergePages(page('lined'), page('grid'), page('lined')).paper, 'grid');
    assert.equal(mergePages(page('lined'), page('lined'), page('dotted')).paper, 'dotted');
});

test('the eraser hits the line between two samples but not the space beside it', () => {
    assert.equal(touchesStroke(stroke('a'), { x: 50, y: 3 }, 5), true);
    assert.equal(touchesStroke(stroke('a'), { x: 50, y: 30 }, 5), false);
});

test('the lasso takes strokes that are mostly inside it', () => {
    const square = [{ x: -10, y: -10 }, { x: 60, y: -10 }, { x: 60, y: 60 }, { x: -10, y: 60 }];
    const inside = stroke('in', [0, 0, 0.5, 20, 20, 0.5]);
    const outside = stroke('out', [50, 0, 0.5, 100, 0, 0.5, 200, 0, 0.5]);
    assert.deepEqual(strokesInLasso([inside, outside], square), ['in']);
});

test('strokes and single dots produce a drawable path', () => {
    assert.match(strokePath(stroke('a')), /^M[\d.-]+ [\d.-]+Q.*Z$/);
    assert.match(strokePath(stroke('dot', [5, 5, 0.5])), /^M/);
});

test('samples that hardly move are skipped', () => {
    const points: number[] = [];
    assert.equal(addPoint(points, 1, 1, 0.5), true);
    assert.equal(addPoint(points, 1.1, 1.1, 0.5), false);
    assert.equal(points.length, 3);
});

test('malformed strokes are refused', () => {
    assert.equal(cleanStrokes([{ ...stroke('a'), points: [1, 2] }]), null);
    assert.equal(cleanStrokes([{ ...stroke('a'), color: 'url(javascript:1)' }]), null);
    assert.equal(cleanStrokes([{ ...stroke('a'), points: [1, 2, Number.NaN] }]), null);
    assert.equal(cleanStrokes('x'), null);
    assert.deepEqual(cleanStrokes([{ ...stroke('a'), extra: 1 }]), [stroke('a')]);
});

test('unsafe links are removed from documents, their text stays', () => {
    const link = (href: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'x', marks: [{ type: 'link', attrs: { href } }] }] }] });
    assert.deepEqual(cleanDocument(link('javascript:alert(1)')), { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'x', marks: [] }] }] });
    assert.deepEqual(cleanDocument(link('https://example.com/')), link('https://example.com/'));
    assert.equal(cleanDocument({ type: 'paragraph' }), undefined);
    assert.equal(cleanDocument(null), null);
});
