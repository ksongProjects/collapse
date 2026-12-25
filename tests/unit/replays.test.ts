import { getDailyDate } from "@/lib/daily";
import { isReplayAvailable } from "@/lib/replays";

describe("isReplayAvailable", () => {
  it("hides replays of the current daily board only", () => {
    expect(isReplayAvailable({ hasReplay: true })).toBe(true);
    expect(isReplayAvailable({ hasReplay: true, dailyDate: "2026-01-01" })).toBe(true);
    expect(isReplayAvailable({ hasReplay: true, dailyDate: getDailyDate() })).toBe(false);
    expect(isReplayAvailable({})).toBe(false);
  });
});
