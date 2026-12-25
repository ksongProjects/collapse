/** @jest-environment node */

jest.mock("@/lib/players", () => ({
  getSessionPlayer: jest.fn(),
  isNameClaimed: jest.fn(),
}));

jest.mock("@/lib/mongodb", () => ({
  DUPLICATE_KEY_CODE: 11000,
  getLeaderboardCollection: jest.fn(),
  getReplaysCollection: jest.fn(),
  getRunsCollection: jest.fn(),
  isMongoConfigured: jest.fn(),
  mapLeaderboardDocument: jest.fn((document: {
    _id: { toString(): string };
    playerName: string;
    difficulty: string;
    clickCount: number;
    completionTimeMs: number;
    createdAt: Date;
  }) => ({
    id: document._id.toString(),
    playerName: document.playerName,
    difficulty: document.difficulty,
    clickCount: document.clickCount,
    completionTimeMs: document.completionTimeMs,
    createdAt: document.createdAt.toISOString(),
  })),
}));

import { MongoServerError, ObjectId } from "mongodb";

import { GET, POST } from "@/app/api/leaderboard/route";
import {
  getLeaderboardCollection,
  getReplaysCollection,
  getRunsCollection,
  isMongoConfigured,
} from "@/lib/mongodb";
import { getSessionPlayer, isNameClaimed } from "@/lib/players";
import { CURRENT_SEASON_START } from "@/lib/seasons";

