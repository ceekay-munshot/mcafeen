# Deployment — mCaffeine dashboard + ingestion backend

The dashboard is a static file (`dashboard.html` → built to `dist/index.html`) served by **Cloudflare Pages**. The paid-data ingestion API runs as **Cloudflare Pages Functions** under `functions/api/**`, backed by **D1** (facts) and **R2** (raw-file archive). The Firecrawl key lives only as a Pages **secret**.

> All `wrangler` commands work via `npx wrangler …` if you don't have it installed globally.

---

## 0. One-time: log in
```bash
npx wrangler login
```

## 1. Create the D1 database
```bash
npx wrangler d1 create mcafeen-data
```
Copy the printed `database_id` into **`wrangler.toml`** (replace `REPLACE_WITH_D1_DATABASE_ID`).

## 2. Run the migration (creates entities / facts / ingestion_runs / raw_files)
```bash
# remote (the database Pages will use):
npx wrangler d1 migrations apply mcafeen-data --remote
# local copy (for `wrangler pages dev`):
npx wrangler d1 migrations apply mcafeen-data --local
```
Sanity check:
```bash
npx wrangler d1 execute mcafeen-data --remote --command "SELECT name FROM sqlite_master WHERE type='table';"
```

## 3. Create the R2 bucket (raw-file archive)
```bash
npx wrangler r2 bucket create mcafeen-raw-files
```

## 4. Bind D1 + R2 to the Pages project
Either commit the bindings in `wrangler.toml` (already declared: `DB`, `RAW_FILES`) **or** set them in the dashboard:
**Cloudflare dashboard → Workers & Pages → your Pages project → Settings → Functions → Bindings**
- D1 database binding → variable name **`DB`** → database **mcafeen-data**
- R2 bucket binding → variable name **`RAW_FILES`** → bucket **mcafeen-raw-files**

## 5. Firecrawl secret (already done — keep it this way)
The key is set in **Settings → Variables and Secrets** as **`FIRECRAWL_PARSE`** (encrypted secret).
- The code reads it only as `env.FIRECRAWL_PARSE`, server-side, in `functions/api/parse/pdf.js`.
- It is **never** in the repo, frontend JS, localStorage, or GitHub Actions.
- If your Firecrawl plan uses a different parse endpoint, add an env var **`FIRECRAWL_PARSE_URL`** (Variables, not secret) — the code falls back to `https://api.firecrawl.dev/v2/parse` (Firecrawl v2 `/parse`, multipart upload). If `FIRECRAWL_PARSE_URL` is already set to a `/v1/` URL, update it to the v2 URL or delete it — Firecrawl's v1 API is shut down.

## 6. Redeploy Pages
- **Git-connected project:** push to `main` — Pages auto-builds (`npm run build` → `dist/`) and picks up `functions/`.
- **Direct upload:** `npm run build && npx wrangler pages deploy dist`.

---

## API routes (all under the Pages domain, same-origin)
| Route | Method | Purpose |
|---|---|---|
| `/api/health` | GET | Which bindings are wired (booleans only) |
| `/api/parse/pdf` | POST | PDF → Firecrawl → `{markdown, rows}` (key server-side) |
| `/api/ingest/records` | POST | Append records → entities + append-only facts |
| `/api/facts` | GET | Facts (filter: `entity`, `metric`, `dataset`, `fy`) — basis for trends |
| `/api/entities` | GET | Entity registry + fact coverage |
| `/api/ingestion-runs` | GET | Upload audit log |

## Local development (functions + bindings)
```bash
npm run build
npx wrangler pages dev dist     # serves dashboard + /api/* with local D1/R2 from wrangler.toml
```
Then open the printed URL and go to **Data Sources** — the status chip should read **● Connected · Cloudflare D1**.
(The lightweight `.claude/serve.js` preview on :8765 does **not** run Functions, so there the page correctly shows **○ Local fallback** and stages to localStorage.)

## How the data model gives you trends
`facts` is **append-only** — re-ingesting FY26 next to FY25 just adds rows. Query a metric over time per entity:
```bash
npx wrangler d1 execute mcafeen-data --remote --command \
  "SELECT e.name, f.fy, f.value, f.ingested_at FROM facts f JOIN entities e ON e.id=f.entity_id WHERE f.metric='revenueCr' ORDER BY e.name, f.fy;"
```
