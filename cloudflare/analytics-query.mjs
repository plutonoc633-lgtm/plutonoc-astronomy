import { analytics } from './validation.generated.mjs';

const DAY = 86400000;
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const bad = code => Object.assign(new Error('无效的访问记录查询'), { code });

export async function analyticsQuery(db, input, now) {
  const dates = analytics.range(input, now);
  const conditions = 'test=? AND day BETWEEN ? AND ? AND at>=?';
  const params = [input.testOnly === true ? 1 : 0, dates.start, dates.end, now - 90 * DAY];
  const prepare = (select, suffix = '', bindings = []) =>
    db.prepare(`SELECT ${select} FROM events WHERE ${conditions} ${suffix}`).bind(...params, ...bindings);

  if (input.action === 'summary') {
    const statements = [
      prepare('kind AS _id, COUNT(*) AS count', 'GROUP BY kind'),
      prepare('COUNT(DISTINCT visitor) AS count'),
      prepare('day,kind,COUNT(*) AS count', 'GROUP BY day,kind'),
      prepare('day AS _id,COUNT(DISTINCT visitor) AS count', 'GROUP BY day'),
      prepare('key AS _id, MIN(title) AS title, COUNT(*) AS count', "AND kind='work' GROUP BY key ORDER BY count DESC,key LIMIT 20"),
      prepare('device AS _id,COUNT(*) AS count', "AND kind='page' GROUP BY device ORDER BY count DESC,device LIMIT 10"),
      prepare('source AS _id,COUNT(*) AS count', "AND kind='page' GROUP BY source ORDER BY count DESC,source LIMIT 20"),
      prepare('key AS _id,COUNT(*) AS count', "AND kind='interaction' GROUP BY key ORDER BY count DESC,key LIMIT 30"),
      prepare('target AS _id,MIN(title) AS title,COUNT(*) AS count', "AND kind='interaction' AND key='outbound' GROUP BY target ORDER BY count DESC,target LIMIT 20")
    ];
    const [counts, visitors, trends, trendVisitors, works, devices, sources, interactions, outbound] =
      (await db.batch(statements)).map(result => result.results);
    const trendCounts = trends.map(({ day, kind, count }) => ({ _id: { day, kind }, count }));
    return { dates, counts, visitors: visitors[0].count, trendCounts, trendVisitors, works, devices, sources, interactions, outbound };
  }
  if (input.action === 'visits') {
    const page = Math.min(10000, Math.max(0, Math.floor(Number(input.page) || 0)));
    const result = await prepare(
      'visitor,session,MIN(at) AS first,MAX(at) AS last,MIN(device) AS device,MIN(source) AS source,COUNT(*) AS actions',
      'GROUP BY visitor,session ORDER BY last DESC,session,visitor LIMIT 51 OFFSET ?', [page * 50]
    ).all();
    const rows = result.results.slice(0, 50).map(({ visitor, session, ...rest }) => ({ _id: { visitor, session }, ...rest }));
    return { rows, hasNext: result.results.length > 50, page };
  }
  if (input.action === 'detail') {
    if (!uuid.test(input.visitor) || !uuid.test(input.session)) throw bad('INVALID_INPUT');
    const { cursor } = input;
    if (cursor && (!Number.isSafeInteger(cursor.at) || cursor.at < 0 || !/^[a-f0-9]{64}$/.test(cursor.id))) throw bad('INVALID_INPUT');
    const after = cursor ? 'AND (at,_id) > (?,?)' : '';
    const bindings = [input.visitor, input.session];
    if (cursor) bindings.push(cursor.at, cursor.id);
    const result = await prepare(
      '_id, kind, key, target, entry, title, at, day, device, source',
      `AND visitor=? AND session=? ${after} ORDER BY at,_id LIMIT 501`, bindings
    ).all();
    const rows = result.results.slice(0, 500), last = rows.at(-1);
    return { rows, nextCursor: result.results.length > 500 ? { at: last.at, id: last._id } : null };
  }
  throw bad('INVALID_ACTION');
}
