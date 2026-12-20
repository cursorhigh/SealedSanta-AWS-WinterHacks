import { ConditionalCheckFailedError, HttpError } from '../errors';
import { getCallerSub, getJsonBody, getPathParam, jsonResponse, withHttpErrors } from '../http';
import { logEvent } from '../log';
import { buildRoomView } from '../room-state';
import type { AppDeps, Handler, Member } from '../types';
import {
  MAX_MEMBERS,
  assertAllowedFields,
  validateDisplayName,
  validateRoomIdParam,
} from '../validation';

export function joinRoomHandler(deps: AppDeps): Handler {
  return withHttpErrors(async (event) => {
    const sub = getCallerSub(event);
    const roomId = validateRoomIdParam(getPathParam(event, 'id'));
    const body = getJsonBody(event);
    assertAllowedFields(body, ['displayName']);
    const displayName = validateDisplayName(body.displayName);

    const room = await deps.repository.getRoom(roomId);
    if (!room) {
      throw new HttpError(404, 'room_not_found', 'Room not found');
    }

    const existing = await deps.repository.getMember(roomId, sub);
    if (!existing) {
      if (room.status !== 'open') {
        throw new HttpError(409, 'room_closed', 'This room is closed for joining');
      }
      if (room.memberCount >= MAX_MEMBERS) {
        throw new HttpError(409, 'room_full', `A room holds at most ${MAX_MEMBERS} members`);
      }
      const member: Member = { sub, displayName, joinedAt: deps.now() };
      try {
        await deps.repository.joinRoom(roomId, member, MAX_MEMBERS, room.name);
        logEvent('member_joined', { roomId });
      } catch (error) {
        if (!(error instanceof ConditionalCheckFailedError)) {
          throw error;
        }
        // A concurrent duplicate join may have stored this member first; if so
        // the call is idempotent, otherwise the room really changed (closed or full).
        const concurrentMember = await deps.repository.getMember(roomId, sub);
        if (!concurrentMember) {
          throw error;
        }
      }
    }

    const bundle = await deps.repository.getRoomBundle(roomId);
    if (!bundle) {
      throw new HttpError(404, 'room_not_found', 'Room not found');
    }
    return jsonResponse(200, buildRoomView(bundle));
  }, 'join_room');
}
