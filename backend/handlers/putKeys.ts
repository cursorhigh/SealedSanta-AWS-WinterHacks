import { createActivity, recordActivitySafely } from '../account';
import { HttpError } from '../errors';
import {
  getCallerSub,
  getJsonBody,
  getPathParam,
  noContentResponse,
  withHttpErrors,
} from '../http';
import { logEvent } from '../log';
import type { AppDeps, Handler } from '../types';
import { validateKeysBody, validateRoomIdParam } from '../validation';

export function putKeysHandler(deps: AppDeps): Handler {
  return withHttpErrors(async (event) => {
    const sub = getCallerSub(event);
    const roomId = validateRoomIdParam(getPathParam(event, 'id'));
    const body = getJsonBody(event);
    const keys = validateKeysBody(body);

    const room = await deps.repository.getRoom(roomId);
    if (!room) {
      throw new HttpError(404, 'room_not_found', 'Room not found');
    }
    const member = await deps.repository.getMember(roomId, sub);
    if (!member) {
      throw new HttpError(403, 'not_a_member', 'Only room members can store keys');
    }
    if (room.status !== 'open') {
      throw new HttpError(409, 'room_closed', 'Keys are locked once the room is drawn');
    }

    await deps.repository.putKeys(roomId, sub, keys);
    await recordActivitySafely(deps, sub, createActivity(deps, 'keys_saved', room));
    logEvent('keys_stored', { roomId });
    return noContentResponse();
  }, 'put_keys');
}
