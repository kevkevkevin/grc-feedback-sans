import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';

let directory, dataFile, processHandle, base;
const root = resolve(import.meta.dirname, '..');

async function start() {
  processHandle = spawn(process.execPath, ['server.mjs'], {
    cwd: root, env: { ...process.env, HOST: '127.0.0.1', PORT: '0', DATA_FILE: dataFile, ADMIN_CODE: 'GRC-ADMIN', COOKIE_SECURE: 'false' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  base = await new Promise((resolve, reject) => {
    let output = '';
    const timeout = setTimeout(() => reject(new Error('Server did not start.')), 10000);
    processHandle.stdout.on('data', chunk => {
      output += chunk;
      const match = output.match(/http:\/\/localhost:(\d+)/);
      if (match) { clearTimeout(timeout); resolve(`http://127.0.0.1:${match[1]}`); }
    });
    processHandle.stderr.on('data', chunk => { output += chunk; });
    processHandle.once('error', error => { clearTimeout(timeout); reject(error); });
    processHandle.once('exit', code => { clearTimeout(timeout); reject(new Error(`Server exited (${code}): ${output}`)); });
  });
}

async function stop() {
  if (processHandle && processHandle.exitCode === null) {
    const exited = once(processHandle, 'exit');
    processHandle.kill(); await exited;
  }
}

function feedback(overrides = {}) {
  return { id: randomUUID(), language: 'en', overallExperience: 5, activitiesEngagement: 4, improvement: 'More activities, please.', ...overrides };
}

async function request(path, { body, cookie, ...options } = {}) {
  return fetch(`${base}${path}`, { ...options, headers: {
    ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}), ...options.headers,
  }, ...(body !== undefined ? { body: JSON.stringify(body), method: options.method || 'POST' } : {}) });
}

async function login() {
  const response = await request('/api/admin/login', { body: { code: 'GRC-ADMIN' } });
  assert.equal(response.status, 200);
  assert.match(response.headers.get('set-cookie'), /HttpOnly; SameSite=Strict/);
  return response.headers.get('set-cookie').split(';')[0];
}

before(async () => { directory = await mkdtemp(join(tmpdir(), 'grc-feedback-test-')); dataFile = join(directory, 'feedback.json'); await start(); });
after(async () => { await stop(); await rm(directory, { recursive: true, force: true }); });

test('serves the bilingual app and keeps data and server files private', async () => {
  for (const path of ['/', '/admin', '/styles.css', '/app.js', '/shared.js', '/admin.js', '/assets/campaign-background.jpeg',
    '/pwa.js', '/sw.js', '/manifest.webmanifest', '/assets/icons/icon-192.png', '/assets/icons/icon-512.png',
    '/assets/icons/icon-maskable-512.png', '/assets/icons/apple-touch-icon.png']) {
    const response = await request(path);
    assert.equal(response.status, 200, path);
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  }
  for (const path of ['/data/feedback.json', '/server.mjs', '/package.json', '/api/feedback', '/assets/../../data/feedback.json']) {
    assert.equal((await request(path)).status, 404, path);
  }
  assert.match(await (await request('/')).text(), /data-language="ar"/);
  assert.match((await request('/manifest.webmanifest')).headers.get('content-type'), /application\/manifest\+json/);
  assert.match((await request('/sw.js')).headers.get('content-type'), /javascript/);
});

test('validates scores, language, IDs and comments before saving', async () => {
  const invalid = [{ overallExperience: 0 }, { overallExperience: '5' }, { activitiesEngagement: 6 }, { language: 'fr' }, { id: '../bad' }, { improvement: 'a'.repeat(2001) }, { improvement: 123 }];
  for (const overrides of invalid) assert.equal((await request('/api/feedback', { body: feedback(overrides) })).status, 400);
  const wrongType = await fetch(`${base}/api/feedback`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{}' });
  assert.equal(wrongType.status, 415);
  const malformed = await fetch(`${base}/api/feedback`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{' });
  assert.equal(malformed.status, 400);
  assert.deepEqual(JSON.parse(await readFile(dataFile, 'utf8')), []);
});

test('stores Arabic text and server timestamps; makes retries idempotent', async () => {
  const payload = feedback({ language: 'ar', improvement: '  أنشطة تفاعلية أكثر في المستقبل  ' });
  const saved = await request('/api/feedback', { body: { ...payload, submittedAt: 'fake', admin: true } });
  assert.equal(saved.status, 201);
  const result = await saved.json();
  assert.equal(result.id, payload.id);
  assert.ok(!Number.isNaN(Date.parse(result.submittedAt)));
  const duplicate = await request('/api/feedback', { body: payload });
  assert.equal(duplicate.status, 200);
  assert.deepEqual(await duplicate.json(), result);
  const conflict = await request('/api/feedback', { body: { ...payload, overallExperience: 2 } });
  assert.equal(conflict.status, 409);
  const stored = JSON.parse(await readFile(dataFile, 'utf8'));
  assert.equal(stored.length, 1);
  assert.equal(stored[0].improvement, payload.improvement.trim());
  assert.equal(stored[0].submittedAt, result.submittedAt);
  assert.equal(stored[0].admin, undefined);
});

test('preserves all simultaneous writes, including duplicate requests', async () => {
  const payloads = Array.from({ length: 24 }, (_, index) => feedback({ overallExperience: index % 5 + 1,
    improvement: index === 0 ? '=1+1' : index === 1 ? '"Quoted",\nالعربية' : `Response ${index}` }));
  const results = await Promise.all([...payloads, payloads[0], payloads[0]].map(body => request('/api/feedback', { body })));
  assert.equal(results.filter(response => response.status === 201).length, 24);
  assert.equal(results.filter(response => response.status === 200).length, 2);
  const stored = JSON.parse(await readFile(dataFile, 'utf8'));
  assert.equal(stored.length, 25);
  assert.equal(new Set(stored.map(record => record.id)).size, 25);
});

test('requires server-side admin authentication for records and exports', async () => {
  for (const path of ['/api/admin/session', '/api/admin/feedback', '/api/admin/export']) assert.equal((await request(path)).status, 401);
  assert.equal((await request('/api/admin/login', { body: { code: 'wrong' } })).status, 401);
  const cookie = await login();
  assert.equal((await request('/api/admin/session', { cookie })).status, 200);
  const recordsResponse = await request('/api/admin/feedback', { cookie });
  const { records } = await recordsResponse.json();
  assert.equal(records.length, 25);
  const exported = await request('/api/admin/export', { cookie });
  assert.match(exported.headers.get('content-disposition'), /attachment; filename="grc-feedback-/);
  assert.deepEqual(await exported.json(), records);
  const csvResponse = await request('/api/admin/export?format=csv', { cookie });
  assert.match(csvResponse.headers.get('content-type'), /text\/csv; charset=utf-8/);
  assert.match(csvResponse.headers.get('content-disposition'), /\.csv"/);
  const csvBytes = Buffer.from(await csvResponse.arrayBuffer());
  assert.deepEqual([...csvBytes.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
  const csv = csvBytes.toString('utf8');
  assert.ok(csv.includes('"\'=1+1"'), 'protects spreadsheet formulas');
  assert.ok(csv.includes('"""Quoted"",\nالعربية"'), 'escapes Arabic, quotes, commas and newlines');
  assert.equal((await request('/api/admin/logout', { cookie, body: {} })).status, 200);
  assert.equal((await request('/api/admin/feedback', { cookie })).status, 401);
});

test('rejects cross-origin writes', async () => {
  assert.equal((await request('/api/feedback', { body: feedback(), headers: { Origin: 'https://other.example' } })).status, 403);
  assert.equal((await request('/api/admin/login', { body: { code: 'GRC-ADMIN' }, headers: { 'Sec-Fetch-Site': 'cross-site' } })).status, 403);
  assert.equal((await request('/api/feedback', { body: feedback(), headers: { Origin: base } })).status, 201);
});

test('persists feedback across server restarts and invalidates old sessions', async () => {
  const cookie = await login();
  const original = JSON.parse(await readFile(dataFile, 'utf8'));
  await stop(); await start();
  assert.equal((await request('/api/admin/feedback', { cookie })).status, 401);
  const nextCookie = await login();
  const { records } = await (await request('/api/admin/feedback', { cookie: nextCookie })).json();
  assert.deepEqual(records, original);
});

test('limits incorrect admin login attempts', async () => {
  for (let i = 0; i < 10; i++) assert.equal((await request('/api/admin/login', { body: { code: 'wrong' } })).status, 401);
  assert.equal((await request('/api/admin/login', { body: { code: 'GRC-ADMIN' } })).status, 429);
});

test('never overwrites invalid existing data', async () => {
  await stop();
  await writeFile(dataFile, '{ invalid data');
  await assert.rejects(start(), /Server exited/);
  assert.equal(await readFile(dataFile, 'utf8'), '{ invalid data');
});
