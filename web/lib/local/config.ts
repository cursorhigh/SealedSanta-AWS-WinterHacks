// Local development mode is explicit and build-time; deployed sites must leave it unset.
// Amplify Hosting sets AWS_APP_ID and AWS_BRANCH in the build environment, so fail the build
// instead of silently deploying the in-memory, fake-KMS, local-auth mode.
export function isLocalModeEnabled(): boolean {
  if (process.env.NEXT_PUBLIC_SEALED_SANTA_LOCAL !== "true") {
    return false;
  }
  if ((process.env.AWS_APP_ID ?? "") !== "" || (process.env.AWS_BRANCH ?? "") !== "") {
    throw new Error("NEXT_PUBLIC_SEALED_SANTA_LOCAL is not allowed in Amplify Hosting");
  }
  return true;
}
