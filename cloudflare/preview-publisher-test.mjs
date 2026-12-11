import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createPublisher } from './publisher.generated.mjs';

const head = 'a'.repeat(40), next = 'b'.repeat(40);
const read = async name => readFile(new URL('../' + name, import.meta.url), 'utf8');
const docs = Object.fromEntries(await Promise.all(['content/gallery.json', 'content/videos.json', 'index.html', 'style.css', 'script.js']
  .map(async name => [name, await read(name)])));
const writes = [];
const fetchFixture = async (url, request) => {
  const path = new URL(url).pathname.split('/').slice(4).join('/');
  assert.equal(request.headers.Authorization, 'Bearer test-only');
  if (request.method) writes.push([path, request.method, JSON.parse(request.body)]);
  let payload;
  if (path === 'git/ref/heads/main') payload = { object: { sha: head } };
  else if (path === 'git/commits/' + head) payload = { tree: { sha: head } };
  else if (path.startsWith('contents/')) payload = { content: Buffer.from(docs[path.slice(9)]).toString('base64') };
  else if (path.startsWith('git/')) payload = { sha: next };
  else throw new Error('Unexpected test request ' + path);
  return Response.json(payload);
};
const publish = createPublisher('test-only', fetchFixture);
const loaded = await publish({ action: 'load' });
assert.equal(loaded.ok, true);
await publish({ action: 'publish', changed: 'videos', expectedHeadSha: next, ...loaded.data });
assert.equal(writes.length, 0);
const result = await publish({ action: 'publish', changed: 'videos', expectedHeadSha: head, ...loaded.data });
assert(result.ok, result.error?.message);
assert.equal(writes.at(-1)[0], 'git/refs/heads/main');
assert.equal(writes.at(-1)[2].force, false);
assert.equal((await createPublisher('')({ action: 'load' })).error.code, 'CONFIG_REQUIRED');
console.log('PASS publishing preserves the loaded revision, rejects stale edits and updates without force push');
