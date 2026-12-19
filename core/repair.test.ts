import test from 'node:test';
import assert from 'node:assert/strict';
import { draw } from './draw';
import type { ExclusionPair } from './constraints';
import { repair, RepairImpossibleError } from './repair';
import { createSeededRng } from './rng';
import type { Rng } from './rng';
import { assertValidAssignment, memberIds } from './assignment-assertions';

function giverOf(assignments: ReadonlyMap<string, string>, receiver: string): string {
  for (const [giver, target] of assignments) {
    if (target === receiver) {
      return giver;
    }
  }
  throw new Error('receiver not found');
}

test('repair keeps every constraint valid and changes at most poolSize givers', () => {
  const members = memberIds(10);
  const exclusions: ExclusionPair[] = [
    ['m0', 'm1'],
    ['m2', 'm3'],
    ['m4', 'm5'],
    ['m1', 'm9'],
  ];
  const base = draw({ members, exclusions, rng: createSeededRng(11) });
  for (const dropoutId of members) {
    const remaining = members.filter((member) => member !== dropoutId);
    for (let seed = 1; seed <= 5; seed += 1) {
      const result = repair({ assignments: base, dropoutId, exclusions, rng: createSeededRng(seed) });
      const dropoutGiver = giverOf(base, dropoutId);
      assert.equal(result.assignments.has(dropoutId), false);
      assert.equal(result.assignments.size, remaining.length);
      assert.ok(result.changed.length <= result.poolSize);
      assert.ok(result.changed.includes(dropoutGiver));
      assert.ok(result.poolSize >= 3 && result.poolSize <= remaining.length);
      assertValidAssignment(result.assignments, remaining, exclusions, { allowMutualSwaps: true });
      const changedSet = new Set(result.changed);
      for (const giver of remaining) {
        if (!changedSet.has(giver)) {
          assert.equal(result.assignments.get(giver), base.get(giver));
        }
      }
    }
  }
});

test('over 200 seeds the dropout giver does not always receive the dropout receiver', () => {
  const members = memberIds(10);
  const base = draw({ members, rng: createSeededRng(5) });
  const dropoutId = 'm0';
  const remaining = members.filter((member) => member !== dropoutId);
  const dropoutGiver = giverOf(base, dropoutId);
  const dropoutReceiver = base.get(dropoutId);

  let timesReceiver = 0;
  let timesOther = 0;
  for (let seed = 1; seed <= 200; seed += 1) {
    const result = repair({ assignments: base, dropoutId, rng: createSeededRng(seed) });
    assertValidAssignment(result.assignments, remaining, [], { allowMutualSwaps: true });
    assert.ok(result.changed.length <= 3);
    if (result.assignments.get(dropoutGiver) === dropoutReceiver) {
      timesReceiver += 1;
    } else {
      timesOther += 1;
    }
  }
  assert.ok(timesOther > 0, 'the dropout giver does not always receive the dropout receiver');
  assert.ok(timesReceiver > 0, 'the randomized re-match also produces the direct target at times');
  assert.ok(timesOther > 100, 'the direct target is not the dominant outcome');
});

test('dropout who was in a mutual pair can be repaired', () => {
  const base = new Map([
    ['m0', 'm1'],
    ['m1', 'm0'],
    ['m2', 'm3'],
    ['m3', 'm4'],
    ['m4', 'm5'],
    ['m5', 'm2'],
  ]);
  const remaining = ['m0', 'm2', 'm3', 'm4', 'm5'];
  for (let seed = 1; seed <= 30; seed += 1) {
    const result = repair({ assignments: base, dropoutId: 'm1', rng: createSeededRng(seed) });
    assert.ok(result.changed.includes('m0'));
    assert.notEqual(result.assignments.get('m0'), 'm0');
    assertValidAssignment(result.assignments, remaining, [], { allowMutualSwaps: true });
  }
});

test('repair widens the pool when the default pool has no valid matching', () => {
  // With seed 1 the first pool of three has no valid matching under these
  // exclusions, so repair has to widen to four givers.
  const base = new Map([
    ['M0', 'M5'],
    ['M2', 'M1'],
    ['M3', 'M2'],
    ['M5', 'M3'],
    ['M1', 'M4'],
    ['M4', 'M0'],
  ]);
  const exclusions: ExclusionPair[] = [
    ['M0', 'M1'],
    ['M0', 'M3'],
    ['M2', 'M4'],
    ['M2', 'M5'],
  ];
  const remaining = ['M0', 'M2', 'M3', 'M4', 'M5'];

  const widened = repair({ assignments: base, dropoutId: 'M1', exclusions, rng: createSeededRng(1), k: 3 });
  assert.equal(widened.poolSize, 4, 'pool grew beyond k');
  assert.ok(widened.changed.length <= widened.poolSize);
  assertValidAssignment(widened.assignments, remaining, exclusions, { allowMutualSwaps: true });

  const full = repair({ assignments: base, dropoutId: 'M1', exclusions, rng: createSeededRng(1), k: remaining.length });
  assert.equal(full.poolSize, remaining.length);
  assertValidAssignment(full.assignments, remaining, exclusions, { allowMutualSwaps: true });
});

