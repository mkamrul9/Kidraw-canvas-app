import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatSize, isNearlyFull } from '../../limits.ts';

test('sizes read naturally', () => {
    assert.deepEqual([0, 4_000, 2_340_000, 48_600_000, 100_000_000, 2_500_000_000].map(formatSize), ['0 MB', '0.1 MB', '2.3 MB', '49 MB', '100 MB', '2.5 GB']);
});

test('warns when either notebooks or space run out', () => {
    const usage = { notebooks: 3, maxNotebooks: 100, bytes: 10, maxBytes: 100 };
    assert.equal(isNearlyFull(usage), false);
    assert.equal(isNearlyFull({ ...usage, bytes: 80 }), true);
    assert.equal(isNearlyFull({ ...usage, notebooks: 80 }), true);
});
