import { NextResponse } from "next/server";

import { readCredentials } from "@/lib/account-request";
import { getPlayerKey } from "@/lib/player";
import { allowAttempt, checkPassword, getClientAddress, startSession } from "@/lib/players";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const credentials = await readCredentials(request);

  if (!credentials) {
    return NextResponse.json({ error: "Enter your name and password." }, { status: 400 });
  }

  try {
    const { name, password } = credentials;
    const attemptKey = `login:${getClientAddress(request)}:${getPlayerKey(name)}`;

    if (!(await allowAttempt(attemptKey, 10, 15))) {
      return NextResponse.json({ error: "Too many attempts. Try again later." }, { status: 429 });
    }

    const player = await checkPassword(name, password);

    if (!player) {
      return NextResponse.json({ error: "Wrong name or password." }, { status: 401 });
    }

    await startSession(player.id);

    return NextResponse.json({ player });
  } catch (error) {
    console.error("Failed to sign in.", error);

    return NextResponse.json({ error: "Could not sign in." }, { status: 500 });
  }
}
