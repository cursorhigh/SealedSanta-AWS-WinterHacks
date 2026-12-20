"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { getAccount } from "@/lib/api";
import {
  activityLabel,
  roleLabel,
  type AccountRoom,
  type AccountView,
} from "@/lib/account-types";
import { errorMessage } from "@/lib/errors";
import { formatBudget } from "@/lib/room-types";
import {
  accentBadgeClass,
  badgeClass,
  cardClass,
  eyebrowClass,
  hintClass,
  linkClass,
  primaryButtonClass,
  quietLinkClass,
  secondaryButtonClass,
} from "@/lib/ui";
import { useAuth } from "./AuthProvider";
import Notice from "./Notice";

type LoadState =
  | { kind: "loading" }
  | { kind: "ready"; view: AccountView }
  | { kind: "error"; message: string };

function formatWhen(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return date.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function roomSummary(room: AccountRoom): string {
  const parts = [
    room.status === "open" ? "Open until the draw" : "Drawn",
    `${room.memberCount} ${room.memberCount === 1 ? "member" : "members"}`,
  ];
  if (room.budget > 0) {
    parts.push(formatBudget(room.budget));
  }
  return parts.join(" · ");
}

export default function AccountClient() {
  const { status, user, requireToken } = useAuth();
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (status !== "signedIn") {
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const token = await requireToken();
        const view = await getAccount(token);
        if (!cancelled) {
          setState({ kind: "ready", view });
        }
      } catch (error) {
        if (!cancelled) {
          setState({ kind: "error", message: errorMessage(error) });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [status, requireToken, reloadKey]);

  if (status === "loading") {
    return (
      <div className="mx-auto w-full max-w-4xl px-5 py-10 sm:px-8 sm:py-12">
        <section className={cardClass} role="status">
          <p className="text-sm text-muted">Checking your session...</p>
        </section>
      </div>
    );
  }

  if (status !== "signedIn" || user === null) {
    return (
      <div className="mx-auto w-full max-w-4xl px-5 py-10 sm:px-8 sm:py-12">
        <section className={cardClass} aria-labelledby="account-heading">
          <p className={eyebrowClass}>Account</p>
          <h1 id="account-heading" className="display-md mt-2">
            Sign in to view your account
          </h1>
          <p className="mt-2 text-sm leading-6 text-muted">
            {status === "unconfigured"
              ? "Accounts aren't connected in this preview."
              : "Your rooms, last unlock and recent actions live here."}
          </p>
          <div className="mt-5">
            <Link href="/#start" className={primaryButtonClass}>
              Go to sign in
            </Link>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-4xl px-5 py-10 sm:px-8 sm:py-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className={eyebrowClass}>Account</p>
          <h1 className="display-lg mt-2">Your account</h1>
          <p className="mt-2 text-sm text-muted">Rooms, unlock history and recent actions.</p>
        </div>
        <button
          type="button"
          onClick={() => {
            setState({ kind: "loading" });
            setReloadKey((value) => value + 1);
          }}
          className={secondaryButtonClass}
        >
          Refresh
        </button>
      </div>

      {state.kind === "loading" ? (
        <section className={`${cardClass} mt-6`} role="status">
          <p className="text-sm text-muted">Loading account...</p>
        </section>
      ) : null}

      {state.kind === "error" ? (
        <div className="mt-6">
          <Notice tone="error">{state.message}</Notice>
          <button
            type="button"
            onClick={() => {
              setState({ kind: "loading" });
              setReloadKey((value) => value + 1);
            }}
            className={`${secondaryButtonClass} mt-4`}
          >
            Try again
          </button>
        </div>
      ) : null}

      {state.kind === "ready" ? (
        <div className="mt-6 space-y-6">
          <section className={cardClass} aria-labelledby="account-details-heading">
            <h2 id="account-details-heading" className="display-sm">
              Account details
            </h2>
            <dl className="mt-4 grid gap-x-8 gap-y-4 sm:grid-cols-2">
              <div className="min-w-0">
                <dt className={eyebrowClass}>Email</dt>
                <dd className="mt-1 break-words text-sm text-ink">
                  {state.view.account.email ?? user.email}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className={eyebrowClass}>Account ID</dt>
                <dd className="mt-1 break-all font-mono text-xs leading-5 text-muted">
                  {state.view.account.sub}
                </dd>
              </div>
              <div className="min-w-0 sm:col-span-2">
                <dt className={eyebrowClass}>Last unlock</dt>
                <dd className="mt-1 break-words text-sm text-ink">
                  {state.view.account.lastUnlockAt !== null ? (
                    <>
                      {formatWhen(state.view.account.lastUnlockAt)}
                      {state.view.account.lastUnlockRoomId !== null &&
                      state.view.account.lastUnlockRoomName !== null ? (
                        <>
                          {" in "}
                          <Link
                            href={`/room?id=${encodeURIComponent(state.view.account.lastUnlockRoomId)}`}
                            className={linkClass}
                          >
                            {state.view.account.lastUnlockRoomName}
                          </Link>
                        </>
                      ) : null}
                    </>
                  ) : (
                    "No match unlocked yet"
                  )}
                </dd>
              </div>
            </dl>
          </section>

          <section className={cardClass} aria-labelledby="account-rooms-heading">
            <h2 id="account-rooms-heading" className="display-sm">
              Current exchanges
            </h2>
            {state.view.rooms.length === 0 ? (
              <p className="mt-3 text-sm text-muted">
                No exchanges yet.{" "}
                <Link href="/" className={quietLinkClass}>
                  Start or join one
                </Link>
                .
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-line border-y border-line">
                {state.view.rooms.map((room) => (
                  <li
                    key={room.roomId}
                    className="flex flex-wrap items-center justify-between gap-3 py-4"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="break-words font-medium text-ink">{room.name}</p>
                        <span className={room.role === "host" ? accentBadgeClass : badgeClass}>
                          {roleLabel(room.role)}
                        </span>
                      </div>
                      <p className="mt-1 text-sm text-muted">{roomSummary(room)}</p>
                    </div>
                    <Link
                      href={`/room?id=${encodeURIComponent(room.roomId)}`}
                      className={`${secondaryButtonClass} w-full sm:w-auto`}
                    >
                      Open exchange
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className={cardClass} aria-labelledby="account-activity-heading">
            <h2 id="account-activity-heading" className="display-sm">
              Recent activity
            </h2>
            <p className={`${hintClass} mt-1`}>Last 20 actions from the past 90 days.</p>
            {state.view.activity.length === 0 ? (
              <p className="mt-3 text-sm text-muted">No activity yet.</p>
            ) : (
              <ul className="mt-4 divide-y divide-line border-y border-line">
                {state.view.activity.map((entry) => (
                  <li
                    key={entry.id}
                    className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3"
                  >
                    <p className="min-w-0 break-words text-sm text-ink">
                      {activityLabel(entry.type)}
                      <span className="text-muted"> · {entry.roomName}</span>
                    </p>
                    <time
                      dateTime={entry.at}
                      className="font-mono text-xs text-muted"
                    >
                      {formatWhen(entry.at)}
                    </time>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      ) : null}
    </div>
  );
}
