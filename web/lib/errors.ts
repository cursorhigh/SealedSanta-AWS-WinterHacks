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
  AUTH_FAILED: "We couldn't sign you in. Try again.",
  BAD_RESPONSE: "Something went wrong on our side. Try again in a moment.",
  bad_upstream_response: "The Sealed Santa service returned an unexpected response. Try again shortly.",
  NETWORK: "We couldn't reach Sealed Santa. Check your connection and try again.",
  upstream_unavailable: "The Sealed Santa service is unavailable right now. Try again shortly.",
  config_error: "This copy of Sealed Santa isn't connected to its API yet.",
  STORAGE: "We couldn't use browser storage. Check that site storage is enabled, then try again.",
  CONFIRMATION_NOT_NEEDED: "Accounts are confirmed automatically here. Sign in to continue.",
  UNAUTHORIZED: "Your session has expired. Sign in again to continue.",
  unauthorized: "Your session has expired. Sign in again to continue.",
  SIGNED_OUT: "Your session has expired. Sign in again to continue.",
  FORBIDDEN: "You don't have access to this exchange.",
  not_a_member: "You don't have access to this exchange.",
  CONFIG: "Sign-in isn't available in this preview.",
  internal_error: "Something went wrong on our side. Try again in a moment.",
  conflict: "Someone else changed this exchange at the same time. Refresh and try again.",
  no_valid_draw: "These skip requests leave no valid draw. Adjust skip lists or add another person, then try again.",
  room_closed: "This exchange has already been drawn, so no one else can join.",
  room_full: "This exchange is full.",
  already_drawn: "This exchange has already been drawn.",
  organizer_only: "Only the host can do that.",
  not_enough_members: "You need at least one more person before you can run the draw.",
  keys_missing: "Waiting on a passphrase from everyone else first.",
  not_drawn: "This exchange hasn't been drawn yet.",
  room_not_found: "We couldn't find this exchange. Check the invite link and try again.",
  cannot_drop_organizer: "You can't remove yourself.",
  repair_impossible: "Removing someone needs at least three people in the exchange.",
  member_not_found: "That person is no longer in this exchange.",
  result_not_ready: "There's no result to open for this account.",
  version_mismatch: "Your match changed. Open it again to see the latest one.",
  invalid_input: "Check the details you entered and try again.",
  invalid_path: "Something went wrong on our side. Try again in a moment.",
  method_not_allowed: "Something went wrong on our side. Try again in a moment.",
  not_found: "We couldn't find that page or exchange. Check the link and try again.",
  unsupported_media_type: "Something went wrong while sending that. Try again.",
  payload_too_large: "Something went wrong. Try again.",
  invalid_json: "Something went wrong. Try again.",
  invalid_body: "Something went wrong. Try again.",
  NotAuthorizedException: "That email and password don't match. Try again.",
  UserNotFoundException: "That email and password don't match. Try again.",
  UserNotConfirmedException: "Confirm your email first. We sent you a code.",
  UsernameExistsException: "You already have an account with this email. Sign in instead.",
  CodeMismatchException: "That code isn't right. Check the email and try again.",
  ExpiredCodeException: "That code has expired. Send a new one.",
  LimitExceededException: "Too many tries. Wait a few minutes, then try again.",
  TooManyRequestsException: "Too many tries. Wait a few minutes, then try again.",
  InvalidPasswordException: "Use at least 8 characters, with upper and lower case letters and a number.",
  InvalidParameterException: "Check your details and try again.",
  PasswordResetRequiredException:
    "This account needs a password reset. Contact whoever runs this copy of Sealed Santa.",
  NEW_PASSWORD_REQUIRED:
    "This account needs a password reset. Contact whoever runs this copy of Sealed Santa.",
  NO_SESSION: "We couldn't finish signing you in. Try again.",
  SIGNUP_FAILED: "We couldn't create your account. Try again.",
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
