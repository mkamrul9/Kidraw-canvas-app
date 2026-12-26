import test from 'node:test';
import assert from 'node:assert';
import { SaveQueue, outcomeForStatus, type SaveOutcome, type SaveStatus } from '../save-queue.ts';

const settle = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };

function setup(t: test.TestContext, outcomes: (SaveOutcome | Promise<SaveOutcome>)[]) {
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
    const statuses: SaveStatus[] = [];
    let calls = 0;
    const queue = new SaveQueue({ save: async () => outcomes[calls++] ?? 'saved', onStatus: (s) => statuses.push(s) });
    return { queue, statuses, calls: () => calls, tick: async (ms: number) => { t.mock.timers.tick(ms); await settle(); } };
}

test('rapid changes become one save', async (t) => {
    const { queue, calls, tick, statuses } = setup(t, []);
    queue.touch(); queue.touch(); queue.touch();
    await tick(999); assert.strictEqual(calls(), 0);
    await tick(1); assert.strictEqual(calls(), 1);
    assert.strictEqual(statuses.at(-1), 'saved');
    assert.strictEqual(queue.dirty, false);
});

test('continuous editing still saves within the maximum delay', async (t) => {
    const { queue, calls, tick } = setup(t, []);
    for (let i = 0; i < 14; i++) { queue.touch(); await tick(500); }
    assert.ok(calls() >= 1);
});

test('a change made while saving is not reported as saved, and is sent next', async (t) => {
    let finish!: (o: SaveOutcome) => void;
    const { queue, calls, tick, statuses } = setup(t, [new Promise((r) => { finish = r; })]);
    queue.touch(); await tick(1000);
    queue.touch(); finish('saved'); await settle();
    assert.strictEqual(statuses.at(-1), 'unsaved');
    await tick(1000);
    assert.strictEqual(calls(), 2);
    assert.strictEqual(statuses.at(-1), 'saved');
});

test('offline saves retry with growing delays until they succeed', async (t) => {
    const { queue, calls, tick, statuses } = setup(t, ['offline', 'offline', 'saved']);
    queue.touch(); await tick(1000);
    assert.strictEqual(statuses.at(-1), 'offline');
    await tick(2000); assert.strictEqual(calls(), 2);
    await tick(2000); assert.strictEqual(calls(), 2);
    await tick(2000); assert.strictEqual(calls(), 3);
    assert.strictEqual(statuses.at(-1), 'saved');
});

test('a merge conflict resends immediately', async (t) => {
    const { queue, calls, tick, statuses } = setup(t, ['again', 'saved']);
    queue.touch(); await tick(1000);
    assert.strictEqual(calls(), 2);
    assert.strictEqual(statuses.at(-1), 'saved');
});

test('signed-out stops retrying but keeps the work marked unsaved', async (t) => {
    const { queue, calls, tick } = setup(t, ['signed-out']);
    queue.touch(); await tick(1000); await tick(60_000);
    assert.strictEqual(calls(), 1);
    assert.strictEqual(queue.dirty, true);
});

test('status codes map to the right behaviour', () => {
    assert.strictEqual(outcomeForStatus(401), 'signed-out');
    assert.strictEqual(outcomeForStatus(503), 'offline');
    assert.strictEqual(outcomeForStatus(429), 'offline');
    assert.strictEqual(outcomeForStatus(413), 'blocked');
});
