import { sanitizePlayerNameInput } from "@/lib/leaderboard";
import { getPlayerKey, MAX_PASSWORD_LENGTH } from "@/lib/player";

export async function readCredentials(
  request: Request,
): Promise<{ name: string; password: string } | null> {
  const body = (await request.json().catch(() => null)) as {
    name?: unknown;
    password?: unknown;
  } | null;

  if (typeof body?.name !== "string" || typeof body.password !== "string") {
    return null;
  }

  const name = sanitizePlayerNameInput(body.name);

  return getPlayerKey(name) && body.password.length <= MAX_PASSWORD_LENGTH
    ? { name, password: body.password }
    : null;
}
