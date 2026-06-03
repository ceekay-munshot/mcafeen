-- mcAFFEINE ingestion store (Cloudflare D1).
-- Design rule: facts are APPEND-ONLY and time-stamped — never UPDATE or DELETE a fact.
-- Re-ingesting a period writes a new fact row, so history accrues and trends fall out.

-- Canonical entity registry. norm_name dedupes the same entity across different drops.
CREATE TABLE IF NOT EXISTS entities (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,
  norm_name   TEXT NOT NULL UNIQUE,
  dataset     TEXT,                 -- vendors | competitors | other
  entity_type TEXT,                 -- RM | PM | Mfr | Competitor | ...
  created_at  TEXT NOT NULL
);

-- One ingestion run per confirmed upload batch (audit log).
CREATE TABLE IF NOT EXISTS ingestion_runs (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  dataset      TEXT,
  source       TEXT,
  file_name    TEXT,
  record_count INTEGER,
  fact_count   INTEGER,
  created_at   TEXT NOT NULL
);

-- Append-only facts. One row per (entity, period, metric) at ingest time.
CREATE TABLE IF NOT EXISTS facts (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  entity_id   INTEGER NOT NULL REFERENCES entities(id),
  dataset     TEXT,
  fy          TEXT,                 -- fiscal period label, e.g. FY25
  metric      TEXT NOT NULL,        -- revenueCr | ebitdaMarginPct | rocePct | patCr | debtorDays | fundingUSDm | valuationUSDm
  value       REAL,
  unit        TEXT,
  source      TEXT,
  confidence  TEXT,
  run_id      INTEGER REFERENCES ingestion_runs(id),
  ingested_at TEXT NOT NULL
);

-- Metadata for raw files archived in R2 (the bytes live in the bucket; this is the index).
CREATE TABLE IF NOT EXISTS raw_files (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id       INTEGER REFERENCES ingestion_runs(id),
  file_name    TEXT,
  content_type TEXT,
  size_bytes   INTEGER,
  r2_key       TEXT,
  created_at   TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_facts_entity ON facts(entity_id);
CREATE INDEX IF NOT EXISTS idx_facts_metric ON facts(metric);
CREATE INDEX IF NOT EXISTS idx_facts_fy     ON facts(fy);
CREATE INDEX IF NOT EXISTS idx_facts_ds     ON facts(dataset);
