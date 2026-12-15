import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { BlobNotFoundError, BlobPreconditionFailedError } from '@vercel/blob';
import { createBlobStore } from '../lib/blob-store.mjs';

function fakeClient() {
  const files = new Map();
  let version = 0;
  return { files,
    async head(path) {
      const file = files.get(path);
      if (!file) throw new BlobNotFoundError();
      return { etag: file.etag };
    },
    async get(path, options) {
      assert.equal(options.access, 'private'); assert.equal(options.useCache, false);
      const file = files.get(path);
      if (!file) return null;
      return { statusCode: 200, stream: new Response(file.text).body, blob: { etag: `download-${file.etag}` } };
    },
    async put(path, text, options) {
      await new Promise(resolve => setImmediate(resolve));
      assert.equal(options.access, 'private'); assert.equal(options.addRandomSuffix, false);
      const file = files.get(path);
      if (file && !options.allowOverwrite) throw new Error('Blob already exists');
      if (options.ifMatch && file?.etag !== options.ifMatch) throw new BlobPreconditionFailedError();
      files.set(path, { text, etag: `version-${++version}` });
    },
  };
}
const response = () => ({ id: randomUUID(), language: 'ar', overallExperience: 5, activitiesEngagement: 4, improvement: 'أنشطة أكثر' });

test('a second feedback submission uses the storage version rather than a download ETag', async () => {
  const store = createBlobStore(fakeClient());
  const first = response(); const second = response();
  await store.saveFeedback(first);
  await store.saveFeedback(second);
  const records = await store.readFeedback();
  assert.deepEqual(records.map(record => record.id), [first.id, second.id]);
});

test('a write between metadata and content reads is retried without losing feedback', async () => {
  const client = fakeClient();
  const first = { ...response(), submittedAt: new Date().toISOString() };
  const other = { ...response(), submittedAt: new Date().toISOString() };
  const next = response();
  const path = 'grc-feedback/feedback.json';
  client.files.set(path, { text: JSON.stringify([first]), etag: 'original-version' });
  const originalHead = client.head;
  let injected = false;
  client.head = async pathname => {
    const metadata = await originalHead(pathname);
    if (!injected) {
      injected = true;
      client.files.set(path, { text: JSON.stringify([first, other]), etag: 'concurrent-version' });
    }
    return metadata;
  };
  const store = createBlobStore(client);
  await store.saveFeedback(next);
  assert.deepEqual((await store.readFeedback()).map(record => record.id), [first.id, other.id, next.id]);
});

test('private cloud JSON survives separate instances and concurrent submissions', async () => {
  const client = fakeClient();
  const first = createBlobStore(client); const second = createBlobStore(client);
  const inputs = Array.from({ length: 16 }, response);
  await Promise.all(inputs.map((body, index) => (index % 2 ? first : second).saveFeedback(body)));
  const records = await createBlobStore(client).readFeedback();
  assert.equal(records.length, 16);
  assert.equal(new Set(records.map(record => record.id)).size, 16);
  assert.ok(records.every(record => record.improvement === 'أنشطة أكثر'));
});

test('cloud retries are idempotent and conflicting retries cannot overwrite feedback', async () => {
  const store = createBlobStore(fakeClient()); const body = response();
  const results = await Promise.all(Array.from({ length: 8 }, () => store.saveFeedback(body)));
  assert.equal(results.filter(result => !result.duplicate).length, 1);
  assert.equal((await store.readFeedback()).length, 1);
  await assert.rejects(store.saveFeedback({ ...body, improvement: 'changed' }), error => error.status === 409);
});

test('cloud sessions, logout and login limits work across instances without storing raw identifiers', async () => {
  const client = fakeClient(); const first = createBlobStore(client); const second = createBlobStore(client);
  const token = 'a'.repeat(64); const ip = '192.0.2.42'; const expiry = Date.now() + 100000;
  await first.createSession(token, expiry);
  assert.equal(await second.sessionExpiry(token), expiry);
  await second.deleteSession(token);
  assert.equal(await first.sessionExpiry(token), 0);
  await Promise.all(Array.from({ length: 10 }, () => second.failLogin(ip)));
  assert.equal((await first.loginAttempt(ip)).count, 10);
  const raw = client.files.get('grc-feedback/auth.json').text;
  assert.ok(!raw.includes(ip)); assert.ok(!raw.includes(token));
  await first.clearAttempts(ip);
  assert.equal(await second.loginAttempt(ip), undefined);
});

test('invalid cloud JSON is never replaced with an empty file', async () => {
  const client = fakeClient();
  client.files.set('grc-feedback/feedback.json', { text: '{invalid', etag: 'old' });
  const store = createBlobStore(client);
  await assert.rejects(store.saveFeedback(response()));
  assert.equal(client.files.get('grc-feedback/feedback.json').text, '{invalid');
});
