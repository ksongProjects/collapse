import { NextResponse } from "next/server";

import { readCredentials } from "@/lib/account-request";
import { MIN_PASSWORD_LENGTH } from "@/lib/player";
import { allowAttempt, createPlayer, getClientAddress, startSession } from "@/lib/players";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const credentials = await readCredentials(request);

  if (!credentials || credentials.password.length < MIN_PASSWORD_LENGTH) {
    return NextResponse.json(
      { error: `Enter a name and a password of at least ${MIN_PASSWORD_LENGTH} characters.` },
      { status: 400 },
    );
  }

  try {
    if (!(await allowAttempt(`signup:${getClientAddress(request)}`, 10, 60))) {
      return NextResponse.json({ error: "Too many attempts. Try again later." }, { status: 429 });
    }

    const player = await createPlayer(credentials.name, credentials.password);

    if (!player) {
      return NextResponse.json({ error: "That name is taken." }, { status: 409 });
    }

    await startSession(player.id);

    return NextResponse.json({ player }, { status: 201 });
  } catch (error) {
    console.error("Failed to create an account.", error);

    return NextResponse.json({ error: "Could not create the account." }, { status: 500 });
  }
}
