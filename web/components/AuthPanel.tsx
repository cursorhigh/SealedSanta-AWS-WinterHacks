"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { AuthError } from "@/lib/auth";
import { errorMessage } from "@/lib/errors";
import {
  cardClass,
  fieldErrorClass,
  hintClass,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
  textLinkClass,
} from "@/lib/ui";
import { useAuth } from "./AuthProvider";
import Notice from "./Notice";
import PasswordField from "./PasswordField";
import { ButtonArrow } from "./icons";

export type AuthMode = "signIn" | "signUp";
type Step = AuthMode | "confirm" | "resetRequest" | "resetConfirm";

interface AuthPanelProps {
  mode?: AuthMode;
  onModeChange?: (mode: AuthMode) => void;
  onFieldActivity?: () => void;
  intro?: { signIn: string; signUp: string };
  helper?: string | null;
  focusEmailSignal?: number;
}

const DEFAULT_INTRO = {
  signIn: "Sign in to start or join an exchange.",
  signUp: "Create an account to start or join.",
};

const HEADING: Record<Step, string> = {
  signIn: "Welcome back",
  signUp: "Create your account",
  confirm: "Check your email",
  resetRequest: "Reset your password",
  resetConfirm: "Choose a new password",
};

const SUBMIT: Record<Step, { idle: string; busy: string }> = {
  signIn: { idle: "Sign in", busy: "Signing in..." },
  signUp: { idle: "Create account", busy: "Creating your account..." },
  confirm: { idle: "Verify email", busy: "Verifying..." },
  resetRequest: { idle: "Send reset code", busy: "Sending..." },
  resetConfirm: { idle: "Update password", busy: "Updating..." },
};

