/** @jest-environment node */

jest.mock("@/lib/mongodb", () => ({
  getRunsCollection: jest.fn(),
  isMongoConfigured: jest.fn(() => true),
}));

import { ObjectId } from "mongodb";

import { POST as finish } from "@/app/api/runs/finish/route";
import { POST as start } from "@/app/api/runs/route";
import { getRunsCollection } from "@/lib/mongodb";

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
        { $set: { result: { completionTimeMs: 1000, clickCount: 1 } } },
      );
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

      await expect(response.json()).resolves.toEqual(result);
      expect(collection.updateOne).not.toHaveBeenCalled();
    });

    it("rejects malformed and unknown runs", async () => {
      expect((await finish(post({ runId: "nope", moves }))).status).toBe(400);
      collection.findOne.mockResolvedValue(null);
      expect((await finish(post({ runId: _id.toString(), moves }))).status).toBe(404);
    });
  });
});
