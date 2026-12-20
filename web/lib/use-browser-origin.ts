"use client";

import { useSyncExternalStore } from "react";

// The origin only exists in the browser. Reading it through useSyncExternalStore keeps the
// prerendered markup and the hydrated markup identical, then fills the link in after hydration.
function subscribeToOrigin(): () => void {
  return () => undefined;
}

function getBrowserOrigin(): string {
  return window.location.origin;
}

function getServerOrigin(): string {
  return "";
}

export function useBrowserOrigin(): string {
  return useSyncExternalStore(subscribeToOrigin, getBrowserOrigin, getServerOrigin);
}
