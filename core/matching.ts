/**
 * Deterministic node budget for randomized backtracking searches. A search
 * that exhausts this budget returns no result so callers can fall back to the
 * polynomial matching below instead of running until the Lambda timeout.
 */
export const MAX_SEARCH_NODES = 100_000;

/**
 * Find one perfect matching in the allowed giver-to-target graph with Kuhn's
 * augmenting-path algorithm. Runs in polynomial time and is used both as a
 * feasibility check and as the fallback when a bounded randomized search
 * exhausts its node budget.
 */
export function findPerfectMatching(
  givers: readonly string[],
  targets: readonly string[],
  forbidden: ReadonlyMap<string, ReadonlySet<string>>,
): Map<string, string> | null {
  if (givers.length !== targets.length) {
    return null;
  }
  const allowed = new Map<string, string[]>();
  for (const giver of givers) {
    const forbiddenForGiver = forbidden.get(giver);
    allowed.set(
      giver,
      targets.filter((target) => !forbiddenForGiver?.has(target)),
    );
  }
  const targetOwners = new Map<string, string>();
  for (const giver of givers) {
    if (!augment(giver, allowed, targetOwners, new Set<string>())) {
      return null;
    }
  }
  const matching = new Map<string, string>();
  for (const [target, giver] of targetOwners) {
    matching.set(giver, target);
  }
  return matching;
}

function augment(
  giver: string,
  allowed: ReadonlyMap<string, readonly string[]>,
  targetOwners: Map<string, string>,
  visited: Set<string>,
): boolean {
  for (const target of allowed.get(giver) ?? []) {
    if (visited.has(target)) {
      continue;
    }
    visited.add(target);
    const owner = targetOwners.get(target);
    if (owner === undefined || augment(owner, allowed, targetOwners, visited)) {
      targetOwners.set(target, giver);
      return true;
    }
  }
  return false;
}
