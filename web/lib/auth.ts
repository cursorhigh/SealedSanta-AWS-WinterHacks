import type {
  CognitoUser,
  CognitoUserPool,
  CognitoUserSession,
  ISignUpResult,
} from "amazon-cognito-identity-js";
import { isConfigComplete, readConfig } from "./env";
import { AppError } from "./errors";

// The SDK is loaded dynamically from browser-only code paths (effects and event handlers), so
// static prerendering during `next build` never touches browser storage or network globals.
type CognitoSdk = typeof import("amazon-cognito-identity-js");

export class AuthError extends AppError {
  constructor(code: string, message: string) {
    super(code, message);
    this.name = "AuthError";
  }
}

export interface AuthSession {
  email: string;
  sub: string;
  idToken: string;
}

export interface SignUpOutcome {
  needsConfirmation: boolean;
}

let sdkPromise: Promise<CognitoSdk> | null = null;
let pool: CognitoUserPool | null = null;

const LOCAL_SESSION_KEY = "sealed-santa:local-session";

type LocalAuthAction = "signup" | "signin";

function clearLocalSession(): void {
  try {
    window.localStorage.removeItem(LOCAL_SESSION_KEY);
  } catch {
    return;
  }
}

function decodeTokenPayload(token: string): Record<string, unknown> | null {
  const parts = token.split(".");
  const encoded = parts[1];
  if (parts.length !== 3 || encoded === undefined) {
    return null;
  }
  try {
    const base64 = encoded.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    const parsed: unknown = JSON.parse(atob(padded));
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return null;
    }
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

function readLocalSession(): AuthSession | null {
  if (typeof window === "undefined") {
    return null;
  }
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(LOCAL_SESSION_KEY);
  } catch {
    return null;
  }
  if (raw === null) {
    return null;
  }
  let stored: unknown;
  try {
    stored = JSON.parse(raw);
  } catch {
    clearLocalSession();
    return null;
  }
  if (typeof stored !== "object" || stored === null || Array.isArray(stored)) {
    clearLocalSession();
    return null;
  }
  const record = stored as Record<string, unknown>;
  const { email, sub, idToken } = record;
  if (typeof email !== "string" || typeof sub !== "string" || typeof idToken !== "string") {
    clearLocalSession();
    return null;
  }
  const payload = decodeTokenPayload(idToken);
  const exp = payload?.exp;
  if (typeof exp !== "number" || exp <= Math.floor(Date.now() / 1000) || payload?.sub !== sub) {
    clearLocalSession();
    return null;
  }
  return { email, sub, idToken };
}

function saveLocalSession(session: AuthSession): void {
  try {
    window.localStorage.setItem(LOCAL_SESSION_KEY, JSON.stringify(session));
  } catch {
    throw new AuthError(
      "STORAGE",
      "We couldn't save your local session. Check that browser storage is enabled and try again.",
    );
  }
}

async function localAuthRequest<T>(
  action: LocalAuthAction,
  payload: { email: string; password: string },
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/local-auth/${action}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(payload),
      cache: "no-store",
      credentials: "omit",
    });
  } catch {
    throw new AuthError(
      "NETWORK",
      "We couldn't reach the local auth service. Check that the web server is running.",
    );
  }
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const record =
      typeof body === "object" && body !== null && !Array.isArray(body)
        ? (body as Record<string, unknown>)
        : null;
    const code = record !== null && typeof record.code === "string" ? record.code : "AUTH_FAILED";
    const message =
      record !== null && typeof record.message === "string" && record.message !== ""
        ? record.message
        : "Check your details and try again.";
    throw new AuthError(code, message);
  }
  return body as T;
}

async function loadPool(): Promise<{ sdk: CognitoSdk; pool: CognitoUserPool }> {
  const config = readConfig();
  if (!isConfigComplete(config)) {
    throw new AuthError(
      "CONFIG",
      "Sign-in isn't available in this preview.",
    );
  }
  sdkPromise ??= import("amazon-cognito-identity-js");
  const sdk = await sdkPromise;
  if (pool === null) {
    pool = new sdk.CognitoUserPool({ UserPoolId: config.userPoolId, ClientId: config.clientId });
  }
  return { sdk, pool };
}

function readErrorField(error: unknown, field: "code" | "name"): string {
  if (typeof error === "object" && error !== null && field in error) {
    const value = (error as Record<string, unknown>)[field];
    if (typeof value === "string") {
      return value;
    }
  }
  return "";
}

function describeCognitoError(error: unknown): AuthError {
  const code = readErrorField(error, "code") || readErrorField(error, "name") || "AUTH_FAILED";
  const detail =
    error instanceof Error && error.message.trim() !== "" ? error.message.trim() : "Check your details and try again.";
  switch (code) {
    case "NotAuthorizedException":
      // Cognito reports an unconfirmed or reset-required account as NotAuthorized with a message,
      // so route those to the matching flow instead of claiming the password is wrong.
      if (/not confirmed|unconfirmed/i.test(detail)) {
        return new AuthError("UserNotConfirmedException", "Confirm your email first. We sent you a code.");
      }
      if (/password reset/i.test(detail)) {
        return new AuthError(
          "PasswordResetRequiredException",
          "This account needs a password reset. Contact whoever runs this copy of Sealed Santa.",
        );
      }
      return new AuthError(code, "That email and password don't match. Try again.");
    case "UserNotFoundException":
      return new AuthError(code, "That email and password don't match. Try again.");
    case "UserNotConfirmedException":
      return new AuthError(code, "Confirm your email first. We sent you a code.");
    case "UsernameExistsException":
      return new AuthError(code, "You already have an account with this email. Sign in instead.");
    case "CodeMismatchException":
      return new AuthError(code, "That code isn't right. Check the email and try again.");
    case "ExpiredCodeException":
      return new AuthError(code, "That code has expired. Send a new one.");
    case "InvalidPasswordException":
      return new AuthError(
        code,
        "Use at least 8 characters, with upper and lower case letters and a number.",
      );
    case "InvalidParameterException":
      return new AuthError(code, "Check your email and password, then try again.");
    case "LimitExceededException":
    case "TooManyRequestsException":
      return new AuthError(code, "Too many tries. Wait a few minutes, then try again.");
    case "PasswordResetRequiredException":
      return new AuthError(
        code,
        "This account needs a password reset. Contact whoever runs this copy of Sealed Santa.",
      );
    default:
      return new AuthError(code, "Check your details and try again.");
  }
}

