import { NextResponse } from "next/server";

import { isDifficultyId } from "@/lib/difficulty";
import { sanitizePlayerNameInput } from "@/lib/leaderboard";
import {
  buildRecordsAheadFilter,
  buildRecordsFilter,
  LEADERBOARD_RECORDS_PAGE_SIZE,
  RECORDS_SORT,
  type LeaderboardRecordsPage,
} from "@/lib/leaderboard-records";
import {
  getLeaderboardCollection,
  isMongoConfigured,
  mapLeaderboardDocument,
} from "@/lib/mongodb";
import { isLeaderboardView } from "@/lib/seasons";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const difficulty = searchParams.get("difficulty");
  const view = searchParams.get("view") ?? "season";
  const query = sanitizePlayerNameInput(searchParams.get("q") ?? "");
  const offset = Number(searchParams.get("offset") ?? 0);

  if (!difficulty || !isDifficultyId(difficulty)) {
    return NextResponse.json({ error: "A valid difficulty is required." }, { status: 400 });
  }

  if (!isLeaderboardView(view)) {
    return NextResponse.json({ error: "A valid view is required." }, { status: 400 });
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
    const scope = { difficulty, view };
    const filter = buildRecordsFilter(scope, query);
    const [documents, total] = await Promise.all([
      collection
        .find(filter)
        .sort(RECORDS_SORT)
        .skip(offset)
        .limit(LEADERBOARD_RECORDS_PAGE_SIZE)
        .toArray(),
      collection.countDocuments(filter),
    ]);
    // Filtered records keep their position on the full leaderboard.
    const ranks = query
      ? await Promise.all(
          documents.map(
            async (document) =>
              (await collection.countDocuments(buildRecordsAheadFilter(scope, document))) + 1,
          ),
        )
      : documents.map((_, index) => offset + index + 1);

    const page: LeaderboardRecordsPage = {
      records: documents.map((document, index) => ({
        ...mapLeaderboardDocument(document),
        rank: ranks[index],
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
