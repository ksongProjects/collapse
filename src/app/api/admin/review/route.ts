import { ObjectId } from "mongodb";
import { NextResponse } from "next/server";

import { getLeaderboardCollection } from "@/lib/mongodb";
import { getSessionPlayer } from "@/lib/players";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    id?: unknown;
    status?: unknown;
  } | null;

  try {
    const player = await getSessionPlayer();

    if (!player?.isAdmin) {
      return NextResponse.json({ error: "Not found." }, { status: 404 });
    }

    if (
      typeof body?.id !== "string" ||
      !ObjectId.isValid(body.id) ||
      (body.status !== "approved" && body.status !== "rejected")
    ) {
      return NextResponse.json({ error: "A valid decision is required." }, { status: 400 });
    }

    const { matchedCount } = await (
      await getLeaderboardCollection()
    ).updateOne(
      { _id: new ObjectId(body.id), review: { $exists: true } },
      { $set: { "review.status": body.status } },
    );

    return matchedCount === 1
      ? NextResponse.json({ status: body.status })
      : NextResponse.json({ error: "This run is not under review." }, { status: 404 });
  } catch (error) {
    console.error("Failed to review a run.", error);

    return NextResponse.json({ error: "Could not save the decision." }, { status: 500 });
  }
}