describe("/api/leaderboard", () => {
  const queryChain = {
    sort: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    toArray: jest.fn(),
  };

  const collection = {
    find: jest.fn().mockReturnValue(queryChain),
    insertOne: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    queryChain.sort.mockReturnThis();
    queryChain.limit.mockReturnThis();
    (isMongoConfigured as jest.Mock).mockReturnValue(true);
    (getLeaderboardCollection as jest.Mock).mockResolvedValue(collection);
  });

  it("rejects requests without a valid difficulty", async () => {
    const response = await GET(new Request("http://localhost/api/leaderboard"));

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      error: "A valid difficulty is required.",
    });
    expect(getLeaderboardCollection).not.toHaveBeenCalled();
  });

  it("returns leaderboard rows for a valid difficulty", async () => {
    queryChain.toArray.mockResolvedValue([
      {
        _id: {
          toString: () => "entry-1",
        },
        playerName: "Ada",
        difficulty: "easy",
        clickCount: 14,
        completionTimeMs: 42_000,
        createdAt: new Date("2026-03-31T00:00:00.000Z"),
      },
    ]);

    const response = await GET(
      new Request("http://localhost/api/leaderboard?difficulty=easy"),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      records: [
        {
          id: "entry-1",
          playerName: "Ada",
          difficulty: "easy",
          clickCount: 14,
          completionTimeMs: 42_000,
          createdAt: "2026-03-31T00:00:00.000Z",
        },
      ],
    });
    expect(collection.find).toHaveBeenCalledWith({
      difficulty: "easy",
      clickCount: { $gte: 1 },
      "review.status": { $nin: ["pending", "rejected"] },
      createdAt: { $gte: CURRENT_SEASON_START },
      dailyDate: { $exists: false },
    });
    expect(queryChain.sort).toHaveBeenCalledWith({
      completionTimeMs: 1,
      clickCount: 1,
      createdAt: 1,
      _id: 1,
    });
  });

  describe("saving a win", () => {
    const runId = new ObjectId();
    const findOne = jest.fn();
    const save = (body: object) =>
      POST(
        new Request("http://localhost/api/leaderboard", {
          method: "POST",
          body: JSON.stringify(body),
        }),
      );

    beforeEach(() => {
      (getRunsCollection as jest.Mock).mockResolvedValue({ findOne });
      (getSessionPlayer as jest.Mock).mockResolvedValue(null);
      (isNameClaimed as jest.Mock).mockResolvedValue(false);
      findOne.mockResolvedValue({
        _id: runId,
        difficulty: "medium",
        result: { completionTimeMs: 55_123, clickCount: 23 },
      });
      collection.insertOne.mockResolvedValue({});
    });

    it("stores the verified result and ignores a score sent by the client", async () => {
      const response = await save({
        runId: runId.toString(),
        playerName: "  Ada   Lovelace  ",
        difficulty: "easy",
        clickCount: 1,
        completionTimeMs: 1,
      });

      expect(response.status).toBe(201);
      expect(collection.insertOne).toHaveBeenCalledWith({
        _id: runId,
        playerName: "Ada Lovela",
        difficulty: "medium",
        clickCount: 23,
        completionTimeMs: 55_123,
        createdAt: expect.any(Date),
      });
    });

    it("stops guests from using a claimed name", async () => {
      (isNameClaimed as jest.Mock).mockResolvedValue(true);

      expect((await save({ runId: runId.toString(), playerName: "kms" })).status).toBe(409);
      expect(collection.insertOne).not.toHaveBeenCalled();
    });

    it("saves a signed-in player's win under their own name", async () => {
      (getSessionPlayer as jest.Mock).mockResolvedValue({ id: "kms", name: "kms" });
      await save({ runId: runId.toString(), playerName: "someone" });

      expect(collection.insertOne).toHaveBeenCalledWith(
        expect.objectContaining({ playerName: "kms", playerId: "kms" }),
      );
    });

    it("keeps the board and moves for the replay", async () => {
      const updateOne = jest.fn();
      (getReplaysCollection as jest.Mock).mockResolvedValue({ updateOne });
      const board = [[0, 0]];
      const moves = [{ row: 0, col: 0, time: 900 }];
      findOne.mockResolvedValue({
        _id: runId,
        difficulty: "easy",
        board,
        moves,
        result: { completionTimeMs: 900, clickCount: 1 },
      });
      await save({ runId: runId.toString(), playerName: "Ada" });

      expect(updateOne).toHaveBeenCalledWith(
        { _id: runId },
        { $setOnInsert: { board, moves } },
        { upsert: true },
      );
      expect(collection.insertOne).toHaveBeenCalledWith(
        expect.objectContaining({ hasReplay: true }),
      );
    });

    it("holds a flagged run for review", async () => {
      findOne.mockResolvedValue({
        _id: runId,
        difficulty: "easy",
        result: { completionTimeMs: 2000, clickCount: 34 },
        reviewReasons: ["too-fast"],
      });
      const response = await save({ runId: runId.toString(), playerName: "Bot" });

      await expect(response.json()).resolves.toMatchObject({ underReview: true });
      expect(collection.insertOne).toHaveBeenCalledWith(
        expect.objectContaining({ review: { status: "pending", reasons: ["too-fast"] } }),
      );
    });

    it("keeps daily wins on the daily leaderboard", async () => {
      findOne.mockResolvedValue({
        _id: runId,
        difficulty: "easy",
        dailyDate: "2026-12-25",
        result: { completionTimeMs: 9000, clickCount: 30 },
      });
      await save({ runId: runId.toString(), playerName: "Ada" });

      expect(collection.insertOne).toHaveBeenCalledWith(
        expect.objectContaining({ dailyDate: "2026-12-25" }),
      );
    });

    it("rejects a score without a run", async () => {
      const response = await save({
        playerName: "Ada",
        difficulty: "easy",
        clickCount: 1,
        completionTimeMs: 1,
      });

      expect(response.status).toBe(400);
      expect(collection.insertOne).not.toHaveBeenCalled();
    });

    it.each([null, { _id: runId, difficulty: "medium" }])(
      "rejects a missing or unverified run",
      async (run) => {
        findOne.mockResolvedValue(run);

        expect((await save({ runId: runId.toString(), playerName: "Ada" })).status).toBe(422);
        expect(collection.insertOne).not.toHaveBeenCalled();
      },
    );

    it("saves each run only once", async () => {
      collection.insertOne.mockRejectedValue(new MongoServerError({ code: 11000 }));

      expect((await save({ runId: runId.toString(), playerName: "Ada" })).status).toBe(409);
    });
  });
});
