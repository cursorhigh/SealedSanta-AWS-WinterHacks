import { getCallerSub, getJsonBody, jsonResponse, withHttpErrors } from '../http';
import { logEvent } from '../log';
import { buildRoomView } from '../room-state';
import type { AppDeps, Handler, Member, Room } from '../types';
import {
  assertAllowedFields,
  isValidRoomId,
  validateBudget,
  validateDisplayName,
  validateRoomName,
} from '../validation';

export function createRoomHandler(deps: AppDeps): Handler {
  return withHttpErrors(async (event) => {
    const sub = getCallerSub(event);
    const body = getJsonBody(event);
    assertAllowedFields(body, ['name', 'budget', 'displayName'], ['name', 'displayName']);
    const name = validateRoomName(body.name);
    const budget = validateBudget(body.budget);
    const displayName = validateDisplayName(body.displayName);

    const roomId = deps.generateRoomId();
    if (!isValidRoomId(roomId)) {
      throw new Error('Generated room id is not 22 base64url characters');
    }
    const createdAt = deps.now();
    const room: Room = {
      roomId,
      name,
      budget,
      organizerSub: sub,
      status: 'open',
      version: 0,
      memberCount: 1,
      createdAt,
      inputRevision: 0,
    };
    const member: Member = { sub, displayName, joinedAt: createdAt };

    await deps.repository.createRoom(room, member);
    logEvent('room_created', { roomId });

    const bundle = await deps.repository.getRoomBundle(roomId);
    if (!bundle) {
      throw new Error('Room was not stored');
    }
    return jsonResponse(201, buildRoomView(bundle));
  }, 'create_room');
}
