// Shared helpers for the mCaffeine ingestion API (Cloudflare Pages Functions).
// Files prefixed with "_" are NOT routed by Pages — safe to import from routes.

export const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

// Canonical numeric metrics a "record" can carry. One fact row is written per non-null metric.
export const METRICS = ['revenueCr', 'ebitdaMarginPct', 'rocePct', 'patCr', 'debtorDays', 'fundingUSDm', 'valuationUSDm'];

// Normalised entity key for dedupe (the same entity from different drops maps to one id).
export const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();

export const nowISO = () => new Date().toISOString();

// Extract rows from the first GitHub-flavoured markdown table in a string.
export function mdTablesToRows(md) {
  const lines = (md || '').split('\n').filter((l) => l.trim().startsWith('|'));
  if (lines.length < 3) return [];
  const cells = (l) => l.split('|').slice(1, -1).map((c) => c.trim());
  const head = cells(lines[0]);
  const out = [];
  for (let i = 2; i < lines.length; i++) {
    const c = cells(lines[i]);
    if (c.length !== head.length) continue;
    const o = {};
    head.forEach((h, j) => (o[h] = c[j]));
    out.push(o);
  }
  return out;
}
