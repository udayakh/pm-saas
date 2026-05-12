/**
 * Hybrid auth:
 *   - On login we mint an opaque token, store its sha256 in `Session`,
 *     and sign a short JWT containing the session id + user id. The JWT
 *     is set as an httpOnly cookie.
 *   - On every request we verify the JWT signature (fast) and then look
 *     up the Session row to support revocation / hard logout.
 *
 * This gives us:
 *   - signed, tamper-proof cookies
 *   - the ability to invalidate sessions server-side
 *   - low-latency middleware checks (JWT verify, no DB) for `middleware.ts`
 *
 * The full database check happens inside API handlers via `requireUser()`.
 */
import { cookies } from "next/headers";
import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { prisma } from "./prisma";

const COOKIE_NAME = "pm_session";
const JWT_SECRET = process.env.JWT_SECRET || "dev-insecure-secret-do-not-use-in-prod";
const MAX_AGE = Number(process.env.SESSION_MAX_AGE_SECONDS ?? 60 * 60 * 24 * 7);

export interface SessionPayload {
  uid: string; // user id
  sid: string; // session id
}

const sha256 = (s: string) => crypto.createHash("sha256").update(s).digest("hex");
const randomToken = () => crypto.randomBytes(32).toString("base64url");

export async function createSession(opts: {
  userId: string;
  userAgent?: string | null;
  ip?: string | null;
}) {
  const token = randomToken();
  const tokenHash = sha256(token);
  const expiresAt = new Date(Date.now() + MAX_AGE * 1000);

  const session = await prisma.session.create({
    data: {
      userId: opts.userId,
      tokenHash,
      userAgent: opts.userAgent ?? null,
      ip: opts.ip ?? null,
      expiresAt,
    },
  });

  const jwtToken = jwt.sign({ uid: opts.userId, sid: session.id } as SessionPayload, JWT_SECRET, {
    expiresIn: MAX_AGE,
  });

  const store = await cookies();
  store.set(COOKIE_NAME, jwtToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE,
  });

  return { session, token };
}

export async function destroyCurrentSession() {
  const store = await cookies();
  const raw = store.get(COOKIE_NAME)?.value;
  if (raw) {
    try {
      const payload = jwt.verify(raw, JWT_SECRET) as SessionPayload;
      await prisma.session.update({
        where: { id: payload.sid },
        data: { revokedAt: new Date() },
      }).catch(() => { /* already gone */ });
    } catch { /* invalid token, just clear cookie */ }
  }
  store.set(COOKIE_NAME, "", { httpOnly: true, path: "/", maxAge: 0 });
}

/**
 * Validates the cookie and returns the *active* user, or null.
 * Performs the DB session lookup so revoked sessions are rejected.
 */
export async function getCurrentUser() {
  const store = await cookies();
  const raw = store.get(COOKIE_NAME)?.value;
  if (!raw) return null;

  let payload: SessionPayload;
  try {
    payload = jwt.verify(raw, JWT_SECRET) as SessionPayload;
  } catch {
    return null;
  }

  const session = await prisma.session.findUnique({
    where: { id: payload.sid },
    include: { user: true },
  });
  if (!session || session.revokedAt || session.expiresAt < new Date()) return null;
  if (session.user.deletedAt) return null;

  // Touch lastUsedAt occasionally (skip in hot paths if needed)
  if (Date.now() - session.lastUsedAt.getTime() > 60_000) {
    prisma.session.update({ where: { id: session.id }, data: { lastUsedAt: new Date() } })
      .catch(() => { /* non-fatal */ });
  }

  return session.user;
}

/** Lightweight check used in `middleware.ts` — just verifies JWT signature, no DB. */
export function verifyJwtFast(token: string): SessionPayload | null {
  try {
    return jwt.verify(token, JWT_SECRET) as SessionPayload;
  } catch {
    return null;
  }
}

export const SESSION_COOKIE_NAME = COOKIE_NAME;
