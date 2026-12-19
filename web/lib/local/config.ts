// Local development mode is explicit and build-time; deployed sites must leave it unset.
export function isLocalModeEnabled(): boolean {
  return process.env.NEXT_PUBLIC_SEALED_SANTA_LOCAL === "true";
}