test('exclusions involving the dropout no longer apply', () => {
  const base = new Map([
    ['m0', 'm1'],
    ['m1', 'm2'],
    ['m2', 'm3'],
    ['m3', 'm0'],
  ]);
  const exclusions: ExclusionPair[] = [
    ['m0', 'm1'],
    ['m1', 'm3'],
  ];
  const result = repair({ assignments: base, dropoutId: 'm1', exclusions, rng: createSeededRng(4) });
  assertValidAssignment(result.assignments, ['m0', 'm2', 'm3'], [], { allowMutualSwaps: true });
});

test('impossible repair raises RepairImpossibleError', () => {
  const two = new Map([
    ['a', 'b'],
    ['b', 'a'],
  ]);
  assert.throws(
    () => repair({ assignments: two, dropoutId: 'a', rng: createSeededRng(1) }),
    RepairImpossibleError,
  );

  const three = new Map([
    ['a', 'b'],
    ['b', 'c'],
    ['c', 'a'],
  ]);
  assert.throws(
    () => repair({ assignments: three, dropoutId: 'a', exclusions: [['b', 'c']] as ExclusionPair[], rng: createSeededRng(1) }),
    RepairImpossibleError,
  );
});

test('invalid repair input is rejected', () => {
  const valid = new Map([
    ['a', 'b'],
    ['b', 'c'],
    ['c', 'a'],
  ]);
  assert.throws(() => repair({ assignments: valid, dropoutId: 'a', k: 1, rng: createSeededRng(1) }), RangeError);
  assert.throws(() => repair({ assignments: valid, dropoutId: 'a', k: 2.5, rng: createSeededRng(1) }), RangeError);
  assert.throws(() => repair({ assignments: valid, dropoutId: 'z', rng: createSeededRng(1) }), RangeError);
  assert.throws(
    () => repair({ assignments: new Map([['a', 'a'], ['b', 'b']]), dropoutId: 'a', rng: createSeededRng(1) }),
    RangeError,
  );
  assert.throws(() => repair({ assignments: valid, dropoutId: 'a', rng: 'nope' as unknown as Rng }), TypeError);
});

test('repair is deterministic for a fixed seed', () => {
  const members = memberIds(9);
  const base = draw({ members, rng: createSeededRng(9) });
  const first = repair({ assignments: base, dropoutId: 'm4', rng: createSeededRng(21) });
  const second = repair({ assignments: base, dropoutId: 'm4', rng: createSeededRng(21) });
  assert.deepEqual([...first.assignments], [...second.assignments]);
  assert.deepEqual(first.changed, second.changed);
});

test('adversarial repair graphs stay bounded', { timeout: 5000 }, () => {
  const members = memberIds(30);
  const base = draw({ members, rng: createSeededRng(7) });
  const remaining = members.filter((member) => member !== 'm0');
  const dropoutGiver = [...base.entries()].find(([, receiver]) => receiver === 'm0')![0];
  const blocked: ExclusionPair[] = remaining
    .filter((member) => member !== dropoutGiver)
    .map((member) => [dropoutGiver, member] as ExclusionPair);
  const seeded = createSeededRng(19);
  let calls = 0;
  const rng: Rng = () => {
    calls += 1;
    return seeded();
  };
  assert.throws(
    () => repair({ assignments: base, dropoutId: 'm0', exclusions: blocked, rng }),
    RepairImpossibleError,
  );
  assert.ok(calls < 1000, 'infeasible pools are rejected before randomized search');

  // A dense but feasible symmetric graph: every member may give only to its
  // six cyclic neighbours.
  const denseExclusions: ExclusionPair[] = [];
  for (let a = 0; a < members.length; a += 1) {
    for (let b = a + 1; b < members.length; b += 1) {
      const distance = Math.min(b - a, members.length - (b - a));
      if (distance > 3) {
        denseExclusions.push([members[a], members[b]]);
      }
    }
  }
  const denseBase = draw({ members, exclusions: denseExclusions, rng: createSeededRng(31) });
  for (let seed = 1; seed <= 10; seed += 1) {
    const result = repair({
      assignments: denseBase,
      dropoutId: 'm0',
      exclusions: denseExclusions,
      rng: createSeededRng(seed),
    });
    assertValidAssignment(result.assignments, remaining, denseExclusions, {
      allowMutualSwaps: true,
    });
    assert.ok(result.changed.length <= result.poolSize);
  }
});
