import type { ReactNode } from "react";

// One family of inline marks: a stamped monogram seal plus 20px, 1.5px-stroke line icons.

export function SealMark({
  className = "h-7 w-7",
  inverted = false,
}: {
  className?: string;
  inverted?: boolean;
}) {
  const ink = inverted ? "#f2eee6" : "#0c0b10";
  const accent = inverted ? "#f2eee6" : "#e23b27";
  return (
    <svg
      viewBox="0 0 48 48"
      aria-hidden="true"
      focusable="false"
      className={className}
      fill="none"
    >
      <circle cx="24" cy="24" r="21.5" stroke={ink} strokeWidth="2.5" />
      <circle
        cx="24"
        cy="24"
        r="17.5"
        stroke={ink}
        strokeWidth="1.5"
        strokeDasharray="3 4"
      />
      <path
        d="M27.5 17.5c-.9-1.6-2.7-2.6-4.8-2.6-3 0-5 1.8-5 4.2 0 2.2 1.5 3.4 4.8 4.4 3.5 1 5.2 2.3 5.2 4.8 0 2.8-2.3 4.8-5.6 4.8-2.6 0-4.7-1.1-5.7-3"
        stroke={accent}
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}

function IconBase({
  children,
  className = "h-5 w-5",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      {children}
    </svg>
  );
}

export function ArrowIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <IconBase className={className}>
      <path d="M4 10h11M10.5 5.5 15 10l-4.5 4.5" />
    </IconBase>
  );
}

export function ButtonArrow() {
  return (
    <span aria-hidden="true" className="btn-arrow">
      <ArrowIcon className="h-4 w-4" />
    </span>
  );
}

export function CheckIcon({ className }: { className?: string }) {
  return (
    <IconBase className={className}>
      <path d="M4.5 10.5 8.2 14l7.3-8" />
    </IconBase>
  );
}

export function CopyIcon({ className }: { className?: string }) {
  return (
    <IconBase className={className}>
      <rect x="7" y="7" width="9" height="9" rx="1.5" />
      <path d="M13 7V5.5A1.5 1.5 0 0 0 11.5 4h-6A1.5 1.5 0 0 0 4 5.5v6A1.5 1.5 0 0 0 5.5 13H7" />
    </IconBase>
  );
}

export function LockIcon({ className }: { className?: string }) {
  return (
    <IconBase className={className}>
      <rect x="4.5" y="9" width="11" height="7.5" rx="1.5" />
      <path d="M7 9V6.8a3 3 0 0 1 6 0V9" />
    </IconBase>
  );
}

export function UnlockIcon({ className }: { className?: string }) {
  return (
    <IconBase className={className}>
      <rect x="4.5" y="9" width="11" height="7.5" rx="1.5" />
      <path d="M7 9V6.8a3 3 0 0 1 5.6-1.5" />
    </IconBase>
  );
}

export function ChevronIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <IconBase className={className}>
      <path d="m5.5 8 4.5 4.5L14.5 8" />
    </IconBase>
  );
}

export function KeyIcon({ className }: { className?: string }) {
  return (
    <IconBase className={className}>
      <circle cx="7" cy="10" r="3" />
      <path d="M10 10h6.5M14.5 10v2.5M12.5 10v2" />
    </IconBase>
  );
}

export function PointerIcon({ className }: { className?: string }) {
  return (
    <IconBase className={className}>
      <path d="M4.5 4.5v4.2a4 4 0 0 0 4 4h6.5" />
      <path d="m12 9.7 3 3-3 3" />
    </IconBase>
  );
}
