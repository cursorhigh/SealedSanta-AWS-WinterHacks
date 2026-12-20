"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { exportPublicJwk, generateKeyPair, wrapPrivateKeyForSession } from "../../crypto/keys";
import { uploadKeys } from "@/lib/api";
import { errorMessage } from "@/lib/errors";
import { LIMITS, validatePassphrase } from "@/lib/room-types";
import {
  accentBadgeClass,
  cardClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "@/lib/ui";
import { useAuth } from "./AuthProvider";
import Notice from "./Notice";
import PasswordField from "./PasswordField";
import AnimatedDisclosure from "./AnimatedDisclosure";
import { ButtonArrow } from "./icons";

interface KeySetupProps {
  roomId: string;
  hasKeys: boolean;
  onKeysSaved: (privateKey: CryptoKey) => Promise<void>;
}

type FieldErrors = {
  passphrase: string | null;
  confirmation: string | null;
};

const NO_FIELD_ERRORS: FieldErrors = { passphrase: null, confirmation: null };

function checkPassphrase(passphrase: string, confirmation: string): FieldErrors {
  if (passphrase.length === 0) {
    return { passphrase: "Enter a passphrase.", confirmation: null };
  }
  if (passphrase.length < LIMITS.passphraseMin) {
    return {
      passphrase: `Use at least ${LIMITS.passphraseMin} characters.`,
      confirmation: null,
    };
  }
  const shared = validatePassphrase(passphrase, confirmation);
  if (shared !== null) {
    if (/match/i.test(shared)) {
      return { passphrase: null, confirmation: "The passphrases don't match." };
    }
    return { passphrase: shared, confirmation: null };
  }
  if (passphrase !== confirmation) {
    return { passphrase: null, confirmation: "The passphrases don't match." };
  }
  return NO_FIELD_ERRORS;
}

export default function KeySetup({ roomId, hasKeys, onKeysSaved }: KeySetupProps) {
  const { requireToken } = useAuth();
  const [passphrase, setPassphrase] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>(NO_FIELD_ERRORS);
  const [changing, setChanging] = useState(false);

  const passphraseRef = useRef<HTMLInputElement>(null);
  const confirmationRef = useRef<HTMLInputElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const successRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (formError !== null) {
      errorRef.current?.focus();
    }
  }, [formError]);

  useEffect(() => {
    if (success !== null) {
      successRef.current?.focus();
    }
  }, [success]);

  const showForm = !hasKeys || changing;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) {
      return;
    }
    setSuccess(null);
    setFormError(null);
    const errors = checkPassphrase(passphrase, confirmation);
    setFieldErrors(errors);
    if (errors.passphrase !== null) {
      passphraseRef.current?.focus();
      return;
    }
    if (errors.confirmation !== null) {
      confirmationRef.current?.focus();
      return;
    }

    setBusy(true);
    const replacing = hasKeys;
    try {
      const token = await requireToken();
      const { publicKey, privateKey } = await generateKeyPair();
      const publicKeyJwk = await exportPublicJwk(publicKey);
      // Keep only the non-extractable session key after wrapping; the extractable key pair is discarded.
      const wrapped = await wrapPrivateKeyForSession(privateKey, passphrase);
      await uploadKeys(token, roomId, publicKeyJwk, wrapped.wrappedPrivateKey);
      await onKeysSaved(wrapped.privateKey);
      setPassphrase("");
      setConfirmation("");
      setChanging(false);
      setSuccess(
        replacing
          ? "New passphrase set. Use it from now on; the old one no longer works."
          : "You're set. After the draw, use this passphrase to open your match.",
      );
    } catch (caught) {
      setFormError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  function cancelChange() {
    setChanging(false);
    setPassphrase("");
    setConfirmation("");
    setFieldErrors(NO_FIELD_ERRORS);
    setFormError(null);
  }

  if (!showForm) {
    return (
      <section className={`${cardClass} flex flex-col`} aria-labelledby="passphrase-heading">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 id="passphrase-heading" className="display-sm">
              Passphrase set
            </h2>
            <p className="mt-1.5 text-sm leading-6 text-muted">
              Use it to open your match after the draw. Your passphrase is never stored or sent; only your
              encrypted key is kept.
            </p>
          </div>
          <span className={accentBadgeClass}>Ready</span>
        </div>

        {success !== null ? (
          <div className="mt-4">
            <Notice tone="success" ref={successRef}>
              {success}
            </Notice>
          </div>
        ) : null}

        <AnimatedDisclosure
          className="mt-4 border-t border-line"
          triggerClassName="min-h-11 items-center py-2 text-sm font-semibold text-ink"
          chevronClassName="h-5 w-5 text-muted"
          summary={<span>Change passphrase</span>}
        >
          <div className="pb-1 pt-2">
            <p className="text-sm leading-6 text-muted">
              You can change it until the draw. The new passphrase replaces the old one.
            </p>
            <button
              type="button"
              onClick={() => {
                setSuccess(null);
                setChanging(true);
              }}
              className={`${secondaryButtonClass} mt-3 w-full sm:w-auto`}
            >
              Set a new passphrase
            </button>
          </div>
        </AnimatedDisclosure>
      </section>
    );
  }

  return (
    <section className={`${cardClass} flex flex-col`} aria-labelledby="passphrase-heading">
      <h2 id="passphrase-heading" className="display-sm">
        {changing ? "Set a new passphrase" : "Create a passphrase"}
      </h2>
      <p className="mt-1.5 text-sm leading-6 text-muted">
        Locks your match to you. It never leaves this browser, and it{" "}
        <span className="font-semibold text-vermilion-deep">can&apos;t be reset</span>.
      </p>

      {success !== null && !hasKeys ? (
        <div className="mt-4">
          <Notice tone="success" ref={successRef}>
            {success}
          </Notice>
        </div>
      ) : null}

      {formError !== null ? (
        <div className="mt-4">
          <Notice tone="error" ref={errorRef}>
            {formError}
          </Notice>
        </div>
      ) : null}

      <form onSubmit={handleSubmit} noValidate className="mt-5 flex flex-1 flex-col justify-between gap-4">
        <PasswordField
          id="keys-passphrase"
          label="Passphrase"
          value={passphrase}
          onChange={(value) => {
            setPassphrase(value);
            setFieldErrors((current) => ({ ...current, passphrase: null }));
            setFormError(null);
          }}
          autoComplete="new-password"
          hint={`${LIMITS.passphraseMin}+ characters. A short sentence works well.`}
          error={fieldErrors.passphrase}
          inputRef={passphraseRef}
        />

        <PasswordField
          id="keys-confirm"
          label="Confirm passphrase"
          value={confirmation}
          onChange={(value) => {
            setConfirmation(value);
            setFieldErrors((current) => ({ ...current, confirmation: null }));
            setFormError(null);
          }}
          autoComplete="new-password"
          hint="Type it once more so a typo can't lock you out."
          error={fieldErrors.confirmation}
          inputRef={confirmationRef}
        />

        <p className="text-sm leading-6 text-muted">
          You&apos;ll enter it once after the draw to open your match.
        </p>

        <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:items-center">
          <button
            type="submit"
            disabled={busy}
            aria-busy={busy}
            className={`${primaryButtonClass} w-full sm:w-auto`}
          >
            {busy ? "Setting..." : "Set passphrase"}
            {!busy ? <ButtonArrow /> : null}
          </button>
          {changing ? (
            <button
              type="button"
              onClick={cancelChange}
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
