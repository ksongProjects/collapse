import { existsSync } from "node:fs";

import {
  DEFAULT_MUSIC_SETTINGS,
  getNextMusicVolume,
  MUSIC_TRACKS,
  parseMusicSettings,
} from "@/lib/music";

describe("music", () => {
  it("has a file for every track", () => {
    expect(MUSIC_TRACKS).toHaveLength(5);

    for (const { id } of MUSIC_TRACKS) {
      expect(existsSync(`public/music/${id}.mp3`)).toBe(true);
    }
  });

  it("cycles from low to medium to high and back", () => {
    expect(getNextMusicVolume("low")).toBe("medium");
    expect(getNextMusicVolume("medium")).toBe("high");
    expect(getNextMusicVolume("high")).toBe("low");
  });

  it("restores saved settings and replaces invalid ones", () => {
    const saved = { trackId: "space-ranger", volume: "low", isPaused: true };

    expect(parseMusicSettings(JSON.stringify(saved))).toEqual(saved);
    expect(parseMusicSettings('{"trackId":"gone","volume":0.7}')).toEqual(DEFAULT_MUSIC_SETTINGS);
    expect(parseMusicSettings("null")).toEqual(DEFAULT_MUSIC_SETTINGS);
    expect(parseMusicSettings("broken")).toEqual(DEFAULT_MUSIC_SETTINGS);
  });
});
