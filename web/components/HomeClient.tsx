"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  cardClass,
  eyebrowClass,
  ghostOnDarkButtonClass,
  primaryButtonClass,
  quietLinkClass,
  secondaryButtonClass,
} from "@/lib/ui";
import { useAuth } from "./AuthProvider";
import AuthPanel, { type AuthMode } from "./AuthPanel";
import CreateRoomForm from "./CreateRoomForm";
import HowItWorks from "./HowItWorks";
import JoinRoomForm from "./JoinRoomForm";
import PrivacyDisclosure from "./PrivacyDisclosure";
import PreviewNotice from "./PreviewNotice";
import Reveal from "./Reveal";
import Seal3D from "./Seal3D";
import YourExchanges from "./YourExchanges";
import { ButtonArrow, CheckIcon } from "./icons";

const TRUST_ITEMS: ReadonlyArray<string> = [
  "The host plays too, but can't see your match.",
  "Matches and wishlists stay encrypted.",
  "Your passphrase never leaves your browser.",
];

const INVITE_HELPER = "Got your invite link? Sign in or create an account first.";

export default function HomeClient() {
  const { status, user } = useAuth();
  const [authMode, setAuthMode] = useState<AuthMode>("signIn");
  const [authHelper, setAuthHelper] = useState<string | null>(null);
  const [focusEmailSignal, setFocusEmailSignal] = useState(0);
  const authSectionRef = useRef<HTMLElement>(null);
  const signedInHeadingRef = useRef<HTMLHeadingElement>(null);
  const previousStatus = useRef(status);

  useEffect(() => {
    if (previousStatus.current === "signedOut" && status === "signedIn") {
      signedInHeadingRef.current?.focus({ preventScroll: true });
    }
    previousStatus.current = status;
  }, [status]);

  function openAuth(nextMode: AuthMode, helper: string | null) {
    setAuthMode(nextMode);
    setAuthHelper(helper);
    setFocusEmailSignal((count) => count + 1);
    const target = authSectionRef.current;
    if (target !== null) {
      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      target.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
    }
  }

  if (status === "loading") {
    return (
      <div className="mx-auto w-full max-w-6xl px-5 py-16 sm:px-8">
        <h1 role="status" className="display-md font-medium text-muted">
          Checking your session...
        </h1>
      </div>
    );
  }

  if (status === "signedIn" && user !== null) {
    return (
      <div className="mx-auto w-full max-w-6xl px-5 py-10 sm:px-8 sm:py-12">
        <div className="mx-auto max-w-2xl text-center">
          <Reveal>
            <h1
              ref={signedInHeadingRef}
              tabIndex={-1}
              className="display-lg break-words focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              Start a gift exchange
            </h1>
            <p className="lede mx-auto mt-3 text-muted">
              Set it up, send the link, and you&apos;re in. You&apos;ll pick a passphrase and wishlist inside.
            </p>
            <p className="mt-3 text-sm">
              <Link href="/account" className={quietLinkClass}>
                Account, rooms and activity
              </Link>
            </p>
          </Reveal>
        </div>

        <YourExchanges key={user.sub} sub={user.sub} />

        <div className="mx-auto mt-8 grid max-w-5xl gap-5 lg:grid-cols-2 lg:gap-6">
          <Reveal delay={60} className="h-full">
            <CreateRoomForm />
          </Reveal>

          <Reveal delay={120} className="h-full">
            <section className={`${cardClass} flex flex-col`} aria-labelledby="join-exchange-heading">
              <h2 id="join-exchange-heading" className="display-sm">
                Open or join an exchange
              </h2>
              <p className="mt-1.5 text-sm leading-6 text-muted">
                Paste the invite link. If you already joined, this opens it again; if you&apos;re new,
                it joins you to the exchange.
              </p>
              <div className="mt-5 flex flex-1 flex-col">
                <JoinRoomForm />
              </div>
            </section>
          </Reveal>
        </div>

        <div className="mx-auto mt-8 max-w-5xl">
          <Reveal delay={80}>
            <PrivacyDisclosure />
          </Reveal>
        </div>
      </div>
    );
  }

  const isPreview = status === "unconfigured";

  return (
    <div className="w-full">
      <div className="mx-auto w-full max-w-6xl px-5 sm:px-8">
        <section className="pb-12 pt-8 sm:pb-20 sm:pt-14" aria-labelledby="hero-heading">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-8">
            <div className="min-w-0 lg:col-span-7">
              <h1 id="hero-heading" className="display-xl break-words">
                <span className="block">Even the host</span>{" "}
                <em className="accent-serif relative inline-block max-w-full">
                  can&apos;t peek.
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 260 24"
                    preserveAspectRatio="none"
                    className="absolute -bottom-2 left-0 h-3 w-full text-vermilion"
                    fill="none"
                  >
                    <path
                      d="M3 15c44-8 92-11 140-9 32 1 70 4 114 10"
                      stroke="currentColor"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                    />
                  </svg>
                </em>
              </h1>
              <p className="lede mt-7 text-muted">
                Set up a gift exchange in two minutes. Everyone gets one name, and only they can open it.
              </p>
              {!isPreview ? (
                <>
                  <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
                    <button
                      type="button"
                      onClick={() => openAuth("signUp", null)}
                      className={`${primaryButtonClass} w-full sm:w-auto`}
                    >
                      Start a gift exchange
                      <ButtonArrow />
                    </button>
                    <button
                      type="button"
                      onClick={() => openAuth("signIn", INVITE_HELPER)}
                      className={`${secondaryButtonClass} w-full sm:w-auto`}
                    >
                      I have an invite link
                      <ButtonArrow />
                    </button>
                  </div>
                  <p className="mt-5 font-mono text-xs uppercase tracking-[0.1em] text-muted">
                    No app · Works on any phone or laptop
                  </p>
                </>
              ) : null}
            </div>
            <div className="min-w-0 lg:col-span-5">
              <Seal3D />
            </div>
          </div>
        </section>

        <section aria-label="Why Sealed Santa is private" className="border-y border-ink/20">
          <Reveal>
            <ul className="grid gap-4 py-5 sm:grid-cols-3 sm:gap-8">
              {TRUST_ITEMS.map((item) => (
                <li key={item} className="group flex items-start gap-2 text-sm leading-6 text-ink">
                  <CheckIcon className="mt-1 h-4 w-4 shrink-0 text-vermilion-deep transition-transform duration-200 ease-[var(--ease-out)] group-hover:scale-125" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </Reveal>
        </section>

        <section
          id="how-it-works"
          className="scroll-mt-6 py-14 sm:py-20"
          aria-labelledby="how-heading"
        >
          <Reveal>
            <div>
              <p className={eyebrowClass}>How it works</p>
              <h2 id="how-heading" className="display-lg mt-2">
                Three easy steps.
              </h2>
            </div>
            <HowItWorks />
          </Reveal>
        </section>

        {isPreview ? (
          <div className="pb-16 sm:pb-24">
            <section id="start" ref={authSectionRef} className="scroll-mt-6">
              <Reveal>
                <PreviewNotice heading="h2" />
              </Reveal>
            </section>
          </div>
        ) : null}
      </div>

      {!isPreview ? (
        <>
          <section className="border-y border-ink bg-ink text-paper" aria-labelledby="invite-band-heading">
            <Reveal>
              <div className="mx-auto grid w-full max-w-6xl gap-6 px-5 py-12 sm:px-8 sm:py-16 lg:grid-cols-12 lg:items-center lg:gap-10">
                <div className="min-w-0 lg:col-span-7">
                  <h2 id="invite-band-heading" className="display-lg text-paper">
                    Got an <em className="accent-serif">invite link?</em>
                  </h2>
                  <p className="mt-4 max-w-xl text-base leading-7 text-paper/75 sm:text-lg">
                    Open it, sign in, and pick the name your group knows you by. It takes a minute.
                  </p>
                </div>
                <div className="min-w-0 lg:col-span-5 lg:flex lg:justify-end">
                  <button
                    type="button"
                    onClick={() => openAuth("signIn", INVITE_HELPER)}
                    className={`${ghostOnDarkButtonClass} w-full sm:w-auto`}
                  >
                    Sign in to join
                    <ButtonArrow />
                  </button>
                </div>
              </div>
            </Reveal>
          </section>

          <div className="mx-auto w-full max-w-6xl px-5 sm:px-8">
            <section
              id="start"
              ref={authSectionRef}
              aria-labelledby="start-heading"
              className="scroll-mt-6 py-14 sm:py-20"
            >
              <Reveal className="mx-auto flex max-w-xl flex-col items-center text-center">
                <p className={eyebrowClass}>One account, every exchange</p>
                <h2 id="start-heading" className="display-lg mt-2">
                  Start or join an <em className="accent-serif">exchange</em>
                </h2>
                <p className="lede mt-4 text-muted">
                  One account works for every exchange you&apos;re part of. Sign in or create one below.
                </p>
                <div className="mt-8 w-full">
                  <AuthPanel
                    mode={authMode}
                    onModeChange={(next) => {
                      setAuthMode(next);
                      setAuthHelper(null);
                    }}
                    onFieldActivity={() => setAuthHelper(null)}
                    helper={authHelper}
                    focusEmailSignal={focusEmailSignal}
                  />
                </div>
                <p className="mt-5 text-sm">
                  <a href="#privacy" className={quietLinkClass}>
                    How your privacy works
                  </a>
                </p>
              </Reveal>
            </section>
          </div>
        </>
      ) : null}

      <div className="mx-auto w-full max-w-6xl px-5 sm:px-8">
        <Reveal delay={80}>
          <PrivacyDisclosure />
        </Reveal>
      </div>
    </div>
  );
}
