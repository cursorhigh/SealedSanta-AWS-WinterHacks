// Local-mode stand-in for Cognito. It exists only when NEXT_PUBLIC_SEALED_SANTA_LOCAL is enabled
// and keeps accounts in the same in-memory store as the local API.
import { HttpError } from "../../../../../backend/errors";
import { isLocalModeEnabled } from "../../../../lib/local/config";
import {
  confirmPasswordResetLocal,
  requestPasswordResetLocal,
  signInLocal,
  signUpLocal,
} from "../../../../lib/local/local-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_AUTH_BODY_CHARS = 4096;
const HEADERS = {
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
  "content-type": "application/json; charset=utf-8",
};

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: HEADERS });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ action: string }> },
): Promise<Response> {
  if (!isLocalModeEnabled()) {
    return json(404, { code: "not_found", message: "Not found" });
  }
  const { action } = await context.params;
  if (
    action !== "signup" &&
    action !== "signin" &&
    action !== "forgot-password" &&
    action !== "reset-password"
  ) {
    return json(404, { code: "not_found", message: "Not found" });
  }
  const contentType = request.headers.get("content-type") ?? "";
  const [mediaType] = contentType.split(";", 1);
  if (mediaType?.trim().toLowerCase() !== "application/json") {
    return json(415, { code: "unsupported_media_type", message: "Content-Type must be application/json" });
  }
  const raw = await request.text();
  if (raw.length > MAX_AUTH_BODY_CHARS) {
    return json(413, { code: "payload_too_large", message: "Request body is too large" });
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return json(400, { code: "invalid_json", message: "Request body must be valid JSON" });
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return json(400, { code: "invalid_body", message: "Request body must be a JSON object" });
  }
  const body = parsed as Record<string, unknown>;
  try {
    if (action === "signup") {
      return json(200, await signUpLocal(body.email, body.password));
    }
    if (action === "signin") {
      return json(200, await signInLocal(body.email, body.password));
    }
    if (action === "forgot-password") {
      return json(200, await requestPasswordResetLocal(body.email));
    }
    return json(200, await confirmPasswordResetLocal(body.email, body.code, body.newPassword));
  } catch (error) {
    if (error instanceof HttpError) {
      return json(error.statusCode, { code: error.code, message: error.message });
    }
    console.error(
      JSON.stringify({
        event: "local_auth_failed",
        errorName: error instanceof Error ? error.name : "UnknownError",
      }),
    );
    return json(500, { code: "internal_error", message: "Local auth failed" });
  }
}
