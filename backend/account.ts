import { logEvent } from './log';
import type { ActivityRecord, ActivityType, AppDeps, Room } from './types';

export const ACCOUNT_ACTIVITY_LIMIT = 20;

export function createActivityId(deps: Pick<AppDeps, 'rng'>): string {
  const first = Math.floor(deps.rng() * 0x100000000)
    .toString(36)
    .padStart(7, '0');
  const second = Math.floor(deps.rng() * 0x100000000)
    .toString(36)
    .padStart(7, '0');
  return `${first}${second}`;
}

export function createActivity(
  deps: Pick<AppDeps, 'rng' | 'now'>,
  type: ActivityType,
  room: Pick<Room, 'roomId' | 'name'>,
): ActivityRecord {
  return {
    id: createActivityId(deps),
    type,
    roomId: room.roomId,
    roomName: room.name,
    at: deps.now(),
  };
}

// Activity is a convenience record, so a failed write must not undo the action the user took.
export async function recordActivitySafely(
  deps: Pick<AppDeps, 'repository'>,
  sub: string,
  activity: ActivityRecord,
): Promise<void> {
  try {
    await deps.repository.recordActivity(sub, activity);
  } catch (error) {
    logEvent('activity_write_failed', {
      activity: activity.type,
      roomId: activity.roomId,
      errorName: error instanceof Error ? error.name : 'UnknownError',
    });
  }
}
