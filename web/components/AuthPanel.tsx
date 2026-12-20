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
type Step = AuthMode | "confirm";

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
  signUp: "Create an account to get started.",
};

const HEADING: Record<Step, string> = {
  signIn: "Welcome back",
  signUp: "Create your account",
  confirm: "Check your email",
};

const SUBMIT: Record<Step, { idle: string; busy: string }> = {
  signIn: { idle: "Sign in", busy: "Signing in..." },
  signUp: { idle: "Create account", busy: "Creating your account..." },
  confirm: { idle: "Verify email", busy: "Verifying..." },
};

export default function AuthPanel({
  mode,
  onModeChange,
  onFieldActivity,
  intro = DEFAULT_INTRO,
  helper = null,
  focusEmailSignal,
}: AuthPanelProps) {
  const { signIn, signUp, confirmSignUp, resendCode } = useAuth();
  const [step, setStep] = useState<Step>(mode ?? "signIn");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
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
  const pendingFocus = useRef<"password" | null>(null);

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
    if (step === "confirm") {
      codeRef.current?.focus();
    } else if (pendingFocus.current === "password") {
      pendingFocus.current = null;
      passwordRef.current?.focus();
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
    setFormError(null);
    setInfo(null);
    clearFieldErrors();
    onModeChange?.(next);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) {
      return;
    }
    setFormError(null);
    setInfo(null);
    const trimmedEmail = email.trim();

    const nextEmailError = trimmedEmail === "" ? "Enter your email address." : null;
    const nextPasswordError = step !== "confirm" && password === "" ? "Enter your password." : null;
    const nextCodeError =
      step === "confirm" && code.trim() === "" ? "Enter the confirmation code from your email." : null;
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
      } else {
        await confirmSignUp(trimmedEmail, code.trim());
        pendingFocus.current = "password";
        setStep("signIn");
        setCode("");
        setPassword("");
        setInfo({ tone: "success", message: "Email confirmed. Sign in with your new password." });
        onModeChange?.("signIn");
      }
    } catch (caught) {
      if (caught instanceof AuthError && caught.code === "UserNotConfirmedException") {
        setStep("confirm");
        setPassword("");
      }
      setFormError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  async function handleResend() {
    if (busy) {
      return;
    }
    const trimmedEmail = email.trim();
    if (trimmedEmail === "") {
      setEmailError("Enter your email address so a new code can be sent.");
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
            below to finish creating your account.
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

        {step !== "confirm" ? (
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

        {formError !== null || info !== null ? (
          <div className="mt-5 space-y-3">
            {formError !== null ? (
              <Notice tone="error" ref={errorRef}>
                {formError}
              </Notice>
            ) : null}
            {info !== null ? <Notice tone={info.tone}>{info.message}</Notice> : null}
          </div>
        ) : null}

        <form onSubmit={handleSubmit} noValidate className="mt-5">
          <div key={step} className="auth-swap space-y-5">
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

            {step === "confirm" ? (
              <div>
                <label htmlFor="auth-code" className={labelClass}>
                  Confirmation code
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
                  Paste the code from the email. It can take a minute to arrive.
                </p>
                {codeError !== null ? (
                  <p id="auth-code-error" className={fieldErrorClass}>
                    {codeError}
                  </p>
                ) : null}
              </div>
            ) : (
              <PasswordField
                id="auth-password"
                label="Password"
                value={password}
                onChange={(value) => {
                  setPassword(value);
                  setPasswordError(null);
                  setFormError(null);
                  onFieldActivity?.();
                }}
                autoComplete={step === "signIn" ? "current-password" : "new-password"}
                hint={
                  step === "signUp"
                    ? "8+ characters with upper and lower case letters and a number."
                    : "Use the password for this account."
                }
                reserveHintHeight
                error={passwordError}
                toggleWord="password"
                inputRef={passwordRef}
              />
            )}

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
                    onClick={handleResend}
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
            </div>
          </div>
        </form>
      </section>
    </div>
  );
}
