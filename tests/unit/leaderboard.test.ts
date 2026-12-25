import {
  formatClickCount,
  formatDuration,
  formatPreciseDuration,
  sanitizePlayerNameInput,
} from "@/lib/leaderboard";

describe("leaderboard helpers", () => {
  it("normalizes whitespace and truncates player names", () => {
    expect(sanitizePlayerNameInput("   Ada   Lovelace   ")).toBe("Ada Lovela");
  });

  it("formats durations as mm:ss", () => {
    expect(formatDuration(65_000)).toBe("01:05");
  });

  it("formats precise durations as mm:ss.mmm", () => {
    expect(formatPreciseDuration(14_736)).toBe("00:14.736");
    expect(formatPreciseDuration(9_050)).toBe("00:09.050");
    expect(formatPreciseDuration(59_999)).toBe("00:59.999");
    expect(formatPreciseDuration(60_000)).toBe("01:00.000");
    expect(formatPreciseDuration(65_007)).toBe("01:05.007");
    expect(formatPreciseDuration(32_000)).toBe("00:32.000");
  });

  it("formats click counts with pluralization", () => {
    expect(formatClickCount(1)).toBe("1 click");
    expect(formatClickCount(7)).toBe("7 clicks");
  });
});
