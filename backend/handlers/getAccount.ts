import { ACCOUNT_ACTIVITY_LIMIT } from '../account';
import { getCallerEmail, getCallerSub, jsonResponse, withHttpErrors } from '../http';
import { logEvent } from '../log';
import type { AppDeps, Handler, RoomRole } from '../types';

const ACCOUNT_ROOM_LIMIT = 100;

export function getAccountHandler(deps: AppDeps): Handler {
  return withHttpErrors(async (event) => {
    const sub = getCallerSub(event);
    const email = getCallerEmail(event);

    const [memberships, profile, activity] = await Promise.all([
      deps.repository.listUserRooms(sub),
      deps.repository.getAccountProfile(sub),
      deps.repository.listActivity(sub, ACCOUNT_ACTIVITY_LIMIT),
    ]);

    const rooms = [];
    for (const membership of memberships.slice(0, ACCOUNT_ROOM_LIMIT)) {
      const room = await deps.repository.getRoom(membership.roomId);
      if (!room) {
        continue;
      }
      const role: RoomRole = room.organizerSub === sub ? 'host' : 'member';
      rooms.push({
        roomId: room.roomId,
        name: room.name,
        role,
        status: room.status,
        budget: room.budget,
        memberCount: room.memberCount,
        version: room.version,
        joinedAt: membership.joinedAt,
      });
    }
    rooms.sort((a, b) => {
      if (a.joinedAt !== b.joinedAt) {
        return a.joinedAt < b.joinedAt ? 1 : -1;
      }
      return a.roomId < b.roomId ? 1 : -1;
    });

    logEvent('account_read');
    return jsonResponse(200, {
      account: {
        sub,
        email,
        lastUnlockAt: profile.lastUnlockAt,
        lastUnlockRoomId: profile.lastUnlockRoomId,
        lastUnlockRoomName: profile.lastUnlockRoomName,
      },
      rooms,
      activity,
    });
  }, 'get_account');
}
