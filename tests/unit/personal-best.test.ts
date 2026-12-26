import { describePersonalBest, updateGuestBest } from "@/lib/personal-best";

const result = (clickCount: number, completionTimeMs: number) => ({ clickCount, completionTimeMs });

describe("personal bests", () => {
  it.each([
    ["fewer clicks, even when slower", result(20, 9000), "New personal best, 3 clicks fewer than before."],
    ["more clicks, even when faster", result(24, 1000), "1 click more than your best of 23."],
    ["a faster tie", result(23, 5000), "New personal best, the same clicks but 0.157 s faster."],
    ["a slower tie", result(23, 5469), "The same clicks as your best, but 0.312 s slower."],
    ["an exact match", result(23, 5157), "You matched your personal best exactly."],
  ])("describes %s", (_name, current, note) => {
    expect(describePersonalBest(current, result(23, 5157))).toBe(note);
  });

  it("describes a first win", () => {
    expect(describePersonalBest(result(23, 5157), null)).toContain("First win");
  });

  it("keeps a guest's best per difficulty and daily board", () => {
    expect(updateGuestBest("easy", null, result(20, 6000))).toBeNull();
    expect(updateGuestBest("easy", null, result(21, 1000))).toEqual(result(20, 6000));
    expect(updateGuestBest("easy", null, result(20, 5000))).toEqual(result(20, 6000));
    expect(updateGuestBest("easy", null, result(18, 9000))).toEqual(result(20, 5000));
    expect(updateGuestBest("easy", null, result(18, 9500))).toEqual(result(18, 9000));
    expect(updateGuestBest("hard", null, result(90, 9000))).toBeNull();
    expect(updateGuestBest("easy", "2026-12-25", result(30, 9000))).toBeNull();
  });

  it("replaces a best saved as a plain time", () => {
    window.localStorage.setItem("collapse-best:season-2:random:medium", "5000");

    expect(updateGuestBest("medium", null, result(40, 9000))).toBeNull();
    expect(updateGuestBest("medium", null, result(41, 8000))).toEqual(result(40, 9000));
  });
});
