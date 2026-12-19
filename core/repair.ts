import { buildForbidden } from './constraints';
import type { ExclusionPair } from './constraints';
import { findPerfectMatching, MAX_SEARCH_NODES } from './matching';
import { shuffle } from './rng';
import type { Rng } from './rng';

export class RepairImpossibleError extends Error {
  constructor(message = 'No valid repair exists for the remaining members') {
    super(message);
    this.name = 'RepairImpossibleError';
  }
}

export interface RepairInput {
  assignments: ReadonlyMap<string, string>;
  dropoutId: string;
  exclusions?: Iterable<ExclusionPair>;
  rng: Rng;
  /** Size of the re-matched pool, at least 2. Defaults to 3. */
  k?: number;
}

export interface RepairResult {
  /** New assignment without the dropout. */
  assignments: Map<string, string>;
  /** Givers whose receiver changed, in pool order. */
  changed: string[];
  /** Final re-matched pool size after widening. */
  poolSize: number;
}

/**
 * Repair the assignment after one member drops out.
 *
 * The dropout's giver is re-matched together with random other givers so the
 * giver cannot tell from their new receiver who the dropout was giving to.
 * The pool widens by one random giver at a time when no valid matching exists,
 * up to every remaining giver, which is a complete re-draw.
 */
export function repair({
  assignments,
  dropoutId,
  exclusions = [],
  rng,
  k = 3,
}: RepairInput): RepairResult {
  if (!(assignments instanceof Map)) {
    throw new TypeError('assignments must be a Map');
  }
  if (typeof rng !== 'function') {
    throw new TypeError('rng must be a function');
  }
  if (!Number.isInteger(k) || k < 2) {
    // k = 1 is the splice that leaks the dropout's receiver to their giver.
    throw new RangeError('k must be an integer of at least 2');
  }
  const old = new Map(assignments);
  validateAssignments(old);
  if (!old.has(dropoutId)) {
    throw new RangeError('dropoutId is not a member of the assignment');
  }

  const members = [...old.keys()];
  const dropoutGiver = members.find((giver) => old.get(giver) === dropoutId);
  if (!dropoutGiver) {
    throw new RangeError('assignments has no giver for the dropout');
  }
  const dropoutReceiver = old.get(dropoutId)!;
  const remaining = members.filter((member) => member !== dropoutId);
  if (remaining.length < 2) {
    throw new RepairImpossibleError('fewer than 2 members remain after the dropout');
  }

  const forbidden = buildForbidden(remaining, remainingExclusions(exclusions, dropoutId));
  const others = shuffle(
    remaining.filter((member) => member !== dropoutGiver),
    rng,
  );
  const initialPoolSize = Math.min(k, remaining.length);
  const pool = [dropoutGiver, ...others.slice(0, initialPoolSize - 1)];
  let nextToAdd = initialPoolSize;

  for (;;) {
    const targets = repairTargets(pool, dropoutGiver, dropoutReceiver, old);
    // Polynomial feasibility check for this pool size; if no matching is
    // possible, widen immediately. Any feasible pool also has a valid fallback.
    const perfect = findPerfectMatching(pool, targets, forbidden);
    if (perfect) {
      const matching =
        findMatching(pool, targets, forbidden, old, rng, true) ??
        findMatching(pool, targets, forbidden, old, rng, false) ??
        perfect;
      const next = new Map(old);
      next.delete(dropoutId);
      for (const [giver, receiver] of matching) {
        next.set(giver, receiver);
      }
      const changed = pool.filter((giver) => old.get(giver) !== next.get(giver));
      return { assignments: next, changed, poolSize: pool.length };
    }
    if (nextToAdd >= others.length) {
      throw new RepairImpossibleError();
    }
    pool.push(others[nextToAdd]);
    nextToAdd += 1;
  }
}

function validateAssignments(assignments: ReadonlyMap<string, string>): void {
  const members = new Set(assignments.keys());
  const receivers = new Set<string>();
  for (const [giver, receiver] of assignments) {
    if (!members.has(receiver)) {
      throw new RangeError('every receiver must also be a giver');
    }
    if (receiver === giver) {
      throw new RangeError('assignments must not contain self-gifts');
    }
    if (receivers.has(receiver)) {
      throw new RangeError('assignments must be one-to-one');
    }
    receivers.add(receiver);
  }
}

