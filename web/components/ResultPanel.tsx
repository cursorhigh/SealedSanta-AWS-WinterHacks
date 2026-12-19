"use client";

import { useState, type FormEvent } from "react";
import { openEnvelope, type EnvelopePayload } from "../../crypto/envelope";
import { unwrapPrivateKey } from "../../crypto/keys";
import { getResult } from "@/lib/api";
import { errorMessage } from "@/lib/errors";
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
  // Remember the room version the payload was opened at: a later repair can change this giver's
  // receiver, and showing the older envelope would name the wrong person.
  const [opened, setOpened] = useState<{ payload: EnvelopePayload; roomVersion: number } | null>(null);
  const payload = opened !== null && opened.roomVersion === roomVersion ? opened.payload : null;
  const stale = opened !== null && opened.roomVersion !== roomVersion;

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
      setOpened({ payload: openedPayload, roomVersion: result.version });
      setPassphrase("");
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
      setOpened({ payload: openedPayload, roomVersion: result.version });
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  function handleLock() {
    setOpened(null);
    setPassphrase("");
    setError(null);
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
          {stale ? "Updated" : payload !== null ? "Opened" : "Locked"}
        </span>
      </div>

      {error ? (
        <div className="mt-4">
          <Notice tone="error">{error}</Notice>
        </div>
      ) : null}

      {stale ? (
        <div className="mt-4">
          <Notice tone="warning">
            Your match was updated after you opened this, so it&apos;s hidden. Open it again to see the latest
            one.
          </Notice>
        </div>
      ) : null}

      {payload !== null ? (
        <div className="unseal-content mt-5">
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
              <dd className="min-w-0 break-words">{payload.budget === "" ? "Not set" : payload.budget}</dd>
            </div>
          </dl>

          {payload.version !== roomVersion ? (
            <div className="mt-4">
              <Notice tone="info">
                This match was sealed earlier. You were re-matched since then, so open it again for the latest
                name. (Details for the curious: old match #{payload.version}, current #{roomVersion}.)
              </Notice>
            </div>
          ) : null}

          <div className="mt-5">
            <button type="button" onClick={handleLock} className={secondaryButtonClass}>
              Lock and hide
            </button>
          </div>
          <p className={`${hintClass} mt-2`}>
            Only visible in this tab. Keep the name and wishlist to yourself.
          </p>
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
