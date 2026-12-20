"use client";

import { useState } from "react";
import { buildRoomLink } from "@/lib/room-link";
import { secondaryButtonClass } from "@/lib/ui";
import { useBrowserOrigin } from "@/lib/use-browser-origin";
import { CheckIcon, CopyIcon } from "./icons";

type CopyState = "idle" | "copied" | "failed";

export default function RoomLinkCopy({ roomId }: { roomId: string }) {
  const origin = useBrowserOrigin();
  const link = buildRoomLink(origin, roomId);
  const [copyState, setCopyState] = useState<CopyState>("idle");

  async function handleCopy() {
    if (link === "") {
      return;
    }
    try {
      await navigator.clipboard.writeText(link);
      setCopyState("copied");
    } catch {
      setCopyState("failed");
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <button
        type="button"
        onClick={handleCopy}
        disabled={link === ""}
        className={secondaryButtonClass}
      >
        {copyState === "copied" ? (
          <CheckIcon className="h-4 w-4" />
        ) : (
          <CopyIcon className="h-4 w-4" />
        )}
        {copyState === "copied" ? "Link copied" : "Copy exchange link"}
      </button>
      <span
        aria-live="polite"
        className={`min-h-5 text-sm ${copyState === "failed" ? "text-danger" : "text-muted"}`}
      >
        {copyState === "failed" ? "Couldn't copy automatically. Select the link below." : ""}
      </span>
      {copyState === "failed" && link !== "" ? (
        <code className="block w-full break-all rounded-sm border border-line bg-paper px-3 py-2 font-mono text-xs text-ink">
          {link}
        </code>
      ) : null}
    </div>
  );
}
