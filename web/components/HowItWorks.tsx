"use client";

import Image from "next/image";
import { useEffect, useId, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { CheckIcon, CopyIcon, KeyIcon, LockIcon, UnlockIcon } from "./icons";

const STEPS = [
  {
    id: "create",
    tab: "Create",
    title: "Create & invite",
    body: "Name your exchange, set a budget if you like, and send the link to your group.",
  },
  {
    id: "prepare",
    tab: "Lock",
    title: "Add a wishlist",
    body: "Everyone writes a short wishlist and chooses a passphrase. Only they know it.",
  },
  {
    id: "draw",
    tab: "Unlock",
    title: "Draw & unlock",
    body: "The host runs the draw. Each person unlocks just their own name and wishlist.",
  },
] as const;

type StepId = (typeof STEPS)[number]["id"];

const STEP_INTERVAL_MS = 5000;

type AutoplayMode = "auto" | "paused" | "playing";

function subscribeReducedMotion(onChange: () => void): () => void {
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function getReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function getServerReducedMotion(): boolean {
  return false;
}

function InviteIllustration() {
  return (
    <div className="how-scene">
      <div className="how-card how-card-room">
        <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted">Exchange</span>
        <p className="mt-1 font-display text-xl font-bold leading-tight tracking-tight text-ink">
          Team Secret Santa
        </p>
        <p className="mt-1 text-xs text-muted">Budget ₹500 · 4 people</p>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {["You", "Maya", "Sam", "Leo"].map((name, index) => (
            <span
              key={name}
              className="how-avatar inline-flex h-8 items-center rounded-full border border-ink/20 bg-paper px-2.5 text-xs font-semibold text-ink"
              style={{ animationDelay: `${160 + index * 110}ms` }}
            >
              {name}
            </span>
          ))}
          <span className="how-avatar inline-flex h-8 w-8 items-center justify-center rounded-full border border-dashed border-ink/40 text-sm text-muted">
            +
          </span>
        </div>
      </div>
      <div className="how-card how-link">
        <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-vermilion-soft text-vermilion-deep">
          <CopyIcon className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted">Invite link</p>
          <p className="truncate font-mono text-xs text-ink">sealed-santa.example/room?id=k3x9…</p>
        </div>
        <span className="how-copied inline-flex items-center gap-1 rounded-full bg-ink px-2.5 py-1 text-[11px] font-semibold text-paper">
          <CheckIcon className="h-3 w-3" /> Copied
        </span>
      </div>
    </div>
  );
}

function LockIllustration() {
  return (
    <div className="how-scene">
      <div className="how-wishlist how-card">
        <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted">Maya&apos;s wishlist</p>
        <div className="mt-3 space-y-2">
          <span className="how-type-line block h-2 rounded-full bg-ink/15" style={{ width: "88%" }} />
          <span
            className="how-type-line block h-2 rounded-full bg-ink/15"
            style={{ width: "68%", animationDelay: "160ms" }}
          />
          <span
            className="how-type-line block h-2 rounded-full bg-vermilion/30"
            style={{ width: "46%", animationDelay: "320ms" }}
          />
        </div>
      </div>
      <div className="how-key-chip how-card">
        <KeyIcon className="h-4 w-4 text-vermilion-deep" />
        <span className="font-mono text-xs text-ink">••••••••••••</span>
      </div>
      <div className="how-envelope-seal">
        <span className="how-envelope">
          <span className="how-envelope-flap" />
          <LockIcon className="relative z-10 h-5 w-5 text-ink" />
        </span>
        <span className="how-wax">
          <Image
            src="/santa-seal.webp"
            alt=""
            width={768}
            height={768}
            sizes="46px"
            className="h-full w-full rounded-full object-cover"
          />
        </span>
      </div>
    </div>
  );
}

function UnlockIllustration() {
  return (
    <div className="how-scene">
      <div className="how-envelopes">
        {[0, 1, 2].map((index) => (
          <span
            key={index}
            className="how-mini-envelope"
            style={{ animationDelay: `${index * 140}ms` }}
          >
            <LockIcon className="h-3.5 w-3.5" />
          </span>
        ))}
      </div>
      <div className="how-reveal how-card">
        <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-vermilion text-paper">
          <UnlockIcon className="h-4 w-4" />
        </span>
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-vermilion-deep">
            You are giving to
          </p>
          <p className="font-display text-2xl font-bold leading-tight tracking-tight text-ink">Maya</p>
        </div>
        <span className="how-spark how-spark-one" />
        <span className="how-spark how-spark-two" />
        <span className="how-spark how-spark-three" />
      </div>
      <p className="how-footnote">Only you can open this envelope.</p>
    </div>
  );
}

function Illustration({ step }: { step: StepId }) {
  if (step === "create") {
    return <InviteIllustration />;
  }
  if (step === "prepare") {
    return <LockIllustration />;
  }
  return <UnlockIllustration />;
}

export default function HowItWorks() {
  const [active, setActive] = useState(0);
  const [inView, setInView] = useState(true);
  const [hovered, setHovered] = useState(false);
  const [mode, setMode] = useState<AutoplayMode>("auto");
  const [focusPaused, setFocusPaused] = useState(false);
  const [restartTick, setRestartTick] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const baseId = useId();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotion,
    getServerReducedMotion,
  );
  const current = STEPS[active] ?? STEPS[0];
  // Reduced motion starts paused; pressing Play is an explicit opt-in to advance the steps.
  const userPaused = mode === "paused" || (mode === "auto" && reducedMotion);
  const autoplayPaused = userPaused || focusPaused;

  function select(next: number) {
    setActive((next + STEPS.length) % STEPS.length);
    setRestartTick((tick) => tick + 1);
    setMode("paused");
  }

  function toggleAutoplay() {
    if (userPaused) {
      setMode("playing");
      setFocusPaused(false);
    } else {
      setMode("paused");
    }
  }

  // Only run the carousel while it is on screen so it does not advance unseen.
  useEffect(() => {
    const node = rootRef.current;
    if (node === null) {
      return;
    }
    if (typeof IntersectionObserver === "undefined") {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          setInView(entry.isIntersecting);
        }
      },
      { threshold: 0.25 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  // Restart the countdown from whichever step is active, then keep looping while allowed.
  useEffect(() => {
    if (!inView || hovered || autoplayPaused) {
      return;
    }
    const timer = window.setTimeout(() => {
      setActive((index) => (index + 1) % STEPS.length);
    }, STEP_INTERVAL_MS);
    return () => window.clearTimeout(timer);
  }, [active, restartTick, inView, hovered, autoplayPaused]);

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") {
      return;
    }
    event.preventDefault();
    const next = event.key === "ArrowRight" ? active + 1 : active - 1;
    const wrapped = (next + STEPS.length) % STEPS.length;
    setActive(wrapped);
    setRestartTick((tick) => tick + 1);
    setMode("paused");
    tabRefs.current[wrapped]?.focus();
  }

  return (
    <div
      ref={rootRef}
      className="mt-8"
      onFocusCapture={() => setFocusPaused(true)}
      onBlurCapture={(event) => {
        const next = event.relatedTarget as Node | null;
        if (next === null || !event.currentTarget.contains(next)) {
          setFocusPaused(false);
        }
      }}
      onPointerEnter={(event) => {
        if (event.pointerType !== "touch") {
          setHovered(true);
        }
      }}
      onPointerLeave={(event) => {
        if (event.pointerType !== "touch") {
          setHovered(false);
        }
      }}
    >
      <div role="tablist" aria-label="How it works steps" className="grid grid-cols-3 gap-2 sm:gap-3">
        {STEPS.map((step, index) => {
          const selected = index === active;
          return (
            <button
              key={step.id}
              ref={(node) => {
                tabRefs.current[index] = node;
              }}
              type="button"
              role="tab"
              id={`${baseId}-tab-${step.id}`}
              aria-selected={selected}
              aria-controls={`${baseId}-panel`}
              tabIndex={selected ? 0 : -1}
              onClick={() => select(index)}
              onKeyDown={handleKeyDown}
              className={`group relative flex min-h-[4.75rem] flex-col justify-between gap-2 overflow-hidden rounded-sm border px-3 py-3 text-left transition-[background-color,border-color,color,translate,box-shadow] duration-200 ease-[var(--ease-out)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink sm:min-h-16 sm:flex-row sm:items-center sm:justify-start sm:gap-3 sm:px-4 ${
                selected
                  ? "border-ink bg-ink text-paper shadow-[0_16px_28px_-22px_rgba(12,11,16,0.9)]"
                  : "border-line bg-card text-muted hover:-translate-y-0.5 hover:border-line-strong hover:bg-paper-2 hover:text-ink hover:shadow-[0_12px_22px_-20px_rgba(12,11,16,0.5)]"
              }`}
            >
              <span
                aria-hidden="true"
                className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-semibold tracking-[0.08em] transition-colors duration-200 ${
                  selected
                    ? "bg-vermilion text-paper"
                    : "border border-line-strong bg-paper text-muted-strong group-hover:border-ink group-hover:text-ink"
                }`}
              >
                0{index + 1}
              </span>
              <span className={`text-sm font-semibold sm:text-[15px] ${selected ? "text-paper" : ""}`}>
                {step.tab}
              </span>
              <span
                aria-hidden="true"
                className={`absolute inset-x-0 bottom-0 h-[3px] origin-left bg-vermilion transition-transform duration-300 ease-[var(--ease-out)] ${
                  selected ? "scale-x-100" : "scale-x-0"
                }`}
              />
            </button>
          );
        })}
      </div>

      <div
        key={current.id}
        role="tabpanel"
        id={`${baseId}-panel`}
        aria-labelledby={`${baseId}-tab-${current.id}`}
        className="how-panel grid items-center gap-8 pt-8 lg:grid-cols-12 lg:gap-10"
      >
        <div className="min-w-0 lg:col-span-5">
          <h3 className="display-md">{current.title}</h3>
          <p className="mt-3 max-w-md text-base leading-7 text-muted sm:text-lg">{current.body}</p>
          <div className="mt-6 flex items-center gap-2">
            <button
              type="button"
              onClick={() => select(active - 1)}
              aria-label="Previous step"
              className="group inline-flex h-11 w-11 scale-100 items-center justify-center rounded-full border border-line-strong text-ink transition-[background-color,border-color,translate,scale,box-shadow] duration-200 ease-[var(--ease-out)] hover:-translate-y-0.5 hover:border-ink hover:bg-paper-2 hover:shadow-[0_10px_18px_-16px_rgba(12,11,16,0.6)] active:translate-y-0 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              <svg viewBox="0 0 20 20" aria-hidden="true" className="h-4 w-4 transition-[translate] duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-hover:-translate-x-1" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M16 10H5M9.5 5.5 5 10l4.5 4.5" />
              </svg>
            </button>
            <button
              type="button"
              onClick={() => select(active + 1)}
              aria-label="Next step"
              className="group inline-flex h-11 w-11 scale-100 items-center justify-center rounded-full border border-line-strong text-ink transition-[background-color,border-color,translate,scale,box-shadow] duration-200 ease-[var(--ease-out)] hover:-translate-y-0.5 hover:border-ink hover:bg-paper-2 hover:shadow-[0_10px_18px_-16px_rgba(12,11,16,0.6)] active:translate-y-0 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              <svg viewBox="0 0 20 20" aria-hidden="true" className="h-4 w-4 transition-[translate] duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-hover:translate-x-1" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 10h11M10.5 5.5 15 10l-4.5 4.5" />
              </svg>
            </button>
            <button
              type="button"
              onClick={toggleAutoplay}
              aria-pressed={userPaused}
              className="ml-1 inline-flex min-h-11 items-center justify-center rounded-full border border-line-strong px-4 text-sm font-semibold text-ink transition-colors duration-200 ease-out hover:border-ink hover:bg-paper-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              {userPaused ? "Play steps" : "Pause steps"}
            </button>
          </div>
        </div>

        <div className="min-w-0 lg:col-span-7">
          <div className="how-stage">
            <Illustration step={current.id} />
          </div>
        </div>
      </div>
    </div>
  );
}
