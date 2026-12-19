// Structured logs carry event names and ids only. Never pass bodies,
// plaintext, keys or tokens here.
export function logEvent(
  event: string,
  fields: Record<string, string | number | boolean> = {},
): void {
  console.info(JSON.stringify({ event, ...fields }));
}
