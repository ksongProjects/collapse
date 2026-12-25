import { MongoServerError, ObjectId, type WithId } from "mongodb";
import { NextResponse } from "next/server";

import { sanitizePlayerNameInput } from "@/lib/leaderboard";
import { buildRecordsFilter, RECORDS_SORT } from "@/lib/leaderboard-records";
import {
  DUPLICATE_KEY_CODE,
  getLeaderboardCollection,
  getReplaysCollection,
  getRunsCollection,
  isMongoConfigured,
  mapLeaderboardDocument,
  type LeaderboardDocument,
} from "@/lib/mongodb";
import { getPlayerKey } from "@/lib/player";
import { getSessionPlayer, isNameClaimed } from "@/lib/players";
import { isLeaderboardView } from "@/lib/seasons";
import { isDifficultyId } from "@/lib/difficulty";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const difficulty = searchParams.get("difficulty");
  const view = searchParams.get("view") ?? "season";

  if (!difficulty || !isDifficultyId(difficulty)) {
    return NextResponse.json({ error: "A valid difficulty is required." }, { status: 400 });
  }

  if (!isLeaderboardView(view)) {
    return NextResponse.json({ error: "A valid view is required." }, { status: 400 });
  }

  if (!isMongoConfigured()) {
    return NextResponse.json(
      { error: "MongoDB is not configured. Set MONGODB_URI and MONGODB_DB." },
      { status: 503 },
    );
  }

  try {
    const collection = await getLeaderboardCollection();
    const records = await collection
      .find(buildRecordsFilter({ difficulty, view }))
      .sort(RECORDS_SORT)
      .limit(10)
      .toArray();

    return NextResponse.json({
      records: records.map(mapLeaderboardDocument),
    });
  } catch (error) {
    console.error("Failed to load leaderboard records.", error);

    return NextResponse.json({ error: "Could not load the leaderboard." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!isMongoConfigured()) {
    return NextResponse.json(
      { error: "MongoDB is not configured. Set MONGODB_URI and MONGODB_DB." },
      { status: 503 },
    );
  }

  let payload: unknown;

  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const body =
    typeof payload === "object" && payload !== null ? (payload as Record<string, unknown>) : {};
  const guestName = sanitizePlayerNameInput(String(body.playerName ?? ""));

  if (typeof body.runId !== "string" || !ObjectId.isValid(body.runId)) {
    return NextResponse.json(
      { error: "This win cannot be saved. Refresh the page and play again." },
      { status: 400 },
    );
  }

  try {
    const player = await getSessionPlayer();
    const playerName = player?.name ?? guestName;

    if (!getPlayerKey(playerName)) {
      return NextResponse.json(
        { error: "Enter a name up to 10 characters long." },
        { status: 400 },
      );
    }

    if (!player && (await isNameClaimed(playerName))) {
      return NextResponse.json(
        { error: "That name belongs to a player. Sign in, or choose another name." },
        { status: 409 },
      );
    }

    const runs = await getRunsCollection();
    const run = await runs.findOne({ _id: new ObjectId(body.runId) });

    if (!run?.result) {
      return NextResponse.json({ error: "This run has not been verified." }, { status: 422 });
    }

    const collection = await getLeaderboardCollection();
    const reasons = run.reviewReasons ?? [];
    const document: WithId<LeaderboardDocument> = {
      // Reusing the run's id means each run can only be saved once.
      _id: run._id,
      playerName,
      difficulty: run.difficulty,
      clickCount: run.result.clickCount,
      completionTimeMs: run.result.completionTimeMs,
      createdAt: new Date(),
      ...(run.dailyDate && { dailyDate: run.dailyDate }),
      ...(player && { playerId: player.id }),
      ...(run.moves && { hasReplay: true }),
      ...(reasons.length > 0 && { review: { status: "pending" as const, reasons } }),
    };

    if (run.moves) {
      // Saved first, so that a listed replay always exists.
      await (
        await getReplaysCollection()
      ).updateOne(
        { _id: run._id },
        { $setOnInsert: { board: run.board, moves: run.moves } },
        { upsert: true },
      );
    }

    await collection.insertOne(document);

    return NextResponse.json(
      { record: mapLeaderboardDocument(document), underReview: reasons.length > 0 },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof MongoServerError && error.code === DUPLICATE_KEY_CODE) {
      return NextResponse.json({ error: "This win is already saved." }, { status: 409 });
    }

    console.error("Failed to save leaderboard record.", error);

    return NextResponse.json({ error: "Could not save the leaderboard record." }, { status: 500 });
  }
}
