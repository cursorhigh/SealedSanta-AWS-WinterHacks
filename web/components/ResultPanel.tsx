"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { openEnvelope, type EnvelopePayload } from "../../crypto/envelope";
import { unwrapPrivateKey } from "../../crypto/keys";
import { getResult, recordUnlock } from "@/lib/api";
import { errorMessage } from "@/lib/errors";
import { formatBudget } from "@/lib/room-types";
import {
  isOpenedStale,
  resolvePayload,
  resolveVersionCheckStatus,
  resultBadgeLabel,
} from "@/lib/result-state";
import {
  accentBadgeClass,
  hintClass,
  panelClass,
  primaryButtonClass,
  secondaryButtonClass,
  sectionTitleClass,
} from "@/lib/ui";
import { useAuth } from "./AuthProvider";
import Notice from "./Notice";
import PasswordField from "./PasswordField";
import { ButtonArrow } from "./icons";

interface ResultPanelProps {
  roomId: string;
  mySub: string;
  roomVersion: number;
  hasKeys: boolean;
  privateKey: CryptoKey | null;
  onKeyUnlocked: (key: CryptoKey) => void;
  onLockKey: () => void;
}

const REVEAL_MS = 820;

function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

async function trackUnlock(token: string, roomId: string, version: number): Promise<void> {
  try {
    await recordUnlock(token, roomId, version);
  } catch {
    // Unlock history is informational; a failed write must not hide the opened match.
  }
}

