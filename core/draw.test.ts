import test from 'node:test';
import assert from 'node:assert/strict';
import { draw, NoValidDrawError } from './draw';
import type { ExclusionPair } from './constraints';
import { createSeededRng } from './rng';
import type { Rng } from './rng';
import { assertValidAssignment, memberIds } from './assignment-assertions';

test('n=2 produces the only possible swap', () => {
  const members = memberIds(2);
  const result = draw({ members, rng: createSeededRng(1) });
  assert.notEqual(result.get('m0'), 'm0');
  assert.equal(result.get('m0'), 'm1');
  assert.equal(result.get('m1'), 'm0');
});

test('n=3 is valid and swap-free', () => {
  const members = memberIds(3);
  for (let seed = 1; seed <= 20; seed += 1) {
    const result = draw({ members, rng: createSeededRng(seed) });
    assertValidAssignment(result, members);
  }
});

test('n=5 and n=20 are valid and swap-free across seeds', () => {
  for (const size of [5, 20]) {
    const members = memberIds(size);
    for (let seed = 1; seed <= 30; seed += 1) {
      const result = draw({ members, rng: createSeededRng(seed) });
      assertValidAssignment(result, members);
    }
  }
});

test('heavy exclusions still find a valid assignment', () => {
  const size = 8;
  const members = memberIds(size);
  const exclusions: ExclusionPair[] = [];
  for (let i = 0; i < size; i += 1) {
    exclusions.push([members[i], members[(i + 1) % size]]);
  }
  for (let seed = 1; seed <= 30; seed += 1) {
    const result = draw({ members, exclusions, rng: createSeededRng(seed) });
    assertValidAssignment(result, members, exclusions);
  }
});

test('a mutual swap is returned only when no swap-free assignment exists', () => {
  const members = ['a', 'b', 'c', 'd'];
  const exclusions: ExclusionPair[] = [
    ['a', 'c'],
    ['a', 'd'],
    ['b', 'c'],
    ['b', 'd'],
  ];
  const result = draw({ members, exclusions, rng: createSeededRng(3) });
  assert.equal(result.get('a'), 'b');
  assert.equal(result.get('b'), 'a');
  assert.equal(result.get('c'), 'd');
  assert.equal(result.get('d'), 'c');
});

test('impossible constraints raise NoValidDrawError', () => {
  assert.throws(
    () => draw({ members: ['a', 'b'], exclusions: [['a', 'b']] as ExclusionPair[], rng: createSeededRng(1) }),
    NoValidDrawError,
  );
  const members = ['a', 'b', 'c'];
  const allPairs: ExclusionPair[] = [
    ['a', 'b'],
    ['a', 'c'],
    ['b', 'c'],
  ];
  assert.throws(
    () => draw({ members, exclusions: allPairs, rng: createSeededRng(1) }),
    NoValidDrawError,
  );
});

test('invalid input is rejected', () => {
  assert.throws(() => draw({ members: ['a'], rng: createSeededRng(1) }), RangeError);
  assert.throws(() => draw({ members: ['a', 'a'], rng: createSeededRng(1) }), RangeError);
  assert.throws(
    () => draw({ members: ['a', 'b'], exclusions: [['a', 'z']] as ExclusionPair[], rng: createSeededRng(1) }),
    RangeError,
  );
  assert.throws(() => draw({ members: ['a', 'b'], rng: () => 1 }), RangeError);
  assert.throws(() => draw({ members: ['a', 'b'], rng: 'nope' as unknown as Rng }), TypeError);
});

test('same seed gives the same draw and different seeds vary', () => {
  const members = memberIds(8);
  const first = draw({ members, rng: createSeededRng(42) });
  const second = draw({ members, rng: createSeededRng(42) });
  assert.deepEqual([...first], [...second]);
  const outcomes = new Set();
  for (let seed = 1; seed <= 20; seed += 1) {
    outcomes.add(JSON.stringify([...draw({ members, rng: createSeededRng(seed) })]));
  }
  assert.ok(outcomes.size > 1, 'draw depends on the rng');
});

test('adversarial infeasible graphs fail without randomized search', { timeout: 5000 }, () => {
  const members = memberIds(30);
  const allExcluded: ExclusionPair[] = [];
  for (let index = 1; index < members.length; index += 1) {
    allExcluded.push([members[0], members[index]]);
  }
  const seeded = createSeededRng(17);
  let calls = 0;
  const rng: Rng = () => {
    calls += 1;
    return seeded();
  };
  assert.throws(() => draw({ members, exclusions: allExcluded, rng }), NoValidDrawError);
  assert.equal(calls, 0, 'infeasible input is rejected before the randomized search');

  // Hall violation: four givers can only reach three targets.
  const hallExclusions: ExclusionPair[] = [];
  for (let index = 0; index < 4; index += 1) {
    for (let other = 4; other < members.length; other += 1) {
      hallExclusions.push([members[index], members[other]]);
    }
  }
  for (let index = 0; index < 3; index += 1) {
    hallExclusions.push([members[index], members[3]]);
  }
  assert.throws(
    () => draw({ members, exclusions: hallExclusions, rng: createSeededRng(1) }),
    NoValidDrawError,
  );
});

test('dense near-unique constraints at n=30 stay bounded', { timeout: 5000 }, () => {
  const members = memberIds(30);
  const exclusions: ExclusionPair[] = [];
  for (let a = 0; a < members.length; a += 1) {
    for (let b = a + 1; b < members.length; b += 1) {
      const distance = Math.min(b - a, members.length - (b - a));
      if (distance > 2) {
        exclusions.push([members[a], members[b]]);
      }
    }
  }
  for (let seed = 1; seed <= 10; seed += 1) {
    const result = draw({ members, exclusions, rng: createSeededRng(seed) });
    assertValidAssignment(result, members, exclusions);
  }
});
