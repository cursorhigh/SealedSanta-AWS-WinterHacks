"use client";

import { useState, type Ref } from "react";
import { fieldErrorClass, hintClass, inputBaseClass, labelClass } from "@/lib/ui";

interface PasswordFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  hint?: string;
  reserveHintHeight?: boolean;
  error?: string | null;
  toggleWord?: string;
  inputRef?: Ref<HTMLInputElement>;
}

export default function PasswordField({
  id,
  label,
  value,
  onChange,
  autoComplete,
  hint,
  reserveHintHeight = false,
  error,
  toggleWord = "passphrase",
  inputRef,
}: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);
  const hintId = hint ? `${id}-hint` : null;
  const errorId = error ? `${id}-error` : null;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;

  return (
    <div>
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      <div className="relative mt-1.5">
        <input
          ref={inputRef}
          id={id}
          name={id}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          required
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={`${inputBaseClass} pr-20`}
        />
        <button
          type="button"
          onClick={() => setVisible((current) => !current)}
          aria-label={visible ? `Hide ${toggleWord}` : `Show ${toggleWord}`}
          aria-pressed={visible}
          className="absolute inset-y-0 right-0 flex min-w-11 items-center justify-center rounded-sm px-3 text-sm font-semibold text-ink underline-offset-2 transition-colors duration-150 ease-out hover:text-vermilion-deep hover:underline focus-visible:outline-2 focus-visible:outline-ink"
        >
          <span key={visible ? "hide" : "show"} className="micro-swap inline-block">
            {visible ? "Hide" : "Show"}
          </span>
        </button>
      </div>
      {hint ? (
        <p
          id={hintId ?? undefined}
          className={`${hintClass} ${reserveHintHeight ? "min-h-[2.75rem]" : ""}`}
        >
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId ?? undefined} className={fieldErrorClass}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
