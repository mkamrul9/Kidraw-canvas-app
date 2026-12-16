// Exercises the deployed study board with a temporary owner session and a synthetic stroke.
// The temporary session is removed in finally. No credentials or drawing content are logged.
const assert = require('node:assert/strict');
const { randomBytes, randomUUID } = require('node:crypto');
const { writeFile } = require('node:fs/promises');
const { pathToFileURL } = require('node:url');
const { Client } = require('pg');

async function main() {
  const [playwrightPath, executable, output, engine = 'chromium'] = process.argv.slice(2);
  if (!playwrightPath || !executable || !output || !process.env.DATABASE_URL) throw new Error('Missing input');
  if (!['chromium', 'firefox'].includes(engine)) throw new Error('Unsupported engine');
  const playwright = await import(pathToFileURL(playwrightPath));
  const id = '8311907f-519e-453b-9291-0474636dec16';
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  const sessionId = randomUUID();
  const token = randomBytes(32).toString('hex');
  let browser;
  let created = false;
  await db.connect();
  try {
    const board = await db.query('SELECT "authorId", "isPublic", jsonb_array_length(layers::jsonb) AS layers FROM "Board" WHERE id=$1', [id]);
    assert.equal(board.rowCount, 1);
    assert.equal(board.rows[0].isPublic, false);
    const initialLayers = board.rows[0].layers;
    await db.query('INSERT INTO "Session" (id, "sessionToken", "userId", expires) VALUES ($1,$2,$3,$4)',
      [sessionId, token, board.rows[0].authorId, new Date(Date.now() + 5 * 60 * 1000)]);
    created = true;
    browser = await playwright[engine].launch({ executablePath: executable, headless: true });
    const context = await browser.newContext({ viewport: { width: 1000, height: 750 } });
    await context.addCookies([{ name: '__Secure-next-auth.session-token', value: token,
      domain: 'kidraw-canvas-app.vercel.app', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
    let blocked = false;
    let hold = true;
    let release;
    let dispatched = false;
    await context.route(`**/api/board/${id}/journal`, async (route) => {
      if (route.request().method() === 'PUT' && hold) {
        dispatched = true;
        await new Promise((resolve) => { release = resolve; });
      }
      try { if (blocked) await route.abort(); else await route.continue(); } catch { /* closed page */ }
    });
    let page = await context.newPage();
    page.setDefaultTimeout(20000);
    const url = `https://kidraw-canvas-app.vercel.app/board/${id}`;
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.locator('svg.lucide-circle-check').waitFor({ state: 'visible' });
    await page.locator('svg.lucide-circle-check').hover();
    await page.getByRole('tooltip').getByText('Cloud synced', { exact: true }).waitFor();
    const started = performance.now();
    await page.mouse.move(180, 545);
    await page.mouse.down();
    await page.mouse.move(370, 570, { steps: 15 });
    await page.mouse.up();
    await page.waitForFunction(() => document.querySelector('svg.lucide-cloud.text-amber-400'));
    const localMs = performance.now() - started;
    for (let n = 0; n < 200 && !dispatched; n++) await new Promise((resolve) => setTimeout(resolve, 50));
    assert.ok(dispatched && release, 'upload was held after local commit');
    blocked = true;
    hold = false;
    release();
    await page.close();
    page = await context.newPage();
    page.setDefaultTimeout(20000);
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.querySelector('svg.lucide-cloud.text-amber-400'));
    const local = await page.evaluate((boardId) => new Promise((resolve, reject) => {
      const request = indexedDB.open('kidraw-study-journal', 1);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction('boards');
        const read = tx.objectStore('boards').get(boardId);
        tx.oncomplete = () => { resolve({ layers: read.result?.snapshot?.layers?.length, synced: read.result?.synced }); db.close(); };
        tx.onabort = () => reject(tx.error);
      };
    }), id);
    assert.equal(local.layers, initialLayers + 1);
    assert.equal(local.synced, false);
    blocked = false;
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await page.locator('svg.lucide-circle-check').waitFor({ state: 'visible' });
    await page.locator('svg.lucide-circle-check').hover();
    await page.getByRole('tooltip').getByText('Cloud synced', { exact: true }).waitFor();
    const server = await db.query(`SELECT s.version, jsonb_array_length(b.layers::jsonb) AS layers,
      (s."lastPayload"->'layers' = b.layers::jsonb) AS matches FROM "StudyAutosave" s
      JOIN "Board" b ON b.id=s."boardId" WHERE s."boardId"=$1`, [id]);
    assert.equal(server.rows[0].layers, initialLayers + 1);
    assert.equal(server.rows[0].matches, true);
    const record = { scenario: 'live device-journal interrupted-upload recovery', engine, browser: browser.version(),
      initialLayers, recoveredLocalLayers: local.layers, serverLayers: server.rows[0].layers,
      localConfirmationMs: localMs, interruptedUploadHeld: true, offlineJournalRecovery: true,
      cloudSyncedAfterReconnect: true, serverReceiptMatches: true, finalVersion: server.rows[0].version };
    await writeFile(output, JSON.stringify(record, null, 2) + '\n');
    console.log(JSON.stringify(record));
    await context.close();
  } finally {
    await browser?.close();
    if (created) await db.query('DELETE FROM "Session" WHERE id=$1', [sessionId]);
    await db.end();
  }
}
main().catch((error) => { console.error('Live journal browser test failed:', error.message); process.exitCode = 1; });
