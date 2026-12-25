// POST /api/auth/signin — verify { username, password }, start a session.
import { NextResponse, type NextRequest } from "next/server";
import { verifyPassword } from "@/lib/auth/password";
import { findUserByUsername, hasAuthDb } from "@/lib/auth/db";
import { signSession, SESSION_COOKIE, SESSION_TTL_DAYS } from "@/lib/auth/session";
import { normalizeUsername, validUsername, validEmail } from "@/lib/auth/validate";
import { consumeAuthLimit, resetAuthLimit } from "@/lib/auth/shared-rate-limit";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  const { username, email, password } = body as { username?: string; email?: string; password?: string };
  const identifier = username ?? email;
  if (
    typeof identifier !== "string" ||
    (!validUsername(identifier) && !validEmail(identifier)) ||
    typeof password !== "string" ||
    !password || password.length > 72
  ) {
    return NextResponse.json({ error: "Enter a valid username and password." }, { status: 400 });
  }
  if (!hasAuthDb()) {
    return NextResponse.json({ error: "Sign in is unavailable right now (database offline)." }, { status: 503 });
  }
  try {
    if (!(await consumeAuthLimit(req, "signin"))) {
      return NextResponse.json({ error: "Too many attempts. Try again in 15 minutes." }, { status: 429 });
    }
  } catch {
    return NextResponse.json({ error: "Sign in is unavailable right now." }, { status: 503 });
  }

  const un = normalizeUsername(identifier);
  let user;
  try {
    user = await findUserByUsername(un);
  } catch {
    return NextResponse.json({ error: "Sign in is unavailable right now." }, { status: 503 });
  }
  // same error for unknown-user and wrong-password (no account enumeration)
  const verified = user ? verifyPassword(password, user.salt, user.passHash) : false;
  if (!verified || !user) {
    return NextResponse.json({ error: "Incorrect username or password." }, { status: 401 });
  }

  await resetAuthLimit(req, "signin").catch(() => {});

  const token = await signSession({ sub: user.id, username: user.username, email: user.email });
  const res = NextResponse.json({ ok: true, username: user.username, email: user.email });
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_DAYS * 86400,
  });
  return res;
}

