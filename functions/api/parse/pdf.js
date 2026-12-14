// POST /api/parse/pdf — server-side PDF parsing via Firecrawl.
// The Firecrawl key (env.FIRECRAWL_PARSE) NEVER reaches the browser.
// Accepts multipart/form-data (field "file") or a raw PDF body.
import { json, mdTablesToRows } from '../_lib.js';

// Firecrawl v2 file upload endpoint: multipart/form-data with a "file" field; the
// response is shaped like a scrape response ({ success, data: { markdown, ... } }).
// (There never was a /v1/parse — it returned 404.) See DEPLOYMENT.md.
// Override with the FIRECRAWL_PARSE_URL env var if your account uses a different path.
const DEFAULT_FIRECRAWL_URL = 'https://api.firecrawl.dev/v2/parse';

export const onRequestPost = async ({ request, env }) => {
  if (!env.FIRECRAWL_PARSE) {
    return json({ error: 'FIRECRAWL_PARSE secret is not configured on this Pages project' }, 500);
  }

  let file = null;
  let fileName = 'upload.pdf';
  let contentType = 'application/pdf';
  const ct = request.headers.get('content-type') || '';
  try {
    if (ct.includes('multipart/form-data')) {
      const form = await request.formData();
      file = form.get('file');
      if (file && typeof file === 'object') {
        fileName = file.name || fileName;
        contentType = file.type || contentType;
      }
    } else {
      const buf = await request.arrayBuffer();
      file = new File([buf], fileName, { type: contentType });
    }
  } catch (e) {
    return json({ error: 'could not read upload: ' + e.message }, 400);
  }
  if (!file) return json({ error: 'no file provided (send multipart field "file" or a raw PDF body)' }, 400);

  // Best-effort raw-file archive to R2 (audit trail). Non-fatal if it fails / R2 unbound.
  let r2Key = null;
  if (env.RAW_FILES) {
    try {
      r2Key = 'raw/' + Date.now() + '-' + fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
      await env.RAW_FILES.put(r2Key, file.stream(), { httpMetadata: { contentType } });
    } catch (e) {
      r2Key = null;
    }
  }

  // Call Firecrawl server-side.
  const url = env.FIRECRAWL_PARSE_URL || DEFAULT_FIRECRAWL_URL;
  let fc;
  try {
    const fd = new FormData();
    fd.append('file', file, fileName);
    fc = await fetch(url, { method: 'POST', headers: { Authorization: 'Bearer ' + env.FIRECRAWL_PARSE }, body: fd });
  } catch (e) {
    return json({ error: 'firecrawl request failed: ' + e.message, r2Key }, 502);
  }
  if (!fc.ok) {
    const detail = await fc.text().catch(() => '');
    return json({ error: 'firecrawl ' + fc.status, detail: detail.slice(0, 400), r2Key }, 502);
  }

  let data;
  try {
    data = await fc.json();
  } catch (e) {
    data = { markdown: await fc.text().catch(() => '') };
  }
  const markdown = data.markdown || (data.data && data.data.markdown) || data.content || '';
  const rows = mdTablesToRows(markdown);

  return json({
    ok: true,
    fileName,
    contentType,
    r2Key,
    markdown,
    rows,
    columns: rows.length ? Object.keys(rows[0]) : [],
    summary: markdown.slice(0, 500),
  });
};