function isIterable(value: unknown): value is Iterable<unknown> {
  if (value === null || value === undefined) {
    return false;
  }
  return typeof (value as { [Symbol.iterator]?: unknown })[Symbol.iterator] === 'function';
}

/**
 * Exclusions of the dropout no longer apply once they leave.
 */
function remainingExclusions(exclusions: unknown, dropoutId: string): ExclusionPair[] {
  if (!isIterable(exclusions)) {
    throw new TypeError('exclusions must be an iterable of pairs');
  }
  const filtered: ExclusionPair[] = [];
  for (const pair of exclusions) {
    if (!Array.isArray(pair) || pair.length !== 2) {
      throw new TypeError('each exclusion must be a pair of member ids');
    }
    if (pair[0] !== dropoutId && pair[1] !== dropoutId) {
      filtered.push([pair[0], pair[1]]);
    }
  }
  return filtered;
}

/**
 * Targets for the pool: the dropout's receiver replaces the dropout as a target.
 */
function repairTargets(
  pool: readonly string[],
  dropoutGiver: string,
  dropoutReceiver: string,
  old: ReadonlyMap<string, string>,
): string[] {
  const targets = [dropoutReceiver];
  for (const giver of pool) {
    if (giver !== dropoutGiver) {
      targets.push(old.get(giver)!);
    }
  }
  return targets;
}

/**
 * Randomized backtracking over the pool, bounded to a fixed number of
 * visited search nodes. Returns null when no matching is found within budget.
 */
function findMatching(
  pool: readonly string[],
  targets: readonly string[],
  forbidden: Map<string, Set<string>>,
  old: ReadonlyMap<string, string>,
  rng: Rng,
  forbidTwoCycles: boolean,
): Map<string, string> | null {
  const tieOrder = shuffle(pool, rng);
  const poolSet = new Set(pool);
  const candidates = new Map(
    pool.map((giver) => [
      giver,
      shuffle(
        targets.filter((target) => !forbidden.get(giver)!.has(target)),
        rng,
      ),
    ]),
  );
  const partial = new Map<string, string>();
  const usedTargets = new Set<string>();
  const remaining = new Set(pool);
  let visitedNodes = 0;

  function isAllowed(giver: string, target: string): boolean {
    if (usedTargets.has(target)) {
      return false;
    }
    // A target may be an outside giver whose old edge is unchanged, so a
    // two-cycle can close against either a new edge or an old one.
    const targetGivesTo = poolSet.has(target) ? partial.get(target) : old.get(target);
    return !forbidTwoCycles || targetGivesTo !== giver;
  }

  function pickGiver(): string | null {
    let best: string | null = null;
    let bestCount = Number.POSITIVE_INFINITY;
    for (const giver of tieOrder) {
      if (!remaining.has(giver)) {
        continue;
      }
      let count = 0;
      for (const target of candidates.get(giver) ?? []) {
        if (isAllowed(giver, target)) {
          count += 1;
        }
      }
      if (count < bestCount) {
        bestCount = count;
        best = giver;
        if (count <= 1) {
          break;
        }
      }
    }
    return best;
  }

  function search(): boolean {
    visitedNodes += 1;
    if (visitedNodes > MAX_SEARCH_NODES) {
      return false;
    }
    if (remaining.size === 0) {
      return true;
    }
    const giver = pickGiver();
    if (giver === null) {
      return false;
    }
    remaining.delete(giver);
    for (const target of candidates.get(giver) ?? []) {
      if (!isAllowed(giver, target)) {
        continue;
      }
      partial.set(giver, target);
      usedTargets.add(target);
      if (search()) {
        return true;
      }
      partial.delete(giver);
      usedTargets.delete(target);
      if (visitedNodes > MAX_SEARCH_NODES) {
        remaining.add(giver);
        return false;
      }
    }
    remaining.add(giver);
    return false;
  }

  return search() ? partial : null;
}
