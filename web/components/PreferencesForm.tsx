"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { savePreferences } from "@/lib/api";
import { errorMessage } from "@/lib/errors";
import { buildPreferencesPayload, selectedExclusionSubs } from "@/lib/preferences";
import { LIMITS, validateWishlist, wishlistLength, type Member } from "@/lib/room-types";
import {
  cardClass,
  fieldErrorClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
  textareaClass,
} from "@/lib/ui";
import { useAuth } from "./AuthProvider";
import Notice from "./Notice";
import AnimatedDisclosure from "./AnimatedDisclosure";
import { ButtonArrow } from "./icons";

interface PreferencesFormProps {
  roomId: string;
  members: Member[];
  mySub: string;
  hasPreferences: boolean;
  onSaved: () => Promise<void>;
}

function wishlistProblem(value: string): string | null {
  const { chars, bytes } = wishlistLength(value);
  const shared = validateWishlist(value);
  if (shared === null) {
    return null;
  }
  if (chars > LIMITS.wishlistChars) {
    return `That's a little long. Keep your wishlist to ${LIMITS.wishlistChars} characters or fewer.`;
  }
  if (bytes > LIMITS.wishlistBytes) {
    return "Some characters here take more space. Try shorter or plainer text.";
  }
  if (/control|bidi|direction/i.test(shared)) {
    return "Your wishlist has a character we can't save. Remove any hidden or formatting characters and try again.";
  }
  return "We couldn't save that wishlist. Shorten it or simplify it, then try again.";
}

