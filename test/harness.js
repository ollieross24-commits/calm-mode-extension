// Loads the real extension in Playwright's Chromium, with made-up pages served from localhost.
// Automation cannot click Chrome's permission prompt. Instead the profile is first opened with a copy of the
// manifest that requires localhost, then reopened with the real one: Chrome keeps the grant as optional.
import { createServer } from 'node:http';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const here = (path) => fileURLToPath(new URL(path, import.meta.url));

export async function serve() {
  const server = createServer(async (req, res) => {
    const name = req.url.split('?')[0].split('/').pop();
    try {
      const body = await readFile(here(`pages/${name}`));
      res.writeHead(200, { 'content-type': name.endsWith('.webm') ? 'video/webm' : 'text/html; charset=utf-8' }).end(body);
    } catch {
      res.writeHead(name === 'favicon.ico' ? 204 : 404).end();
    }
  });
  await new Promise((resolve) => server.listen(0, 'localhost', resolve));
  return { url: `http://localhost:${server.address().port}/`, close: () => server.close() };
}

export async function launch({ grant = true, options = {} } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'calm-'));
  const extension = join(dir, 'extension');
  await cp(here('../extension'), extension, { recursive: true });
  const manifestPath = join(extension, 'manifest.json');
  const manifest = JSON.parse(await readFile(manifestPath));
  const errors = [];
  const open = async () => {
    const context = await chromium.launchPersistentContext(join(dir, 'profile'), {
      channel: 'chromium',
      args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
      ...options,
    });
    const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
    return { context, worker };
  };
  if (grant) {
    await writeFile(manifestPath, JSON.stringify({ ...manifest, version: '0.9', host_permissions: ['http://localhost/*'] }));
    await (await open()).context.close();
    await writeFile(manifestPath, JSON.stringify(manifest));
  }
  const { context, worker } = await open();
  const id = new URL(worker.url()).host;

  const watch = (source) => source.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  worker.on('console', (m) => m.type() === 'error' && errors.push(`worker: ${m.text()}`));
  context.on('weberror', (e) => errors.push(e.error().message));
  context.on('page', (page) => { watch(page); page.on('pageerror', (e) => errors.push(e.message)); });
  // Errors thrown in content scripts are reported on the page's CDP session, not as page errors.
  const newPage = async () => {
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    cdp.on('Runtime.exceptionThrown', (e) => errors.push(e.exceptionDetails.exception?.description || e.exceptionDetails.text));
    await cdp.send('Runtime.enable');
    return page;
  };

  if (grant) {
    for (let i = 0; i < 50; i++) {
      if ((await worker.evaluate(() => chrome.scripting.getRegisteredContentScripts())).length) break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }

  // The real popup page, told that `page` is the active tab.
  const popup = async (page) => {
    const url = page.url();
    const tabId = await worker.evaluate(async (u) => (await chrome.tabs.query({})).find((t) => t.url === u || t.pendingUrl === u)?.id, url);
    const ui = await newPage();
    await ui.addInitScript((tab) => {
      if (location.protocol === 'chrome-extension:') chrome.tabs.query = async () => [tab];
    }, { id: tabId ?? (await worker.evaluate(async () => (await chrome.tabs.query({ active: true }))[0].id)), url });
    await ui.goto(`chrome-extension://${id}/popup.html`);
    return ui;
  };

  const close = async () => {
    await context.close();
    await rm(dir, { recursive: true, force: true });
  };
  return { context, worker, newPage, popup, errors, close };
}
