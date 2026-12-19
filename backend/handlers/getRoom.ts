import { HttpError } from '../errors';
import { getCallerSub, getPathParam, jsonResponse, withHttpErrors } from '../http';
import { buildRoomView } from '../room-state';
import type { AppDeps, Handler } from '../types';
import { validateRoomIdParam } from '../validation';

export function getRoomHandler(deps: AppDeps): Handler {
  return withHttpErrors(async (event) => {
    const sub = getCallerSub(event);
    const roomId = validateRoomIdParam(getPathParam(event, 'id'));

    const room = await deps.repository.getRoom(roomId);
    if (!room) {
      throw new HttpError(404, 'room_not_found', 'Room not found');
    }
    const member = await deps.repository.getMember(roomId, sub);
    if (!member) {
      throw new HttpError(403, 'not_a_member', 'Only room members can view this room');
    }

    const bundle = await deps.repository.getRoomBundle(roomId);
    if (!bundle) {
      throw new HttpError(404, 'room_not_found', 'Room not found');
    }
    return jsonResponse(200, buildRoomView(bundle));
  }, 'get_room');
}
