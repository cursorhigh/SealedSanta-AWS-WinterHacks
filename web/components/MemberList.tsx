import type { Member, RoomStatus } from "@/lib/room-types";
import { badgeClass, cardClass, pendingBadgeClass, tagHostClass, tagYouClass, textLinkClass } from "@/lib/ui";

interface MemberListProps {
  members: Member[];
  mySub: string;
  roomStatus: RoomStatus;
  isHost: boolean;
}

export default function MemberList({ members, mySub, roomStatus, isHost }: MemberListProps) {
  const isOpen = roomStatus === "open";

  return (
    <section className={`${cardClass} flex flex-col`} aria-labelledby="members-heading">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="members-heading" className="display-sm">
          Who&apos;s in
        </h2>
        <p className="text-sm text-muted">
          {members.length} {members.length === 1 ? "person" : "people"}
        </p>
      </div>

      <ul
        tabIndex={members.length > 5 ? 0 : undefined}
        aria-label={members.length > 5 ? "Members" : undefined}
        className={`mt-3 divide-y divide-line border-t border-line focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${
          members.length > 1
            ? "flex max-h-72 min-h-0 flex-1 flex-col overflow-y-auto"
            : ""
        }`}
      >
        {members.map((member) => (
          <li
            key={member.sub}
            className={`flex min-h-12 flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5 ${
              members.length > 1 ? "flex-1" : ""
            }`}
          >
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="min-w-0 break-words text-base font-medium text-ink">
                {member.displayName}
              </span>
              {member.sub === mySub ? <span className={tagYouClass}>You</span> : null}
              {member.isOrganizer ? <span className={tagHostClass}>Host</span> : null}
            </div>
            {isOpen ? (
              <span className={member.hasKeys ? badgeClass : pendingBadgeClass}>
                {member.hasKeys ? "Ready" : "Setting up"}
              </span>
            ) : null}
          </li>
        ))}
      </ul>

      {members.length === 1 && isHost && isOpen ? (
        <p className="mt-auto pt-4 text-sm leading-6 text-muted">
          It&apos;s just you so far.{" "}
          <a href="#invite-slip" className={textLinkClass}>
            Copy the invite link
          </a>{" "}
          and send it to your group.
        </p>
      ) : null}

      {members.length > 1 && isOpen ? (
        <p className="mt-auto pt-4 text-sm leading-[1.55] text-muted">
          Ready means a passphrase and browser key are set up. The host can run the draw once everyone
          is ready.
        </p>
      ) : null}
    </section>
  );
}
