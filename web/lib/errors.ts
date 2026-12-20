export class AppError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "AppError";
    this.code = code;
  }
}

// Consumer-facing wording for error codes raised by the API, auth or crypto adapters.
// Server messages are technical, so unknown codes fall back to a calm generic line.
const CODE_MESSAGES: Record<string, string> = {
  AUTH_FAILED: "Couldn't sign you in. Try again.",
  BAD_RESPONSE: "Something went wrong on our side. Try again.",
  bad_upstream_response: "Sealed Santa returned an unexpected response. Try again shortly.",
  NETWORK: "Couldn't reach Sealed Santa. Check your connection and try again.",
  upstream_unavailable: "Sealed Santa is unavailable right now. Try again shortly.",
  config_error: "This copy of Sealed Santa isn't connected to its API yet.",
  STORAGE: "Couldn't use browser storage. Check site storage is enabled and try again.",
  CONFIRMATION_NOT_NEEDED: "Accounts are confirmed automatically here. Sign in to continue.",
  UNAUTHORIZED: "Your session expired. Sign in again.",
  unauthorized: "Your session expired. Sign in again.",
  SIGNED_OUT: "Your session expired. Sign in again.",
  FORBIDDEN: "You don't have access to this exchange.",
  not_a_member: "You don't have access to this exchange.",
  CONFIG: "Sign-in isn't available in this preview.",
  internal_error: "Something went wrong on our side. Try again.",
  conflict: "Someone else changed this exchange. Refresh and try again.",
  no_valid_draw: "These skip requests leave no valid draw. Adjust skip lists or add another person.",
  room_closed: "This exchange is already drawn, so no one else can join.",
  room_full: "This exchange is full.",
  already_drawn: "This exchange has already been drawn.",
  organizer_only: "Only the host can do that.",
  not_enough_members: "You need at least one more person to run the draw.",
  keys_missing: "Waiting for others to set a passphrase.",
  not_drawn: "This exchange hasn't been drawn yet.",
  room_not_found: "Couldn't find this exchange. Check the invite link and try again.",
  cannot_drop_organizer: "You can't remove yourself.",
  repair_impossible: "Removing someone needs at least three people.",
  member_not_found: "That person is no longer in this exchange.",
  result_not_ready: "No result to open for this account.",
  version_mismatch: "Your match changed. Open it again for the latest.",
  invalid_input: "Check your details and try again.",
  invalid_path: "Something went wrong on our side. Try again.",
  method_not_allowed: "Something went wrong on our side. Try again.",
  not_found: "Couldn't find that page or exchange. Check the link and try again.",
  unsupported_media_type: "Something went wrong while sending that. Try again.",
  payload_too_large: "Something went wrong. Try again.",
  invalid_json: "Something went wrong. Try again.",
  invalid_body: "Something went wrong. Try again.",
  NotAuthorizedException: "That email and password don't match. Try again.",
  UserNotFoundException: "That email and password don't match. Try again.",
  UserNotConfirmedException: "Confirm your email first. We sent you a code.",
  UsernameExistsException: "This email already has an account. Sign in instead.",
  CodeMismatchException: "That code isn't right. Check the email.",
  ExpiredCodeException: "That code expired. Send a new one.",
  LimitExceededException: "Too many tries. Wait a few minutes.",
  TooManyRequestsException: "Too many tries. Wait a few minutes.",
  InvalidPasswordException: "Use 8+ characters with upper and lower case and a number.",
  InvalidParameterException: "Check your details and try again.",
  PasswordResetRequiredException:
    "This account needs a password reset. Contact whoever runs this copy.",
  NEW_PASSWORD_REQUIRED:
    "This account needs a password reset. Contact whoever runs this copy.",
  NO_SESSION: "Couldn't finish signing you in. Try again.",
  SIGNUP_FAILED: "Couldn't create your account. Try again.",
};

export function hasErrorCopy(code: string): boolean {
  return Object.prototype.hasOwnProperty.call(CODE_MESSAGES, code);
}

export function errorMessage(error: unknown): string {
  if (error instanceof AppError) {
    const mapped = CODE_MESSAGES[error.code];
    if (mapped !== undefined) {
      return mapped;
    }
    if (/^HTTP_5\d\d$/.test(error.code)) {
      return CODE_MESSAGES.internal_error;
    }
    return "Something went wrong. Try again.";
  }
  if (error instanceof Error && error.message.trim() !== "") {
    return error.message;
  }
  return "Something went wrong. Try again.";
}
