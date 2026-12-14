import { readFile, writeFile, rename, mkdir, access } from 'node:fs/promises';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes, randomUUID, createHash, timingSafeEqual } from 'node:crypto';
import { createBlobStore } from './lib/blob-store.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const dataFile = resolve(process.env.DATA_FILE || join(root, 'data', 'feedback.json'));
const adminCode = process.env.ADMIN_CODE || (process.env.VERCEL ? '' : 'GRC-ADMIN');
const adminDigest = createHash('sha256').update(adminCode).digest();
const cloudStore = process.env.VERCEL ? createBlobStore() : null;
const sessionDuration = 8 * 60 * 60 * 1000;
const sessions = new Map();
const loginAttempts = new Map();
const secureCookie = Boolean(process.env.VERCEL) || process.env.COOKIE_SECURE === 'true';
let writes = Promise.resolve();

// Only these files can be served. The data file and server source are never public.
const publicFiles = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/index.html', ['index.html', 'text/html; charset=utf-8']],
  ['/admin', ['admin.html', 'text/html; charset=utf-8']],
  ['/admin/', ['admin.html', 'text/html; charset=utf-8']],
  ['/admin.html', ['admin.html', 'text/html; charset=utf-8']],
  ['/styles.css', ['styles.css', 'text/css; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/admin.js', ['admin.js', 'text/javascript; charset=utf-8']],
  ['/shared.js', ['shared.js', 'text/javascript; charset=utf-8']],
  ['/pwa.js', ['pwa.js', 'text/javascript; charset=utf-8']],
  ['/sw.js', ['sw.js', 'text/javascript; charset=utf-8']],
  ['/manifest.webmanifest', ['manifest.webmanifest', 'application/manifest+json; charset=utf-8']],
  ['/assets/icons/icon-192.png', ['assets/icons/icon-192.png', 'image/png']],
  ['/assets/icons/icon-512.png', ['assets/icons/icon-512.png', 'image/png']],
  ['/assets/icons/icon-maskable-512.png', ['assets/icons/icon-maskable-512.png', 'image/png']],
  ['/assets/icons/apple-touch-icon.png', ['assets/icons/apple-touch-icon.png', 'image/png']],
  ['/assets/favicon.svg', ['assets/favicon.svg', 'image/svg+xml']],
  ['/assets/campaign-background.jpeg', ['assets/campaign-background.jpeg', 'image/jpeg']],
]);

function respond(res, status, value, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...headers });
  res.end(JSON.stringify(value));
}

async function readBody(req) {
  if (!req.headers['content-type']?.startsWith('application/json')) {
    throw Object.assign(new Error('Send application/json.'), { status: 415 });
  }
  if (req.body !== undefined) {
    let body = req.body;
    if (Buffer.isBuffer(body)) body = body.toString('utf8');
    if (typeof body === 'string') {
      try { body = JSON.parse(body); } catch { throw Object.assign(new Error('Invalid JSON body.'), { status: 400 }); }
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw Object.assign(new Error('Invalid JSON body.'), { status: 400 });
    if (Buffer.byteLength(JSON.stringify(body)) > 16384) throw Object.assign(new Error('Request is too large.'), { status: 413 });
    return body;
  }
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 16384) throw Object.assign(new Error('Request is too large.'), { status: 413 });
    chunks.push(chunk);
  }
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error();
    return body;
  } catch {
    throw Object.assign(new Error('Invalid JSON body.'), { status: 400 });
  }
}

async function readFeedback() {
  if (cloudStore) return cloudStore.readFeedback();
  const records = JSON.parse(await readFile(dataFile, 'utf8'));
  if (!Array.isArray(records)) throw new Error('Feedback file must contain an array.');
  return records;
}

function saveFeedback(body) {
  if (cloudStore) return cloudStore.saveFeedback(body);
  const operation = writes.then(async () => {
    const records = await readFeedback();
    const previous = records.find(record => record.id === body.id);
    if (previous) {
      const same = ['language', 'overallExperience', 'activitiesEngagement', 'improvement']
        .every(key => previous[key] === body[key]);
      if (!same) throw Object.assign(new Error('This response ID has already been used.'), { status: 409 });
      return { record: previous, duplicate: true };
    }
    const record = { ...body, submittedAt: new Date().toISOString() };
    records.push(record);
    const temporary = `${dataFile}.${randomUUID()}.tmp`;
    // Flush the complete new file before replacing the previous version.
    await writeFile(temporary, `${JSON.stringify(records, null, 2)}\n`, { encoding: 'utf8', flush: true });
    await rename(temporary, dataFile);
    return { record, duplicate: false };
  });
  writes = operation.catch(() => {});
  return operation;
}

async function getSession(req) {
  const cookie = req.headers.cookie || '';
  const token = cookie.split(';').map(item => item.trim()).find(item => item.startsWith('grc_session='))?.slice(12);
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  if (cloudStore) return await cloudStore.sessionExpiry(token) > Date.now() ? token : null;
  if (!sessions.has(token)) return null;
  if (sessions.get(token) <= Date.now()) { sessions.delete(token); return null; }
  return token;
}

function sessionCookie(token, maxAge) {
  return `grc_session=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secureCookie ? '; Secure' : ''}`;
}

function toCsv(records) {
  const columns = ['id', 'submittedAt', 'language', 'overallExperience', 'activitiesEngagement', 'improvement'];
  const escape = value => {
    let text = String(value ?? '');
    if (/^\s*[=+@-]/.test(text)) text = `'${text}`;
    return `"${text.replaceAll('"', '""')}"`;
  };
  return '\uFEFF' + [columns.join(','), ...records.map(record => columns.map(column => escape(record[column])).join(','))].join('\r\n');
}