export default function PreferencesForm({
  roomId,
  members,
  mySub,
  hasPreferences,
  onSaved,
}: PreferencesFormProps) {
  const { requireToken } = useAuth();
  const [editing, setEditing] = useState(!hasPreferences);
  const [wishlist, setWishlist] = useState("");
  const [exclusions, setExclusions] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ empty: boolean } | null>(null);
  const [wishlistError, setWishlistError] = useState<string | null>(null);
  const [exclusionsError, setExclusionsError] = useState<string | null>(null);

  const wishlistRef = useRef<HTMLTextAreaElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const savedRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (error !== null) {
      errorRef.current?.focus();
    }
  }, [error]);

  useEffect(() => {
    if (saved !== null) {
      savedRef.current?.focus();
    }
  }, [saved]);

  const others = useMemo(() => members.filter((member) => member.sub !== mySub), [members, mySub]);
  const counts = wishlistLength(wishlist);
  const atExclusionLimit = exclusions.length >= LIMITS.exclusions;
  const selected = useMemo(() => selectedExclusionSubs(others, exclusions), [others, exclusions]);
  const selectedCount = selected.length;
  // A saved wishlist is never loaded back into this form. Keep it collapsed behind an explicit
  // replace action so a reload plus a stray save cannot wipe the stored text with a blank one.
  const collapsed = !editing && (hasPreferences || saved !== null);

  function toggleExclusion(sub: string) {
    setSaved(null);
    setExclusionsError(null);
    setExclusions((current) => {
      if (current.includes(sub)) {
        return current.filter((item) => item !== sub);
      }
      if (current.length >= LIMITS.exclusions) {
        return current;
      }
      return [...current, sub];
    });
  }

  function startReplace() {
    setEditing(true);
    setWishlist("");
    setExclusions([]);
    setSaved(null);
    setError(null);
    setWishlistError(null);
    setExclusionsError(null);
  }

  function cancelReplace() {
    setEditing(false);
    setWishlist("");
    setExclusions([]);
    setError(null);
    setWishlistError(null);
    setExclusionsError(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) {
      return;
    }
    setSaved(null);
    setError(null);
    setExclusionsError(null);
    const nextWishlistError = wishlistProblem(wishlist);
    setWishlistError(nextWishlistError);
    if (nextWishlistError !== null) {
      wishlistRef.current?.focus();
      return;
    }
    if (selected.length > LIMITS.exclusions) {
      setExclusionsError(`That's the most you can pick. Uncheck someone to choose another.`);
      return;
    }
    const empty = wishlist.trim() === "";
    const payload = buildPreferencesPayload(wishlist, selected);
    setBusy(true);
    try {
      const token = await requireToken();
      await savePreferences(token, roomId, payload.wishlist, payload.exclusions);
      await onSaved();
      setWishlist("");
      setExclusions([]);
      setEditing(false);
      setSaved({ empty });
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  if (collapsed) {
    return (
      <section className={`${cardClass} flex flex-col`} aria-labelledby="wishlist-heading">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 id="wishlist-heading" className="display-sm">
              Wishlist saved
            </h2>
            <p className="mt-1.5 text-sm leading-6 text-muted">
              Optional. Only the person who draws you will see it.
            </p>
          </div>
          <span className="inline-flex items-center rounded-full border border-ink/20 bg-paper-2 px-2.5 py-0.5 font-mono text-[11px] font-medium uppercase leading-5 tracking-[0.08em] text-ink">
            Saved
          </span>
        </div>

        {saved !== null ? (
          <div className="mt-4">
            <Notice tone="success" ref={savedRef}>
              {saved.empty
                ? "Saved. Your Santa will see that you didn't add a wishlist."
                : "Saved. Only your Santa will see it."}
            </Notice>
          </div>
        ) : (
          <div className="mt-4">
            <Notice tone="info">
              Your wishlist is saved and stays hidden. You can replace it until the draw.
            </Notice>
          </div>
        )}

        <button
          type="button"
          onClick={startReplace}
          className={`${secondaryButtonClass} mt-5 w-full sm:w-auto`}
        >
          Replace saved wishlist
        </button>
      </section>
    );
  }

  return (
    <section className={`${cardClass} flex flex-col`} aria-labelledby="wishlist-heading">
      <h2 id="wishlist-heading" className="display-sm">
        {hasPreferences ? "Replace your wishlist" : "Add a wishlist"}
      </h2>
      <p className="mt-1.5 text-sm leading-6 text-muted">
        Optional. Only the person who draws you will see it.
      </p>

      {hasPreferences ? (
        <div className="mt-4">
          <Notice tone="warning">
            This form starts blank. Saving replaces your saved wishlist and skip list, so include
            anything you want to keep.
          </Notice>
        </div>
      ) : null}

      {error !== null ? (
        <div className="mt-4">
          <Notice tone="error" ref={errorRef}>
            {error}
          </Notice>
        </div>
      ) : null}

      <form onSubmit={handleSubmit} noValidate className="mt-5 flex flex-1 flex-col justify-between gap-4">
        <div>
          <label htmlFor="preferences-wishlist" className={labelClass}>
            Ideas for your Santa
          </label>
          <textarea
            ref={wishlistRef}
            id="preferences-wishlist"
            name="wishlist"
            rows={3}
            value={wishlist}
            onChange={(event) => {
              setWishlist(event.target.value);
              setWishlistError(null);
              setSaved(null);
              setError(null);
            }}
            aria-invalid={wishlistError !== null ? true : undefined}
            aria-describedby={
              wishlistError !== null
                ? "preferences-wishlist-hint preferences-wishlist-count preferences-wishlist-error"
                : "preferences-wishlist-hint preferences-wishlist-count"
            }
            placeholder="Books, coffee, cosy socks, sizes and colours..."
            className={textareaClass}
          />
          <div className="mt-1.5 flex items-start justify-between gap-x-4">
            <p
              id="preferences-wishlist-hint"
              className="min-w-0 flex-1 text-sm leading-[1.55] text-muted"
            >
              A few ideas are plenty. Leave it empty if you&apos;d rather be surprised.
            </p>
            <p
              id="preferences-wishlist-count"
              className={`shrink-0 text-sm tabular-nums ${
                counts.chars > LIMITS.wishlistChars ? "font-semibold text-danger" : "text-muted"
              }`}
            >
              {counts.chars} / {LIMITS.wishlistChars}
            </p>
          </div>
          {wishlistError !== null ? (
            <p id="preferences-wishlist-error" className={fieldErrorClass}>
              {wishlistError}
            </p>
          ) : null}
        </div>

        <AnimatedDisclosure
          className="border-t border-line"
          triggerClassName="min-h-11 items-center py-2 text-sm font-semibold text-ink"
          chevronClassName="h-5 w-5 text-muted"
          summary={
            <span>
              {selectedCount > 0
                ? `Skipping ${selectedCount} ${selectedCount === 1 ? "person" : "people"}`
                : "Skip someone (optional)"}
            </span>
          }
        >
          <fieldset className="pb-1 pt-2" aria-describedby="exclusions-hint">
            <legend className="sr-only">People you&apos;d rather not be paired with</legend>
            <p id="exclusions-hint" className="text-sm leading-6 text-muted">
              Pick anyone you&apos;d rather not be paired with. It works both ways and stays private.
            </p>

            {others.length === 0 ? (
              <p className="mt-3 text-sm text-muted">No one else has joined yet.</p>
            ) : (
              <div
                tabIndex={others.length > 4 ? 0 : undefined}
                aria-label={others.length > 4 ? "People to skip" : undefined}
                className="mt-3 max-h-56 overflow-y-auto rounded-sm border border-line bg-paper p-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              >
                <div className="grid gap-1 sm:grid-cols-2">
                  {others.map((member) => {
                    const checked = exclusions.includes(member.sub);
                    const disabled = busy || (!checked && atExclusionLimit);
                    return (
                      <label
                        key={member.sub}
                        className={`flex min-h-11 min-w-0 items-center gap-3 rounded-sm px-2 py-1.5 text-base ${
                          disabled
                            ? "cursor-not-allowed text-muted"
                            : "cursor-pointer text-ink transition-colors duration-150 ease-out hover:bg-paper-2"
                        }`}
                      >
                        <input
                          type="checkbox"
                          name="exclusions"
                          value={member.sub}
                          checked={checked}
                          disabled={disabled}
                          onChange={() => toggleExclusion(member.sub)}
                          className="h-5 w-5 shrink-0 rounded-sm border-field-line"
                        />
                        <span className="min-w-0 flex-1 break-words">{member.displayName}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            {atExclusionLimit ? (
              <p role="status" className="mt-2 text-sm text-muted">
                That&apos;s the most you can pick. Uncheck someone to choose another.
              </p>
            ) : null}
            {exclusionsError !== null ? (
              <p role="alert" className={fieldErrorClass}>
                {exclusionsError}
              </p>
            ) : null}
          </fieldset>
        </AnimatedDisclosure>

        <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:items-center">
          <button
            type="submit"
            disabled={busy}
            aria-busy={busy}
            className={`${primaryButtonClass} w-full sm:w-auto`}
          >
            {busy ? "Saving..." : hasPreferences ? "Replace saved wishlist" : "Save wishlist"}
            {!busy ? <ButtonArrow /> : null}
          </button>
          {hasPreferences ? (
            <button
              type="button"
              onClick={cancelReplace}
              disabled={busy}
              className={`${secondaryButtonClass} w-full sm:w-auto`}
            >
              Cancel
            </button>
          ) : null}
        </div>
      </form>
    </section>
  );
}
