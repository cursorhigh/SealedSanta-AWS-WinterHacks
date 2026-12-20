// Same-origin BFF proxy. The browser only talks to the Next.js server, which forwards
// allowlisted routes to the AWS HTTP API with the caller's Cognito token. The upstream API
// URL stays server-side and the API Gateway needs no CORS configuration.
// In explicit local mode the same allowlist dispatches to the in-memory local backend instead.

import { handleLocalApiRequest } from "../../../lib/local/api";
import { isLocalModeEnabled } from "../../../lib/local/config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ROOM_ID = /^[A-Za-z0-9_-]{22}$/;
const MEMBER_SUB = /^[A-Za-z0-9_-]{1,64}$/;
const BEARER = /^Bearer [A-Za-z0-9._~+/-]+=*$/;
const MAX_AUTH_HEADER_CHARS = 16384;
const MAX_REQUEST_BYTES = 32 * 1024;
const MAX_RESPONSE_BYTES = 256 * 1024;
const UPSTREAM_TIMEOUT_MS = 40000;

const BASE_HEADERS = {
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
};

const BAD_UPSTREAM_MESSAGE = "The Sealed Santa API returned an invalid response";
const UPSTREAM_DOWN_MESSAGE = "The Sealed Santa API is unavailable. Try again shortly.";

interface RouteRule {
  method: "GET" | "POST" | "PUT";
  segments: Array<"literal" | "roomId" | "sub">;
  literals: string[];
}

function rule(
  method: RouteRule["method"],
  segments: Array<"literal" | "roomId" | "sub">,
  literals: string[] = [],
): RouteRule {
  return { method, segments, literals };
}

const ROUTES: RouteRule[] = [
  rule("POST", ["literal"], ["rooms"]),
  rule("POST", ["literal", "roomId", "literal"], ["rooms", "join"]),
  rule("POST", ["literal", "roomId", "literal"], ["rooms", "draw"]),
  rule("GET", ["literal", "roomId", "literal", "literal"], ["rooms", "me", "result"]),
  rule("GET", ["literal", "roomId"], ["rooms"]),
  rule("PUT", ["literal", "roomId", "literal", "literal"], ["rooms", "me", "keys"]),
  rule("PUT", ["literal", "roomId", "literal", "literal"], ["rooms", "me", "preferences"]),
  rule("POST", ["literal", "roomId", "literal", "sub", "literal"], ["rooms", "members", "drop"]),
  rule("POST", ["literal", "roomId", "literal", "literal"], ["rooms", "me", "unlock"]),
  rule("GET", ["literal", "literal"], ["me", "account"]),
];

function jsonError(status: number, code: string, message: string, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify({ code, message }), {
    status,
    headers: { ...BASE_HEADERS, "content-type": "application/json; charset=utf-8", ...extraHeaders },
  });
}

function matchesRule(ruleToCheck: RouteRule, segments: string[]): boolean {
  if (ruleToCheck.segments.length !== segments.length) {
    return false;
  }
  let literalIndex = 0;
  for (let index = 0; index < segments.length; index += 1) {
    const segment = segments[index];
    const kind = ruleToCheck.segments[index];
    if (segment === undefined || kind === undefined) {
      return false;
    }
    if (kind === "literal") {
      if (segment !== ruleToCheck.literals[literalIndex]) {
        return false;
      }
      literalIndex += 1;
    } else if (kind === "roomId") {
      if (!ROOM_ID.test(segment)) {
        return false;
      }
    } else if (!MEMBER_SUB.test(segment)) {
      return false;
    }
  }
  return true;
}

function resolveUpstreamPath(method: string, segments: string[]): string | null {
  const allowed = ROUTES.some((candidate) => candidate.method === method && matchesRule(candidate, segments));
  if (!allowed) {
    return null;
  }
  return segments.map(encodeURIComponent).join("/");
}

function readUpstreamBaseUrl(): string | null {
  const raw = process.env.SEALED_SANTA_API_URL?.trim();
  if (raw === undefined || raw === "") {
    return null;
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  const isLocal =
    url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "[::1]";
  const protocolAllowed = url.protocol === "https:" || (isLocal && url.protocol === "http:");
  if (!protocolAllowed || url.username !== "" || url.password !== "" || url.search !== "" || url.hash !== "") {
    return null;
  }
  if (url.pathname !== "/" && url.pathname !== "") {
    return null;
  }
  return url.origin;
}

function readAuthorization(request: Request): string | null {
  const value = request.headers.get("authorization");
  if (value === null || value.length === 0 || value.length > MAX_AUTH_HEADER_CHARS) {
    return null;
  }
  return BEARER.test(value) ? value : null;
}

function isJsonMediaType(value: string): boolean {
  const [mediaType] = value.split(";", 1);
  return mediaType?.trim().toLowerCase() === "application/json";
}

type BodyRead = { kind: "empty" } | { kind: "body"; bytes: Uint8Array } | { kind: "too_large" };

async function readLimitedBody(request: Request): Promise<BodyRead> {
  const declaredLength = request.headers.get("content-length");
  if (declaredLength !== null) {
    const length = Number(declaredLength);
    if (Number.isFinite(length) && length > MAX_REQUEST_BYTES) {
      return { kind: "too_large" };
    }
  }
  const stream = request.body;
  if (stream === null) {
    return { kind: "empty" };
  }
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    total += value.byteLength;
    if (total > MAX_REQUEST_BYTES) {
      await reader.cancel();
      return { kind: "too_large" };
    }
    chunks.push(value);
  }
  if (total === 0) {
    return { kind: "empty" };
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { kind: "body", bytes };
}

type UpstreamRead =
  | { kind: "ok"; bytes: Uint8Array }
  | { kind: "too_large" }
  | { kind: "error" };

async function cancelBody(response: Response): Promise<void> {
  // Cancellation is best-effort; the response is rejected regardless of cancel errors.
  await response.body?.cancel().catch(() => undefined);
}

async function readLimitedUpstream(upstream: Response): Promise<UpstreamRead> {
  const declaredLength = upstream.headers.get("content-length");
  if (declaredLength !== null) {
    const length = Number(declaredLength);
    if (Number.isFinite(length) && length > MAX_RESPONSE_BYTES) {
      await cancelBody(upstream);
      return { kind: "too_large" };
    }
  }
  const stream = upstream.body;
  if (stream === null) {
    return { kind: "ok", bytes: new Uint8Array(0) };
  }
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      total += value.byteLength;
      if (total > MAX_RESPONSE_BYTES) {
        await reader.cancel().catch(() => undefined);
        return { kind: "too_large" };
      }
      chunks.push(value);
    }
  } catch {
    return { kind: "error" };
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { kind: "ok", bytes };
}

