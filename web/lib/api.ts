import type { PublicJwk, WrappedPrivateKey } from "../../crypto/keys";
import { asAccountView, type AccountView } from "./account-types";
import { AppError } from "./errors";
import {
  asResultResponse,
  asRoomView,
  asVersionResponse,
  type CreateRoomInput,
  type ResultResponse,
  type RoomView,
  type VersionResponse,
} from "./room-types";

export const UNAUTHORIZED_EVENT = "sealed-santa:unauthorized";

export class ApiError extends AppError {
  readonly status: number;

  constructor(status: number, code: string, message: string) {
    super(code, message);
    this.name = "ApiError";
    this.status = status;
  }
}

interface RequestOptions {
  method: "GET" | "POST" | "PUT";
  token: string;
  body?: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readErrorBody(payload: unknown, status: number): { code: string; message: string } {
  if (isRecord(payload) && typeof payload.code === "string" && typeof payload.message === "string" && payload.message !== "") {
    return { code: payload.code, message: payload.message };
  }
  if (status === 401) {
    return { code: "UNAUTHORIZED", message: "Your session expired. Sign in again." };
  }
  if (status === 403) {
    return { code: "FORBIDDEN", message: "You don't have access to this exchange." };
  }
  return { code: `HTTP_${status}`, message: "Something went wrong on our side. Try again." };
}

async function apiRequest<T>(path: string, options: RequestOptions): Promise<T> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${options.token}`,
    Accept: "application/json",
  };
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  let response: Response;
  try {
    // The browser talks to the same-origin BFF route handler, which holds the API URL server-side
    // and forwards the bearer token to the AWS HTTP API.
    response = await fetch(`/api${path}`, {
      method: options.method,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      cache: "no-store",
      credentials: "omit",
    });
  } catch {
    throw new ApiError(0, "NETWORK", "Couldn't reach Sealed Santa. Check your connection and try again.");
  }
  if (response.status === 204) {
    return undefined as T;
  }
  const text = await response.text();
  let payload: unknown = null;
  let parseFailed = false;
  if (text !== "") {
    try {
      payload = JSON.parse(text);
    } catch {
      parseFailed = true;
    }
  }
  if (!response.ok) {
    if (response.status === 401 && typeof window !== "undefined") {
      window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
    }
    if (parseFailed || payload === null) {
      const fallback = readErrorBody(null, response.status);
      throw new ApiError(response.status, fallback.code, fallback.message);
    }
    const { code, message } = readErrorBody(payload, response.status);
    throw new ApiError(response.status, code, message);
  }
  if (parseFailed || payload === null) {
    throw new ApiError(response.status, "BAD_RESPONSE", "Something went wrong on our side. Try again.");
  }
  return payload as T;
}

function roomPath(roomId: string): string {
  return `/rooms/${encodeURIComponent(roomId)}`;
}

export function createRoom(token: string, input: CreateRoomInput): Promise<RoomView> {
  return apiRequest<unknown>("/rooms", { method: "POST", token, body: input }).then(asRoomView);
}

export function joinRoom(token: string, roomId: string, displayName: string): Promise<RoomView> {
  return apiRequest<unknown>(`${roomPath(roomId)}/join`, {
    method: "POST",
    token,
    body: { displayName },
  }).then(asRoomView);
}

export function getRoom(token: string, roomId: string): Promise<RoomView> {
  return apiRequest<unknown>(roomPath(roomId), { method: "GET", token }).then(asRoomView);
}

export async function uploadKeys(
  token: string,
  roomId: string,
  publicKeyJwk: PublicJwk,
  wrappedPrivateKey: WrappedPrivateKey,
): Promise<void> {
  await apiRequest<void>(`${roomPath(roomId)}/me/keys`, {
    method: "PUT",
    token,
    body: { publicKeyJwk, wrappedPrivateKey },
  });
}

export async function savePreferences(
  token: string,
  roomId: string,
  wishlist: string,
  exclusions: string[],
): Promise<void> {
  await apiRequest<void>(`${roomPath(roomId)}/me/preferences`, {
    method: "PUT",
    token,
    body: { wishlist, exclusions },
  });
}

export function drawRoom(token: string, roomId: string): Promise<VersionResponse> {
  return apiRequest<unknown>(`${roomPath(roomId)}/draw`, { method: "POST", token }).then(asVersionResponse);
}

export function dropMember(token: string, roomId: string, memberSub: string): Promise<VersionResponse> {
  return apiRequest<unknown>(`${roomPath(roomId)}/members/${encodeURIComponent(memberSub)}/drop`, {
    method: "POST",
    token,
  }).then(asVersionResponse);
}

export function getResult(token: string, roomId: string): Promise<ResultResponse> {
  return apiRequest<unknown>(`${roomPath(roomId)}/me/result`, { method: "GET", token }).then(asResultResponse);
}

export function getAccount(token: string): Promise<AccountView> {
  return apiRequest<unknown>("/me/account", { method: "GET", token }).then(asAccountView);
}

export async function recordUnlock(token: string, roomId: string, version: number): Promise<void> {
  await apiRequest<void>(`${roomPath(roomId)}/me/unlock`, {
    method: "POST",
    token,
    body: { version },
  });
}
