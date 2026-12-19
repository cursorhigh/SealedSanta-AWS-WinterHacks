import { HttpError } from '../errors';
import { getCallerSub, getPathParam, jsonResponse, withHttpErrors } from '../http';
import { logEvent } from '../log';
import type { AppDeps, Handler } from '../types';
import { validateRoomIdParam } from '../validation';

export function getResultHandler(deps: AppDeps): Handler {
  return withHttpErrors(async (event) => {
    const sub = getCallerSub(event);
    const roomId = validateRoomIdParam(getPathParam(event, 'id'));

    const bundle = await deps.repository.getRoomBundle(roomId);
    if (!bundle) {
      throw new HttpError(404, 'room_not_found', 'Room not found');
    }
    const room = bundle.room;
    if (!bundle.members.some((member) => member.sub === sub)) {
      throw new HttpError(403, 'not_a_member', 'Only room members can read results');
    }
    if (room.status !== 'drawn') {
      throw new HttpError(409, 'not_drawn', 'Results are available after the draw');
    }

    const keys = bundle.keys.get(sub);
    const storedEnvelope = bundle.envelopes.get(sub);
    if (!keys || !storedEnvelope) {
      throw new HttpError(404, 'result_not_ready', 'No result is stored for this member');
    }

    logEvent('result_read', { roomId });
    return jsonResponse(200, {
      envelope: storedEnvelope.envelope,
      wrappedPrivateKey: keys.wrappedPrivateKey,
      version: storedEnvelope.version,
    });
  }, 'get_result');
}
