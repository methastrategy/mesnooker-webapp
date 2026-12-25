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

function firstValidIp(headerValue: string | null): string | null {
  if (!headerValue) return null;
  for (const part of headerValue.split(",")) {
    const candidate = part.trim();
    if (candidate && isIP(candidate) !== 0) {
      return candidate;
    }
  }
  return null;
}

export function extractClientIp(req: Request): string {
  if (process.env.VERCEL === "1") {
    return firstValidIp(req.headers.get("x-vercel-forwarded-for")) ?? "unknown";
  }
  return (
    firstValidIp(req.headers.get("cf-connecting-ip")) ??
    firstValidIp(req.headers.get("x-real-ip")) ??
    firstValidIp(req.headers.get("x-forwarded-for")) ??
    "unknown"
  );
}

function bucketKey(req: Request, action: "signin" | "signup" | "me"): string {
  return createHash("sha256").update(`${action}:${extractClientIp(req)}`).digest("hex");
}

export async function consumeAuthLimit(req: Request, action: "signin" | "signup" | "me"): Promise<boolean> {
  const pool = getPool();
  if (!pool) throw new Error("Authentication database unavailable");
  await ensureTable();
  const key = bucketKey(req, action);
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

export async function resetAuthLimit(req: Request, action: "signin" | "signup" | "me"): Promise<void> {
  const pool = getPool();
  if (!pool) return;
  await ensureTable();
  await pool.query("DELETE FROM auth_rate_limits WHERE bucket_key = $1", [bucketKey(req, action)]);
}
