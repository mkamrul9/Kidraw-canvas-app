import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { writeFile } from 'node:fs/promises';
import { pathToFileURL, fileURLToPath } from 'node:url';

const [playwrightPath, executable, engine, output] = process.argv.slice(2);
assert.ok(playwrightPath && executable && output && ['chromium', 'firefox'].includes(engine));
const esbuild = await import(pathToFileURL(fileURLToPath(new URL('../../tmp/tse-benchmark/post/node_modules/esbuild/lib/main.js', import.meta.url))));
const build = await esbuild.build({ entryPoints: [fileURLToPath(new URL('study-journal-fixture.fixture', import.meta.url))],
  bundle: true, format: 'esm', platform: 'browser', loader: { '.fixture': 'ts' }, write: false });
const script = build.outputFiles[0].contents;
const server = createServer((request, response) => {
  if (request.url === '/fixture.js') { response.writeHead(200, { 'Content-Type': 'text/javascript' }); response.end(script); return; }
  response.writeHead(200, { 'Content-Type': 'text/html' });
  response.end('<output id="status"></output><output id="content"></output><script type="module" src="/fixture.js"></script>');
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const playwright = await import(pathToFileURL(playwrightPath));
const browser = await playwright[engine].launch({ executablePath: executable, headless: true });
const evidence = [];
try {
  const context = await browser.newContext();
  const page = await context.newPage();
  let remote = { version: 0, operation: null, snapshot: { layers: [], backgroundColor: '#ffffff' } };
  let offline = false;
  let gate = null;
  let holdFirst = true;
  let loseReply = false;
  let forceConflict = false;
  await context.route('**/api/board/test-board/journal', async (route) => {
    if (offline) return route.abort();
    if (route.request().method() === 'GET') return route.fulfill({ json: remote });
    const body = route.request().postDataJSON();
    if (holdFirst) {
      holdFirst = false;
      await new Promise((resolve) => { gate = resolve; });
    }
    if (forceConflict) {
      forceConflict = false;
      remote = { version: remote.version + 1, operation: 'other-writer',
        snapshot: { layers: [], backgroundColor: '#999999' } };
    }
    if (body.baseVersion !== remote.version) return route.fulfill({ status: 409, json: { ok: false, version: remote.version } });
    remote = { version: remote.version + 1, operation: body.operation, snapshot: body.snapshot };
    if (loseReply) { loseReply = false; return route.abort(); }
    return route.fulfill({ json: { ok: true, version: remote.version } });
  });
  await page.goto(origin);
  await page.waitForFunction(() => window.study);
  await page.evaluate(() => window.study.open());
  assert.equal(await page.locator('#status').textContent(), 'synced');
  const secondTab = await context.newPage();
  await secondTab.goto(origin);
  await secondTab.waitForFunction(() => window.study);
  const secondOpen = await secondTab.evaluate(() => window.study.open().then(() => 'opened', () => 'rejected'));
  assert.equal(secondOpen, 'rejected');
  await secondTab.close();
  evidence.push('second tab cannot overwrite the active local journal');
  await page.evaluate(() => window.study.edit('#111111'));
  await page.waitForFunction(() => document.querySelector('#status').textContent === 'local');
  await page.evaluate(() => window.study.edit('#222222'));
  await page.waitForFunction(() => document.querySelector('#status').textContent === 'local');
  assert.ok(gate, 'first upload held while second edit committed locally');
  evidence.push('newer local edit confirmed while older upload held');
  gate();
  await page.waitForFunction(() => document.querySelector('#status').textContent === 'synced');
  assert.equal(remote.version, 2);
  assert.equal(remote.snapshot.backgroundColor, '#222222');
  evidence.push('serialized uploads acknowledged newest snapshot');
  await page.evaluate(() => window.study.close());
  await page.waitForTimeout(100);
  offline = true;
  await page.reload();
  await page.waitForFunction(() => window.study);
  await page.evaluate(() => window.study.open());
  assert.equal(await page.locator('#status').textContent(), 'local');
  assert.equal(await page.locator('#content').textContent(), '#222222');
  evidence.push('latest confirmed snapshot recovered offline');
  await page.evaluate(() => window.study.close());
  await page.waitForTimeout(100);
  offline = false;
  await page.reload();
  await page.waitForFunction(() => window.study);
  await page.evaluate(() => window.study.open());
  loseReply = true;
  await page.evaluate(() => window.study.edit('#333333'));
  await page.waitForFunction(() => document.querySelector('#status').textContent === 'local');
  await page.waitForFunction(() => document.querySelector('#content').textContent === '#333333');
  for (let attempt = 0; attempt < 100 && remote.snapshot.backgroundColor !== '#333333'; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.equal(remote.snapshot.backgroundColor, '#333333');
  await page.evaluate(() => window.study.close());
  await page.waitForTimeout(100);
  await page.reload();
  await page.waitForFunction(() => window.study);
  await page.evaluate(() => window.study.open());
  assert.equal(await page.locator('#status').textContent(), 'synced');
  assert.equal(await page.locator('#content').textContent(), '#333333');
  evidence.push('lost reply resolved by exact operation receipt on reopen');
  forceConflict = true;
  await page.evaluate(() => window.study.edit('#444444'));
  await page.waitForFunction(() => document.querySelector('#status').textContent === 'conflict');
  assert.equal(remote.snapshot.backgroundColor, '#999999');
  await page.evaluate(() => window.study.close());
  await page.waitForTimeout(100);
  await page.reload();
  await page.waitForFunction(() => window.study);
  await page.evaluate(() => window.study.open());
  assert.equal(await page.locator('#status').textContent(), 'conflict');
  assert.equal(await page.locator('#content').textContent(), '#444444');
  evidence.push('conflicting local snapshot retained across reload');
  await page.evaluate(() => window.study.edit('#555555'));
  await page.waitForFunction(() => document.querySelector('#status').textContent === 'conflict');
  await page.evaluate(() => window.study.close());
  await page.waitForTimeout(100);
  await page.reload();
  await page.waitForFunction(() => window.study);
  await page.evaluate(() => window.study.open());
  assert.equal(await page.locator('#status').textContent(), 'conflict');
  assert.equal(await page.locator('#content').textContent(), '#555555');
  assert.equal(remote.snapshot.backgroundColor, '#999999');
  evidence.push('edits during conflict remain local after reopening');
  await page.evaluate(() => window.study.close());
  await context.close();
  await writeFile(output, JSON.stringify({ engine, browser: browser.version(), evidence }, null, 2) + '\n');
  console.log(JSON.stringify({ engine, evidence }));
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
