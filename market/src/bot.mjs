// Paper bot bridge (indicator-lab paperbot, running on the owner's Azure VM).
// The bot holds its own Alpaca PAPER keys on the VM and places its own paper orders; this Worker
// never trades for it. It only keeps the owner's on/off switches and the bot's latest report.
//   GET  /_m/bot          public: switches, latest report, when it arrived
//   GET  /_m/bot/control  public: switches only (the bot reads them every minute)
//   POST /_m/bot/control  owner (X-Trade-Token): { stock?, spy_opt?, mu_opt? } booleans
//   POST /_m/bot/report   the bot (Authorization: Bearer BOT_REPORT_TOKEN): report JSON, at most 64 KB
export const SLEEVES = ['stock', 'spy_opt', 'mu_opt'];
const MAX_REPORT = 65536;
const ready = new WeakSet();

async function table(db) {
  if (ready.has(db)) return;
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS paper_bot (id INTEGER PRIMARY KEY, control TEXT NOT NULL, report TEXT, seen_at TEXT)'),
    db.prepare("INSERT OR IGNORE INTO paper_bot (id, control) VALUES (1, '{}')"),
  ]);
  ready.add(db);
}

// Anything but an explicit true is off, so a missing or damaged row can never switch a sleeve on.
const controlOf = (text) => {
  let c = {};
  try { c = JSON.parse(text || '{}') || {}; } catch (_) { /* treated as all off */ }
  return Object.fromEntries(SLEEVES.map((s) => [s, c[s] === true]));
};

export async function handleBot(request, env, url, { json, ownerOk, safeEq }) {
  const db = env.NOTES_DB;
  if (!db) return json(request, { error: 'bot_unavailable' }, 503);
  await table(db);
  const path = url.pathname;
  const read = () => db.prepare('SELECT control, report, seen_at FROM paper_bot WHERE id = 1').first();

  if (request.method === 'GET' && path === '/_m/bot/control') {
    return json(request, { control: controlOf((await read())?.control) });
  }
  if (request.method === 'GET' && path === '/_m/bot') {
    const row = await read();
    return json(request, { control: controlOf(row?.control), report: row?.report ? JSON.parse(row.report) : null,
      seen_at: row?.seen_at || null });
  }
  if (request.method === 'POST' && path === '/_m/bot/control') {
    if (!ownerOk(request, env)) return json(request, { error: 'unauthorized' }, 401);
    let body;
    try { body = await request.json(); } catch (_) { return json(request, { error: 'bad_json' }, 400); }
    const control = controlOf((await read())?.control);
    for (const s of SLEEVES) if (typeof body?.[s] === 'boolean') control[s] = body[s];
    await db.prepare('UPDATE paper_bot SET control = ? WHERE id = 1').bind(JSON.stringify(control)).run();
    return json(request, { control });
  }
  if (request.method === 'POST' && path === '/_m/bot/report') {
    if (!env.BOT_REPORT_TOKEN || !safeEq(request.headers.get('Authorization') || '', `Bearer ${env.BOT_REPORT_TOKEN}`)) {
      return json(request, { error: 'unauthorized' }, 401);
    }
    if (Number(request.headers.get('Content-Length') || 0) > MAX_REPORT) return json(request, { error: 'too_large' }, 413);
    const text = await request.text();
    if (text.length > MAX_REPORT) return json(request, { error: 'too_large' }, 413);
    let report;
    try { report = JSON.parse(text); } catch (_) { return json(request, { error: 'bad_json' }, 400); }
    if (!report || typeof report !== 'object' || Array.isArray(report)) return json(request, { error: 'bad_report' }, 400);
    await db.prepare('UPDATE paper_bot SET report = ?, seen_at = ? WHERE id = 1').bind(text, new Date().toISOString()).run();
    return json(request, { ok: true });
  }
  return json(request, { error: 'Not found' }, 404);
}
