import { getPlayerKey } from "@/lib/player";

describe("getPlayerKey", () => {
  it("treats lookalike spellings as the same name", () => {
    for (const name of ["KMS", " kms ", "k\u200Bms", "\uFF4B\uFF4D\uFF53"]) {
      expect(getPlayerKey(name)).toBe("kms");
    }
  });

  it("is empty for names without visible characters", () => {
    expect(getPlayerKey(" \u200B ")).toBe("");
  });
});
