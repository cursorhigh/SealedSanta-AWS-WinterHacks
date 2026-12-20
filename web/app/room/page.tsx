import type { Metadata } from "next";
import { Suspense } from "react";
import RoomClient from "@/components/RoomClient";
import { cardClass } from "@/lib/ui";

export const metadata: Metadata = {
  title: "Sealed Santa",
};

function RoomFallback() {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-10">
      <div className={cardClass} role="status">
        <p className="text-sm text-muted">Opening exchange…</p>
      </div>
    </div>
  );
}

export default function RoomPage() {
  // The room id comes from the ?id= query string in the browser, so Suspense wraps the client view.
  return (
    <Suspense fallback={<RoomFallback />}>
      <RoomClient />
    </Suspense>
  );
}
