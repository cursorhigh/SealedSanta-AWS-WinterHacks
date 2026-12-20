"use client";

import type { Ref } from "react";
import { formatBudget, type Room } from "@/lib/room-types";
import { eyebrowClass } from "@/lib/ui";
import InviteSlip from "./InviteSlip";
import RoomLinkCopy from "./RoomLinkCopy";

interface RoomHeaderProps {
  room: Room;
  memberCount: number;
  isHost: boolean;
  headingRef?: Ref<HTMLHeadingElement>;
}

export default function RoomHeader({ room, memberCount, isHost, headingRef }: RoomHeaderProps) {
  const isOpen = room.status === "open";
  const budget = formatBudget(room.budget);
  const showInvite = isOpen && isHost;

  return (
    <div
      className={`grid items-start gap-4 ${
        showInvite ? "lg:grid-cols-[minmax(0,1fr)_minmax(0,23rem)] lg:gap-6" : ""
      }`}
    >
      <div>
        <p className={eyebrowClass}>{isHost ? "You're hosting" : "You're invited"}</p>
        <h1
          id="room-heading"
          ref={headingRef}
          tabIndex={-1}
          className="display-lg mt-2 break-words focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        >
          {room.name}
        </h1>
        <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted sm:text-base">
          <span>
            {memberCount} {memberCount === 1 ? "person" : "people"}
          </span>
          <span aria-hidden="true">·</span>
          <span>{isOpen ? "Open until the draw" : "Drawn"}</span>
          {budget !== "" ? (
            <>
              <span aria-hidden="true">·</span>
              <span className="min-w-0 break-words">Budget: {budget}</span>
            </>
          ) : null}
        </p>
        {!isOpen ? <p className="mt-1 text-sm text-muted">Invite link is closed.</p> : null}
        <p className="mt-3 text-sm leading-6 text-muted">
          Bookmark or save this page so you can come back to your exchange.
        </p>
        {!showInvite ? (
          <div className="mt-2">
            <RoomLinkCopy roomId={room.roomId} />
          </div>
        ) : null}
      </div>
      {showInvite ? (
        <InviteSlip roomId={room.roomId} roomName={room.name} budget={room.budget} />
      ) : null}
    </div>
  );
}
