"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ApiError, getRoom } from "@/lib/api";
import { errorMessage } from "@/lib/errors";
import { forgetExchange, recordExchangeVisit } from "@/lib/exchange-history";
import { parseRoomIdInput, type Member, type Room } from "@/lib/room-types";
import { cardClass, eyebrowClass, linkClass, primaryButtonClass, secondaryButtonClass, sectionTitleClass } from "@/lib/ui";
import { useAuth, type AuthUser } from "./AuthProvider";
import AuthPanel from "./AuthPanel";
import KeySetup from "./KeySetup";
import { LockIcon } from "./icons";
import MemberList from "./MemberList";
import Notice from "./Notice";
import OrganizerPanel from "./OrganizerPanel";
import PreferencesForm from "./PreferencesForm";
import ResultPanel from "./ResultPanel";
import Reveal from "./Reveal";
import RoomHeader from "./RoomHeader";
import RoomJoinPanel from "./RoomJoinPanel";
import ServerVisibilityPanel from "./ServerVisibilityPanel";

const pageClass = "mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-10";
const roomPageClass = "mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 sm:py-8";
const ROOM_POLL_MS = 12000;

function formatCheckedTime(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

type LoadState =
  | { kind: "loading" }
  | { kind: "needsJoin" }
  | { kind: "removed" }
  | { kind: "ready"; room: Room; members: Member[] }
  | { kind: "error"; message: string };

export default function RoomClient() {
  const searchParams = useSearchParams();
  const rawId = searchParams.get("id");
  const parsed = useMemo(() => (rawId === null ? null : parseRoomIdInput(rawId)), [rawId]);
  const { status, user } = useAuth();

  if (parsed === null) {
    return (
      <div className={pageClass}>
        <section className={cardClass} aria-labelledby="room-link-heading">
          <p className={eyebrowClass}>Invitation</p>
          <h1 id="room-link-heading" className={`${sectionTitleClass} mt-2`}>
            This link is missing a code
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Open the full link your host sent you. It looks like https://&lt;host&gt;/room?id=&lt;code&gt;.
          </p>
          <p className="mt-4">
            <Link href="/" className={linkClass}>
              Back to home
            </Link>
          </p>
        </section>
      </div>
    );
  }

  if ("error" in parsed) {
    return (
      <div className={pageClass}>
        <section className={cardClass} aria-labelledby="room-link-heading">
          <p className={eyebrowClass}>Invitation</p>
          <h1 id="room-link-heading" className={`${sectionTitleClass} mt-2`}>
            This invite link isn&apos;t valid
          </h1>
          <div className="mt-3">
            <Notice tone="error">{parsed.error}</Notice>
          </div>
          <p className="mt-4">
            <Link href="/" className={linkClass}>
              Back to home
            </Link>
          </p>
        </section>
      </div>
    );
  }

  const roomId = parsed.roomId;

  if (status === "loading") {
    return (
      <div className={pageClass}>
        <div className={cardClass} role="status">
          <p className="text-sm text-muted">Checking your session…</p>
        </div>
      </div>
    );
  }

  if (status === "unconfigured") {
    return (
      <div className={pageClass}>
        <section className={cardClass} aria-labelledby="room-config-heading">
          <p className={eyebrowClass}>Setup</p>
          <h1 id="room-config-heading" className={`${sectionTitleClass} mt-2`}>
            This copy isn&apos;t connected yet
          </h1>
          <div className="mt-3">
            <Notice tone="error">
              Sign-in and exchanges aren&apos;t set up for this copy of Sealed Santa yet.
            </Notice>
          </div>
        </section>
      </div>
    );
  }

  if (status === "signedOut" || user === null) {
    return (
      <div className={`${pageClass} flex flex-col items-center gap-4 text-center`}>
        <div>
          <p className={eyebrowClass}>Invitation</p>
          <h1 className="display-lg mt-2 break-words">Open your invitation</h1>
        </div>
        <div className="w-full">
          <AuthPanel
            intro={{
              signIn: "Sign in to open your invitation.",
              signUp: "Create an account to open your invitation.",
            }}
          />
        </div>
        <p className="text-sm">
          <Link href="/" className={linkClass}>
            Back to home
          </Link>
        </p>
      </div>
    );
  }

  // Keying by account and room drops all in-room state, including an unlocked key, when either changes.
  return <RoomSession key={`${user.sub}:${roomId}`} roomId={roomId} user={user} />;
}

interface RoomSessionProps {
  roomId: string;
  user: AuthUser;
}

function RoomSession({ roomId, user }: RoomSessionProps) {
  const { requireToken } = useAuth();
  const mySub = user.sub;
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [retryCount, setRetryCount] = useState(0);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [lastCheckedAt, setLastCheckedAt] = useState<number | null>(null);
  const [unlockedKey, setUnlockedKey] = useState<CryptoKey | null>(null);

  const rememberRoom = useCallback(
    (room: Room) => {
      recordExchangeVisit(mySub, {
        roomId: room.roomId,
        name: room.name,
        status: room.status,
        lastOpenedAt: new Date().toISOString(),
      });
    },
    [mySub],
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const token = await requireToken();
        const view = await getRoom(token, roomId);
        if (!cancelled) {
          setState({ kind: "ready", room: view.room, members: view.members });
          setLastCheckedAt(Date.now());
          rememberRoom(view.room);
        }
      } catch (error) {
        if (cancelled) {
          return;
        }
        if (error instanceof ApiError && error.status === 403) {
          setState({ kind: "needsJoin" });
          return;
        }
        setState({ kind: "error", message: errorMessage(error) });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [roomId, requireToken, retryCount, rememberRoom]);

  const refresh = useCallback(
    async (options?: { silent?: boolean }) => {
      try {
        const token = await requireToken();
        const view = await getRoom(token, roomId);
        setState({ kind: "ready", room: view.room, members: view.members });
        setRefreshError(null);
        setLastCheckedAt(Date.now());
        rememberRoom(view.room);
      } catch (error) {
        if (error instanceof ApiError && error.status === 403) {
          setUnlockedKey(null);
          forgetExchange(mySub, roomId);
          setRefreshError(null);
          setState((previous) => (previous.kind === "ready" ? { kind: "removed" } : { kind: "needsJoin" }));
          return;
        }
        if (!options?.silent) {
          setRefreshError(errorMessage(error));
        }
      }
    },
    [roomId, requireToken, rememberRoom, mySub],
  );

  const handleJoined = useCallback(async () => {
    const token = await requireToken();
    const view = await getRoom(token, roomId);
    setState({ kind: "ready", room: view.room, members: view.members });
    setRefreshError(null);
    setLastCheckedAt(Date.now());
    rememberRoom(view.room);
  }, [roomId, requireToken, rememberRoom]);

  // Keep waiting members and drawn rooms fresh without a manual reload. Background polls stay
  // silent on transient failures so a blip does not replace the room with an error banner.
  useEffect(() => {
    if (state.kind !== "ready") {
      return;
    }
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") {
        void refresh({ silent: true });
      }
    };
    const interval = window.setInterval(refreshWhenVisible, ROOM_POLL_MS);
    window.addEventListener("focus", refreshWhenVisible);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", refreshWhenVisible);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [state.kind, refresh]);

  const handleKeysSaved = useCallback(
    async (key: CryptoKey) => {
      setUnlockedKey(key);
      await refresh();
    },
    [refresh],
  );

  const handleLockKey = useCallback(() => setUnlockedKey(null), []);

  function handleRetry() {
    setLastCheckedAt(null);
    setState({ kind: "loading" });
    setRetryCount((count) => count + 1);
  }

  if (state.kind === "loading") {
    return (
      <div className={pageClass}>
        <div className={cardClass} role="status">
          <p className="text-sm text-muted">Opening exchange…</p>
        </div>
      </div>
    );
  }

  if (state.kind === "needsJoin") {
    return (
      <div className={`${pageClass} space-y-4`}>
        <RoomJoinPanel roomId={roomId} email={user.email} onJoined={handleJoined} />
        <p className="text-sm">
          <Link href="/" className={linkClass}>
            Back to home
          </Link>
        </p>
      </div>
    );
  }

  if (state.kind === "removed") {
    return (
      <div className={pageClass}>
        <section className={cardClass} aria-labelledby="removed-heading">
          <p className={eyebrowClass}>Membership</p>
          <h1 id="removed-heading" className={`${sectionTitleClass} mt-2`}>
            You&apos;re no longer in this exchange
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            The host removed you, so your wishlist and match for this exchange are no longer available.
            If the draw had already run, a few other people were re-matched so the exchange could
            continue.
          </p>
          <p className="mt-4">
            <Link href="/" className={linkClass}>
              Back to home
            </Link>
          </p>
        </section>
      </div>
    );
  }

  if (state.kind === "error") {
    return (
      <div className={pageClass}>
        <section className={cardClass} aria-labelledby="room-error-heading">
          <p className={eyebrowClass}>Something went wrong</p>
          <h1 id="room-error-heading" className={`${sectionTitleClass} mt-2`}>
            This exchange couldn&apos;t be opened
          </h1>
          <div className="mt-3">
            <Notice tone="error">{state.message}</Notice>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button type="button" onClick={handleRetry} className={primaryButtonClass}>
              Try again
            </button>
            <Link href="/" className={linkClass}>
              Back to home
            </Link>
          </div>
        </section>
      </div>
    );
  }

  const { room, members } = state;
  const me = members.find((member) => member.sub === mySub);
  const hasKeys = me?.hasKeys ?? false;
  const hasPreferences = me?.hasPreferences ?? false;
  const isOrganizer = room.organizerSub === mySub;

  // Privacy opens independently, so it always spans the full row to avoid stretching a neighbour.
  // The roster widens when it would otherwise be a lone half-width cell.
  const membersSpanRow = (room.status === "open" && !isOrganizer) || (room.status === "drawn" && isOrganizer);

  return (
    <div className={`${roomPageClass} space-y-5`}>
      <Reveal>
        <RoomHeader room={room} memberCount={members.length} isHost={isOrganizer} />
      </Reveal>

      <Reveal delay={30}>
        <div className="flex flex-col gap-3 rounded-sm border border-line bg-card px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
          <p className="flex min-w-0 items-start gap-2 leading-6 text-muted">
            <LockIcon className="mt-0.5 h-4 w-4 shrink-0 text-vermilion-deep" />
            <span>
              Matches and wishlists stay encrypted.{" "}
              <a href="#privacy" className={linkClass}>
                How your privacy works
              </a>
            </span>
          </p>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {lastCheckedAt !== null ? (
              <span className="text-muted">Last checked {formatCheckedTime(lastCheckedAt)}</span>
            ) : null}
            <button
              type="button"
              onClick={() => {
                void refresh();
              }}
              className="inline-flex min-h-11 items-center justify-center rounded-full border border-line-strong px-4 text-sm font-semibold text-ink transition-colors duration-150 ease-out hover:bg-ink/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              Refresh
            </button>
          </div>
        </div>
      </Reveal>

      {refreshError !== null ? (
        <div className="space-y-2">
          <Notice tone="error">Couldn&apos;t refresh the exchange: {refreshError}</Notice>
          <button
            type="button"
            onClick={() => {
              void refresh();
            }}
            className={secondaryButtonClass}
          >
            Try again
          </button>
        </div>
      ) : null}

      {/* Each card keeps a keyed, fixed grid slot so the organizer panel stays mounted (and keeps
          its result notice) when the room moves from open to drawn. Cards in a row stretch to
          equal height, and the organizer slot sits before the roster so drawn rows pair tall
          cards together and short cards together. */}
      <div className="grid gap-5 lg:grid-cols-2 lg:gap-6">
        {room.status === "drawn" ? (
          <Reveal key="result" className="h-full min-w-0">
            <ResultPanel
              roomId={roomId}
              mySub={mySub}
              roomVersion={room.version}
              hasKeys={hasKeys}
              privateKey={unlockedKey}
              onKeyUnlocked={setUnlockedKey}
              onLockKey={handleLockKey}
            />
          </Reveal>
        ) : null}
        {room.status === "open" ? (
          <Reveal key="keys" className="h-full min-w-0">
            <KeySetup roomId={roomId} hasKeys={hasKeys} onKeysSaved={handleKeysSaved} />
          </Reveal>
        ) : null}
        {room.status === "open" ? (
          <Reveal key="preferences" className="h-full min-w-0" delay={60}>
            <PreferencesForm
              roomId={roomId}
              members={members}
              mySub={mySub}
              hasPreferences={hasPreferences}
              onSaved={refresh}
            />
          </Reveal>
        ) : null}
        {isOrganizer ? (
          <Reveal key="organizer" className="h-full min-w-0" delay={80}>
            <OrganizerPanel roomId={roomId} room={room} members={members} onChanged={refresh} />
          </Reveal>
        ) : null}
        <Reveal
          key="members"
          className={`h-full min-w-0 ${membersSpanRow ? "lg:col-span-2" : ""}`}
          delay={60}
        >
          <MemberList members={members} mySub={mySub} roomStatus={room.status} isHost={isOrganizer} />
        </Reveal>
        <Reveal key="privacy" className="h-full min-w-0 lg:col-span-2" delay={80}>
          <ServerVisibilityPanel />
        </Reveal>
      </div>
    </div>
  );
}
