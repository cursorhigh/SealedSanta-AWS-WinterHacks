import assert from 'node:assert/strict';
import type { ExclusionPair } from './constraints';

export function memberIds(count: number): string[] {
  return Array.from({ length: count }, (_, index) => `m${index}`);
}

/**
 * Assert the assignment is a valid permutation for the given members.
 */
export function assertValidAssignment(
  assignment: ReadonlyMap<string, string>,
  members: readonly string[],
  exclusions: readonly ExclusionPair[] = [],
  options: { allowMutualSwaps?: boolean } = {},
): void {
  const { allowMutualSwaps = false } = options;
  const memberSet = new Set(members);
  assert.equal(assignment.size, members.length, 'assignment covers every member');
  for (const giver of members) {
    const receiver = assignment.get(giver);
    assert.ok(receiver !== undefined && memberSet.has(receiver), `${giver} has a receiver in the room`);
    assert.notEqual(receiver, giver, `${giver} does not give to themselves`);
  }
  assert.equal(new Set(assignment.values()).size, members.length, 'every member receives exactly one gift');
  for (const [a, b] of exclusions) {
    if (!memberSet.has(a) || !memberSet.has(b)) {
      continue;
    }
    assert.notEqual(assignment.get(a), b, `${a} does not give to excluded ${b}`);
    assert.notEqual(assignment.get(b), a, `${b} does not give to excluded ${a}`);
  }
  if (!allowMutualSwaps) {
    for (const [giver, receiver] of assignment) {
      assert.notEqual(assignment.get(receiver), giver, `${giver} and ${receiver} are not a mutual swap`);
    }
  }
}
