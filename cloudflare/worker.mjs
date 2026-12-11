import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { analytics, guestbook } from './validation.generated.mjs';
import { analyticsQuery } from './analytics-query.mjs';
import { createPublisher } from './publisher.generated.mjs';
import { publisherToken } from './github-app.mjs';
import { serveVideo } from './media.mjs';

const DAY = 86400000;
const digest = value => createHash('sha256').update(value).digest('hex');
const failure = (code, message) => Object.assign(new Error(message), { code });
const invalid = () => failure('INVALID_INPUT', '请求格式无效');
const validId = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);

function matchesSecret(value, secret) {
  return typeof secret === 'string' && secret.length >= 32 && typeof value === 'string'
    && timingSafeEqual(Buffer.from(digest(value)), Buffer.from(digest(secret)));
}

function authorize(request, secret) {
  const auth = request.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ') || !matchesSecret(auth.slice(7), secret)) {
    throw failure('FORBIDDEN', '管理员密钥无效');
  }
}

async function readBody(request, maxBytes = 10240) {
  // Cap the streamed body before parsing, including chunked requests.
  const reader = request.body?.getReader();
  if (!reader) throw invalid();
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > maxBytes) throw failure('TOO_LARGE', '请求过大');
      chunks.push(chunk.value);
    }
    const result = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!result || typeof result !== 'object' || Array.isArray(result)) throw invalid();
    return result;
  } finally { await reader.cancel().catch(() => {}); }
}

async function limit(db, buckets, at) {
  const sql = 'INSERT INTO rate_limits (id, count, expiresAt) VALUES (?, 1, ?) ON CONFLICT(id) DO UPDATE SET count=count+1 WHERE count < ?';
  const result = await db.batch(buckets.map(([key, max]) => db.prepare(sql).bind(digest(key), at + 2 * DAY, max)));
  if (result.some(item => !item.meta.changes)) throw failure('RATE_LIMITED', '操作较频繁，请稍后再试');
}

function networkKey(request, secret, at) {
  // CF-Connecting-IP is supplied by Cloudflare. Store only a daily keyed digest.
  const address = request.headers.get('CF-Connecting-IP');
  if (!address || !secret || secret.length < 32) throw failure('UNAVAILABLE', '服务暂时不可用');
  return createHmac('sha256', secret).update(Math.floor(at / DAY) + ':' + address).digest('hex');
}

async function listMessages(db, status, encoded, admin) {
  const field = admin ? 'createdAt' : 'publishedAt';
  const scope = (admin ? 'admin:' : 'public:') + status;
  const cursor = guestbook.decodeCursor(encoded, scope);
  const pageSize = admin ? 50 : 20;
  const columns = admin ? ', createdAt, status, revision' : '';
  const after = cursor ? `AND (${field}, _id) < (?, ?)` : '';
  const bindings = cursor ? [status, cursor.t, cursor.id, pageSize + 1] : [status, pageSize + 1];
  const { results } = await db.prepare(`SELECT _id, nickname, body, publishedAt, reply${columns} FROM messages
    WHERE status = ? ${after} ORDER BY ${field} DESC, _id DESC LIMIT ?`).bind(...bindings).all();
  const items = results.slice(0, pageSize);
  return { items, nextCursor: results.length > pageSize ? guestbook.cursorFor(items.at(-1), field, scope) : null };
}

async function submitMessage(db, input, request, secret, at) {
  const item = guestbook.submission(input);
  if (item.trap) return { received: true };
  const fingerprint = digest(JSON.stringify([item.nickname, item.body]));
  const record = db.prepare('SELECT status, fingerprint FROM messages WHERE _id=?').bind(item.id);
  if (!await record.first()) {
    const network = networkKey(request, secret, at);
    await limit(db, [
      ['message:network:' + network + ':' + Math.floor(at / 600000), 5],
      ['message:day:' + network, 20],
      ['message:global:' + Math.floor(at / 60000), 60]
    ], at);
    await db.prepare(`INSERT INTO messages (_id,nickname,body,fingerprint,status,createdAt,publishedAt,reply,revision)
      VALUES (?,?,?,?,'pending',?,0,'',1) ON CONFLICT(_id) DO NOTHING`)
      .bind(item.id, item.nickname, item.body, fingerprint, at).run();
  }
  const saved = await record.first();
  if (saved?.status !== 'deleted' && saved?.fingerprint !== fingerprint) {
    throw failure('CONFLICT', '请求编号已使用，请重新提交');
  }
  return { received: true };
}

async function manageMessages(db, input, at) {
  if (input.action === 'list') {
    if (!['pending', 'published', 'hidden'].includes(input.status)) throw invalid();
    return listMessages(db, input.status, input.cursor, true);
  }
  if (!['publish', 'hide', 'delete', 'reply'].includes(input.action) || !validId(input.id) || !Number.isSafeInteger(input.revision)) throw invalid();

  const updates = {
    publish: ["status='published', publishedAt=CASE WHEN status='published' THEN publishedAt ELSE ? END, revision=revision+1", [at]],
    hide: ["status='hidden', revision=revision+1", []],
    delete: ["status='deleted', nickname=NULL, body=NULL, fingerprint=NULL, createdAt=NULL, publishedAt=NULL, reply=NULL, revision=NULL", []]
  };
  let update = updates[input.action];
  if (input.action === 'reply') {
    // Reuse the current production text validation, including Unicode normalization.
    const reply = guestbook.validateText(input.reply, 1000);
    update = ['reply=?, revision=revision+1', [reply]];
  }
  const result = await db.prepare(`UPDATE messages SET ${update[0]} WHERE _id=? AND revision=? AND status<>'deleted'`)
    .bind(...update[1], input.id, input.revision).run();
  if (!result.meta.changes) throw failure('CONFLICT', '留言已变化，请刷新列表后重试');
  return { updated: true };
}

