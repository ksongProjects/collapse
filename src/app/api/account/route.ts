import { NextResponse } from "next/server";

import { isMongoConfigured } from "@/lib/mongodb";
import { getSessionPlayer } from "@/lib/players";

export const runtime = "nodejs";

export async function GET() {
  try {
    return NextResponse.json({ player: isMongoConfigured() ? await getSessionPlayer() : null });
  } catch (error) {
    console.error("Failed to load the account.", error);

    return NextResponse.json({ error: "Could not load your account." }, { status: 500 });
  }
}
