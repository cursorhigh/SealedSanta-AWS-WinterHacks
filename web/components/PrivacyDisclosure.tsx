"use client";

import type { ReactNode } from "react";
import AnimatedDisclosure from "./AnimatedDisclosure";
import { PointerIcon, LockIcon } from "./icons";

function Mark({ children }: { children: ReactNode }) {
  return (
    <mark className="rounded-[1px] bg-vermilion-soft px-0.5 py-0.5 font-medium text-ink [box-decoration-break:clone]">
      {children}
    </mark>
  );
}

function Pointer({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-vermilion-deep">
      <PointerIcon className="h-3.5 w-3.5 shrink-0" />
      {children}
    </span>
  );
}

const KEPT_SEALED: ReadonlyArray<{ id: string; label: string; body: ReactNode; pointer: string }> = [
  {
    id: "storage",
    label: "01 · On the server",
    body: (
      <>
        <Mark>Matches and wishlists stay encrypted</Mark>. The server stores ciphertext, not readable
        names.
      </>
    ),
    pointer: "Server sees ciphertext only",
  },
  {
    id: "browser",
    label: "02 · In your browser",
    body: (
      <>
        Your match is locked with your passphrase and <Mark>opens in your browser</Mark>. No one can unlock
        it for you.
      </>
    ),
    pointer: "Passphrase never leaves this device",
  },
  {
    id: "host",
    label: "03 · Even the host",
    body: (
      <>
        The host runs the draw, but <Mark>can&apos;t see anyone else&apos;s match or wishlist</Mark>.
      </>
    ),
    pointer: "Host is a player, not an admin",
  },
];

const GOOD_TO_KNOW: ReadonlyArray<{ id: string; label: string; body: ReactNode }> = [
  {
    id: "memory",
    label: "Brief server view",
    body: (
      <>
        The draw runs on AWS and takes a few seconds. During it, the server briefly sees names and wishlists
        in memory, but <Mark>never stores or logs them</Mark> in readable form.
      </>
    ),
  },
  {
    id: "admin",
    label: "Who to trust",
    body: (
      <>
        People with admin access to our AWS account could access the service&apos;s data. We trust AWS and
        the code we shipped.
      </>
    ),
  },
  {
    id: "reset",
    label: "No reset",
    body: (
      <>
        <Mark>There&apos;s no passphrase reset.</Mark> If you forget it, your match is gone.
      </>
    ),
  },
  {
    id: "dropout",
    label: "After a dropout",
    body: (
      <>
        If the host removes someone after the draw, a few people are re-matched at random. That usually
        hides who the removed person had, but not always.
      </>
    ),
  },
  {
    id: "invite",
    label: "Invite links",
    body: (
      <>
        An invite link works like a key: <Mark>anyone who has it and an account can join</Mark> until the
        draw.
      </>
    ),
  },
];

const TECHNICAL_DETAILS: ReadonlyArray<{ id: string; label: string; body: ReactNode }> = [
  {
    id: "keys",
    label: "Browser keys",
    body: (
      <>
        Each browser generates an <Mark>RSA-2048</Mark> key pair. Your private key is encrypted with your
        passphrase (PBKDF2-SHA256, 600,000 iterations, AES-256-GCM) before upload. The passphrase is never
        sent or stored.
      </>
    ),
  },
  {
    id: "storage",
    label: "Server storage",
    body: (
      <>
        Wishlists, skip lists and the assignment map are encrypted with <Mark>AWS KMS</Mark> and stored only
        as ciphertext in DynamoDB. Only the draw and repair Lambdas can decrypt.
      </>
    ),
  },
  {
    id: "draw",
    label: "The draw",
    body: (
      <>
        During the draw, a Lambda decrypts preferences in memory, computes the assignment, and seals one
        result per giver to that giver&apos;s public key.{" "}
        <Mark>The host&apos;s account has no decrypt permission.</Mark>
      </>
    ),
  },
  {
    id: "network",
    label: "Network path",
    body: (
      <>
        Sign-in uses Amazon Cognito. API calls pass through the Next.js server on AWS Amplify to API
        Gateway and Lambda with your sign-in token. The server sees request and response bodies in memory,
        but never your passphrase or unlocked key.
      </>
    ),
  },
  {
    id: "visible",
    label: "Not hidden",
    body: (
      <>Exchange name, budget, member names, join times, status and approximate ciphertext sizes.</>
    ),
  },
];

