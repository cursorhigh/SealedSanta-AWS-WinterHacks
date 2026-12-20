export interface PreferencesPayload {
  wishlist: string;
  exclusions: string[];
}

export function selectedExclusionSubs(
  others: readonly { sub: string }[],
  selected: readonly string[],
): string[] {
  const selectedSet = new Set(selected);
  return others.filter((member) => selectedSet.has(member.sub)).map((member) => member.sub);
}

// Matches the backend canonical form: unique, sorted member ids plus the wishlist as typed.
export function buildPreferencesPayload(
  wishlist: string,
  selectedSubs: readonly string[],
): PreferencesPayload {
  return {
    wishlist,
    exclusions: [...new Set(selectedSubs)].sort(),
  };
}
