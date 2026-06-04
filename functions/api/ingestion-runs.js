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

// DELETE /api/ingestion-runs?run=<id>  → remove one upload (its facts, raw files, run row, now-orphaned entities)
// DELETE /api/ingestion-runs?all=1      → clear the whole ingestion store
// (Read-only views are never touched; the dashboard's static data is independent of D1.)
export const onRequestDelete = async ({ request, env }) => {
  if (!env.DB) return json({ error: 'D1 binding (DB) is not configured' }, 500);
  const url = new URL(request.url);
  const run = url.searchParams.get('run');
  const all = url.searchParams.get('all');

  if (all === '1') {
    // best-effort: empty the R2 raw-file archive too
    if (env.RAW_FILES) {
      try {
        let cursor;
        do {
          const listed = await env.RAW_FILES.list({ cursor });
          for (const o of listed.objects) { try { await env.RAW_FILES.delete(o.key); } catch (e) {} }
          cursor = listed.truncated ? listed.cursor : undefined;
        } while (cursor);
      } catch (e) {}
    }
    await env.DB.batch([
      env.DB.prepare('DELETE FROM facts'),
      env.DB.prepare('DELETE FROM raw_files'),
      env.DB.prepare('DELETE FROM ingestion_runs'),
      env.DB.prepare('DELETE FROM entities'),
    ]);
    return json({ ok: true, cleared: 'all' });
  }

  if (run) {
    const runId = Number(run);
    if (!Number.isInteger(runId)) return json({ error: 'run must be an integer id' }, 400);
    // delete this run's archived raw files from R2 first
    if (env.RAW_FILES) {
      const { results } = await env.DB.prepare('SELECT r2_key FROM raw_files WHERE run_id = ?').bind(runId).all();
      for (const r of results) { if (r.r2_key) { try { await env.RAW_FILES.delete(r.r2_key); } catch (e) {} } }
    }
    await env.DB.batch([
      env.DB.prepare('DELETE FROM facts WHERE run_id = ?').bind(runId),
      env.DB.prepare('DELETE FROM raw_files WHERE run_id = ?').bind(runId),
      env.DB.prepare('DELETE FROM ingestion_runs WHERE id = ?').bind(runId),
    ]);
    // drop entities that no longer have any facts
    await env.DB.prepare('DELETE FROM entities WHERE id NOT IN (SELECT DISTINCT entity_id FROM facts)').run();
    return json({ ok: true, deletedRun: runId });
  }

  return json({ error: 'specify ?run=<id> or ?all=1' }, 400);
};
