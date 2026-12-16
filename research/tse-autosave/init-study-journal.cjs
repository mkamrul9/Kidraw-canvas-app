// Initializes only the owner's private study board. It does not edit board content.
const { Client } = require('pg');
const { readFile } = require('node:fs/promises');
const { join } = require('node:path');

async function main() {
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  const id = '8311907f-519e-453b-9291-0474636dec16';
  await db.connect();
  try {
    await db.query('BEGIN');
    const board = await db.query('SELECT "isPublic", "authorId" IS NOT NULL AS owned FROM "Board" WHERE id = $1 FOR UPDATE', [id]);
    if (board.rowCount !== 1 || board.rows[0].isPublic || !board.rows[0].owned) throw new Error('Expected private owned study board');
    await db.query(await readFile(join(__dirname, 'study-autosave-schema.sql'), 'utf8'));
    const inserted = await db.query('INSERT INTO "StudyAutosave" ("boardId") VALUES ($1) ON CONFLICT ("boardId") DO NOTHING RETURNING version', [id]);
    await db.query('COMMIT');
    console.log(JSON.stringify({ initialized: true, created: inserted.rowCount === 1 }));
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    await db.end();
  }
}
main().catch(() => { console.error('Study journal setup failed'); process.exitCode = 1; });
