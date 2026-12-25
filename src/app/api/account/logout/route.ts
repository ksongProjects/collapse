import { NextResponse } from "next/server";

import { endSession } from "@/lib/players";

export const runtime = "nodejs";

export async function POST() {
  try {
    await endSession();

    return NextResponse.json({ player: null });
  } catch (error) {
    console.error("Failed to sign out.", error);

    return NextResponse.json({ error: "Could not sign out." }, { status: 500 });
  }
}
