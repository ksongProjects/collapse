"use client";

import {
  PauseIcon,
  PlayIcon,
  SpeakerLoudIcon,
  SpeakerModerateIcon,
  SpeakerQuietIcon,
} from "@radix-ui/react-icons";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DEFAULT_MUSIC_SETTINGS,
  getMusicSettings,
  getNextMusicVolume,
  MUSIC_TRACKS,
  MUSIC_VOLUMES,
  subscribeToMusicSettings,
  updateMusicSettings,
} from "@/lib/music";

/** The browser only counts some of these as permission to play sound, depending on the device. */
const INTERACTION_EVENTS = ["pointerdown", "pointerup", "click", "keydown"];

const VOLUME_ICONS = {
  low: SpeakerQuietIcon,
  medium: SpeakerModerateIcon,
  high: SpeakerLoudIcon,
};

/** iPhones and iPads only change volume with their own buttons. */
function canChangeVolume() {
  const audio = new Audio();
  audio.volume = 0.5;

  return audio.volume === 0.5;
}

function playSelectedTrack(audio: HTMLAudioElement) {
  const src = `/music/${getMusicSettings().trackId}.mp3`;

  if (audio.getAttribute("src") !== src || audio.error) {
    audio.src = src;
  }

  // Rejects when the browser blocks autoplay or the track changes while loading.
  // Tracks that fail to load are reported by the error event.
  audio.play().catch(() => {});
}

/** Lives in the root layout, so music keeps playing between pages. */
export function MusicPlayer() {
  const audioRef = useRef<HTMLAudioElement>(null);
  const playerRef = useRef<HTMLElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [hasError, setHasError] = useState(false);
  const { trackId, volume, isPaused } = useSyncExternalStore(
    subscribeToMusicSettings,
    getMusicSettings,
    () => DEFAULT_MUSIC_SETTINGS,
  );
  const track = MUSIC_TRACKS.find(({ id }) => id === trackId) ?? MUSIC_TRACKS[0];
  const hasVolumeButton = useSyncExternalStore(
    () => () => {},
    canChangeVolume,
    () => true,
  );
  const VolumeIcon = VOLUME_ICONS[volume];

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = MUSIC_VOLUMES[volume] * track.gain;
    }
  }, [track, volume]);

  // Most browsers block sound until the visitor interacts with the page, so
  // this tries right away and then again on each interaction until it works.
  useEffect(() => {
    const audio = audioRef.current;

    if (!audio || getMusicSettings().isPaused) {
      return;
    }

    const controller = new AbortController();
    const { signal } = controller;

    function handleInteraction(event: Event) {
      // The player's own buttons decide for themselves.
      if (audio && !playerRef.current?.contains(event.target as Node)) {
        playSelectedTrack(audio);
      }
    }

    for (const type of INTERACTION_EVENTS) {
      window.addEventListener(type, handleInteraction, { capture: true, passive: true, signal });
    }

    audio.addEventListener("play", () => controller.abort(), { signal });
    playSelectedTrack(audio);

    return () => controller.abort();
  }, []);

  function togglePlay() {
    updateMusicSettings({ isPaused: isPlaying });

    if (isPlaying) {
      audioRef.current?.pause();
    } else if (audioRef.current) {
      playSelectedTrack(audioRef.current);
    }
  }

  function selectTrack(id: string) {
    updateMusicSettings({ trackId: id });
    setHasError(false);

    if (!isPaused && audioRef.current) {
      playSelectedTrack(audioRef.current);
    }
  }

  return (
    <section ref={playerRef} className="site-shell music-player" aria-label="Music">
      <audio
        ref={audioRef}
        loop
        preload="none"
        onPlay={() => setIsPlaying(true)}
        onPlaying={() => setHasError(false)}
        onPause={() => setIsPlaying(false)}
        onError={() => {
          setIsPlaying(false);
          setHasError(true);
        }}
      />
      {hasError ? (
        <p className="music-error" role="alert">
          Could not play
        </p>
      ) : null}
      <button
        className="button music-button"
        type="button"
        aria-label={isPlaying ? "Pause music" : "Play music"}
        onClick={togglePlay}
      >
        {isPlaying ? <PauseIcon aria-hidden /> : <PlayIcon aria-hidden />}
      </button>
      <Select value={track.id} onValueChange={selectTrack}>
        <SelectTrigger className="music-select" aria-label="Track">
          <SelectValue>{track.title}</SelectValue>
        </SelectTrigger>
        <SelectContent align="end">
          {MUSIC_TRACKS.map((option) => (
            <SelectItem key={option.id} className="music-option" value={option.id}>
              {option.title} <span>{option.artist}</span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {hasVolumeButton ? (
        <button
          className="button music-button"
          type="button"
          aria-label={`Music volume: ${volume}`}
          title={`Volume: ${volume}`}
          onClick={() => updateMusicSettings({ volume: getNextMusicVolume(volume) })}
        >
          <VolumeIcon aria-hidden />
        </button>
      ) : null}
    </section>
  );
}
