// A short-lived owner session is created for the private study-board endpoint.
// The test resends the existing snapshot and never records credentials or drawing data.
const assert = require('node:assert/strict');
const { randomBytes, randomUUID } = require('node:crypto');
const { writeFile } = require('node:fs/promises');
const { Client } = require('pg');

async function main() {
  const output = process.argv[2];
  if (!output || !process.env.DATABASE_URL) throw new Error('Output path and DATABASE_URL required');
  const id = '8311907f-519e-453b-9291-0474636dec16';
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  const sessionId = randomUUID();
  const token = randomBytes(32).toString('hex');
  await db.connect();
  let created = false;
  try {
    const board = await db.query('SELECT "authorId", "isPublic" FROM "Board" WHERE id = $1', [id]);
    assert.equal(board.rowCount, 1);
    assert.equal(board.rows[0].isPublic, false);
    assert.ok(board.rows[0].authorId);
    await db.query('INSERT INTO "Session" (id, "sessionToken", "userId", expires) VALUES ($1, $2, $3, $4)',
      [sessionId, token, board.rows[0].authorId, new Date(Date.now() + 5 * 60 * 1000)]);
    created = true;
    const endpoint = `https://kidraw-canvas-app.vercel.app/api/board/${id}/journal`;
    const headers = { Cookie: `__Secure-next-auth.session-token=${token}`, 'Content-Type': 'application/json' };
    const legacy = await fetch(`https://kidraw-canvas-app.vercel.app/api/board/${id}`, {
      method: 'POST', headers, body: JSON.stringify({ layers: [], backgroundColor: '#ffffff' }),
    });
    assert.equal(legacy.status, 409);
    const get = await fetch(endpoint, { headers });
    assert.equal(get.status, 200);
    const current = await get.json();
    const operation = randomUUID();
    const body = { baseVersion: current.version, operation, snapshot: current.snapshot };
    const send = (value) => fetch(endpoint, { method: 'PUT', headers, body: JSON.stringify(value) });
    const first = await send(body);
    assert.equal(first.status, 200);
    const receipt = await first.json();
    assert.equal(receipt.version, current.version + 1);
    const retry = await send(body);
    assert.equal(retry.status, 200);
    const retried = await retry.json();
    assert.equal(retried.version, receipt.version);
    const stale = await send({ ...body, operation: randomUUID() });
    assert.equal(stale.status, 409);
    const after = await fetch(endpoint, { headers });
    assert.equal(after.status, 200);
    const final = await after.json();
    assert.equal(final.version, receipt.version);
    assert.deepEqual(final.snapshot, current.snapshot);
    const competing = await Promise.all([send({ ...body, baseVersion: final.version, operation: randomUUID() }),
      send({ ...body, baseVersion: final.version, operation: randomUUID() })]);
    assert.deepEqual(competing.map((response) => response.status).sort(), [200, 409]);
    const readback = await fetch(endpoint, { headers });
    assert.equal(readback.status, 200);
    const latest = await readback.json();
    assert.equal(latest.version, final.version + 1);
    assert.deepEqual(latest.snapshot, current.snapshot);
    const result = { scenario: 'live authenticated study-board endpoint', legacyStatus: legacy.status, initialVersion: current.version,
      acceptedStatus: first.status, retryStatus: retry.status, retryVersion: retried.version,
      staleStatus: stale.status, concurrentStatuses: competing.map((response) => response.status).sort(),
      finalVersion: latest.version, existingBoardContentPreserved: true };
    await writeFile(output, JSON.stringify(result, null, 2) + '\n');
    console.log(JSON.stringify(result));
  } finally {
    if (created) await db.query('DELETE FROM "Session" WHERE id = $1', [sessionId]);
    await db.end();
  }
}
main().catch((error) => { console.error('Live endpoint check failed:', error.message); process.exitCode = 1; });
