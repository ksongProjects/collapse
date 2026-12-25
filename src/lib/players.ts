import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";

import { cookies } from "next/headers";

import { getAttemptsCollection, getPlayersCollection, getSessionsCollection } from "@/lib/mongodb";
import { getPlayerKey, type Player } from "@/lib/player";

const SESSION_COOKIE = "collapse_session";
const SESSION_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;
const HASH_BYTES = 32;
const SCRYPT_OPTIONS = { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };

export async function hashPassword(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password.normalize("NFKC"), salt, HASH_BYTES, SCRYPT_OPTIONS, (error, key) =>
      error ? reject(error) : resolve(key),
    );
  });
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Admins can review flagged runs. Create the account before listing its name here. */
function isAdmin(playerId: string): boolean {
  return (process.env.ADMIN_PLAYERS ?? "").split(",").some((name) => {
    const key = getPlayerKey(name);
    return key !== "" && key === playerId;
  });
}

/** Creates the account and returns it, or null when the name is taken. */
export async function createPlayer(name: string, password: string): Promise<Player | null> {
  const players = await getPlayersCollection();
  const _id = getPlayerKey(name);
  const salt = randomBytes(16);
  const passwordHash = await hashPassword(password, salt);
  const { upsertedCount } = await players.updateOne(
    { _id },
    {
      $setOnInsert: {
        name,
        salt: salt.toString("base64"),
        passwordHash: passwordHash.toString("base64"),
        createdAt: new Date(),
      },
    },
    { upsert: true },
  );

  return upsertedCount === 1 ? { id: _id, name, isAdmin: isAdmin(_id) } : null;
}

export async function checkPassword(name: string, password: string): Promise<Player | null> {
  const players = await getPlayersCollection();
  const player = await players.findOne({ _id: getPlayerKey(name) });
  // Hash even when the player is unknown, so response times do not reveal names.
  const salt = player ? Buffer.from(player.salt, "base64") : randomBytes(16);
  const passwordHash = await hashPassword(password, salt);

  return player && timingSafeEqual(passwordHash, Buffer.from(player.passwordHash, "base64"))
    ? { id: player._id, name: player.name, isAdmin: isAdmin(player._id) }
    : null;
}

export async function isNameClaimed(name: string): Promise<boolean> {
  const players = await getPlayersCollection();

  return (await players.countDocuments({ _id: getPlayerKey(name) })) > 0;
}

export async function startSession(playerId: string): Promise<void> {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_LIFETIME_MS);
  // Only the hash is stored, so a database leak does not expose sessions.
  await (await getSessionsCollection()).insertOne({ _id: hashToken(token), playerId, expiresAt });
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

export async function endSession(): Promise<void> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  cookieStore.delete(SESSION_COOKIE);

  if (token) {
    await (await getSessionsCollection()).deleteOne({ _id: hashToken(token) });
  }
}

export async function getSessionPlayer(): Promise<Player | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;

  if (!token) {
    return null;
  }

  const session = await (
    await getSessionsCollection()
  ).findOne({ _id: hashToken(token), expiresAt: { $gt: new Date() } });

  if (!session) {
    return null;
  }

  const player = await (await getPlayersCollection()).findOne({ _id: session.playerId });

  return player ? { id: player._id, name: player.name, isAdmin: isAdmin(player._id) } : null;
}

/** Counts an attempt and reports whether the caller is still within the limit. */
export async function allowAttempt(
  key: string,
  limit: number,
  windowMinutes: number,
): Promise<boolean> {
  const windowMs = windowMinutes * 60 * 1000;
  const window = Math.floor(Date.now() / windowMs);
  const attempts = await getAttemptsCollection();
  const attempt = await attempts.findOneAndUpdate(
    { _id: `${key}:${window}` },
    { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date((window + 1) * windowMs) } },
    { upsert: true, returnDocument: "after" },
  );

  return (attempt?.count ?? 1) <= limit;
}

/** Vercel sets this header itself, so visitors cannot fake it there. */
export function getClientAddress(request: Request): string {
  return request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
}
