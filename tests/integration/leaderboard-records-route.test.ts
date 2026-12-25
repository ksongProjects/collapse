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
import { buildRecordsPipeline, LEADERBOARD_RECORDS_PAGE_SIZE } from "@/lib/leaderboard-records";
import { getLeaderboardCollection } from "@/lib/mongodb";

function get(search: string) {
  return GET(new Request(`http://localhost/api/leaderboard/records${search}`));
}

describe("/api/leaderboard/records", () => {
  const toArray = jest.fn();
  const collection = {
    aggregate: jest.fn(() => ({ toArray })),
    countDocuments: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    (getLeaderboardCollection as jest.Mock).mockResolvedValue(collection);
  });

  it.each(["", "?difficulty=nope", "?difficulty=easy&offset=-1", "?difficulty=easy&offset=x"])(
    "rejects invalid parameters: %s",
    async (search) => {
      expect((await get(search)).status).toBe(400);
      expect(getLeaderboardCollection).not.toHaveBeenCalled();
    },
  );

  it("returns ranked records and the offset of the next page", async () => {
    toArray.mockResolvedValue(
      Array.from({ length: LEADERBOARD_RECORDS_PAGE_SIZE }, (_, index) => ({
        _id: `id-${index}`,
        playerName: "Ada",
        rank: 51 + index,
      })),
    );
    collection.countDocuments.mockResolvedValue(120);

    const page = await (await get("?difficulty=easy&offset=50")).json();

    expect(page.records[0]).toEqual({ id: "id-0", playerName: "Ada", rank: 51 });
    expect(page).toMatchObject({ total: 120, nextOffset: 100 });
  });

  it("matches the filter literally, after ranking the whole difficulty", async () => {
    toArray.mockResolvedValue([{ _id: "id", playerName: "a.b", rank: 7 }]);
    collection.countDocuments.mockResolvedValue(1);

    const page = await (await get("?difficulty=hard&q=a.b")).json();

    expect(page).toMatchObject({ total: 1, nextOffset: null, records: [{ rank: 7 }] });
    expect(collection.aggregate).toHaveBeenCalledWith(buildRecordsPipeline("hard", "a.b", 0));
    expect(collection.countDocuments).toHaveBeenCalledWith({
      difficulty: "hard",
      clickCount: { $gte: 1 },
      playerName: { $regex: "a\\.b", $options: "i" },
    });
  });
});
