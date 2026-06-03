// POST /api/ingest/records — append-only ingestion into D1.
// Body: { records: [...], fileName?, rawFile?: {fileName, contentType, size, r2Key} }
// Each record is an entity-period row; one fact row is written per non-null metric.
// FACTS ARE NEVER UPDATED OR DELETED — re-ingesting a year appends a new, time-stamped fact.
import { json, norm, METRICS, nowISO } from '../_lib.js';

export const onRequestPost = async ({ request, env }) => {
  if (!env.DB) return json({ error: 'D1 binding (DB) is not configured on this Pages project' }, 500);

  let body;
  try {
    body = await request.json();
  } catch (e) {
    return json({ error: 'invalid JSON body' }, 400);
  }
  const records = Array.isArray(body) ? body : (body && body.records) || [];
  if (!records.length) return json({ error: 'no records provided' }, 400);

  const now = nowISO();
  const dataset = records[0].dataset || 'other';
  const source = records[0].source || null;
  const fileName = (body && body.fileName) || null;

  // 1) ingestion run
  const run = await env.DB.prepare(
    'INSERT INTO ingestion_runs (dataset, source, file_name, record_count, fact_count, created_at) VALUES (?,?,?,?,?,?) RETURNING id'
  ).bind(dataset, source, fileName, records.length, 0, now).first();
  const runId = run.id;

  // 2) optional raw-file metadata (PDF path forwards r2Key from /api/parse/pdf)
  if (body && body.rawFile && body.rawFile.r2Key) {
    const rf = body.rawFile;
    await env.DB.prepare(
      'INSERT INTO raw_files (run_id, file_name, content_type, size_bytes, r2_key, created_at) VALUES (?,?,?,?,?,?)'
    ).bind(runId, rf.fileName || fileName, rf.contentType || null, rf.size || null, rf.r2Key, now).run();
  }

  // 3) upsert entities + append facts
  let factCount = 0;
  const factStmts = [];
  for (const r of records) {
    const name = String(r.entity || '').trim();
    if (!name) continue;
    const ent = await env.DB.prepare(
      'INSERT INTO entities (name, norm_name, dataset, entity_type, created_at) VALUES (?,?,?,?,?) ' +
        'ON CONFLICT(norm_name) DO UPDATE SET dataset=excluded.dataset, name=excluded.name RETURNING id'
    ).bind(name, norm(name), r.dataset || dataset, r.entityType || null, now).first();
    const entId = ent.id;
    for (const m of METRICS) {
      const v = r[m];
      if (v != null && v !== '' && !Number.isNaN(Number(v))) {
        factStmts.push(
          env.DB.prepare(
            'INSERT INTO facts (entity_id, dataset, fy, metric, value, source, confidence, run_id, ingested_at) VALUES (?,?,?,?,?,?,?,?,?)'
          ).bind(entId, r.dataset || dataset, r.fy || null, m, Number(v), r.source || source, r.confidence || null, runId, now)
        );
        factCount++;
      }
    }
  }
  if (factStmts.length) await env.DB.batch(factStmts);
  await env.DB.prepare('UPDATE ingestion_runs SET fact_count=? WHERE id=?').bind(factCount, runId).run();

  return json({ ok: true, runId, records: records.length, facts: factCount });
};
