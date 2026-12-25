/** @jest-environment node */

jest.mock("mongodb", () => ({ MongoClient: jest.fn(), ServerApiVersion: { v1: "1" } }));

import { buildLeaderboardPipeline } from "@/lib/mongodb";

describe("buildLeaderboardPipeline", () => {
  it("ranks by displayed seconds, then clicks, before limiting", () => {
    expect(buildLeaderboardPipeline("easy")).toEqual([
      { $match: { difficulty: "easy", clickCount: { $gte: 1 } } },
      { $addFields: { completionSeconds: { $floor: { $divide: ["$completionTimeMs", 1000] } } } },
      { $sort: { completionSeconds: 1, clickCount: 1, completionTimeMs: 1, createdAt: 1 } },
      { $limit: 10 },
    ]);
  });
});
