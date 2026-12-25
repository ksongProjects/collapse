/** @jest-environment node */

jest.mock("@/lib/mongodb", () => ({
  getLeaderboardCollection: jest.fn(),
  isMongoConfigured: jest.fn(() => true),
  mapLeaderboardDocument: jest.fn((document: { _id: string; playerName: string }) => ({
    id: document._id,
    playerName: document.playerName,
  })),
}));

import { GET } from "@/app/api/leaderboard/records/route";
import { LEADERBOARD_RECORDS_PAGE_SIZE } from "@/lib/leaderboard-records";
import { getLeaderboardCollection } from "@/lib/mongodb";
import { CURRENT_SEASON_START } from "@/lib/seasons";

function get(search: string) {
  return GET(new Request(`http://localhost/api/leaderboard/records${search}`));
}

describe("/api/leaderboard/records", () => {
  const cursor = {
    sort: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    toArray: jest.fn(),
  };
  const collection = { find: jest.fn(() => cursor), countDocuments: jest.fn() };

  beforeEach(() => {
    jest.clearAllMocks();
    collection.countDocuments.mockReset();
    (getLeaderboardCollection as jest.Mock).mockResolvedValue(collection);
  });

  it.each(["", "?difficulty=nope", "?difficulty=easy&view=x", "?difficulty=easy&offset=-1", "?difficulty=easy&offset=x"])(
    "rejects invalid parameters: %s",
    async (search) => {
      expect((await get(search)).status).toBe(400);
      expect(getLeaderboardCollection).not.toHaveBeenCalled();
    },
  );

  it("returns ranked records and the offset of the next page", async () => {
    cursor.toArray.mockResolvedValue(
      Array.from({ length: LEADERBOARD_RECORDS_PAGE_SIZE }, (_, index) => ({
        _id: `id-${index}`,
        playerName: "Ada",
      })),
    );
    collection.countDocuments.mockResolvedValue(120);

    const page = await (await get("?difficulty=easy&offset=50")).json();

    expect(cursor.skip).toHaveBeenCalledWith(50);
    expect(page.records[0]).toEqual({ id: "id-0", playerName: "Ada", rank: 51 });
    expect(page).toMatchObject({ total: 120, nextOffset: 100 });
    expect(collection.countDocuments).toHaveBeenCalledTimes(1);
  });

  it("matches the filter literally and keeps the overall rank", async () => {
    const createdAt = new Date("2026-03-31T00:00:00.000Z");
    cursor.toArray.mockResolvedValue([
      {
        _id: "id",
        playerName: "a.b",
        difficulty: "hard",
        completionTimeMs: 90_000,
        clickCount: 80,
        createdAt,
      },
    ]);
    collection.countDocuments.mockResolvedValueOnce(1).mockResolvedValueOnce(6);

    const page = await (await get("?view=archive&difficulty=hard&q=a.b")).json();

    expect(page).toMatchObject({ total: 1, nextOffset: null, records: [{ rank: 7 }] });
    expect(collection.find).toHaveBeenCalledWith({
      difficulty: "hard",
      clickCount: { $gte: 1 },
      "review.status": { $nin: ["pending", "rejected"] },
      createdAt: { $lt: CURRENT_SEASON_START },
      playerName: { $regex: "a\\.b", $options: "i" },
    });
    expect(collection.countDocuments).toHaveBeenLastCalledWith({
      difficulty: "hard",
      clickCount: { $gte: 1 },
      "review.status": { $nin: ["pending", "rejected"] },
      createdAt: { $lt: CURRENT_SEASON_START },
      $or: [
        { completionTimeMs: { $lt: 90_000 } },
        { completionTimeMs: 90_000, clickCount: { $gte: 1, $lt: 80 } },
        { completionTimeMs: 90_000, clickCount: 80, createdAt: { $lt: createdAt } },
        { completionTimeMs: 90_000, clickCount: 80, createdAt, _id: { $lt: "id" } },
      ],
    });
  });
});
