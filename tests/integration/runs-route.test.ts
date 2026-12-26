/** @jest-environment node */

jest.mock("@/lib/players", () => ({ getSessionPlayer: jest.fn() }));

jest.mock("@/lib/mongodb", () => ({
  getLeaderboardCollection: jest.fn(),
  getDailyBoardsCollection: jest.fn(),
  getRunsCollection: jest.fn(),
  DUPLICATE_KEY_CODE: 11000,
  isMongoConfigured: jest.fn(() => true),
}));

import { MongoServerError, ObjectId } from "mongodb";

import { POST as finish } from "@/app/api/runs/finish/route";
import { POST as start } from "@/app/api/runs/route";
import {
  getDailyBoardsCollection,
  getLeaderboardCollection,
  getRunsCollection,
} from "@/lib/mongodb";
import { getSessionPlayer } from "@/lib/players";

const post = (body: unknown) =>
  new Request("http://localhost/", { method: "POST", body: JSON.stringify(body) });

describe("/api/runs", () => {
  const collection = { insertOne: jest.fn(), findOne: jest.fn(), updateOne: jest.fn() };

  beforeEach(() => {
    jest.clearAllMocks();
    (getRunsCollection as jest.Mock).mockResolvedValue(collection);
  });

  it("issues and stores a board for the difficulty", async () => {
    const response = await start(post({ difficulty: "hard" }));
    const { runId, board } = await response.json();

    expect(response.status).toBe(201);
    expect(board).toHaveLength(30);
    expect(board[0]).toHaveLength(25);
    expect(collection.insertOne).toHaveBeenCalledWith({
      _id: new ObjectId(runId),
      difficulty: "hard",
      board,
      issuedAt: expect.any(Date),
    });
  });

  describe("daily boards", () => {
    const board = [[0, 0]];
    const daily = { insertOne: jest.fn(), findOne: jest.fn() };

    beforeEach(() => {
      daily.insertOne.mockReset();
      daily.findOne.mockReset();
      (getDailyBoardsCollection as jest.Mock).mockResolvedValue(daily);
    });

    it("gives everyone the stored board", async () => {
      daily.findOne.mockResolvedValue({ board });
      const { board: issued } = await (await start(post({ difficulty: "easy", daily: true }))).json();

      expect(issued).toEqual(board);
      expect(daily.insertOne).not.toHaveBeenCalled();
      expect(collection.insertOne).toHaveBeenCalledWith(
        expect.objectContaining({ dailyDate: new Date().toISOString().slice(0, 10) }),
      );
    });

    it("uses the other board when two players start the day at once", async () => {
      daily.findOne.mockResolvedValueOnce(null).mockResolvedValueOnce({ board });
      daily.insertOne.mockRejectedValue(new MongoServerError({ code: 11000 }));
      const response = await start(post({ difficulty: "easy", daily: true }));

      expect((await response.json()).board).toEqual(board);
    });
  });

  it("rejects an unknown difficulty", async () => {
    expect((await start(post({ difficulty: "very-easy" }))).status).toBe(400);
  });

  describe("finishing", () => {
    const _id = new ObjectId();
    const moves = [{ row: 0, col: 0, time: 1000 }];
    const run = (extra = {}) => ({
      _id,
      board: [[0, 0]],
      issuedAt: new Date(Date.now() - 1200),
      ...extra,
    });

    it("stores the verified result", async () => {
      collection.findOne.mockResolvedValue(run());
      const response = await finish(post({ runId: _id.toString(), moves }));

      expect(response.status).toBe(200);
      expect(collection.updateOne).toHaveBeenCalledWith(
        { _id, result: { $exists: false } },
        { $set: { result: { completionTimeMs: 1000, clickCount: 1 }, moves, reviewReasons: [] } },
      );
    });

    it("compares a signed-in player with their best on the same daily board", async () => {
      const findBest = jest.fn().mockResolvedValue({ completionTimeMs: 1300, clickCount: 2 });
      (getSessionPlayer as jest.Mock).mockResolvedValueOnce({ id: "kms" });
      (getLeaderboardCollection as jest.Mock).mockResolvedValue({ findOne: findBest });
      collection.findOne.mockResolvedValue(run({ difficulty: "easy", dailyDate: "2026-12-24" }));
      const response = await finish(post({ runId: _id.toString(), moves }));

      expect((await response.json()).best).toEqual({
        isGuest: false,
        previousBest: { completionTimeMs: 1300, clickCount: 2 },
      });
      expect(findBest.mock.calls[0][0]).toMatchObject({
        playerId: "kms",
        difficulty: "easy",
        dailyDate: "2026-12-24",
      });
      expect(Object.keys(findBest.mock.calls[0][1].sort).slice(0, 2)).toEqual([
        "clickCount",
        "completionTimeMs",
      ]);
    });

    it("still verifies the run when the best cannot be loaded", async () => {
      jest.spyOn(console, "error").mockImplementationOnce(() => {});
      (getSessionPlayer as jest.Mock).mockRejectedValueOnce(new Error("offline"));
      collection.findOne.mockResolvedValue(run());
      const response = await finish(post({ runId: _id.toString(), moves }));

      expect(response.status).toBe(200);
      expect((await response.json()).best).toBeNull();
    });

    it("rejects a time shorter than the server measured", async () => {
      collection.findOne.mockResolvedValue(run({ issuedAt: new Date(Date.now() - 20_000) }));

      expect((await finish(post({ runId: _id.toString(), moves }))).status).toBe(422);
      expect(collection.updateOne).not.toHaveBeenCalled();
    });

    it("keeps the first result when repeated", async () => {
      const result = { completionTimeMs: 5000, clickCount: 9 };
      collection.findOne.mockResolvedValue(run({ result }));
      const response = await finish(post({ runId: _id.toString(), moves }));

      await expect(response.json()).resolves.toMatchObject(result);
      expect(collection.updateOne).not.toHaveBeenCalled();
    });

    it("rejects malformed and unknown runs", async () => {
      expect((await finish(post({ runId: "nope", moves }))).status).toBe(400);
      collection.findOne.mockResolvedValue(null);
      expect((await finish(post({ runId: _id.toString(), moves }))).status).toBe(404);
    });
  });
});
