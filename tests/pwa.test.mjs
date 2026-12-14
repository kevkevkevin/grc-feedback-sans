import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import vm from 'node:vm';

const publicRoot = resolve(import.meta.dirname, '../public');
const workerSource = await readFile(join(publicRoot, 'sw.js'), 'utf8');

function workerHarness(network, cacheUnavailable = false) {
  const handlers = new Map();
  const stored = new Map();
  const cache = {
    async put(path, response) { stored.set(path, response); },
    async match(path) { return stored.get(path)?.clone(); },
    async addAll() {},
  };
  vm.runInNewContext(workerSource, {
    self: { location: { origin: 'https://feedback.example' }, addEventListener: (type, fn) => handlers.set(type, fn) },
    caches: { async open() { if (cacheUnavailable) throw new Error('Storage unavailable'); return cache; } }, fetch: network, URL, Response,
  });
  return { stored, request(path, method = 'GET') {
    let response;
    handlers.get('fetch')({ request: new Request(new URL(path, 'https://feedback.example'), { method }),
      respondWith(value) { response = value; } });
    return response;
  } };
}

test('home-screen manifest declares standalone mode and valid install icons', async () => {
  const manifest = JSON.parse(await readFile(join(publicRoot, 'manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, '/'); assert.equal(manifest.scope, '/');
  for (const size of [192, 512]) {
    const icon = manifest.icons.find(icon => icon.sizes === `${size}x${size}` && icon.purpose === 'any');
    assert.ok(icon);
    const png = await readFile(join(publicRoot, icon.src));
    assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
    assert.equal(png.readUInt32BE(16), size); assert.equal(png.readUInt32BE(20), size);
  }
  const apple = await readFile(join(publicRoot, 'assets/icons/apple-touch-icon.png'));
  assert.equal(apple.readUInt32BE(16), 180); assert.equal(apple.readUInt32BE(20), 180);
});

test('offline survey navigation falls back to the saved public page', async () => {
  const worker = workerHarness(async () => { throw new TypeError('Offline'); });
  worker.stored.set('/', new Response('cached survey'));
  assert.equal(await (await worker.request('/')).text(), 'cached survey');
});

test('online visits receive current design updates and refresh the offline copy', async () => {
  const worker = workerHarness(async () => new Response('latest design'));
  worker.stored.set('/styles.css', new Response('old design'));
  assert.equal(await (await worker.request('/styles.css')).text(), 'latest design');
  assert.equal(await worker.stored.get('/styles.css').text(), 'latest design');
});

test('unavailable device storage does not block an online survey', async () => {
  const worker = workerHarness(async () => new Response('online survey'), true);
  assert.equal(await (await worker.request('/')).text(), 'online survey');
});

test('feedback writes, admin data and unrelated requests never enter the offline cache', () => {
  const worker = workerHarness(() => { throw new Error('Worker must not fetch private or write requests.'); });
  for (const [path, method] of [['/api/feedback', 'POST'], ['/api/admin/feedback', 'GET'],
    ['/api/admin/export', 'GET'], ['/admin', 'GET'], ['/admin.html', 'GET'], ['/admin.js', 'GET'],
    ['https://another.example/app.js', 'GET']]) {
    assert.equal(worker.request(path, method), undefined, `${method} ${path}`);
  }
  assert.equal(worker.stored.size, 0);
});

test('an unavailable offline resource fails instead of reporting a successful response', async () => {
  const worker = workerHarness(async () => { throw new TypeError('Offline'); });
  const result = await worker.request('/app.js');
  assert.equal(result.type, 'error'); assert.equal(result.ok, false);
});
