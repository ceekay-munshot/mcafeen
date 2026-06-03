// GET /api/facts — time-stamped facts (the basis for trends).
// Optional filters: ?entity=<norm name> &metric=<metric> &dataset=<vendors|competitors|other> &fy=<FY25>
import { json, norm } from './_lib.js';

export const onRequestGet = async ({ request, env }) => {
  if (!env.DB) return json({ error: 'D1 binding (DB) is not configured' }, 500);
  const url = new URL(request.url);
  const entity = url.searchParams.get('entity');
  const metric = url.searchParams.get('metric');
  const dataset = url.searchParams.get('dataset');
  const fy = url.searchParams.get('fy');

  let q =
    'SELECT f.id, e.name AS entity, e.norm_name, f.dataset, f.fy, f.metric, f.value, f.source, f.confidence, f.run_id, f.ingested_at ' +
    'FROM facts f JOIN entities e ON e.id = f.entity_id WHERE 1=1';
  const binds = [];
  if (entity) { q += ' AND e.norm_name = ?'; binds.push(norm(entity)); }
  if (metric) { q += ' AND f.metric = ?'; binds.push(metric); }
  if (dataset) { q += ' AND f.dataset = ?'; binds.push(dataset); }
  if (fy) { q += ' AND f.fy = ?'; binds.push(fy); }
  q += ' ORDER BY f.ingested_at DESC, f.id DESC LIMIT 2000';

  const { results } = await env.DB.prepare(q).bind(...binds).all();
  return json({ count: results.length, facts: results });
};
