import { describePersonalBest, updateGuestBest } from "@/lib/personal-best";

describe("personal bests", () => {
  it("describes the difference to the millisecond", () => {
    expect(describePersonalBest(5469, 5157)).toBe("0.312 s off your best of 00:05.157.");
    expect(describePersonalBest(5000, 5157)).toBe(
      "New personal best, 0.157 s faster than before.",
    );
    expect(describePersonalBest(5157, 5157)).toBe("You matched your personal best exactly.");
    expect(describePersonalBest(5157, null)).toContain("First win");
  });

  it("keeps a guest's best per difficulty and daily board", () => {
    expect(updateGuestBest("easy", null, 6000)).toBeNull();
    expect(updateGuestBest("easy", null, 5000)).toBe(6000);
    expect(updateGuestBest("easy", null, 7000)).toBe(5000);
    expect(updateGuestBest("easy", null, 5500)).toBe(5000);
    expect(updateGuestBest("hard", null, 9000)).toBeNull();
    expect(updateGuestBest("easy", "2026-12-25", 9000)).toBeNull();
  });
});
