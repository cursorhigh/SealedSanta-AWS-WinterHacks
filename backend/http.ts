import { ConditionalCheckFailedError, HttpError } from './errors';
import { logEvent } from './log';
import type { HttpEvent, HttpResponse } from './types';

const SUB_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_EMAIL_CHARS = 254;
const MAX_BODY_CHARS = 16384;
const SECURITY_HEADERS = {
  'content-type': 'application/json',
  'cache-control': 'no-store',
};

export function jsonResponse(statusCode: number, body: unknown): HttpResponse {
  return {
    statusCode,
    headers: { ...SECURITY_HEADERS },
    body: JSON.stringify(body),
  };
}

export function noContentResponse(): HttpResponse {
  return {
    statusCode: 204,
    headers: { 'cache-control': 'no-store' },
    body: '',
  };
}

export function getCallerSub(event: HttpEvent): string {
  const sub = event.requestContext?.authorizer?.jwt?.claims?.sub;
  if (typeof sub !== 'string' || !SUB_PATTERN.test(sub)) {
    throw new HttpError(401, 'unauthorized', 'A valid Cognito token is required');
  }
  return sub;
}

export function getCallerEmail(event: HttpEvent): string | null {
  const email = event.requestContext?.authorizer?.jwt?.claims?.email;
  if (typeof email !== 'string') {
    return null;
  }
  const trimmed = email.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_EMAIL_CHARS) {
    return null;
  }
  return trimmed;
}

export function getPathParam(event: HttpEvent, name: string): string {
  const value = event.pathParameters?.[name];
  if (typeof value !== 'string' || value.length === 0) {
    throw new HttpError(400, 'invalid_path', `Missing path parameter: ${name}`);
  }
  return value;
}

export function getJsonBody(event: HttpEvent): Record<string, unknown> {
  let raw = event.body;
  if (event.isBase64Encoded && typeof raw === 'string') {
    raw = Buffer.from(raw, 'base64').toString('utf8');
  }
  if (typeof raw !== 'string' || raw.length === 0) {
    throw new HttpError(400, 'invalid_body', 'A JSON request body is required');
  }
  if (raw.length > MAX_BODY_CHARS) {
    throw new HttpError(413, 'payload_too_large', 'Request body is too large');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new HttpError(400, 'invalid_json', 'Request body must be valid JSON');
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new HttpError(400, 'invalid_body', 'Request body must be a JSON object');
  }
  return parsed as Record<string, unknown>;
}

// Wrap a handler so thrown errors become JSON responses. Unexpected errors
// are logged by name only, because their messages or stacks could contain
// request data.
export function withHttpErrors(
  handler: (event: HttpEvent) => Promise<HttpResponse>,
  eventName: string,
): (event: HttpEvent) => Promise<HttpResponse> {
  return async (event) => {
    try {
      return await handler(event);
    } catch (error) {
      if (error instanceof HttpError) {
        return jsonResponse(error.statusCode, { code: error.code, message: error.message });
      }
      if (error instanceof ConditionalCheckFailedError) {
        return jsonResponse(409, {
          code: 'conflict',
          message: 'The room changed while this request was processed',
        });
      }
      logEvent('request_failed', {
        request: eventName,
        errorName: error instanceof Error ? error.name : 'UnknownError',
      });
      return jsonResponse(500, { code: 'internal_error', message: 'Internal server error' });
    }
  };
}
