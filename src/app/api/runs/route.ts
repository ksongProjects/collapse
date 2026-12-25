import { randomBytes } from "node:crypto";

import { ObjectId } from "mongodb";
import { NextResponse } from "next/server";

import { getDailyDate } from "@/lib/daily";
import { getDailyBoard } from "@/lib/daily-board";
import { DIFFICULTY_PRESETS, isDifficultyId } from "@/lib/difficulty";
import { createBoardData } from "@/lib/game";
import { getRunsCollection, isMongoConfigured } from "@/lib/mongodb";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    difficulty?: unknown;
    daily?: unknown;
  } | null;
  const difficulty = body?.difficulty;

  if (typeof difficulty !== "string" || !isDifficultyId(difficulty)) {
    return NextResponse.json({ error: "A valid difficulty is required." }, { status: 400 });
  }

  if (!isMongoConfigured()) {
    return NextResponse.json(
      { error: "MongoDB is not configured. Set MONGODB_URI and MONGODB_DB." },
      { status: 503 },
    );
  }

  try {
    const collection = await getRunsCollection();
    const { size, colorCount } = DIFFICULTY_PRESETS[difficulty];
    const dailyDate = body?.daily === true ? getDailyDate() : undefined;
    const board = dailyDate
      ? await getDailyBoard(dailyDate, difficulty)
      : createBoardData(size, colorCount).board;
    // Fully random, unlike a default ObjectId, so other players' runs cannot be guessed.
    const runId = new ObjectId(randomBytes(12));

    await collection.insertOne({
      _id: runId,
      difficulty,
      board,
      issuedAt: new Date(),
      ...(dailyDate && { dailyDate }),
    });

    return NextResponse.json(
      { runId: runId.toString(), board, dailyDate: dailyDate ?? null },
      { status: 201 },
    );
  } catch (error) {
    console.error("Failed to start a run.", error);

    return NextResponse.json({ error: "Could not start a ranked run." }, { status: 500 });
  }
}
