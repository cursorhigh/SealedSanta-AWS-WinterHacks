import { RepairImpossibleError, repair } from '../../core/repair';
import { sealEnvelope } from '../../crypto/envelope';
import { createActivity, recordActivitySafely } from '../account';
import { HttpError } from '../errors';
import { getCallerSub, getPathParam, jsonResponse, withHttpErrors } from '../http';
import { logEvent } from '../log';
import {
  assignmentContext,
  collectExclusions,
  decryptAssignment,
  encodeAssignment,
  encryptWithKms,
  loadPreferences,
} from '../room-state';
import type { AppDeps, EnvelopeInput, Handler } from '../types';
import { validateMemberIdParam, validateRoomIdParam } from '../validation';

export function dropMemberHandler(deps: AppDeps): Handler {
  return withHttpErrors(async (event) => {
    const sub = getCallerSub(event);
    const roomId = validateRoomIdParam(getPathParam(event, 'id'));
    const targetSub = validateMemberIdParam(getPathParam(event, 'sub'));

    const bundle = await deps.repository.getRoomBundle(roomId);
    if (!bundle) {
      throw new HttpError(404, 'room_not_found', 'Room not found');
    }
    const room = bundle.room;
    if (room.organizerSub !== sub) {
      throw new HttpError(403, 'organizer_only', 'Only the organizer can drop members');
    }
    if (room.status !== 'drawn') {
      throw new HttpError(409, 'not_drawn', 'Members can only be dropped after the draw');
    }
    if (targetSub === sub) {
      throw new HttpError(400, 'cannot_drop_organizer', 'The organizer cannot drop themselves');
    }
    if (!bundle.members.some((member) => member.sub === targetSub)) {
      throw new HttpError(404, 'member_not_found', 'Member not found');
    }
    const remaining = bundle.members.filter((member) => member.sub !== targetSub);
    if (remaining.length < 2) {
      throw new HttpError(409, 'repair_impossible', 'At least two members must remain');
    }
    if (!bundle.assignment) {
      throw new Error('Drawn room is missing its assignment');
    }

    const current = await decryptAssignment(deps.kms, roomId, bundle.assignment.ciphertext);
    const preferences = await loadPreferences(deps.kms, roomId, remaining, bundle.preferences);
    const exclusions = collectExclusions(remaining, preferences);

    let outcome: ReturnType<typeof repair>;
    try {
      outcome = repair({
        assignments: current,
        dropoutId: targetSub,
        exclusions,
        rng: deps.rng,
        k: 3,
      });
    } catch (error) {
      if (error instanceof RepairImpossibleError) {
        throw new HttpError(
          409,
          'repair_impossible',
          'No valid repair exists for the remaining members',
        );
      }
      throw error;
    }

    const newVersion = room.version + 1;
    const assignmentCiphertext = await encryptWithKms(
      deps.kms,
      encodeAssignment(outcome.assignments),
      assignmentContext(roomId),
    );

    const envelopes: EnvelopeInput[] = [];
    for (const giverSub of outcome.changed) {
      const receiverSub = outcome.assignments.get(giverSub);
      if (receiverSub === undefined) {
        throw new Error('Repair returned an incomplete assignment');
      }
      const receiver = remaining.find((member) => member.sub === receiverSub);
      if (!receiver) {
        throw new Error('Repair returned an unknown receiver');
      }
      const keys = bundle.keys.get(giverSub);
      if (!keys) {
        throw new Error('Repair is missing member keys');
      }
      const receiverPreferences = preferences.get(receiverSub);
      if (!receiverPreferences) {
        throw new Error('Repair is missing receiver preferences');
      }
      const envelope = await sealEnvelope(
        {
          receiverName: receiver.displayName,
          wishlist: receiverPreferences.wishlist,
          budget: room.budget,
          version: newVersion,
        },
        keys.publicKeyJwk,
        { roomId, giverSub, version: newVersion },
      );
      envelopes.push({ sub: giverSub, envelope, version: newVersion });
    }

    await deps.repository.commitRepair({
      roomId,
      expectedVersion: room.version,
      expectedInputRevision: room.inputRevision,
      newVersion,
      assignmentCiphertext,
      envelopes,
      removedSub: targetSub,
      remainingCount: remaining.length,
    });
    await recordActivitySafely(deps, sub, createActivity(deps, 'member_dropped', room));
    await recordActivitySafely(
      deps,
      targetSub,
      createActivity(deps, 'removed_from_room', room),
    );
    logEvent('member_dropped', { roomId, version: newVersion });
    return jsonResponse(200, { version: newVersion });
  }, 'drop_member');
}
