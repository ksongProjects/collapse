export interface MusicTrack {
  id: string;
  title: string;
  artist: string;
  /** Evens out how loud the tracks are. At most 1. */
  gain: number;
}

export interface MusicSettings {
  trackId: string;
  volume: number;
  isMuted: boolean;
}

/** All tracks are CC0. Their sources are listed in the README. */
export const MUSIC_TRACKS: readonly MusicTrack[] = [
  { id: "cozy-puzzle-1", title: "Cozy Puzzle In-Game 1", artist: "MintoDog", gain: 0.53 },
  { id: "cozy-puzzle-3", title: "Cozy Puzzle In-Game 3", artist: "MintoDog", gain: 0.47 },
  { id: "space-ranger", title: "Space Ranger", artist: "Nostromo", gain: 0.62 },
  { id: "synthwave-4k", title: "Synthwave 4k", artist: "The Cynic Project", gain: 1 },
  { id: "underwater-theme", title: "Underwater Theme", artist: "Cleyton Kauffman", gain: 0.71 },
];

export const DEFAULT_MUSIC_SETTINGS: MusicSettings = {
  trackId: MUSIC_TRACKS[0].id,
  volume: 0.6,
  isMuted: false,
};

const STORAGE_KEY = "collapse-music";
const listeners = new Set<() => void>();
let current: MusicSettings | null = null;

export function parseMusicSettings(stored: string | null): MusicSettings {
  try {
    const { trackId, volume, isMuted } = JSON.parse(stored ?? "{}") as Partial<MusicSettings>;

    return {
      trackId: MUSIC_TRACKS.find((track) => track.id === trackId)?.id ?? MUSIC_TRACKS[0].id,
      volume:
        typeof volume === "number" && volume >= 0 && volume <= 1
          ? volume
          : DEFAULT_MUSIC_SETTINGS.volume,
      isMuted: isMuted === true,
    };
  } catch {
    return DEFAULT_MUSIC_SETTINGS;
  }
}

export function getMusicSettings(): MusicSettings {
  if (!current) {
    try {
      current = parseMusicSettings(window.localStorage.getItem(STORAGE_KEY));
    } catch {
      // Storage can be blocked. The settings then last until the page closes.
      current = DEFAULT_MUSIC_SETTINGS;
    }
  }

  return current;
}

export function updateMusicSettings(change: Partial<MusicSettings>) {
  current = { ...getMusicSettings(), ...change };

  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
  } catch {
    // See getMusicSettings.
  }

  listeners.forEach((listener) => listener());
}

export function subscribeToMusicSettings(listener: () => void) {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
}
