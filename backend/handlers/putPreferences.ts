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
import { encryptWithKms, preferencesContext } from '../room-state';
import type { AppDeps, Handler } from '../types';
import { validatePreferencesBody, validateRoomIdParam } from '../validation';

export function putPreferencesHandler(deps: AppDeps): Handler {
  return withHttpErrors(async (event) => {
    const sub = getCallerSub(event);
    const roomId = validateRoomIdParam(getPathParam(event, 'id'));
    const body = getJsonBody(event);

    const room = await deps.repository.getRoom(roomId);
    if (!room) {
      throw new HttpError(404, 'room_not_found', 'Room not found');
    }
    const member = await deps.repository.getMember(roomId, sub);
    if (!member) {
      throw new HttpError(403, 'not_a_member', 'Only room members can store preferences');
    }
    if (room.status !== 'open') {
      throw new HttpError(409, 'room_closed', 'Preferences are locked once the room is drawn');
    }

    const members = await deps.repository.listMembers(roomId);
    const preferences = validatePreferencesBody(
      body,
      members.map((entry) => entry.sub),
      sub,
    );

    const ciphertext = await encryptWithKms(
      deps.kms,
      preferences,
      preferencesContext(roomId, sub),
    );
    await deps.repository.putPreferences(roomId, sub, ciphertext);
    await recordActivitySafely(deps, sub, createActivity(deps, 'preferences_saved', room));
    logEvent('preferences_stored', { roomId });
    return noContentResponse();
  }, 'put_preferences');
}
