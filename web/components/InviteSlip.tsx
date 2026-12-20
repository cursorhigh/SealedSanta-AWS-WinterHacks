"use client";

import { useRef, useState } from "react";
import { buildInviteShareText, buildRoomLink } from "@/lib/room-link";
import {
  eyebrowClass,
  hintClass,
  monoInputBaseClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "@/lib/ui";
import { useBrowserOrigin } from "@/lib/use-browser-origin";
import { ButtonArrow, CheckIcon, CopyIcon } from "./icons";

type CopyState = "idle" | "copied" | "failed";

interface InviteSlipProps {
  roomId: string;
  roomName: string;
  budget: number;
}

export default function InviteSlip({ roomId, roomName, budget }: InviteSlipProps) {
  const origin = useBrowserOrigin();
  const inviteLink = buildRoomLink(origin, roomId);
  const shareText = buildInviteShareText(roomName, budget, inviteLink);
  const [copyState, setCopyState] = useState<CopyState>("idle");
  const inputRef = useRef<HTMLInputElement>(null);

  async function handleCopy() {
    if (inviteLink === "") {
      return;
    }
    try {
      await navigator.clipboard.writeText(inviteLink);
      setCopyState("copied");
    } catch {
      setCopyState("failed");
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }

  return (
    <section
      id="invite-slip"
      aria-labelledby="invite-link-label"
      className="scroll-mt-6 rounded-sm border border-dashed border-line-strong bg-card p-4 sm:p-5"
    >
      <label id="invite-link-label" htmlFor="invite-link" className={`${eyebrowClass} block`}>
        Invite link
      </label>
      <div className="mt-2.5 flex flex-col gap-2">
        <input
          ref={inputRef}
          id="invite-link"
          name="inviteLink"
          type="text"
          readOnly
          value={inviteLink}
          onFocus={(event) => event.currentTarget.select()}
          spellCheck={false}
          aria-describedby="invite-link-hint"
          placeholder="Loading invite link..."
          className={`${monoInputBaseClass} min-w-0 w-full`}
        />
        <button
          type="button"
          onClick={handleCopy}
          disabled={inviteLink === ""}
          className={`${primaryButtonClass} w-full`}
        >
          <span key={copyState} className="micro-swap inline-flex items-center gap-2">
            {copyState === "copied" ? (
              <CheckIcon className="h-4 w-4" />
            ) : (
              <CopyIcon className="h-4 w-4" />
            )}
            {copyState === "copied" ? "Copy again" : "Copy invite link"}
            {copyState !== "copied" ? <ButtonArrow /> : null}
          </span>
        </button>
        {inviteLink !== "" ? (
          <a
            href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
            target="_blank"
            rel="noopener noreferrer"
            className={`${secondaryButtonClass} w-full`}
          >
            Share on WhatsApp
          </a>
        ) : null}
      </div>
      <p id="invite-link-hint" className={hintClass}>
        Send this to your group. Anyone with the link and an account can join until the draw.
      </p>
      <p
        aria-live="polite"
        className={`mt-1.5 min-h-5 text-sm ${
          copyState === "failed" ? "text-danger" : "text-ink"
        }`}
      >
        {copyState === "copied"
          ? "Link copied."
          : copyState === "failed"
            ? "Couldn't copy automatically. The link is selected, so copy it with your keyboard."
            : ""}
      </p>
    </section>
  );
}
