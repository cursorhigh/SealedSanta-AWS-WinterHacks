"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import { ChevronIcon } from "./icons";

interface AnimatedDisclosureProps {
  summary: ReactNode;
  children: ReactNode;
  className?: string;
  triggerClassName?: string;
  panelClassName?: string;
  chevronClassName?: string;
  chevronWrapClassName?: string;
  openOnHash?: string;
}

// Native <details> snaps open and closed. Keeping the panel mounted lets the height,
// opacity and chevron animate both ways while inert hides collapsed content from focus.
export default function AnimatedDisclosure({
  summary,
  children,
  className = "",
  triggerClassName = "",
  panelClassName = "",
  chevronClassName = "h-5 w-5",
  chevronWrapClassName,
  openOnHash,
}: AnimatedDisclosureProps) {
  const [open, setOpen] = useState(false);
  const panelId = useId();

  useEffect(() => {
    if (openOnHash === undefined) {
      return;
    }
    const target = openOnHash.startsWith("#") ? openOnHash : `#${openOnHash}`;
    function openWhenTargeted() {
      if (window.location.hash === target) {
        setOpen(true);
      }
    }
    openWhenTargeted();
    window.addEventListener("hashchange", openWhenTargeted);
    return () => window.removeEventListener("hashchange", openWhenTargeted);
  }, [openOnHash]);

  const chevron = (
    <ChevronIcon
      className={`disclosure-chevron shrink-0 ${chevronClassName}`}
    />
  );

  return (
    <div className={`disclosure ${open ? "is-open" : ""} ${className}`} data-open={open ? "true" : "false"}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((current) => !current)}
        className={`disclosure-trigger flex w-full cursor-pointer justify-between gap-4 text-left focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ink ${triggerClassName}`}
      >
        <span className="min-w-0 flex-1">{summary}</span>
        {chevronWrapClassName !== undefined ? (
          <span className={`flex shrink-0 items-center justify-center ${chevronWrapClassName}`}>
            {chevron}
          </span>
        ) : (
          chevron
        )}
      </button>
      <div
        id={panelId}
        role="region"
        className={`disclosure-panel ${panelClassName}`}
        inert={!open}
        aria-hidden={!open}
      >
        <div className="disclosure-panel-inner">{children}</div>
      </div>
    </div>
  );
}
