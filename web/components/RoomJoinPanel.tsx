"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { joinRoom } from "@/lib/api";
import { errorMessage } from "@/lib/errors";
import { validateDisplayName } from "@/lib/room-types";
import { cardClass, eyebrowClass, inputClass, labelClass, primaryButtonClass } from "@/lib/ui";
import { useAuth } from "./AuthProvider";
import Notice from "./Notice";
import { ButtonArrow } from "./icons";

interface RoomJoinPanelProps {
  roomId: string;
  email: string;
  onJoined: () => Promise<void>;
}

function displayNameProblem(value: string): string | null {
  const problem = validateDisplayName(value);
  if (problem === null) {
    return null;
  }
  if (value.trim() === "") {
    return "Add the name your group will see.";
  }
  if (problem.toLowerCase().includes("control")) {
    return "That name has a character we can't save. Try plain text.";
  }
  return "That name is too long. Keep it shorter.";
}

export default function RoomJoinPanel({ roomId, email, onJoined }: RoomJoinPanelProps) {
  const { requireToken } = useAuth();
  const [displayName, setDisplayName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (error !== null) {
      errorRef.current?.focus();
    }
  }, [error]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) {
      return;
    }
    const problem = displayNameProblem(displayName);
    setNameError(problem);
    if (problem !== null) {
      nameRef.current?.focus();
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const token = await requireToken();
      await joinRoom(token, roomId, displayName.trim());
      await onJoined();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={cardClass} aria-labelledby="room-join-heading">
      <p className={eyebrowClass}>Invitation</p>
      <h1 id="room-join-heading" className="display-lg mt-2">
        Join the exchange
      </h1>
      <p className="mt-2 break-words text-sm leading-6 text-muted">
        Signed in as <span className="break-words font-medium text-ink">{email}</span>.
      </p>

      {error !== null ? (
        <div className="mt-4">
          <Notice tone="error" ref={errorRef}>
            {error}
          </Notice>
        </div>
      ) : null}

      <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
        <div>
          <label htmlFor="room-join-name" className={labelClass}>
            Your name
          </label>
          <input
            ref={nameRef}
            id="room-join-name"
            name="displayName"
            type="text"
            autoComplete="nickname"
            placeholder="e.g. Maya"
            required
            value={displayName}
            onChange={(event) => {
              setDisplayName(event.target.value);
              setNameError(null);
              setError(null);
            }}
            aria-invalid={nameError !== null ? true : undefined}
            aria-describedby={nameError !== null ? "room-join-name-error" : undefined}
            className={inputClass}
          />
          {nameError !== null ? (
            <p id="room-join-name-error" className="mt-1.5 text-sm font-medium text-danger">
              {nameError}
            </p>
          ) : null}
        </div>

        <div className="pt-1">
          <button
            type="submit"
            disabled={busy}
            aria-busy={busy}
            className={`${primaryButtonClass} w-full sm:w-auto`}
          >
            {busy ? "Joining..." : "Join exchange"}
            {!busy ? <ButtonArrow /> : null}
          </button>
        </div>
      </form>
    </section>
  );
}
