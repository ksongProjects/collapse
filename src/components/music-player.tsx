"use client";

import {
  ListBulletIcon,
  PauseIcon,
  PlayIcon,
  SpeakerLoudIcon,
  SpeakerOffIcon,
} from "@radix-ui/react-icons";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import {
  DEFAULT_MUSIC_SETTINGS,
  getMusicSettings,
  MUSIC_TRACKS,
  subscribeToMusicSettings,
  updateMusicSettings,
  type MusicTrack,
} from "@/lib/music";

/** Lives in the root layout, so music keeps playing between pages. */
export function MusicPlayer() {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isListOpen, setIsListOpen] = useState(false);
  const [hasError, setHasError] = useState(false);
  const { trackId, volume, isMuted } = useSyncExternalStore(
    subscribeToMusicSettings,
    getMusicSettings,
    () => DEFAULT_MUSIC_SETTINGS,
  );
  const track = MUSIC_TRACKS.find(({ id }) => id === trackId) ?? MUSIC_TRACKS[0];
  const isSilent = isMuted || volume === 0;

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = volume * track.gain;
      audioRef.current.muted = isMuted;
    }
  }, [isMuted, track, volume]);

  async function play({ id }: MusicTrack) {
    const audio = audioRef.current;

    if (!audio) {
      return;
    }

    const src = `/music/${id}.mp3`;
    setHasError(false);

    // Set only when needed, so that nothing downloads before the first play.
    if (audio.getAttribute("src") !== src || audio.error) {
      audio.src = src;
    }

    try {
      await audio.play();
    } catch (error) {
      // Pausing or switching tracks while one loads is not a failure.
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        setIsPlaying(false);
        setHasError(true);
      }
    }
  }

  function togglePlay() {
    if (isPlaying) {
      audioRef.current?.pause();
    } else {
      void play(track);
    }
  }

  function selectTrack(next: MusicTrack) {
    if (next.id === track.id) {
      return;
    }

    updateMusicSettings({ trackId: next.id });

    if (isPlaying) {
      void play(next);
    }
  }

  return (
    <section className="site-shell music-shell" aria-label="Music">
      <div className="panel music-player">
        <audio
          ref={audioRef}
          loop
          preload="none"
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
        />
        <button
          className="button music-button"
          type="button"
          aria-label={isPlaying ? "Pause music" : "Play music"}
          onClick={togglePlay}
        >
          {isPlaying ? <PauseIcon aria-hidden /> : <PlayIcon aria-hidden />}
        </button>
        <p className="music-title" aria-live="polite">
          <strong>{track.title}</strong>
          <span>{hasError ? "Could not play this track." : track.artist}</span>
        </p>
        <button
          className="button music-button"
          type="button"
          aria-label="Track list"
          aria-expanded={isListOpen}
          aria-controls="music-tracks"
          onClick={() => setIsListOpen(!isListOpen)}
        >
          <ListBulletIcon aria-hidden />
        </button>
        <button
          className="button music-button"
          type="button"
          aria-label={isSilent ? "Unmute music" : "Mute music"}
          onClick={() =>
            updateMusicSettings(
              isSilent
                ? { isMuted: false, volume: volume || DEFAULT_MUSIC_SETTINGS.volume }
                : { isMuted: true },
            )
          }
        >
          {isSilent ? <SpeakerOffIcon aria-hidden /> : <SpeakerLoudIcon aria-hidden />}
        </button>
        <input
          className="music-volume"
          type="range"
          aria-label="Music volume"
          min={0}
          max={100}
          value={isMuted ? 0 : Math.round(volume * 100)}
          onChange={(event) =>
            updateMusicSettings({ volume: Number(event.target.value) / 100, isMuted: false })
          }
        />
        <ul id="music-tracks" className="music-tracks" hidden={!isListOpen}>
          {MUSIC_TRACKS.map((option) => (
            <li key={option.id}>
              <button
                className="button music-track"
                type="button"
                aria-pressed={option.id === track.id}
                onClick={() => selectTrack(option)}
              >
                <strong>{option.title}</strong>
                <span>{option.artist}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
