import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const base = process.env.PLUTONOC_PREVIEW_URL || 'http://127.0.0.1:9140';
const site = 'http://127.0.0.1:9137';
const token = process.env.PLUTONOC_TEST_ADMIN || 'local-test-admin-token-not-for-deployment';
const tag = 'QA-' + randomUUID().slice(0, 8);

async function request(path, body, expected, options = {}) {
  const headers = { Origin: site, ...options.headers };
  if (process.env.PLUTONOC_PREVIEW_TOKEN) headers['X-PlutonoC-Preview'] = process.env.PLUTONOC_PREVIEW_TOKEN;
  if (path.startsWith('/admin/') && !options.anonymous) headers.Authorization = 'Bearer ' + token;
  const init = body === undefined ? { headers } : { headers: { 'Content-Type': 'text/plain', ...headers }, method: 'POST', body: JSON.stringify(body) };
  const response = await fetch(base + path, { ...init, signal: AbortSignal.timeout(15000) });
  const text = await response.text();
  assert.equal(response.status, expected, `${path}: ${text}`);
  return text ? JSON.parse(text).data : undefined;
}

const entry = { nickname: '测试访客', body: tag, requestId: randomUUID() };
await request('/admin/guestbook', { action: 'list', status: 'pending' }, 403, { anonymous: true });
await request('/guestbook', entry, 403, { headers: { Origin: 'https://example.com' } });
await request('/guestbook', entry, 200);
await request('/guestbook', entry, 200);
await request('/guestbook', { ...entry, body: 'changed' }, 409);
assert(!(await request('/guestbook', undefined, 200)).items.some(item => item.body === tag));
const pending = await request('/admin/guestbook', { action: 'list', status: 'pending' }, 200);
const matches = pending.items.filter(item => item.body === tag);
assert.equal(matches.length, 1);
const [{ _id: id, revision }] = matches;
await request('/admin/guestbook', { action: 'publish', id, revision }, 200);
await request('/admin/guestbook', { action: 'hide', id, revision }, 409);
assert((await request('/guestbook', undefined, 200)).items.some(item => item._id === id));
await request('/admin/guestbook', { action: 'reply', reply: '', id, revision: revision + 1 }, 200);
await request('/admin/guestbook', { action: 'hide', id, revision: revision + 2 }, 200);
assert(!(await request('/guestbook', undefined, 200)).items.some(item => item._id === id));
console.log('PASS moderation, stale revision, input validation and visibility');

const visitor = randomUUID(), session = randomUUID();
const date = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
const events = [{ id: randomUUID(), kind: 'page', key: 'home' },
  { id: randomUUID(), kind: 'work', key: 'photo:deepsky-16', title: '玫瑰星云' },
  { id: randomUUID(), kind: 'interaction', key: 'outbound', target: 'article-wandering-bark', entry: 'records' }];
const data = { visitor, session, device: 'desktop', test: true, events };
await request('/analytics/collect', data, 204);
await request('/analytics/collect', data, 204);
await request('/analytics/collect', { ...data, events: [{ ...events[2], target: 'unlisted' }] }, 400);
const query = { start: date, end: date, visitor, session };
await request('/admin/analytics', { ...query, action: 'detail', testOnly: true }, 403, { anonymous: true });
const detail = await request('/admin/analytics', { ...query, action: 'detail', testOnly: true }, 200);
assert.equal(detail.rows.length, 3);
assert.equal((await request('/admin/analytics', { ...query, action: 'detail' }, 200)).rows.length, 0);
assert((await request('/admin/analytics', { ...query, action: 'visits', testOnly: true }, 200)).rows.some(row => row._id.session === session && row.actions === 3));
const summary = await request('/admin/analytics', { ...query, action: 'summary', testOnly: true }, 200);
assert(summary.outbound.some(row => row._id === 'article-wandering-bark' && row.count >= 1));
console.log('PASS interaction validation, deduplication, test isolation, visit detail and summary');
