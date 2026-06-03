// GET /api/health — reports which bindings are wired (no secrets leaked).
import { json, nowISO } from './_lib.js';

export const onRequestGet = async ({ env }) => {
  return json({
    ok: true,
    service: 'mcafeen-ingestion',
    time: nowISO(),
    bindings: {
      d1: !!env.DB,
      r2: !!env.RAW_FILES,
      firecrawl: !!env.FIRECRAWL_PARSE, // boolean only — never the value
    },
  });
};
