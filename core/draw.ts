import { buildForbidden, validateMembers } from './constraints';
import type { ExclusionPair } from './constraints';
import { findPerfectMatching, MAX_SEARCH_NODES } from './matching';
import { shuffle } from './rng';
import type { Rng } from './rng';

export class NoValidDrawError extends Error {
  constructor(message = 'No valid draw exists for these members and exclusions') {
    super(message);
    this.name = 'NoValidDrawError';
  }
}

export interface DrawInput {
  members: readonly string[];
  exclusions?: Iterable<ExclusionPair>;
  rng: Rng;
}

/**
 * Assign one receiver to every giver.
 *
 * Hard constraints: no self-gifts and no excluded pairs (exclusions are
 * symmetric). Soft constraint: mutual swaps are avoided when any valid
 * assignment without them exists.
 */
export function draw({ members, exclusions = [], rng }: DrawInput): Map<string, string> {
  const ids = validateMembers(members);
  if (typeof rng !== 'function') {
    throw new TypeError('rng must be a function');
  }
  const forbidden = buildForbidden(ids, exclusions);

  // Polynomial feasibility check: infeasible inputs fail before any search,
  // and the matching is a valid fallback if a randomized search hits its budget.
  const perfect = findPerfectMatching(ids, ids, forbidden);
  if (!perfect) {
    throw new NoValidDrawError();
  }

  // Two passes make "avoid mutual swaps when possible" exact: the second
  // pass runs only when no swap-free assignment exists.
  const withoutSwaps = findAssignment(ids, forbidden, rng, true);
  if (withoutSwaps) {
    return withoutSwaps;
  }
  const withSwaps = findAssignment(ids, forbidden, rng, false);
  return withSwaps ?? perfect;
}

/**
 * Randomized backtracking with a minimum-remaining-values heuristic, bounded
 * to a fixed number of visited search nodes. Assigning the most constrained
 * giver first keeps near-unique dense graphs within budget.
 */
function findAssignment(
  members: readonly string[],
  forbidden: Map<string, Set<string>>,
  rng: Rng,
  forbidTwoCycles: boolean,
): Map<string, string> | null {
  const tieOrder = shuffle(members, rng);
  const candidates = new Map(
    members.map((giver) => [
      giver,
      shuffle(
        members.filter((receiver) => !forbidden.get(giver)!.has(receiver)),
        rng,
      ),
    ]),
  );
  const assigned = new Map<string, string>();
  const usedReceivers = new Set<string>();
  const remaining = new Set(members);
  let visitedNodes = 0;

  function isAllowed(giver: string, receiver: string): boolean {
    if (usedReceivers.has(receiver)) {
      return false;
    }
    // A two-cycle exists when the receiver already gave to this giver, or
    // will be blocked from doing so when their turn comes.
    return !forbidTwoCycles || assigned.get(receiver) !== giver;
  }

  function pickGiver(): string | null {
    let best: string | null = null;
    let bestCount = Number.POSITIVE_INFINITY;
    for (const giver of tieOrder) {
      if (!remaining.has(giver)) {
        continue;
      }
      let count = 0;
      for (const receiver of candidates.get(giver) ?? []) {
        if (isAllowed(giver, receiver)) {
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
    for (const receiver of candidates.get(giver) ?? []) {
      if (!isAllowed(giver, receiver)) {
        continue;
      }
      assigned.set(giver, receiver);
      usedReceivers.add(receiver);
      if (search()) {
        return true;
      }
      assigned.delete(giver);
      usedReceivers.delete(receiver);
      if (visitedNodes > MAX_SEARCH_NODES) {
        remaining.add(giver);
        return false;
      }
    }
    remaining.add(giver);
    return false;
  }

  return search() ? assigned : null;
}
