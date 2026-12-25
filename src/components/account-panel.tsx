"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";

import { MAX_PLAYER_NAME_LENGTH } from "@/lib/leaderboard";
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH, type Player } from "@/lib/player";

interface AccountPanelProps {
  player: Player | null;
  onPlayerChange: (player: Player | null) => void;
}

export function AccountPanel({ player, onPlayerChange }: AccountPanelProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [isNew, setIsNew] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(action: "login" | "signup" | "logout", body: object) {
    setPending(true);
    setError(null);

    try {
      const response = await fetch(`/api/account/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload = (await response.json().catch(() => null)) as {
        player?: Player | null;
        error?: string;
      } | null;

      if (!response.ok) {
        setError(payload?.error ?? "Something went wrong. Try again.");
        return;
      }

      onPlayerChange(payload?.player ?? null);
      dialogRef.current?.close();
    } catch {
      setError("Could not reach the server.");
    } finally {
      setPending(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void send(isNew ? "signup" : "login", {
      name: data.get("name"),
      password: data.get("password"),
    });
  }

  return (
    <div className="hero-actions">
      {player ? (
        <>
          <p className="account-name">
            Playing as <strong>{player.name}</strong>
          </p>
          {player.isAdmin ? (
            <Link className="button leaderboard-link" href="/admin/review">
              Review runs
            </Link>
          ) : null}
          <button
            className="button"
            type="button"
            disabled={pending}
            onClick={() => void send("logout", {})}
          >
            Sign out
          </button>
        </>
      ) : (
        <button className="button" type="button" onClick={() => dialogRef.current?.showModal()}>
          Sign in
        </button>
      )}

      <dialog ref={dialogRef} className="panel account-dialog" aria-labelledby="account-title">
        <form className="account-form" onSubmit={handleSubmit}>
          <h2 id="account-title">{isNew ? "Create account" : "Sign in"}</h2>
          <p className="note-text">
            {isNew
              ? "Nobody else can save wins under your name. There is no email, so a forgotten password cannot be reset."
              : "Sign in to save wins under your name."}
          </p>
          <label className="field-label" htmlFor="account-name">
            Name
          </label>
          <input
            id="account-name"
            className="winner-input"
            name="name"
            autoComplete="username"
            maxLength={MAX_PLAYER_NAME_LENGTH}
            required
          />
          <label className="field-label" htmlFor="account-password">
            Password
          </label>
          <input
            id="account-password"
            className="winner-input"
            name="password"
            type="password"
            autoComplete={isNew ? "new-password" : "current-password"}
            minLength={isNew ? MIN_PASSWORD_LENGTH : undefined}
            maxLength={MAX_PASSWORD_LENGTH}
            required
          />
          {error ? (
            <p className="form-error" role="alert">
              {error}
            </p>
          ) : null}
          <button className="button button-primary" type="submit" disabled={pending}>
            {isNew ? "Create account" : "Sign in"}
          </button>
          <button
            className="button"
            type="button"
            onClick={() => {
              setIsNew(!isNew);
              setError(null);
            }}
          >
            {isNew ? "I have an account" : "Create an account"}
          </button>
          <button className="button" type="button" onClick={() => dialogRef.current?.close()}>
            Cancel
          </button>
        </form>
      </dialog>
    </div>
  );
}
