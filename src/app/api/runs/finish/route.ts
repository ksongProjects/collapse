import { ObjectId } from "mongodb";
import { NextResponse } from "next/server";

import { findReviewReasons } from "@/lib/bot-checks";
import { buildRecordsFilter, RECORDS_SORT } from "@/lib/leaderboard-records";
import {
  getLeaderboardCollection,
  getRunsCollection,
  isMongoConfigured,
  type RunDocument,
} from "@/lib/mongodb";
import { getSessionPlayer } from "@/lib/players";
import { verifyRun } from "@/lib/runs";

export const runtime = "nodejs";

/** The signed-in player's best saved win on the same kind of board. */
async function getPlayerBest({ difficulty, dailyDate }: RunDocument) {
  try {
    const player = await getSessionPlayer();

    if (!player) {
      return { isGuest: true, previousBest: null };
    }

    const best = await (
      await getLeaderboardCollection()
    ).findOne(
      {
        ...buildRecordsFilter({ difficulty, view: dailyDate ? "daily" : "season" }),
        // A run started before midnight still belongs to the day before.
        ...(dailyDate && { dailyDate }),
        playerId: player.id,
      },
      { sort: RECORDS_SORT },
    );

    return {
      isGuest: false,
      previousBest: best && {
        completionTimeMs: best.completionTimeMs,
        clickCount: best.clickCount,
      },
    };
  } catch (error) {
    // The run is already verified, so a missing comparison must not fail it.
    console.error("Failed to load a personal best.", error);

    return null;
  }
}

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
      return NextResponse.json({ ...run.result, best: await getPlayerBest(run) });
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

    return NextResponse.json({ ...verification.result, best: await getPlayerBest(run) });
  } catch (error) {
    console.error("Failed to verify a run.", error);

    return NextResponse.json({ error: "Could not verify this run." }, { status: 500 });
  }
}
