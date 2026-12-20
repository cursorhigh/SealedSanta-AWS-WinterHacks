import { draw, NoValidDrawError } from '../../core/draw';
import { sealEnvelope } from '../../crypto/envelope';
import { createActivity, recordActivitySafely } from '../account';
import { HttpError } from '../errors';
import { getCallerSub, getPathParam, jsonResponse, withHttpErrors } from '../http';
import { logEvent } from '../log';
import {
  assignmentContext,
  collectExclusions,
  encodeAssignment,
  encryptWithKms,
  loadPreferences,
} from '../room-state';
import type { AppDeps, EnvelopeInput, Handler } from '../types';
import { validateRoomIdParam } from '../validation';

export function drawHandler(deps: AppDeps): Handler {
  return withHttpErrors(async (event) => {
    const sub = getCallerSub(event);
    const roomId = validateRoomIdParam(getPathParam(event, 'id'));

    const bundle = await deps.repository.getRoomBundle(roomId);
    if (!bundle) {
      throw new HttpError(404, 'room_not_found', 'Room not found');
    }
    const room = bundle.room;
    if (room.organizerSub !== sub) {
      throw new HttpError(403, 'organizer_only', 'Only the organizer can draw');
    }
    if (room.status !== 'open') {
      throw new HttpError(409, 'already_drawn', 'This room has already been drawn');
    }

    const members = bundle.members;
    if (members.length < 2) {
      throw new HttpError(409, 'not_enough_members', 'A draw needs at least two members');
    }
    if (members.some((member) => !bundle.keys.has(member.sub))) {
      throw new HttpError(409, 'keys_missing', 'Every member must store keys before the draw');
    }

    const preferences = await loadPreferences(
      deps.kms,
      roomId,
      members,
      bundle.preferences,
    );
    const exclusions = collectExclusions(members, preferences);

    let assignment: ReturnType<typeof draw>;
    try {
      assignment = draw({ members: members.map((member) => member.sub), exclusions, rng: deps.rng });
    } catch (error) {
      if (error instanceof NoValidDrawError) {
        throw new HttpError(
          409,
          'no_valid_draw',
          'No valid draw exists for these members and exclusions',
        );
      }
      throw error;
    }

    const assignmentCiphertext = await encryptWithKms(
      deps.kms,
      encodeAssignment(assignment),
      assignmentContext(roomId),
    );

    const envelopes: EnvelopeInput[] = [];
    for (const member of members) {
      const receiverSub = assignment.get(member.sub);
      if (receiverSub === undefined) {
        throw new Error('Draw returned an incomplete assignment');
      }
      const receiver = members.find((entry) => entry.sub === receiverSub);
      if (!receiver) {
        throw new Error('Draw returned an unknown receiver');
      }
      const keys = bundle.keys.get(member.sub);
      if (!keys) {
        throw new Error('Draw is missing member keys');
      }
      const receiverPreferences = preferences.get(receiverSub);
      if (!receiverPreferences) {
        throw new Error('Draw is missing receiver preferences');
      }
      const envelope = await sealEnvelope(
        {
          receiverName: receiver.displayName,
          wishlist: receiverPreferences.wishlist,
          budget: room.budget,
          version: 1,
        },
        keys.publicKeyJwk,
        { roomId, giverSub: member.sub, version: 1 },
      );
      envelopes.push({ sub: member.sub, envelope, version: 1 });
    }

    await deps.repository.commitDraw({
      roomId,
      expectedMemberCount: members.length,
      expectedInputRevision: room.inputRevision,
      assignmentCiphertext,
      envelopes,
    });
    await recordActivitySafely(deps, sub, createActivity(deps, 'draw_completed', room));
    logEvent('draw_completed', { roomId, version: 1 });
    return jsonResponse(200, { version: 1 });
  }, 'draw');
}
