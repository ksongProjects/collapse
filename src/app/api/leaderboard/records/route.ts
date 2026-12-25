import { type WithId } from "mongodb";
import { NextResponse } from "next/server";

import { isDifficultyId } from "@/lib/difficulty";
import { sanitizePlayerNameInput } from "@/lib/leaderboard";
import {
  buildRecordsFilter,
  buildRecordsPipeline,
  LEADERBOARD_RECORDS_PAGE_SIZE,
  type LeaderboardRecordsPage,
} from "@/lib/leaderboard-records";
import {
  getLeaderboardCollection,
  isMongoConfigured,
  mapLeaderboardDocument,
  type LeaderboardDocument,
} from "@/lib/mongodb";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const difficulty = searchParams.get("difficulty");
  const query = sanitizePlayerNameInput(searchParams.get("q") ?? "");
  const offset = Number(searchParams.get("offset") ?? 0);

  if (!difficulty || !isDifficultyId(difficulty)) {
    return NextResponse.json({ error: "A valid difficulty is required." }, { status: 400 });
  }

  if (!Number.isSafeInteger(offset) || offset < 0) {
    return NextResponse.json({ error: "A valid offset is required." }, { status: 400 });
  }

  if (!isMongoConfigured()) {
    return NextResponse.json(
      { error: "MongoDB is not configured. Set MONGODB_URI and MONGODB_DB." },
      { status: 503 },
    );
  }

  try {
    const collection = await getLeaderboardCollection();
    const [documents, total] = await Promise.all([
      collection
        .aggregate<WithId<LeaderboardDocument> & { rank: number }>(
          buildRecordsPipeline(difficulty, query, offset),
        )
        .toArray(),
      collection.countDocuments(buildRecordsFilter(difficulty, query)),
    ]);

    const page: LeaderboardRecordsPage = {
      records: documents.map((document) => ({
        ...mapLeaderboardDocument(document),
        rank: document.rank,
      })),
      total,
      nextOffset:
        documents.length === LEADERBOARD_RECORDS_PAGE_SIZE ? offset + documents.length : null,
    };

    return NextResponse.json(page);
  } catch (error) {
    console.error("Failed to load leaderboard records.", error);

    return NextResponse.json({ error: "Could not load the leaderboard." }, { status: 500 });
  }
}