export default function AuthPanel({
  mode,
  onModeChange,
  onFieldActivity,
  intro = DEFAULT_INTRO,
  helper = null,
  focusEmailSignal,
}: AuthPanelProps) {
  const {
    signIn,
    signUp,
    confirmSignUp,
    resendCode,
    requestPasswordReset,
    confirmPasswordReset,
  } = useAuth();
  const [step, setStep] = useState<Step>(mode ?? "signIn");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [localResetCode, setLocalResetCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [info, setInfo] = useState<{ tone: "success" | "info"; message: string } | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);

  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const previousStep = useRef<Step>(step);
  const previousFocusSignal = useRef(focusEmailSignal);
  const pendingFocus = useRef<"email" | "password" | null>(null);

  const [previousMode, setPreviousMode] = useState(mode);
  if (mode !== previousMode) {
    setPreviousMode(mode);
    if (mode !== undefined && step !== "confirm" && step !== mode) {
      setStep(mode);
    }
  }

  useEffect(() => {
    if (focusEmailSignal === undefined || focusEmailSignal === previousFocusSignal.current) {
      return;
    }
    previousFocusSignal.current = focusEmailSignal;
    emailRef.current?.focus({ preventScroll: true });
  }, [focusEmailSignal]);

  useEffect(() => {
    if (previousStep.current === step) {
      return;
    }
    previousStep.current = step;
    if (step === "confirm" || step === "resetConfirm") {
      codeRef.current?.focus();
    } else if (pendingFocus.current === "password") {
      pendingFocus.current = null;
      passwordRef.current?.focus();
    } else if (pendingFocus.current === "email") {
      pendingFocus.current = null;
      emailRef.current?.focus();
    }
  }, [step]);

  useEffect(() => {
    if (formError !== null) {
      errorRef.current?.focus();
    }
  }, [formError]);

  function clearFieldErrors() {
    setEmailError(null);
    setPasswordError(null);
    setCodeError(null);
  }

  function switchMode(next: AuthMode) {
    if (next === step) {
      return;
    }
    setStep(next);
    setPassword("");
    setCode("");
    setLocalResetCode(null);
    setFormError(null);
    setInfo(null);
    clearFieldErrors();
    onModeChange?.(next);
  }

  function startResetRequest() {
    setStep("resetRequest");
    setPassword("");
    setCode("");
    setLocalResetCode(null);
    setFormError(null);
    setInfo(null);
    clearFieldErrors();
    pendingFocus.current = "email";
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) {
      return;
    }
    setFormError(null);
    setInfo(null);
    const trimmedEmail = email.trim();
    const showEmailField = step !== "resetConfirm";
    const needsPassword = step === "signIn" || step === "signUp" || step === "resetConfirm";
    const needsCode = step === "confirm" || step === "resetConfirm";

    const nextEmailError =
      showEmailField && trimmedEmail === "" ? "Enter your email address." : null;
    const nextPasswordError =
      needsPassword && password === ""
        ? step === "resetConfirm"
          ? "Enter a new password."
          : "Enter your password."
        : null;
    const nextCodeError =
      needsCode && code.trim() === ""
        ? step === "confirm"
          ? "Enter the code from your email."
          : "Enter the reset code."
        : null;
    setEmailError(nextEmailError);
    setPasswordError(nextPasswordError);
    setCodeError(nextCodeError);

    if (nextEmailError !== null) {
      emailRef.current?.focus();
      return;
    }
    if (nextPasswordError !== null) {
      passwordRef.current?.focus();
      return;
    }
    if (nextCodeError !== null) {
      codeRef.current?.focus();
      return;
    }

    setBusy(true);
    try {
      if (step === "signIn") {
        await signIn(trimmedEmail, password);
        setPassword("");
      } else if (step === "signUp") {
        const outcome = await signUp(trimmedEmail, password);
        if (outcome.needsConfirmation) {
          setStep("confirm");
          setPassword("");
        } else {
          await signIn(trimmedEmail, password);
          setPassword("");
        }
      } else if (step === "confirm") {
        await confirmSignUp(trimmedEmail, code.trim());
        pendingFocus.current = "password";
        setStep("signIn");
        setCode("");
        setPassword("");
        setInfo({ tone: "success", message: "Email confirmed. Sign in with your password." });
        onModeChange?.("signIn");
      } else if (step === "resetRequest") {
        const outcome = await requestPasswordReset(trimmedEmail);
        setLocalResetCode(outcome.localResetCode);
        setCode("");
        setPassword("");
        setStep("resetConfirm");
      } else {
        await confirmPasswordReset(trimmedEmail, code.trim(), password);
        pendingFocus.current = "password";
        setStep("signIn");
        setCode("");
        setPassword("");
        setLocalResetCode(null);
        setInfo({ tone: "success", message: "Password updated. Sign in with your new password." });
        onModeChange?.("signIn");
      }
    } catch (caught) {
      if (caught instanceof AuthError && caught.code === "UserNotConfirmedException") {
        setStep("confirm");
        setPassword("");
        setCode("");
        setLocalResetCode(null);
      }
      setFormError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  async function handleResendConfirmation() {
    if (busy) {
      return;
    }
    const trimmedEmail = email.trim();
    if (trimmedEmail === "") {
      setEmailError("Enter your email to get a new code.");
      emailRef.current?.focus();
      return;
    }
    setFormError(null);
    setInfo(null);
    setBusy(true);
    try {
      await resendCode(trimmedEmail);
      setInfo({ tone: "info", message: `A new code is on its way to ${trimmedEmail}.` });
    } catch (caught) {
      setFormError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  async function handleResendReset() {
    if (busy) {
      return;
    }
    const trimmedEmail = email.trim();
    if (trimmedEmail === "") {
      startResetRequest();
      return;
    }
    setFormError(null);
    setInfo(null);
    setBusy(true);
    try {
      const outcome = await requestPasswordReset(trimmedEmail);
      setLocalResetCode(outcome.localResetCode);
      setCode("");
      setCodeError(null);
      setInfo({
        tone: "info",
        message:
          outcome.localResetCode !== null
            ? "New local demo code ready."
            : "A new reset code is on its way.",
      });
    } catch (caught) {
      setFormError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  const labels = SUBMIT[step];
  const describedByFor = (...ids: Array<string | false | null | undefined>) =>
    ids.filter(Boolean).join(" ") || undefined;

  return (
    <div className="mx-auto w-full max-w-md">
      {helper !== null ? (
        <p role="status" className="mb-3 text-center text-sm leading-6 text-muted">
          {helper}
        </p>
      ) : null}

      <section className={cardClass} aria-labelledby="auth-heading">
        <h2 key={step} id="auth-heading" className="auth-swap display-md break-words sm:text-[1.875rem] sm:leading-9">
          {HEADING[step]}
        </h2>
        {step === "confirm" ? (
          <p className="mt-3 text-base leading-7 text-muted">
            We sent a code to <span className="font-medium break-words text-ink">{email.trim()}</span>. Enter it
            to finish creating your account.
          </p>
        ) : step === "resetRequest" ? (
          <p className="mt-3 text-base leading-7 text-muted">
            Enter your email and we&apos;ll send a reset code if it has a confirmed account.
          </p>
        ) : step === "resetConfirm" ? (
          <p className="mt-3 text-base leading-7 text-muted">
            {localResetCode !== null ? (
              <>
                Enter the local demo code for{" "}
                <span className="font-medium break-words text-ink">{email.trim()}</span> and a new
                password.
              </>
            ) : (
              <>
                If <span className="font-medium break-words text-ink">{email.trim()}</span> has a
                confirmed account, a reset code is on its way. Enter it with a new password.
              </>
            )}
          </p>
        ) : (
          <div className="mt-2 grid">
            {(["signIn", "signUp"] as const).map((option) => (
              <p
                key={option}
                aria-hidden={step !== option ? true : undefined}
                className={`col-start-1 row-start-1 text-base leading-7 text-muted transition-[opacity,translate] duration-300 ease-[var(--ease-out)] ${
                  step === option
                    ? "translate-y-0 opacity-100"
                    : "pointer-events-none translate-y-1 opacity-0"
                }`}
              >
                {intro[option]}
              </p>
            ))}
          </div>
        )}

        {step === "signIn" || step === "signUp" ? (
          <div
            role="group"
            aria-label="Account action"
            className="relative mx-auto mt-6 grid w-full max-w-xs grid-cols-2 border-b border-line"
          >
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute -bottom-px left-0 h-0.5 w-1/2 bg-vermilion transition-[translate] duration-300 ease-[var(--ease-out)] ${
                step === "signUp" ? "translate-x-full" : "translate-x-0"
              }`}
            />
            {(["signIn", "signUp"] as const).map((tab) => {
              const active = step === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  aria-pressed={active}
                  onClick={() => switchMode(tab)}
                  className={`min-h-11 px-2 pb-2.5 pt-1 text-[15px] font-semibold transition-colors duration-200 ease-out active:translate-y-px focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${
                    active ? "text-ink" : "text-muted hover:text-ink"
                  }`}
                >
                  {tab === "signIn" ? "Sign in" : "Create account"}
                </button>
              );
            })}
          </div>
        ) : null}

        {formError !== null || info !== null || (step === "resetConfirm" && localResetCode !== null) ? (
          <div className="mt-5 space-y-3">
            {formError !== null ? (
              <Notice tone="error" ref={errorRef}>
                {formError}
              </Notice>
            ) : null}
            {step === "resetConfirm" && localResetCode !== null ? (
              <Notice tone="info">
                Local demo code: <span className="font-mono font-semibold">{localResetCode}</span>
              </Notice>
            ) : null}
            {info !== null ? <Notice tone={info.tone}>{info.message}</Notice> : null}
          </div>
        ) : null}

        <form onSubmit={handleSubmit} noValidate className="mt-5">
          <div key={step} className="auth-swap space-y-5">
            {step !== "resetConfirm" ? (
              <div>
                <label htmlFor="auth-email" className={labelClass}>
                  Email
                </label>
                <input
                  ref={emailRef}
                  id="auth-email"
                  name="email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder="you@example.com"
                  required
                  value={email}
                  onChange={(event) => {
                    setEmail(event.target.value);
                    setEmailError(null);
                    setFormError(null);
                    onFieldActivity?.();
                  }}
                  aria-invalid={emailError !== null ? true : undefined}
                  aria-describedby={describedByFor(emailError !== null && "auth-email-error")}
                  className={inputClass}
                />
                {emailError !== null ? (
                  <p id="auth-email-error" className={fieldErrorClass}>
                    {emailError}
                  </p>
                ) : null}
              </div>
            ) : null}

            {step === "confirm" || step === "resetConfirm" ? (
              <div>
                <label htmlFor="auth-code" className={labelClass}>
                  {step === "confirm" ? "Confirmation code" : "Reset code"}
                </label>
                <input
                  ref={codeRef}
                  id="auth-code"
                  name="code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  required
                  value={code}
                  onChange={(event) => {
                    setCode(event.target.value);
                    setCodeError(null);
                    setFormError(null);
                    onFieldActivity?.();
                  }}
                  aria-invalid={codeError !== null ? true : undefined}
                  aria-describedby={describedByFor(
                    "auth-code-hint",
                    codeError !== null && "auth-code-error",
                  )}
                  className={inputClass}
                />
                <p id="auth-code-hint" className={hintClass}>
                  {localResetCode !== null
                    ? "Enter the local demo code above."
                    : "Paste the code from your email. It can take a minute."}
                </p>
                {codeError !== null ? (
                  <p id="auth-code-error" className={fieldErrorClass}>
                    {codeError}
                  </p>
                ) : null}
              </div>
            ) : null}

            {step === "signIn" || step === "signUp" || step === "resetConfirm" ? (
              <PasswordField
                id="auth-password"
                label={step === "resetConfirm" ? "New password" : "Password"}
                value={password}
                onChange={(value) => {
                  setPassword(value);
                  setPasswordError(null);
                  setFormError(null);
                  onFieldActivity?.();
                }}
                autoComplete={step === "signIn" ? "current-password" : "new-password"}
                hint={
                  step === "signUp" || step === "resetConfirm"
                    ? "8+ characters with upper and lower case and a number."
                    : "Your password for this account."
                }
                reserveHintHeight
                error={passwordError}
                toggleWord="password"
                inputRef={passwordRef}
              />
            ) : null}

            {step === "signIn" ? (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={startResetRequest}
                  disabled={busy}
                  className={`${textLinkClass} text-sm`}
                >
                  Forgot password?
                </button>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="submit"
                disabled={busy}
                aria-busy={busy}
                className={`${primaryButtonClass} w-full sm:w-auto`}
              >
                {busy ? labels.busy : labels.idle}
                {!busy ? <ButtonArrow /> : null}
              </button>
              {step === "confirm" ? (
                <>
                  <button
                    type="button"
                    onClick={handleResendConfirmation}
                    disabled={busy}
                    className={secondaryButtonClass}
                  >
                    Send a new code
                  </button>
                  <button
                    type="button"
                    onClick={() => switchMode("signIn")}
                    disabled={busy}
                    className={textLinkClass}
                  >
                    Use a different email
                  </button>
                </>
              ) : null}
              {step === "resetRequest" ? (
                <button
                  type="button"
                  onClick={() => switchMode("signIn")}
                  disabled={busy}
                  className={textLinkClass}
                >
                  Back to sign in
                </button>
              ) : null}
              {step === "resetConfirm" ? (
                <>
                  <button
                    type="button"
                    onClick={handleResendReset}
                    disabled={busy}
                    className={secondaryButtonClass}
                  >
                    Send a new code
                  </button>
                  <button
                    type="button"
                    onClick={startResetRequest}
                    disabled={busy}
                    className={textLinkClass}
                  >
                    Use a different email
                  </button>
                </>
              ) : null}
            </div>
          </div>
        </form>
      </section>
    </div>
  );
}