async function collect(db, input, request, secret, at) {
  const documents = analytics.normalize(input, at);
  const network = networkKey(request, secret, at);
  const minute = Math.floor(at / 60000);
  await limit(db, [
    [`event:visitor:${input.visitor}:${minute}`, 12],
    [`event:network:${network}:${minute}`, 120],
    [`event:global:${minute}`, 600]
  ], at);
  const insert = db.prepare(`INSERT INTO events (_id,visitor,session,kind,key,target,entry,title,at,day,receivedAt,device,source,test)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(_id) DO NOTHING`);
  await db.batch(documents.map(row => insert.bind(row._id, row.visitor, row.session, row.kind, row.key,
    row.target ?? null, row.entry ?? null, row.title, row.at, row.day, row.receivedAt, row.device, row.source, Number(row.test))));
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url), origin = request.headers.get('Origin');
    if (url.pathname === '/media' && env.MEDIA_ENABLED === 'true') return serveVideo(request, url);
    const admin = url.pathname.startsWith('/admin/');
    const originAllowed = origin === url.origin || origin === env.SITE_ORIGIN;
    const headers = { 'Cache-Control': 'no-store', 'Vary': 'Origin' };
    if (origin && originAllowed) Object.assign(headers, {
      'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-PlutonoC-Preview',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'
    });
    const respond = (status, payload) => payload === undefined
      ? new Response(null, { status, headers })
      : Response.json(payload, { status, headers });
    const okay = data => respond(200, { ok: true, data });
    if (origin && !originAllowed) return respond(403);
    if (request.method === 'OPTIONS') return respond(204);
    if (env.PREVIEW_MODE === 'true') {
      if (request.method === 'GET' && url.pathname === '/health') return okay({ environment: 'preview' });
      if (!matchesSecret(request.headers.get('X-PlutonoC-Preview'), env.PREVIEW_TOKEN)) return respond(403);
    }
    try {
      const at = Date.now();
      if (admin) {
        authorize(request, env.ADMIN_TOKEN);
        if (request.method !== 'POST') return respond(405);
        if (url.pathname === '/admin/publisher') {
          const input = await readBody(request, 5_250_000);
          // A staging URL may read a snapshot after authorization, but never mutate the live repository.
          if (env.PREVIEW_MODE === 'true' && input.action !== 'load' && input.action !== 'readAsset') return respond(403);
          try {
            return respond(200, await createPublisher(await publisherToken(env))(input));
          } catch (error) {
            if (env.PREVIEW_MODE === 'true') {
              const stage = error.previewStage || (error instanceof TypeError ? 'publisher-type-error' : 'publisher-unavailable');
              return respond(503, { ok: false, error: { code: 'UNAVAILABLE', stage } });
            }
            throw error;
          }
        }
        const input = await readBody(request);
        if (url.pathname === '/admin/session') return okay({ authenticated: true });
        if (url.pathname === '/admin/guestbook') return okay(await manageMessages(env.DB, input, at));
        if (url.pathname === '/admin/analytics') return okay(await analyticsQuery(env.DB, input, at));
      }
      if (url.pathname === '/guestbook' && request.method === 'GET') {
        return okay(await listMessages(env.DB, 'published', url.searchParams.get('cursor'), false));
      }
      if (!originAllowed) return respond(403);
      if (url.pathname === '/guestbook' && request.method === 'POST') {
        return okay(await submitMessage(env.DB, await readBody(request), request, env.NETWORK_SECRET, at));
      }
      if (url.pathname === '/analytics/collect' && request.method === 'POST') {
        await collect(env.DB, await readBody(request), request, env.NETWORK_SECRET, at);
        return respond(204);
      }
      return respond(404);
    } catch (error) {
      const code = error instanceof SyntaxError ? 'INVALID_INPUT' : error.code;
      const status = { INVALID_INPUT: 400, INVALID_RANGE: 400, INVALID_ACTION: 400, FORBIDDEN: 403, CONFLICT: 409, TOO_LARGE: 413, RATE_LIMITED: 429 }[code] || 503;
      return respond(status, { ok: false, error: { code: status === 503 ? 'UNAVAILABLE' : code,
        message: status === 503 ? '服务暂时不可用，请稍后重试' : error instanceof SyntaxError ? '请求格式无效' : error.message } });
    }
  },
  async scheduled(_controller, env) {
    const at = Date.now();
    await env.DB.batch([
      env.DB.prepare('DELETE FROM events WHERE at < ?').bind(at - 90 * DAY),
      env.DB.prepare('DELETE FROM rate_limits WHERE expiresAt < ?').bind(at)
    ]);
  }
};