export default async function handler(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  try {
    const url = new URL(req.url, 'http://localhost');
    const route = url.searchParams.get('route');
    const path = route && url.pathname === '/api/index' ? `/api/${route}` : url.pathname;
    if (!['GET', 'HEAD', 'POST'].includes(req.method)) return respond(res, 405, { error: 'Method not allowed.' });

    // Reject cross-origin writes; JSON content type also prevents simple form posts.
    if (req.method === 'POST') {
      const origin = req.headers.origin;
      if (origin && new URL(origin).host !== req.headers.host) return respond(res, 403, { error: 'Origin not allowed.' });
      if (req.headers['sec-fetch-site'] === 'cross-site') return respond(res, 403, { error: 'Origin not allowed.' });
    }

    if (path === '/api/feedback' && req.method === 'POST') {
      const body = await readBody(req);
      if (typeof body.id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.id)
        || !['en', 'ar'].includes(body.language)
        || !Number.isInteger(body.overallExperience) || body.overallExperience < 1 || body.overallExperience > 5
        || !Number.isInteger(body.activitiesEngagement) || body.activitiesEngagement < 1 || body.activitiesEngagement > 5
        || typeof body.improvement !== 'string' || body.improvement.length > 2000) {
        return respond(res, 400, { error: 'Please provide two ratings from 1 to 5 and a comment of up to 2,000 characters.' });
      }
      const { record, duplicate } = await saveFeedback({
        id: body.id, language: body.language, overallExperience: body.overallExperience,
        activitiesEngagement: body.activitiesEngagement, improvement: body.improvement.trim(),
      });
      return respond(res, duplicate ? 200 : 201, { id: record.id, submittedAt: record.submittedAt });
    }

    if (path === '/api/admin/login' && req.method === 'POST') {
      if (!adminCode) return respond(res, 503, { error: 'Admin access is not configured.' });
      const ip = (cloudStore ? req.headers['x-real-ip'] : null) || req.socket?.remoteAddress || 'unknown';
      let attempt = cloudStore ? await cloudStore.loginAttempt(ip) : loginAttempts.get(ip);
      if (!attempt || attempt.expires <= Date.now()) { attempt = { count: 0, expires: Date.now() + 5 * 60 * 1000 }; loginAttempts.set(ip, attempt); }
      if (attempt.count >= 10) return respond(res, 429, { error: 'Too many attempts. Please try again in five minutes.' });
      const { code } = await readBody(req);
      const digest = createHash('sha256').update(typeof code === 'string' ? code : '').digest();
      if (!timingSafeEqual(adminDigest, digest)) {
        if (cloudStore) await cloudStore.failLogin(ip); else attempt.count++;
        return respond(res, 401, { error: 'Incorrect admin code.' });
      }
      loginAttempts.delete(ip);
      if (cloudStore) await cloudStore.clearAttempts(ip);
      const previous = await getSession(req);
      if (previous) { if (cloudStore) await cloudStore.deleteSession(previous); else sessions.delete(previous); }
      const token = randomBytes(32).toString('hex');
      if (cloudStore) await cloudStore.createSession(token, Date.now() + sessionDuration);
      else sessions.set(token, Date.now() + sessionDuration);
      return respond(res, 200, { authenticated: true }, { 'Set-Cookie': sessionCookie(token, sessionDuration / 1000) });
    }

    if (path.startsWith('/api/admin/')) {
      const token = await getSession(req);
      if (!token) return respond(res, 401, { error: 'Please sign in to continue.' });
      if (path === '/api/admin/session' && req.method === 'GET') return respond(res, 200, { authenticated: true });
      if (path === '/api/admin/logout' && req.method === 'POST') {
        if (cloudStore) await cloudStore.deleteSession(token); else sessions.delete(token);
        return respond(res, 200, { authenticated: false }, { 'Set-Cookie': sessionCookie('', 0) });
      }
      if (path === '/api/admin/feedback' && req.method === 'GET') return respond(res, 200, { records: await readFeedback() });
      if (path === '/api/admin/export' && req.method === 'GET') {
        const records = await readFeedback();
        const filename = `grc-feedback-${new Date().toISOString().slice(0, 10)}`;
        if (url.searchParams.get('format') === 'csv') {
          res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${filename}.csv"` });
          return res.end(toCsv(records));
        }
        return respond(res, 200, records, { 'Content-Disposition': `attachment; filename="${filename}.json"` });
      }
      return respond(res, 404, { error: 'Not found.' });
    }

    if (['GET', 'HEAD'].includes(req.method) && publicFiles.has(path)) {
      const [file, type] = publicFiles.get(path);
      const content = await readFile(join(root, 'public', file));
      res.writeHead(200, { 'Content-Type': type, 'Content-Length': content.length });
      return res.end(req.method === 'HEAD' ? undefined : content);
    }
    respond(res, 404, { error: 'Not found.' });
  } catch (error) {
    if (!error.status) console.error('Request failed:', error.message);
    if (!res.headersSent) respond(res, error.status || 500, { error: error.status ? error.message : 'Unable to complete the request. Please try again.' });
    else res.end();
  }
}

if (!cloudStore) {
await mkdir(dirname(dataFile), { recursive: true });
try { await access(dataFile); } catch (error) {
  if (error.code !== 'ENOENT') throw error;
  await writeFile(dataFile, '[]\n', { flag: 'wx' });
}
// Fail visibly on invalid existing data, instead of overwriting collected feedback.
await readFeedback();
}
const cleanup = setInterval(() => {
  for (const [token, expiry] of sessions) if (expiry <= Date.now()) sessions.delete(token);
  for (const [ip, attempt] of loginAttempts) if (attempt.expires <= Date.now()) loginAttempts.delete(ip);
}, 60000);
cleanup.unref();
