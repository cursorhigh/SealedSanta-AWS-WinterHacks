export type VersionCheckOutcome = "changed" | "error";

export interface VersionCheck {
  roomVersion: number;
  outcome: VersionCheckOutcome;
}

export type VersionCheckStatus = "idle" | "checking" | VersionCheckOutcome;

export function isOpenedStale(openedRoomVersion: number | null, roomVersion: number): boolean {
  return openedRoomVersion !== null && openedRoomVersion !== roomVersion;
}

export function resolvePayload<T>(
  opened: { payload: T; roomVersion: number } | null,
  roomVersion: number,
): T | null {
  if (opened === null || isOpenedStale(opened.roomVersion, roomVersion)) {
    return null;
  }
  return opened.payload;
}

export function resolveVersionCheckStatus(
  stale: boolean,
  versionCheck: VersionCheck | null,
  roomVersion: number,
): VersionCheckStatus {
  if (!stale) {
    return "idle";
  }
  if (versionCheck !== null && versionCheck.roomVersion === roomVersion) {
    return versionCheck.outcome;
  }
  return "checking";
}

export function resultBadgeLabel(input: {
  hasKeys: boolean;
  stale: boolean;
  versionStatus: VersionCheckStatus;
  hasPayload: boolean;
}): string {
  if (input.stale) {
    return input.versionStatus === "checking" ? "Checking" : "Updated";
  }
  if (input.hasPayload) {
    return "Opened";
  }
  if (!input.hasKeys) {
    return "No key set";
  }
  return "Locked";
}
