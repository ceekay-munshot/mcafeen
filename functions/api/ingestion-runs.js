// GET /api/ingestion-runs — audit log of every confirmed upload batch (newest first).
import { json } from './_lib.js';

export const onRequestGet = async ({ env }) => {
  if (!env.DB) return json({ error: 'D1 binding (DB) is not configured' }, 500);
  const { results } = await env.DB.prepare(
    'SELECT r.id, r.dataset, r.source, r.file_name, r.record_count, r.fact_count, r.created_at, ' +
      '(SELECT COUNT(*) FROM raw_files rf WHERE rf.run_id = r.id) AS raw_files ' +
      'FROM ingestion_runs r ORDER BY r.created_at DESC, r.id DESC LIMIT 200'
  ).all();
  return json({ count: results.length, runs: results });
};