export default function PrivacyDisclosure() {
  return (
    <section id="privacy" aria-labelledby="privacy-heading" className="scroll-mt-6 pb-10 pt-4 sm:pb-14">
      <AnimatedDisclosure
        openOnHash="privacy"
        className="group overflow-hidden rounded-sm border border-line bg-card"
        triggerClassName="items-start p-6 transition-colors hover:bg-paper-2/60 focus-visible:outline-offset-[-2px] sm:items-center sm:gap-8 sm:p-8"
        chevronClassName="h-5 w-5"
        chevronWrapClassName="h-11 w-11 rounded-full border border-ink/20 bg-paper text-ink transition-colors group-hover:border-ink/50 group-hover:bg-paper-2"
        summary={
          <>
            <span className="eyebrow block text-vermilion-deep">Privacy</span>
            <span id="privacy-heading" className="display-md mt-2 block">
              Privacy, in plain words
            </span>
            <span className="mt-2 block max-w-2xl text-sm leading-6 text-muted sm:text-base">
              What stays sealed, what the server can see, and what you should know before you join.
            </span>
          </>
        }
      >
        <div className="border-t border-line p-6 sm:p-8">
          <div className="grid gap-8 lg:grid-cols-12 lg:gap-10">
            <div className="min-w-0 lg:col-span-5">
              <h3 className="flex items-center gap-2 font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-vermilion-deep">
                <LockIcon className="h-4 w-4" />
                Kept sealed
              </h3>
              <ul className="mt-4 space-y-3">
                {KEPT_SEALED.map((item) => (
                  <li
                    key={item.id}
                    className="rounded-sm border border-line bg-paper p-4 transition-[border-color,box-shadow,translate] duration-200 ease-[var(--ease-out)] hover:-translate-y-0.5 hover:border-line-strong hover:shadow-[0_14px_24px_-22px_rgba(12,11,16,0.6)]"
                  >
                    <p className="font-mono text-[10px] font-medium uppercase tracking-[0.13em] text-muted-strong">
                      {item.label}
                    </p>
                    <p className="mt-2 text-sm leading-6 text-ink">{item.body}</p>
                    <p className="mt-3 border-t border-dashed border-line pt-2.5">
                      <Pointer>{item.pointer}</Pointer>
                    </p>
                  </li>
                ))}
              </ul>
            </div>

            <div className="min-w-0 lg:col-span-7">
              <h3 className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-muted-strong">
                Good to know
              </h3>
              <ul className="mt-4 divide-y divide-line overflow-hidden rounded-sm border border-line bg-paper">
                {GOOD_TO_KNOW.map((item, index) => (
                  <li
                    key={item.id}
                    className="grid grid-cols-[auto_1fr] gap-3 px-4 py-4 transition-colors duration-200 hover:bg-card"
                  >
                    <span
                      aria-hidden="true"
                      className="mt-0.5 flex h-7 w-7 items-center justify-center rounded-full border border-vermilion/30 bg-vermilion-soft font-mono text-[10px] font-semibold tracking-[0.06em] text-vermilion-deep"
                    >
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <div className="min-w-0">
                      <Pointer>{item.label}</Pointer>
                      <p className="mt-1.5 text-sm leading-6 text-ink">{item.body}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <AnimatedDisclosure
            className="group/tech mt-8 overflow-hidden rounded-sm border border-line bg-paper"
            triggerClassName="min-h-14 items-center px-4 py-3.5 transition-colors hover:bg-paper-2/70 sm:px-5"
            chevronClassName="h-5 w-5 text-muted"
            summary={
              <>
                <span className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-ink">The technical details</span>
                  <span className="rounded-full border border-line bg-card px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em] text-muted">
                    5 steps
                  </span>
                </span>
                <span className="mt-0.5 block text-sm text-muted">
                  Encryption, AWS KMS, and what passes through the server.
                </span>
              </>
            }
          >
            <ol className="border-t border-line px-4 py-5 sm:px-6">
              {TECHNICAL_DETAILS.map((item, index) => (
                <li
                  key={item.id}
                  className="relative grid gap-1.5 border-l border-line pb-5 pl-5 last:pb-0 sm:grid-cols-[9rem_1fr] sm:gap-4"
                >
                  <span
                    aria-hidden="true"
                    className="absolute -left-[5px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-vermilion bg-paper"
                  />
                  <span className="flex items-start gap-1.5 font-mono text-[10px] font-medium uppercase leading-5 tracking-[0.1em] text-vermilion-deep">
                    <PointerIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>
                      {String(index + 1).padStart(2, "0")} · {item.label}
                    </span>
                  </span>
                  <p className="text-sm leading-6 text-ink">{item.body}</p>
                </li>
              ))}
            </ol>
          </AnimatedDisclosure>
        </div>
      </AnimatedDisclosure>
    </section>
  );
}