async function proxy(request: Request, context: { params: Promise<{ path?: string[] }> }): Promise<Response> {
  const method = request.method.toUpperCase();
  if (method !== "GET" && method !== "POST" && method !== "PUT") {
    return jsonError(405, "method_not_allowed", "Method not allowed", { allow: "GET, POST, PUT" });
  }
  const params = await context.params;
  const segments = params.path ?? [];
  if (segments.length === 0 || segments.some((segment) => segment.length === 0)) {
    return jsonError(404, "not_found", "Not found");
  }
  const upstreamPath = resolveUpstreamPath(method, segments);
  if (upstreamPath === null) {
    return jsonError(404, "not_found", "Not found");
  }
  const authorization = readAuthorization(request);
  if (authorization === null) {
    return jsonError(401, "unauthorized", "A valid Cognito token is required");
  }
  const localMode = isLocalModeEnabled();
  if (!localMode && readUpstreamBaseUrl() === null) {
    return jsonError(503, "config_error", "The API is not configured for this deployment");
  }

  let body: Uint8Array | undefined;
  if (method === "POST" || method === "PUT") {
    const contentType = request.headers.get("content-type") ?? "";
    if (request.headers.get("content-length") !== "0" && request.body !== null) {
      const read = await readLimitedBody(request);
      if (read.kind === "too_large") {
        return jsonError(413, "payload_too_large", "Request body is too large");
      }
      if (read.kind === "body") {
        if (!isJsonMediaType(contentType)) {
          return jsonError(415, "unsupported_media_type", "Content-Type must be application/json");
        }
        body = read.bytes;
      }
    }
  }

  if (localMode) {
    const token = authorization.slice("Bearer ".length);
    const result = await handleLocalApiRequest({
      method,
      segments,
      token,
      body: body === undefined ? null : new TextDecoder().decode(body),
    });
    if (result.statusCode === 204) {
      return new Response(null, { status: 204, headers: BASE_HEADERS });
    }
    return new Response(result.body, {
      status: result.statusCode,
      headers: { ...BASE_HEADERS, "content-type": "application/json; charset=utf-8" },
    });
  }

  const baseUrl = readUpstreamBaseUrl();
  if (baseUrl === null) {
    return jsonError(503, "config_error", "The API is not configured for this deployment");
  }

  const upstreamHeaders: Record<string, string> = { authorization };
  if (body !== undefined) {
    upstreamHeaders["content-type"] = "application/json";
  }

  let upstream: Response;
  try {
    upstream = await fetch(`${baseUrl}/${upstreamPath}`, {
      method,
      headers: upstreamHeaders,
      body: body === undefined ? undefined : (body as unknown as BodyInit),
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
  } catch {
    return jsonError(502, "upstream_unavailable", UPSTREAM_DOWN_MESSAGE);
  }

  if (upstream.status === 204) {
    await cancelBody(upstream);
    return new Response(null, { status: 204, headers: BASE_HEADERS });
  }
  if (!isJsonMediaType(upstream.headers.get("content-type") ?? "")) {
    await cancelBody(upstream);
    return jsonError(502, "bad_upstream_response", BAD_UPSTREAM_MESSAGE);
  }
  const read = await readLimitedUpstream(upstream);
  if (read.kind === "error") {
    return jsonError(502, "upstream_unavailable", UPSTREAM_DOWN_MESSAGE);
  }
  if (read.kind === "too_large") {
    return jsonError(502, "bad_upstream_response", BAD_UPSTREAM_MESSAGE);
  }
  try {
    JSON.parse(new TextDecoder().decode(read.bytes));
  } catch {
    return jsonError(502, "bad_upstream_response", BAD_UPSTREAM_MESSAGE);
  }
  return new Response(read.bytes as unknown as BodyInit, {
    status: upstream.status,
    headers: { ...BASE_HEADERS, "content-type": "application/json; charset=utf-8" },
  });
}

export function GET(request: Request, context: { params: Promise<{ path?: string[] }> }): Promise<Response> {
  return proxy(request, context);
}

export function POST(request: Request, context: { params: Promise<{ path?: string[] }> }): Promise<Response> {
  return proxy(request, context);
}

export function PUT(request: Request, context: { params: Promise<{ path?: string[] }> }): Promise<Response> {
  return proxy(request, context);
}
