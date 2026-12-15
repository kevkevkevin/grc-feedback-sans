import { get, head, put, BlobNotFoundError, BlobPreconditionFailedError } from '@vercel/blob';
import { createHash } from 'node:crypto';

const feedbackPath = 'grc-feedback/feedback.json';
const authPath = 'grc-feedback/auth.json';
const digest = value => createHash('sha256').update(value).digest('hex');

export function createBlobStore(client = { get, head, put }) {
  async function read(path, initial, forUpdate = false) {
    let storageEtag = null;
    if (forUpdate) {
      try {
        // The storage API's version is authoritative for conditional writes.
        // Read it BEFORE the latest content: a concurrent write then makes our
        // condition fail and retry, rather than allowing stale data to overwrite it.
        const metadata = await client.head(path);
        storageEtag = metadata.etag;
        if (!storageEtag) throw new Error('Storage did not return a write version.');
      } catch (error) {
        if (!(error instanceof BlobNotFoundError)) throw error;
      }
    }
    const response = await client.get(path, { access: 'private', useCache: false });
    if (!response) return { value: initial(), etag: null };
    if (response.statusCode !== 200 || !response.stream) throw new Error('Unable to read private storage.');
    return { value: JSON.parse(await new Response(response.stream).text()),
      etag: forUpdate ? storageEtag : response.blob.etag };
  }

  async function update(path, initial, change) {
    for (let attempt = 0; attempt < 20; attempt++) {
      const { value, etag } = await read(path, initial, true);
      const result = change(value);
      if (result.unchanged) return result.result;
      try {
        await client.put(path, JSON.stringify(value, null, 2), {
          access: 'private', addRandomSuffix: false, contentType: 'application/json',
          allowOverwrite: Boolean(etag), ...(etag ? { ifMatch: etag } : {}),
        });
        return result.result;
      } catch (error) {
        if (!(error instanceof BlobPreconditionFailedError) && !/already exists/i.test(error.message)) throw error;
        await new Promise(resolve => setTimeout(resolve, 15 + Math.random() * (attempt + 1) * 20));
      }
    }
    throw Object.assign(new Error('Storage is busy. Please retry your submission.'), { status: 503 });
  }

  const emptyAuth = () => ({ sessions: {}, attempts: {} });
  const updateAuth = change => update(authPath, emptyAuth, state => {
    const now = Date.now();
    for (const [key, expiry] of Object.entries(state.sessions)) if (expiry <= now) delete state.sessions[key];
    for (const [key, attempt] of Object.entries(state.attempts)) if (attempt.expires <= now) delete state.attempts[key];
    return { result: change(state) };
  });

  return {
    async readFeedback() {
      const { value } = await read(feedbackPath, () => []);
      if (!Array.isArray(value)) throw new Error('Invalid feedback file.');
      return value;
    },
    saveFeedback(body) {
      return update(feedbackPath, () => [], records => {
        if (!Array.isArray(records)) throw new Error('Invalid feedback file.');
        const previous = records.find(record => record.id === body.id);
        if (previous) {
          if (!['language', 'overallExperience', 'activitiesEngagement', 'improvement'].every(key => previous[key] === body[key])) {
            throw Object.assign(new Error('This response ID has already been used.'), { status: 409 });
          }
          return { unchanged: true, result: { record: previous, duplicate: true } };
        }
        const record = { ...body, submittedAt: new Date().toISOString() };
        records.push(record);
        return { result: { record, duplicate: false } };
      });
    },
    async sessionExpiry(token) { return (await read(authPath, emptyAuth)).value.sessions[digest(token)] || 0; },
    createSession(token, expiry) { return updateAuth(state => { state.sessions[digest(token)] = expiry; }); },
    deleteSession(token) { return updateAuth(state => { delete state.sessions[digest(token)]; }); },
    async loginAttempt(ip) { return (await read(authPath, emptyAuth)).value.attempts[digest(ip)]; },
    failLogin(ip) { return updateAuth(state => {
      const key = digest(ip);
      const attempt = state.attempts[key] || { count: 0, expires: Date.now() + 300000 };
      attempt.count++; state.attempts[key] = attempt;
    }); },
    clearAttempts(ip) { return updateAuth(state => { delete state.attempts[digest(ip)]; }); },
  };
}
