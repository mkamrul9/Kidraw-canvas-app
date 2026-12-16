// Exercises the study guard against the actual study board. Both contenders write
// the same existing content, so the board's drawing and background stay unchanged.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { writeFile } = require('node:fs/promises');
const { Client } = require('pg');

async function main() {
  const output = process.argv[2];
  if (!output || !process.env.DATABASE_URL) throw new Error('Output path and DATABASE_URL required');
  const id = '8311907f-519e-453b-9291-0474636dec16';
  const clients = [new Client({ connectionString: process.env.DATABASE_URL }), new Client({ connectionString: process.env.DATABASE_URL })];
  await Promise.all(clients.map((client) => client.connect()));
  try {
    const initial = await clients[0].query(`SELECT s.version, b.layers, b."backgroundColor" FROM "StudyAutosave" s
      JOIN "Board" b ON b.id = s."boardId" WHERE s."boardId" = $1`, [id]);
    assert.equal(initial.rowCount, 1);
    const { version, layers, backgroundColor } = initial.rows[0];
    const payload = JSON.stringify({ layers, backgroundColor });
    const operations = [randomUUID(), randomUUID()];
    async function contender(client, operation) {
      await client.query('BEGIN');
      try {
        const update = await client.query(`UPDATE "StudyAutosave" SET version = version + 1,
          "lastOperation" = $3, "lastPayload" = $4::jsonb WHERE "boardId" = $1 AND version = $2 RETURNING version`,
        [id, version, operation, payload]);
        if (update.rowCount) await client.query('UPDATE "Board" SET layers = $2::jsonb, "backgroundColor" = $3 WHERE id = $1', [id, JSON.stringify(layers), backgroundColor]);
        await client.query('COMMIT');
        return { accepted: update.rowCount === 1, operation, version: update.rows[0]?.version ?? null };
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
    }
    const outcomes = await Promise.all(clients.map((client, index) => contender(client, operations[index])));
    assert.equal(outcomes.filter((result) => result.accepted).length, 1);
    const winner = outcomes.find((result) => result.accepted);
    const after = await clients[0].query(`SELECT s.version, s."lastOperation" = $2 AS same_operation,
      s."lastPayload" = $3::jsonb AS same_payload, b.layers = $4::jsonb AS same_layers,
      b."backgroundColor" = $5 AS same_background FROM "StudyAutosave" s JOIN "Board" b ON b.id = s."boardId"
      WHERE s."boardId" = $1`, [id, winner.operation, payload, JSON.stringify(layers), backgroundColor]);
    assert.equal(after.rows[0].version, version + 1);
    assert.ok(after.rows[0].same_operation && after.rows[0].same_payload && after.rows[0].same_layers && after.rows[0].same_background);
    const result = { scenario: 'concurrent guarded writes to study board', beforeVersion: version,
      afterVersion: after.rows[0].version, attempted: 2, accepted: 1, rejected: 1,
      exactReceiptMatched: true, boardContentUnchanged: true };
    await writeFile(output, JSON.stringify(result, null, 2) + '\n');
    console.log(JSON.stringify(result));
  } finally {
    await Promise.all(clients.map((client) => client.end()));
  }
}
main().catch((error) => { console.error('Study guard concurrency test failed:', error.message); process.exitCode = 1; });
