// Spin or Stay — server
// Serves the experiment, saves each participant's choices, and serves the class results.
// Storage: Postgres if DATABASE_URL is set (recommended on Heroku), otherwise a local file.

const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = process.env.PORT || 3000;
const ADMIN_KEY = process.env.ADMIN_KEY || "econ";
const PUBLIC_DIR = path.join(__dirname, "public");
const DATA_FILE = path.join(__dirname, "data", "submissions.jsonl");

// ---------- storage ----------
let pool = null;
async function initStorage() {
  if (process.env.DATABASE_URL) {
    const { Pool } = require("pg");
    // Heroku needs SSL; some hosts' internal database URLs (e.g. Render) don't support it — try both.
    pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
    try {
      await pool.query("SELECT 1");
    } catch (e) {
      await pool.end().catch(() => {});
      pool = new Pool({ connectionString: process.env.DATABASE_URL });
    }
    await pool.query(
      `CREATE TABLE IF NOT EXISTS submissions (
         id TEXT PRIMARY KEY,
         created_at TIMESTAMPTZ DEFAULT now(),
         payload JSONB NOT NULL
       )`
    );
    console.log("Storage: Postgres");
  } else {
    fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    console.log("Storage: local file " + DATA_FILE + " (data is lost when a Heroku dyno restarts — add Heroku Postgres for safety)");
  }
}

async function saveSubmission(payload) {
  const id = String(payload.participantId || crypto.randomUUID());
  payload.receivedAt = new Date().toISOString();
  if (pool) {
    await pool.query(
      `INSERT INTO submissions (id, payload) VALUES ($1, $2)
       ON CONFLICT (id) DO UPDATE SET payload = EXCLUDED.payload`,
      [id, payload]
    );
  } else {
    fs.appendFileSync(DATA_FILE, JSON.stringify(payload) + "\n");
  }
}

async function loadSubmissions() {
  if (pool) {
    const r = await pool.query("SELECT payload FROM submissions ORDER BY created_at");
    return r.rows.map((x) => x.payload);
  }
  if (!fs.existsSync(DATA_FILE)) return [];
  const byId = new Map();
  for (const line of fs.readFileSync(DATA_FILE, "utf8").split("\n")) {
    if (!line.trim()) continue;
    try {
      const p = JSON.parse(line);
      byId.set(p.participantId, p); // keep the latest copy per participant
    } catch (e) {}
  }
  return [...byId.values()];
}

async function clearSubmissions() {
  if (pool) await pool.query("DELETE FROM submissions");
  else if (fs.existsSync(DATA_FILE)) fs.unlinkSync(DATA_FILE);
}

// ---------- CSV export: one row per choice ----------
function toCSV(subs) {
  const cols = [
    "participantId", "nickname", "topPrize", "middlePrize", "block", "trialNumber",
    "type", "context", "topChancePlainPct", "checkId", "riskySide", "chosenSide",
    "choseRisky", "correctCheck", "rtMs",
    "left_topPct", "left_midPct", "left_nonePct", "right_topPct", "right_midPct", "right_nonePct",
  ];
  const esc = (v) => {
    if (v === undefined || v === null) return "";
    const s = String(v);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const rows = [cols.join(",")];
  for (const s of subs) {
    for (const t of s.trials || []) {
      rows.push([
        s.participantId, s.nickname, s.topPrize, s.middlePrize, t.block, t.trialNumber,
        t.type, t.context, t.k, t.checkId, t.riskySide, t.chosenSide,
        t.choseRisky, t.correct, t.rt,
        t.left.top, t.left.mid, t.left.none, t.right.top, t.right.mid, t.right.none,
      ].map(esc).join(","));
    }
  }
  return rows.join("\n");
}

// ---------- http ----------
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon" };

function send(res, code, body, type = "application/json") {
  res.writeHead(code, { "Content-Type": type, "Cache-Control": "no-store" });
  res.end(typeof body === "string" ? body : JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (c) => {
      data += c;
      if (data.length > 2e6) { reject(new Error("too large")); req.destroy(); }
    });
    req.on("end", () => resolve(data));
    req.on("error", reject);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://x");
    const p = url.pathname;
    const keyOk = url.searchParams.get("key") === ADMIN_KEY;

    if (p === "/api/submit" && req.method === "POST") {
      const payload = JSON.parse(await readBody(req));
      if (!payload || !Array.isArray(payload.trials)) return send(res, 400, { error: "bad payload" });
      await saveSubmission(payload);
      return send(res, 200, { ok: true });
    }
    if (p === "/api/data") {
      if (!keyOk) return send(res, 403, { error: "wrong key" });
      return send(res, 200, await loadSubmissions());
    }
    if (p === "/api/export.csv") {
      if (!keyOk) return send(res, 403, "wrong key", "text/plain");
      res.writeHead(200, { "Content-Type": "text/csv", "Content-Disposition": 'attachment; filename="spin-or-stay-choices.csv"' });
      return res.end(toCSV(await loadSubmissions()));
    }
    if (p === "/api/reset" && req.method === "POST") {
      if (!keyOk) return send(res, 403, { error: "wrong key" });
      await clearSubmissions();
      return send(res, 200, { ok: true });
    }

    // static files
    let file = p === "/" ? "/index.html" : p === "/results" ? "/results.html" : p;
    const full = path.normalize(path.join(PUBLIC_DIR, file));
    if (!full.startsWith(PUBLIC_DIR) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
      return send(res, 404, "Not found", "text/plain");
    }
    res.writeHead(200, { "Content-Type": MIME[path.extname(full)] || "application/octet-stream" });
    fs.createReadStream(full).pipe(res);
  } catch (e) {
    console.error(e);
    send(res, 500, { error: "server error" });
  }
});

initStorage().then(() => {
  server.listen(PORT, () => {
    console.log(`Spin or Stay running on http://localhost:${PORT}`);
    if (ADMIN_KEY === "econ") console.log('Results key is the default "econ" — set ADMIN_KEY to change it.');
  });
});
