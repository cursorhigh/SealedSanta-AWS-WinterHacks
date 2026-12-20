import { createActivityId } from '../account';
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
import {
  assertAllowedFields,
  validateRoomIdParam,
  validateVersion,
} from '../validation';

export function recordUnlockHandler(deps: AppDeps): Handler {
  return withHttpErrors(async (event) => {
    const sub = getCallerSub(event);
    const roomId = validateRoomIdParam(getPathParam(event, 'id'));
    const body = getJsonBody(event);
    assertAllowedFields(body, ['version']);
    const version = validateVersion(body.version);

    const bundle = await deps.repository.getRoomBundle(roomId);
    if (!bundle) {
      throw new HttpError(404, 'room_not_found', 'Room not found');
    }
    if (!bundle.members.some((member) => member.sub === sub)) {
      throw new HttpError(403, 'not_a_member', 'Only room members can record an unlock');
    }
    if (bundle.room.status !== 'drawn') {
      throw new HttpError(409, 'not_drawn', 'Results are available after the draw');
    }
    const storedEnvelope = bundle.envelopes.get(sub);
    if (!storedEnvelope) {
      throw new HttpError(404, 'result_not_ready', 'No result is stored for this member');
    }
    if (storedEnvelope.version !== version) {
      throw new HttpError(409, 'version_mismatch', 'Your match changed. Open it again first');
    }

    await deps.repository.recordUnlock({
      sub,
      roomId,
      roomName: bundle.room.name,
      version,
      at: deps.now(),
      activityId: createActivityId(deps),
    });
    logEvent('result_unlocked', { roomId, version });
    return noContentResponse();
  }, 'record_unlock');
}
