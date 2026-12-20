"use client";

import { useEffect, useRef, useState } from "react";
import { drawRoom, dropMember } from "@/lib/api";
import { errorMessage } from "@/lib/errors";
import type { Member, Room } from "@/lib/room-types";
import {
  accentBadgeClass,
  cardClass,
  dangerButtonClass,
  hintClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "@/lib/ui";
import { useAuth } from "./AuthProvider";
import Notice from "./Notice";
import { ButtonArrow } from "./icons";

interface OrganizerPanelProps {
  roomId: string;
  room: Room;
  members: Member[];
  onChanged: () => Promise<void>;
}

export default function OrganizerPanel({ roomId, room, members, onChanged }: OrganizerPanelProps) {
  const { requireToken } = useAuth();
  const [confirmDraw, setConfirmDraw] = useState(false);
  const [confirmDropSub, setConfirmDropSub] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const confirmDropRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (confirmDropSub !== null) {
      confirmDropRef.current?.focus();
    }
  }, [confirmDropSub]);

  const missingKeys = members.filter((member) => !member.hasKeys);
  const canDraw = members.length >= 2 && missingKeys.length === 0;
  const dropCandidates = members.filter((member) => !member.isOrganizer);
  const confirmingMember = dropCandidates.find((member) => member.sub === confirmDropSub) ?? null;
  const missingKeyNames = missingKeys.map((member) => member.displayName);
  const blockedReason =
    members.length < 2
      ? "A draw needs at least two members."
      : missingKeys.length > 0
        ? missingKeys.length <= 2
          ? `Waiting for ${missingKeyNames.join(" and ")} to set a passphrase.`
          : `Waiting for ${missingKeys.length} people to set a passphrase.`
        : null;

  async function handleDraw() {
    if (busy !== null) {
      return;
    }
    setBusy("draw");
    setError(null);
    setNotice(null);
    try {
      const token = await requireToken();
      await drawRoom(token, roomId);
      await onChanged();
      setConfirmDraw(false);
      setNotice("Draw complete. Everyone can now open their own match with their passphrase.");
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(null);
    }
  }

  async function handleDrop(member: Member) {
    if (busy !== null) {
      return;
    }
    setBusy(`drop:${member.sub}`);
    setError(null);
    setNotice(null);
    try {
      const token = await requireToken();
      await dropMember(token, roomId, member.sub);
      await onChanged();
      setConfirmDropSub(null);
      setNotice(`Removed ${member.displayName}. A few other people were re-matched so the exchange still works.`);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className={cardClass} aria-labelledby="organizer-heading">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="organizer-heading" className="display-sm">
          Host controls
        </h2>
        <span className={accentBadgeClass}>Only you can see this</span>
      </div>
      <p className="mt-1.5 text-sm leading-6 text-muted">
        Run the draw when everyone&apos;s ready, or remove someone if they drop out. You never see anyone&apos;s
        wishlist or match.
      </p>

      {error || notice ? (
        <div className="mt-4 space-y-3">
          {error ? <Notice tone="error">{error}</Notice> : null}
          {notice ? <Notice tone="success">{notice}</Notice> : null}
        </div>
      ) : null}

      {room.status === "open" ? (
        <div className="mt-5">
          <h3 className="text-sm font-semibold text-ink">Draw</h3>
          <p className="mt-1 text-sm leading-relaxed text-muted">
            Pairs people at random: nobody draws themselves, and skip requests are respected. Each person
            gets one sealed match that only their passphrase opens.
          </p>

          {confirmDraw && canDraw ? (
            <div
              role="group"
              aria-labelledby="draw-confirm-heading"
              className="mt-3 rounded-sm border-l-2 border-vermilion bg-vermilion-soft p-4 text-sm leading-relaxed text-vermilion-deep"
            >
              <p id="draw-confirm-heading" className="font-semibold">
                Run the draw now?
              </p>
              <p className="mt-1">
                This closes the exchange, so no one else can join and wishlists are locked. Everyone
                unlocks their own match with their passphrase.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleDraw}
                  disabled={busy !== null}
                  aria-busy={busy === "draw"}
                  className={primaryButtonClass}
                >
                  {busy === "draw" ? "Drawing..." : "Confirm draw"}
                  {busy !== "draw" ? <ButtonArrow /> : null}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDraw(false)}
                  disabled={busy !== null}
                  className={secondaryButtonClass}
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-3 space-y-1.5">
              <button
                type="button"
                onClick={() => {
                  setConfirmDraw(true);
                  setError(null);
                  setNotice(null);
                }}
                disabled={!canDraw || busy !== null}
                className={primaryButtonClass}
              >
                Run the draw
                {busy === null ? <ButtonArrow /> : null}
              </button>
              {blockedReason !== null ? (
                <p className={hintClass}>{blockedReason}</p>
              ) : (
                <p className={hintClass}>
                  All {members.length} people are ready. Run the draw when you are.
                </p>
              )}
              {members.length === 2 ? (
                <p className={hintClass}>With two people, you&apos;ll each get the other.</p>
              ) : null}
            </div>
          )}
        </div>
      ) : (
        <div className="mt-5">
          <div className="rounded-sm border border-line bg-paper p-4">
            <p className="eyebrow text-vermilion-deep">Draw complete</p>
            <p className="mt-1.5 text-sm leading-6 text-muted">
              Everyone can open their own match with their passphrase. You still only see yours; this panel
              never shows anyone else&apos;s match or wishlist.
            </p>
            <p className="mt-2 text-sm leading-6 text-muted">
              Tell your group the draw is done and share the exchange link so they can come back and open
              their match.
            </p>
          </div>

          <div className="mt-5 border-t border-line pt-5">
            <h3 className="text-sm font-semibold text-ink">Someone dropped out?</h3>
            <p className="mt-1 text-sm leading-relaxed text-muted">
              Remove them and a few people are re-matched so the rest still works. They lose access right
              away.
            </p>

            <ul
              tabIndex={dropCandidates.length > 4 ? 0 : undefined}
              aria-label={dropCandidates.length > 4 ? "Members you can remove" : undefined}
              className="mt-3 max-h-56 divide-y divide-line overflow-y-auto rounded-sm border border-line bg-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              {dropCandidates.map((member) => (
                <li
                  key={member.sub}
                  className="flex flex-wrap items-center justify-between gap-3 p-3.5"
                >
                  <span className="min-w-0 break-words font-medium text-ink">
                    {member.displayName}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmDropSub(member.sub);
                      setError(null);
                      setNotice(null);
                    }}
                    disabled={busy !== null || members.length <= 2}
                    aria-label={`Remove ${member.displayName}`}
                    className={dangerButtonClass}
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>

            {confirmingMember !== null ? (
              <div
                ref={confirmDropRef}
                role="group"
                aria-labelledby="drop-confirm-heading"
                tabIndex={-1}
                className="mt-3 break-words rounded-r-sm border-l-2 border-danger bg-danger-soft p-3.5 text-sm leading-relaxed text-danger focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger"
              >
                <p id="drop-confirm-heading" className="break-words font-semibold">
                  Remove {confirmingMember.displayName}?
                </p>
                <p className="mt-1 break-words">
                  A few people will be re-matched, so this usually hides who {confirmingMember.displayName}{" "}
                  had. It&apos;s random, so it isn&apos;t guaranteed.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => handleDrop(confirmingMember)}
                    disabled={busy !== null}
                    aria-busy={busy === `drop:${confirmingMember.sub}`}
                    className={dangerButtonClass}
                  >
                    {busy === `drop:${confirmingMember.sub}` ? "Removing..." : "Confirm removal"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDropSub(null)}
                    disabled={busy !== null}
                    className={secondaryButtonClass}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : null}

            {dropCandidates.length === 0 ? (
              <p className={`${hintClass} mt-2`}>There are no other members to remove.</p>
            ) : null}
            {members.length <= 2 ? (
              <p className={`${hintClass} mt-2`}>
                An exchange needs at least two people, so removing isn&apos;t possible right now.
              </p>
            ) : null}
            <p className={`${hintClass} mt-2`}>The host can&apos;t be removed through the app.</p>
          </div>
        </div>
      )}
    </section>
  );
}
