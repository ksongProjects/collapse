import { findReviewReasons } from "@/lib/bot-checks";

function movesWithGaps(gaps: number[]) {
  let time = 500;
  return [0, ...gaps].map((gap) => ({ row: 0, col: 0, time: (time += gap) }));
}

const repeat = (pattern: number[], times: number) => Array(times).fill(pattern).flat() as number[];

describe("findReviewReasons", () => {
  it("accepts a fast human run", () => {
    expect(findReviewReasons(movesWithGaps(repeat([160, 240, 180, 310, 190], 5)))).toEqual([]);
  });

  it("accepts a short quick finish", () => {
    expect(
      findReviewReasons(movesWithGaps([...repeat([200, 340, 260], 6), 90, 85, 95, 90])),
    ).toEqual([]);
  });

  it("flags moves that are too fast overall", () => {
    expect(findReviewReasons(movesWithGaps(repeat([60, 100, 75], 8)))).toEqual(["too-fast"]);
  });

  it("flags a fast streak hidden behind pauses", () => {
    expect(findReviewReasons(movesWithGaps([3000, ...repeat([60, 90], 6), 2500]))).toEqual([
      "burst",
    ]);
  });

  it("flags evenly spaced moves at any speed", () => {
    expect(findReviewReasons(movesWithGaps(repeat([300, 302, 299], 8)))).toEqual(["even-rhythm"]);
  });
});
