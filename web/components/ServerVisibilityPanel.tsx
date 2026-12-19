"use client";

import { cardClass, eyebrowClass } from "@/lib/ui";
import AnimatedDisclosure from "./AnimatedDisclosure";
import { LockIcon, PointerIcon } from "./icons";

const HONEST_LIMITS: ReadonlyArray<{ id: string; label: string; body: string }> = [
  {
    id: "memory",
    label: "Brief server view",
    body: "During the draw, and any re-match, the server briefly sees names and wishlists in memory. It never stores or logs them in readable form.",
  },
  {
    id: "admin",
    label: "Who to trust",
    body: "People who run the AWS account, or can change the deployed code, are trusted and could access data.",
  },
  {
    id: "visible",
    label: "Not hidden",
    body: "Exchange name, budget, member names, join times, status, and rough ciphertext sizes.",
  },
  {
    id: "invite",
    label: "Invite links",
    body: "Invite links work like keys: anyone who has the link and an account can join while the exchange is open.",
  },
  {
    id: "dropout",
    label: "After a dropout",
    body: "Removing someone repairs the draw by re-matching a few people at random. That usually hides who they had, but not always.",
  },
  {
    id: "passphrase",
    label: "No reset",
    body: "Anyone who gets your encrypted private key could guess your passphrase offline. Use a long, unique one.",
  },
];

export default function ServerVisibilityPanel() {
  return (
    <section id="privacy" className={`${cardClass} scroll-mt-6`} aria-labelledby="visibility-heading">
      <AnimatedDisclosure
        openOnHash="privacy"
        triggerClassName="items-start transition-colors"
        chevronWrapClassName="h-9 w-9 rounded-full border border-line-strong bg-paper text-ink transition-colors group-hover:border-ink/60"
        className="group"
        chevronClassName="h-4 w-4"
        summary={
          <>
            <span className={`${eyebrowClass} flex items-center gap-2`}>
              <LockIcon className="h-4 w-4 text-vermilion-deep" />
              Privacy
            </span>
            <span id="visibility-heading" className="display-sm mt-1.5 block">
              What stays private
            </span>
            <span className="mt-1 block text-sm leading-6 text-muted">
              Wishlists and matches are encrypted before saving.
            </span>
          </>
        }
      >
        <div className="mt-4 border-t border-line pt-4">
          <ul className="divide-y divide-line overflow-hidden rounded-sm border border-line bg-paper">
            {HONEST_LIMITS.map((item) => (
              <li
                key={item.id}
                className="group/item px-3.5 py-3 transition-colors hover:bg-card"
              >
                <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-vermilion-deep">
                  <PointerIcon className="h-3.5 w-3.5 shrink-0" />
                  {item.label}
                </span>
                <p className="mt-1 text-sm leading-6 text-ink">{item.body}</p>
              </li>
            ))}
          </ul>
          <p className="mt-4 rounded-sm border border-line bg-paper px-4 py-3 text-sm leading-6 text-muted">
            Your passphrase never leaves your browser and cannot be reset. Full details are in the project
            documentation.
          </p>
        </div>
      </AnimatedDisclosure>
    </section>
  );
}