function readSession(user: CognitoUser): Promise<AuthSession | null> {
  return new Promise((resolve) => {
    user.getSession((error: Error | null, session: CognitoUserSession | null) => {
      if (error || session === null || !session.isValid()) {
        resolve(null);
        return;
      }
      const idToken = session.getIdToken();
      const payload = idToken.decodePayload() as Record<string, unknown>;
      const email =
        typeof payload.email === "string" && payload.email !== "" ? payload.email : user.getUsername();
      const sub = typeof payload.sub === "string" ? payload.sub : "";
      if (sub === "") {
        resolve(null);
        return;
      }
      resolve({ email, sub, idToken: idToken.getJwtToken() });
    });
  });
}

export async function getCurrentSession(): Promise<AuthSession | null> {
  if (readConfig().localMode) {
    return readLocalSession();
  }
  const { pool: userPool } = await loadPool();
  const user = userPool.getCurrentUser();
  if (user === null) {
    return null;
  }
  return readSession(user);
}

export async function signUp(email: string, password: string): Promise<SignUpOutcome> {
  if (readConfig().localMode) {
    const outcome = await localAuthRequest<{ needsConfirmation?: unknown }>("signup", {
      email,
      password,
    });
    return { needsConfirmation: outcome.needsConfirmation === true };
  }
  const { sdk, pool: userPool } = await loadPool();
  const attributes = [new sdk.CognitoUserAttribute({ Name: "email", Value: email })];
  return new Promise((resolve, reject) => {
    userPool.signUp(
      email,
      password,
      attributes,
      [],
      (error: Error | undefined, result: ISignUpResult | undefined) => {
        if (error) {
          reject(describeCognitoError(error));
          return;
        }
        if (!result) {
          reject(new AuthError("SIGNUP_FAILED", "We couldn't finish creating your account. Try signing in instead."));
          return;
        }
        resolve({ needsConfirmation: !result.userConfirmed });
      },
    );
  });
}

export async function confirmSignUp(email: string, code: string): Promise<void> {
  if (readConfig().localMode) {
    throw new AuthError("CONFIRMATION_NOT_NEEDED", "Accounts are confirmed automatically in local mode.");
  }
  const { sdk, pool: userPool } = await loadPool();
  const user = new sdk.CognitoUser({ Username: email, Pool: userPool });
  await new Promise<void>((resolve, reject) => {
    user.confirmRegistration(code, true, (error: Error | undefined) => {
      if (error) {
        reject(describeCognitoError(error));
        return;
      }
      resolve();
    });
  });
}

export async function resendConfirmationCode(email: string): Promise<void> {
  if (readConfig().localMode) {
    throw new AuthError("CONFIRMATION_NOT_NEEDED", "Accounts are confirmed automatically in local mode.");
  }
  const { sdk, pool: userPool } = await loadPool();
  const user = new sdk.CognitoUser({ Username: email, Pool: userPool });
  await new Promise<void>((resolve, reject) => {
    user.resendConfirmationCode((error: Error | undefined) => {
      if (error) {
        reject(describeCognitoError(error));
        return;
      }
      resolve();
    });
  });
}

export async function signIn(email: string, password: string): Promise<AuthSession> {
  if (readConfig().localMode) {
    const session = await localAuthRequest<Partial<AuthSession>>("signin", { email, password });
    if (
      typeof session.email !== "string" ||
      typeof session.sub !== "string" ||
      typeof session.idToken !== "string"
    ) {
      throw new AuthError("NO_SESSION", "We couldn't finish signing you in. Try again.");
    }
    const verified: AuthSession = {
      email: session.email,
      sub: session.sub,
      idToken: session.idToken,
    };
    saveLocalSession(verified);
    return verified;
  }
  const { sdk, pool: userPool } = await loadPool();
  const user = new sdk.CognitoUser({ Username: email, Pool: userPool });
  const details = new sdk.AuthenticationDetails({ Username: email, Password: password });
  await new Promise<void>((resolve, reject) => {
    user.authenticateUser(details, {
      onSuccess: () => resolve(),
      onFailure: (error: unknown) => reject(describeCognitoError(error)),
      newPasswordRequired: () =>
        reject(
          new AuthError(
            "NEW_PASSWORD_REQUIRED",
            "This account needs a password reset. Contact whoever runs this copy of Sealed Santa.",
          ),
        ),
    });
  });
  const session = await readSession(user);
  if (session === null) {
    throw new AuthError("NO_SESSION", "We couldn't finish signing you in. Try again.");
  }
  return session;
}

export async function signOut(): Promise<void> {
  if (readConfig().localMode) {
    clearLocalSession();
    return;
  }
  const { pool: userPool } = await loadPool();
  const user = userPool.getCurrentUser();
  if (user === null) {
    return;
  }
  await new Promise<void>((resolve) => {
    user.signOut(() => {
      // The SDK skips clearing cached tokens when loading the session fails, so clear them again.
      user.signOut();
      resolve();
    });
  });
}
