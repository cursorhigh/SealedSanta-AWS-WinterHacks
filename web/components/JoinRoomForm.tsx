"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { joinRoom } from "@/lib/api";
import { errorMessage } from "@/lib/errors";
import { LIMITS, parseRoomIdInput, validateDisplayName } from "@/lib/room-types";
import {
  fieldErrorClass,
  hintClass,
  inputClass,
  labelClass,
  monoInputClass,
  primaryButtonClass,
} from "@/lib/ui";
import { useAuth } from "./AuthProvider";
import Notice from "./Notice";
import { ButtonArrow } from "./icons";

function mapDisplayNameError(value: string): string | null {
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
  return `Keep your name to ${LIMITS.displayName} characters or fewer.`;
}

export default function JoinRoomForm() {
  const router = useRouter();
  const { requireToken } = useAuth();
  const [target, setTarget] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [targetError, setTargetError] = useState<string | null>(null);
  const [displayNameError, setDisplayNameError] = useState<string | null>(null);

  const targetRef = useRef<HTMLInputElement>(null);
  const displayNameRef = useRef<HTMLInputElement>(null);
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
    const parsed = parseRoomIdInput(target);
    const nextTargetError =
      "error" in parsed
        ? target.trim() === ""
          ? "Paste your invite link."
          : "That link doesn't look right. Paste the full link, or just the code."
        : null;
    const nextNameError = mapDisplayNameError(displayName);
    setTargetError(nextTargetError);
    setDisplayNameError(nextNameError);

    if (nextTargetError !== null) {
      targetRef.current?.focus();
      return;
    }
    if (nextNameError !== null) {
      displayNameRef.current?.focus();
      return;
    }
    if ("error" in parsed) {
      return;
    }

    setError(null);
    setBusy(true);
    try {
      const token = await requireToken();
      await joinRoom(token, parsed.roomId, displayName.trim());
      router.push(`/room?id=${encodeURIComponent(parsed.roomId)}`);
    } catch (caught) {
      setError(errorMessage(caught));
      setBusy(false);
    }
  }

  return (
    <div className="flex max-w-xl flex-1 flex-col">
      {error !== null ? (
        <div className="mb-4">
          <Notice tone="error" ref={errorRef}>
            {error}
          </Notice>
        </div>
      ) : null}

      <form onSubmit={handleSubmit} noValidate className="flex flex-1 flex-col gap-4">
        <div>
          <label htmlFor="join-target" className={labelClass}>
            Invite link
          </label>
          <input
            ref={targetRef}
            id="join-target"
            name="roomTarget"
            type="text"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            required
            value={target}
            onChange={(event) => {
              setTarget(event.target.value);
              setTargetError(null);
            }}
            aria-invalid={targetError !== null ? true : undefined}
            aria-describedby={
              targetError !== null ? "join-target-hint join-target-error" : "join-target-hint"
            }
            placeholder="Paste your invite link or code"
            className={monoInputClass}
          />
          <p id="join-target-hint" className={hintClass}>
            Already in the exchange? Paste the same link to open it again.
          </p>
          {targetError !== null ? (
            <p id="join-target-error" className={fieldErrorClass}>
              {targetError}
            </p>
          ) : null}
        </div>

        <div>
          <label htmlFor="join-display-name" className={labelClass}>
            Your name
          </label>
          <input
            ref={displayNameRef}
            id="join-display-name"
            name="displayName"
            type="text"
            autoComplete="nickname"
            placeholder="e.g. Maya"
            required
            value={displayName}
            onChange={(event) => {
              setDisplayName(event.target.value);
              setDisplayNameError(null);
            }}
            aria-invalid={displayNameError !== null ? true : undefined}
            aria-describedby={displayNameError !== null ? "join-display-name-error" : undefined}
            className={inputClass}
          />
          {displayNameError !== null ? (
            <p id="join-display-name-error" className={fieldErrorClass}>
              {displayNameError}
            </p>
          ) : null}
        </div>

        <div className="mt-auto pt-1">
          <button
            type="submit"
            disabled={busy}
            aria-busy={busy}
            className={`${primaryButtonClass} w-full sm:w-auto`}
          >
            {busy ? "Opening..." : "Open exchange"}
            {!busy ? <ButtonArrow /> : null}
          </button>
        </div>
      </form>
    </div>
  );
}
