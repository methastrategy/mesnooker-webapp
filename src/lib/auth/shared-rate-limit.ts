import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { getPool } from "./db";

let ready: Promise<void> | undefined;

async function ensureTable() {
  if (!ready) {
    const pool = getPool();
    if (!pool) throw new Error("Authentication database unavailable");
    ready = pool.query(`
      CREATE TABLE IF NOT EXISTS auth_rate_limits (
        bucket_key TEXT PRIMARY KEY,
        hits INTEGER NOT NULL,
        reset_at TIMESTAMPTZ NOT NULL
      )
    `).then(() => undefined).catch((error) => {
      ready = undefined;
      throw error;
    });
  }
  await ready;
}

export async function consumeAuthLimit(req: Request, action: "signin" | "signup" | "me"): Promise<boolean> {
  const pool = getPool();
  if (!pool) throw new Error("Authentication database unavailable");
  await ensureTable();
  const forwarded = process.env.VERCEL === "1" ? req.headers.get("x-vercel-forwarded-for") : null;
  const address = forwarded?.trim() || "";
  const identity = isIP(address) ? address : "unknown";
  const key = createHash("sha256").update(action + ":" + identity).digest("hex");
  const maxHits = action === "signin" ? 5 : action === "signup" ? 10 : 60;
  const windowSeconds = action === "signin" ? 900 : action === "signup" ? 600 : 60;
  const result = await pool.query(`
    INSERT INTO auth_rate_limits (bucket_key, hits, reset_at)
    VALUES ($1, 1, NOW() + $2 * INTERVAL '1 second')
    ON CONFLICT (bucket_key) DO UPDATE SET
      hits = CASE WHEN auth_rate_limits.reset_at <= NOW() THEN 1 ELSE auth_rate_limits.hits + 1 END,
      reset_at = CASE WHEN auth_rate_limits.reset_at <= NOW()
        THEN NOW() + $2 * INTERVAL '1 second' ELSE auth_rate_limits.reset_at END
    RETURNING hits
  `, [key, windowSeconds]);
  if (key.startsWith("00")) {
    await pool.query(`DELETE FROM auth_rate_limits WHERE reset_at < NOW() - INTERVAL '1 day'`);
  }
  return Number(result.rows[0].hits) <= maxHits;
}
