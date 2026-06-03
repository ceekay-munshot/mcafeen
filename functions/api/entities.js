// GET /api/entities — the canonical entity registry with fact coverage.
import { json } from './_lib.js';

export const onRequestGet = async ({ env }) => {
  if (!env.DB) return json({ error: 'D1 binding (DB) is not configured' }, 500);
  const { results } = await env.DB.prepare(
    'SELECT e.id, e.name, e.dataset, e.entity_type, COUNT(f.id) AS fact_count, ' +
      'MAX(f.ingested_at) AS last_ingested ' +
      'FROM entities e LEFT JOIN facts f ON f.entity_id = e.id ' +
      'GROUP BY e.id ORDER BY e.name COLLATE NOCASE'
  ).all();
  return json({ count: results.length, entities: results });
};
