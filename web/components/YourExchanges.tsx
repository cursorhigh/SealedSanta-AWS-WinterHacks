"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ApiError, getRoom } from "@/lib/api";
import {
  readExchangeHistory,
  updateExchangeEntry,
  writeExchangeHistory,
  type ExchangeHistoryEntry,
} from "@/lib/exchange-history";
import { cardClass, eyebrowClass, secondaryButtonClass } from "@/lib/ui";
import { useAuth } from "./AuthProvider";
import Reveal from "./Reveal";

export default function YourExchanges({ sub }: { sub: string }) {
  const { requireToken } = useAuth();
  // This card only mounts after sign-in resolves on the client, so reading local history here
  // cannot disagree with server-rendered markup.
  const [entries, setEntries] = useState<ExchangeHistoryEntry[]>(() => readExchangeHistory(sub));

  useEffect(() => {
    const stored = readExchangeHistory(sub);
    if (stored.length === 0) {
      return;
    }
    let cancelled = false;
    (async () => {
      let token: string;
      try {
        token = await requireToken();
      } catch {
        return;
      }
      const results = await Promise.all(
        stored.map(async (entry) => {
          try {
            const view = await getRoom(token, entry.roomId);
            return updateExchangeEntry([entry], entry.roomId, {
              name: view.room.name,
              status: view.room.status,
            })[0] ?? entry;
          } catch (error) {
            if (error instanceof ApiError && (error.status === 403 || error.status === 404)) {
              return null;
            }
            return entry;
          }
        }),
      );
      if (cancelled) {
        return;
      }
      const verified = results.filter((item): item is ExchangeHistoryEntry => item !== null);
      setEntries(verified);
      writeExchangeHistory(sub, verified);
    })();
    return () => {
      cancelled = true;
    };
  }, [sub, requireToken]);

  if (entries.length === 0) {
    return null;
  }

  return (
    <div className="mx-auto mt-8 max-w-5xl">
      <Reveal delay={30}>
        <section className={cardClass} aria-labelledby="your-exchanges-heading">
          <p className={eyebrowClass}>On this device</p>
          <h2 id="your-exchanges-heading" className="display-sm mt-1">
            Your exchanges
          </h2>
          <p className="mt-1.5 text-sm leading-6 text-muted">
            Pick up where you left off.
          </p>
          <ul className="mt-4 divide-y divide-line border-y border-line">
            {entries.map((entry) => (
              <li
                key={entry.roomId}
                className="flex min-h-14 flex-wrap items-center justify-between gap-3 py-3"
              >
                <div className="min-w-0">
                  <p className="break-words font-medium text-ink">{entry.name}</p>
                  <p className="text-sm text-muted">
                    {entry.status === "open" ? "Open until the draw" : "Drawn"}
                  </p>
                </div>
                <Link
                  href={`/room?id=${encodeURIComponent(entry.roomId)}`}
                  className={`${secondaryButtonClass} w-full sm:w-auto`}
                >
                  Open exchange
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </Reveal>
    </div>
  );
}
