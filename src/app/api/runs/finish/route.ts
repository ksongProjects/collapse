import { ObjectId } from "mongodb";
import { NextResponse } from "next/server";

import { findReviewReasons } from "@/lib/bot-checks";
import { getRunsCollection, isMongoConfigured } from "@/lib/mongodb";
import { verifyRun } from "@/lib/runs";

export const runtime = "nodejs";

export async function POST(request: Request) {
  // Read the clock first so that database time does not count against the player.
  const receivedAt = Date.now();
  const body = (await request.json().catch(() => null)) as {
    runId?: unknown;
    moves?: unknown;
  } | null;

  if (typeof body?.runId !== "string" || !ObjectId.isValid(body.runId)) {
    return NextResponse.json({ error: "A valid run is required." }, { status: 400 });
  }

  if (!isMongoConfigured()) {
    return NextResponse.json(
      { error: "MongoDB is not configured. Set MONGODB_URI and MONGODB_DB." },
      { status: 503 },
    );
  }

  try {
    const collection = await getRunsCollection();
    const run = await collection.findOne({ _id: new ObjectId(body.runId) });

    if (!run) {
      return NextResponse.json({ error: "This run has expired." }, { status: 404 });
    }

    // A repeated request, for example after a lost response, keeps the first result.
    if (run.result) {
      return NextResponse.json(run.result);
    }

    const verification = verifyRun(run.board, body.moves, receivedAt - run.issuedAt.getTime());

    if (!verification.ok) {
      return NextResponse.json({ error: verification.error }, { status: 422 });
    }

    await collection.updateOne(
      { _id: run._id, result: { $exists: false } },
      {
        $set: {
          result: verification.result,
          moves: verification.moves,
          reviewReasons: findReviewReasons(verification.moves),
        },
      },
    );

    return NextResponse.json(verification.result);
  } catch (error) {
    console.error("Failed to verify a run.", error);

    return NextResponse.json({ error: "Could not verify this run." }, { status: 500 });
  }
}