export default function ResultPanel({
  roomId,
  mySub,
  roomVersion,
  hasKeys,
  privateKey,
  onKeyUnlocked,
  onLockKey,
}: ResultPanelProps) {
  const { requireToken } = useAuth();
  const [passphrase, setPassphrase] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Track both versions: an unchanged giver keeps their old envelope version after a repair even
  // though the room version increments, so only the envelope version decides whether the decrypted
  // match is still current.
  const [opened, setOpened] = useState<{
    payload: EnvelopePayload;
    envelopeVersion: number;
    roomVersion: number;
  } | null>(null);
  const [versionCheck, setVersionCheck] = useState<{
    roomVersion: number;
    outcome: "changed" | "error";
  } | null>(null);
  const [revealing, setRevealing] = useState(false);
  const stale = isOpenedStale(opened?.roomVersion ?? null, roomVersion);
  const payload = resolvePayload(opened, roomVersion);
  const versionCheckStatus = resolveVersionCheckStatus(stale, versionCheck, roomVersion);
  const resultRef = useRef<HTMLDivElement>(null);
  const passphraseRef = useRef<HTMLInputElement>(null);
  const focusResult = useRef(false);
  const focusPassphrase = useRef(false);

  useEffect(() => {
    if (!revealing) {
      return;
    }
    const timer = window.setTimeout(() => setRevealing(false), REVEAL_MS);
    return () => window.clearTimeout(timer);
  }, [revealing]);

  useEffect(() => {
    if (opened === null || opened.roomVersion === roomVersion) {
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const token = await requireToken();
        const result = await getResult(token, roomId);
        if (cancelled) {
          return;
        }
        if (result.version === opened.envelopeVersion) {
          setOpened((current) => {
            if (current === null || current.envelopeVersion !== opened.envelopeVersion) {
              return current;
            }
            return { ...current, roomVersion };
          });
          return;
        }
        setVersionCheck({ roomVersion, outcome: "changed" });
      } catch {
        if (!cancelled) {
          setVersionCheck({ roomVersion, outcome: "error" });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [opened, roomVersion, roomId, requireToken]);

  useEffect(() => {
    if (focusResult.current && payload !== null && !revealing) {
      focusResult.current = false;
      resultRef.current?.focus({ preventScroll: true });
    }
    if (focusPassphrase.current && payload === null && hasKeys && privateKey === null) {
      focusPassphrase.current = false;
      passphraseRef.current?.focus({ preventScroll: true });
    }
  }, [payload, revealing, hasKeys, privateKey]);

  async function handleUnlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) {
      return;
    }
    if (passphrase.length === 0) {
      setError("Enter your passphrase.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const token = await requireToken();
      const result = await getResult(token, roomId);
      let key: CryptoKey;
      try {
        key = await unwrapPrivateKey(result.wrappedPrivateKey, passphrase);
      } catch {
        setError(
          "That passphrase didn't work. Check it and try again. (A forgotten passphrase can't be reset by anyone.)",
        );
        return;
      }
      let openedPayload: EnvelopePayload;
      try {
        openedPayload = await openEnvelope(result.envelope, key, {
          roomId,
          giverSub: mySub,
          version: result.version,
        });
      } catch (openError) {
        setError(`Your passphrase worked, but the match could not be opened: ${errorMessage(openError)}`);
        return;
      }
      onKeyUnlocked(key);
      focusResult.current = true;
      setOpened({ payload: openedPayload, envelopeVersion: result.version, roomVersion });
      setPassphrase("");
      setRevealing(!prefersReducedMotion());
      void trackUnlock(token, roomId, result.version);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  async function handleOpenWithUnlockedKey() {
    if (busy || privateKey === null) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const token = await requireToken();
      const result = await getResult(token, roomId);
      const openedPayload = await openEnvelope(result.envelope, privateKey, {
        roomId,
        giverSub: mySub,
        version: result.version,
      });
      focusResult.current = true;
      setOpened({ payload: openedPayload, envelopeVersion: result.version, roomVersion });
      setRevealing(!prefersReducedMotion());
      void trackUnlock(token, roomId, result.version);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  function handleLock() {
    setOpened(null);
    setRevealing(false);
    setPassphrase("");
    setError(null);
    focusPassphrase.current = true;
    onLockKey();
  }

  return (
    <section
      className={`${panelClass} stamp-shadow border-ink border-2`}
      aria-labelledby="result-heading"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="eyebrow text-vermilion-deep">Sealed for you</p>
          <h2 id="result-heading" className={`${sectionTitleClass} mt-1`}>
            Your match
          </h2>
        </div>
        <span className={accentBadgeClass}>
          {resultBadgeLabel({
            hasKeys,
            stale,
            versionStatus: versionCheckStatus,
            hasPayload: payload !== null,
          })}
        </span>
      </div>

      {error ? (
        <div className="mt-4">
          <Notice tone="error">{error}</Notice>
        </div>
      ) : null}

      {stale ? (
        <div className="mt-4">
          <Notice tone={versionCheckStatus === "checking" ? "info" : "warning"}>
            {versionCheckStatus === "checking"
              ? "The exchange changed. Checking whether your match changed..."
              : versionCheckStatus === "changed"
                ? "Your match changed after you opened this, so it is hidden. Open it again to see the latest one."
                : "The exchange changed since you opened this. Open it again to see the latest match."}
          </Notice>
        </div>
      ) : null}

      {payload !== null ? (
        <div className="relative mt-5">
          {revealing ? (
            <div className="result-unseal-stage" aria-hidden="true">
              <span className="result-envelope">
                <span className="result-envelope-flap" />
                <span className="result-wax">
                  <Image
                    src="/santa-seal.webp"
                    alt=""
                    width={768}
                    height={768}
                    sizes="52px"
                    className="h-full w-full rounded-full object-cover"
                  />
                </span>
              </span>
              <span className="result-unseal-caption">Breaking the seal</span>
            </div>
          ) : null}
          <div
            ref={resultRef}
            tabIndex={-1}
            aria-hidden={revealing ? true : undefined}
            inert={revealing}
            className={`rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink ${
              revealing ? "invisible" : "unseal-content"
            }`}
          >
            <p className="eyebrow text-vermilion-deep">You are giving to</p>
            <p className="display-md mt-1.5 break-words">
              {payload.receiverName}
            </p>

            <div className="mt-5">
              <h3 className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-muted-strong">
                Wishlist
              </h3>
              {payload.wishlist === "" ? (
                <p className="mt-1.5 text-sm text-muted">They didn&apos;t add a wishlist.</p>
              ) : (
                <p
                  tabIndex={0}
                  aria-label="Wishlist"
                  className="mt-1.5 max-h-64 overflow-y-auto whitespace-pre-wrap break-words rounded-sm border border-line bg-paper p-4 text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                >
                  {payload.wishlist}
                </p>
              )}
            </div>

            <dl className="mt-4 flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted">
              <div className="flex min-w-0 gap-1.5">
                <dt className="shrink-0 font-semibold text-ink">Budget</dt>
                <dd className="min-w-0 break-words">
                  {payload.budget === 0 ? "Not set" : formatBudget(payload.budget)}
                </dd>
              </div>
            </dl>

            <div className="mt-5">
              <button type="button" onClick={handleLock} className={secondaryButtonClass}>
                Lock and hide
              </button>
            </div>
            <p className={`${hintClass} mt-2`}>
              Only visible in this tab. Keep the name and wishlist to yourself.
            </p>
          </div>
        </div>
      ) : !hasKeys ? (
        <div className="mt-4">
          <Notice tone="warning">You didn&apos;t set a passphrase for this exchange, so there&apos;s no match to open.</Notice>
        </div>
      ) : (
        <>
          <p className="mt-3 text-base leading-7 text-muted">
            The draw is done. Enter your passphrase to open your match. It&apos;s checked in this browser and
            never sent to the server.
          </p>

          {privateKey !== null ? (
            <>
              <div className="mt-5 rounded-sm border border-line bg-paper p-4">
                <p className="text-sm font-semibold text-ink">Your key is unlocked in this tab.</p>
                <p className="mt-1 text-sm leading-relaxed text-muted">
                  You unlocked it earlier in this session, so you can open your match without entering your
                  passphrase again.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleOpenWithUnlockedKey}
                    disabled={busy}
                    aria-busy={busy}
                    className={`${primaryButtonClass} w-full sm:w-auto`}
                  >
                    {busy ? "Opening..." : "Open my match"}
                    {!busy ? <ButtonArrow /> : null}
                  </button>
                  <button type="button" onClick={handleLock} disabled={busy} className={secondaryButtonClass}>
                    Lock key
                  </button>
                </div>
              </div>
              <p className={`${hintClass} mt-3`}>
                Locking forgets the key in this tab. You can always open it again with your passphrase.
              </p>
            </>
          ) : (
            <form onSubmit={handleUnlock} noValidate className="mt-5 space-y-4">
              <PasswordField
                id="result-passphrase"
                label="Passphrase"
                value={passphrase}
                onChange={(value) => {
                  setPassphrase(value);
                  setError(null);
                }}
                autoComplete="off"
                error={null}
                inputRef={passphraseRef}
              />
              <button type="submit" disabled={busy} aria-busy={busy} className={`${primaryButtonClass} w-full sm:w-auto`}>
                {busy ? "Unlocking..." : "Unlock my match"}
                {!busy ? <ButtonArrow /> : null}
              </button>
            </form>
          )}
        </>
      )}
    </section>
  );
}
