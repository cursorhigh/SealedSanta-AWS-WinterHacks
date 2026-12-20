// Budgets are whole rupees. Zero means the host did not set one.
export const MAX_BUDGET_INR = 1_000_000;

export function isValidBudget(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= MAX_BUDGET_INR
  );
}
