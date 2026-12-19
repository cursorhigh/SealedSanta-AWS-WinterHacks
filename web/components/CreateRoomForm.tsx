"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { createRoom } from "@/lib/api";
import { errorMessage } from "@/lib/errors";
import { LIMITS, validateBudget, validateDisplayName, validateRoomName } from "@/lib/room-types";
import {
  cardClass,
  fieldErrorClass,
  inputClass,
  labelClass,
  primaryButtonClass,
} from "@/lib/ui";
import { useAuth } from "./AuthProvider";
import Notice from "./Notice";
import { ButtonArrow } from "./icons";

function mapNameError(value: string): string | null {
  const problem = validateRoomName(value);
  if (problem === null) {
    return null;
  }
  if (value.trim() === "") {
    return "Give your exchange a name.";
  }
  if (problem.toLowerCase().includes("control")) {
    return "That name has a character we can't save. Try plain text.";
  }
  return `Keep the exchange name to ${LIMITS.roomName} characters or fewer.`;
}

function mapBudgetError(value: string): string | null {
  const problem = validateBudget(value);
  if (problem === null) {
    return null;
  }
  if (problem.toLowerCase().includes("control")) {
    return "That budget has a character we can't save. Try plain text.";
  }
  return `Keep the budget to ${LIMITS.budget} characters or fewer.`;
}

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

export default function CreateRoomForm() {
  const router = useRouter();
  const { requireToken } = useAuth();
  const [name, setName] = useState("");
  const [budget, setBudget] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [budgetError, setBudgetError] = useState<string | null>(null);
  const [displayNameError, setDisplayNameError] = useState<string | null>(null);

  const nameRef = useRef<HTMLInputElement>(null);
  const budgetRef = useRef<HTMLInputElement>(null);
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
    const nextNameError = mapNameError(name);
    const nextBudgetError = mapBudgetError(budget);
    const nextDisplayNameError = mapDisplayNameError(displayName);
    setNameError(nextNameError);
    setBudgetError(nextBudgetError);
    setDisplayNameError(nextDisplayNameError);

    if (nextNameError !== null) {
      nameRef.current?.focus();
      return;
    }
    if (nextDisplayNameError !== null) {
      displayNameRef.current?.focus();
      return;
    }
    if (nextBudgetError !== null) {
      budgetRef.current?.focus();
      return;
    }

    setError(null);
    setBusy(true);
    try {
      const token = await requireToken();
      const view = await createRoom(token, {
        name: name.trim(),
        budget: budget.trim(),
        displayName: displayName.trim(),
      });
      router.push(`/room?id=${encodeURIComponent(view.room.roomId)}`);
    } catch (caught) {
      setError(errorMessage(caught));
      setBusy(false);
    }
  }

  return (
    <section className={`${cardClass} flex flex-col`} aria-labelledby="create-room-heading">
      <h2 id="create-room-heading" className="display-sm">
        New exchange
      </h2>
      <p className="mt-1.5 text-sm leading-6 text-muted">
        You&apos;ll host and play too. You just can&apos;t see anyone else&apos;s match.
      </p>

      {error !== null ? (
        <div className="mt-4">
          <Notice tone="error" ref={errorRef}>
            {error}
          </Notice>
        </div>
      ) : null}

      <form onSubmit={handleSubmit} noValidate className="mt-5 flex flex-1 flex-col gap-4">
        <div>
          <label htmlFor="create-name" className={labelClass}>
            Exchange name
          </label>
          <input
            ref={nameRef}
            id="create-name"
            name="roomName"
            type="text"
            autoComplete="off"
            placeholder="Team Secret Santa"
            required
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setNameError(null);
            }}
            aria-invalid={nameError !== null ? true : undefined}
            aria-describedby={nameError !== null ? "create-name-error" : undefined}
            className={inputClass}
          />
          {nameError !== null ? (
            <p id="create-name-error" className={fieldErrorClass}>
              {nameError}
            </p>
          ) : null}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="create-display-name" className={labelClass}>
              Your name
            </label>
            <input
              ref={displayNameRef}
              id="create-display-name"
              name="displayName"
              type="text"
              autoComplete="nickname"
              placeholder="Priya"
              required
              value={displayName}
              onChange={(event) => {
                setDisplayName(event.target.value);
                setDisplayNameError(null);
              }}
              aria-invalid={displayNameError !== null ? true : undefined}
              aria-describedby={displayNameError !== null ? "create-display-name-error" : undefined}
              className={inputClass}
            />
            {displayNameError !== null ? (
              <p id="create-display-name-error" className={fieldErrorClass}>
                {displayNameError}
              </p>
            ) : null}
          </div>

          <div>
            <label htmlFor="create-budget" className={labelClass}>
              Budget <span className="font-normal text-muted">(optional)</span>
            </label>
            <input
              ref={budgetRef}
              id="create-budget"
              name="budget"
              type="text"
              autoComplete="off"
              placeholder="e.g. $25"
              value={budget}
              onChange={(event) => {
                setBudget(event.target.value);
                setBudgetError(null);
              }}
              aria-invalid={budgetError !== null ? true : undefined}
              aria-describedby={budgetError !== null ? "create-budget-error" : undefined}
              className={inputClass}
            />
            {budgetError !== null ? (
              <p id="create-budget-error" className={fieldErrorClass}>
                {budgetError}
              </p>
            ) : null}
          </div>
        </div>

        <div className="mt-auto pt-1">
          <button
            type="submit"
            disabled={busy}
            aria-busy={busy}
            className={`${primaryButtonClass} w-full sm:w-auto`}
          >
            {busy ? "Creating..." : "Create exchange"}
            {!busy ? <ButtonArrow /> : null}
          </button>
        </div>
      </form>
    </section>
  );
}
