import type { ReactNode } from "react";

// One family of 20px, 1.5px-stroke line icons.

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
