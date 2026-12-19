/**
 * Validation and constraint helpers shared by draw and repair.
 */
export type ExclusionPair = readonly [string, string];

function isIterable(value: unknown): value is Iterable<unknown> {
  if (value === null || value === undefined) {
    return false;
  }
  return typeof (value as { [Symbol.iterator]?: unknown })[Symbol.iterator] === 'function';
}

/**
 * Validate a member list and return it as a set-friendly array.
 */
export function validateMembers(members: unknown): string[] {
  if (!Array.isArray(members)) {
    throw new TypeError('members must be an array of ids');
  }
  if (members.length < 2) {
    throw new RangeError('at least 2 members are required');
  }
  const seen = new Set<string>();
  const result: string[] = [];
  for (const member of members) {
    if (typeof member !== 'string' || member.length === 0) {
      throw new TypeError('each member id must be a non-empty string');
    }
    if (seen.has(member)) {
      throw new RangeError(`duplicate member id: ${member}`);
    }
    seen.add(member);
    result.push(member);
  }
  return result;
}

/**
 * Validate exclusion pairs and build the symmetric forbidden table.
 * Every giver is always forbidden from receiving themselves.
 */
export function buildForbidden(members: readonly string[], exclusions: unknown): Map<string, Set<string>> {
  if (!isIterable(exclusions)) {
    throw new TypeError('exclusions must be an iterable of pairs');
  }
  const memberSet = new Set(members);
  const forbidden = new Map(members.map((member) => [member, new Set([member])]));
  for (const pair of exclusions) {
    if (!Array.isArray(pair) || pair.length !== 2) {
      throw new TypeError('each exclusion must be a pair of member ids');
    }
    const [a, b] = pair;
    if (typeof a !== 'string' || typeof b !== 'string') {
      throw new TypeError('each exclusion must be a pair of member ids');
    }
    if (!memberSet.has(a) || !memberSet.has(b)) {
      throw new RangeError('exclusions must reference current members');
    }
    forbidden.get(a)!.add(b);
    forbidden.get(b)!.add(a);
  }
  return forbidden;
}
