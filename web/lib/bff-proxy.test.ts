import test from "node:test";
import assert from "node:assert/strict";
import { GET, POST, PUT } from "../app/api/[...path]/route";

const API_URL = "https://api.example.test";
const AUTH = "Bearer abc.def.ghi";
const ROOM_ID = "A".repeat(22);

type RouteHandler = (request: Request, context: { params: Promise<{ path?: string[] }> }) => Promise<Response>;

async function withFetch<T>(
  mock: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>,
  run: () => Promise<T>,
  apiUrl: string = API_URL,
): Promise<T> {
  const originalFetch = globalThis.fetch;
  const originalUrl = process.env.SEALED_SANTA_API_URL;
  process.env.SEALED_SANTA_API_URL = apiUrl;
  globalThis.fetch = mock as typeof fetch;
  try {
    return await run();
  } finally {
    globalThis.fetch = originalFetch;
    if (originalUrl === undefined) {
      delete process.env.SEALED_SANTA_API_URL;
    } else {
      process.env.SEALED_SANTA_API_URL = originalUrl;
    }
  }
}

function call(
  handler: RouteHandler,
  path: string[],
  init: RequestInit = {},
): Promise<Response> {
  const { headers, ...rest } = init;
  const request = new Request(`http://localhost/api/${path.join("/")}`, {
    ...rest,
    headers: {
      authorization: AUTH,
      "content-type": "application/json",
      ...(headers as Record<string, string> | undefined),
    },
  });
  return handler(request, { params: Promise.resolve({ path }) });
}

test("BFF proxies an allowlisted JSON request and sets security headers", async () => {
  let seenUrl = "";
  let seenAuthorization = "";
  const response = await withFetch(
    async (input, init) => {
      seenUrl = String(input);
      seenAuthorization = new Headers(init?.headers).get("authorization") ?? "";
      return new Response(JSON.stringify({ ok: true }), {
        status: 201,
        headers: { "content-type": "application/json" },
      });
    },
    () =>
      POST(
        new Request("http://localhost/api/rooms", {
          method: "POST",
          headers: { authorization: AUTH, "content-type": "application/json" },
          body: JSON.stringify({ name: "Room", displayName: "A" }),
        }),
        { params: Promise.resolve({ path: ["rooms"] }) },
      ),
  );
  assert.equal(seenUrl, `${API_URL}/rooms`);
  assert.equal(seenAuthorization, AUTH);
  assert.equal(response.status, 201);
  assert.equal(response.headers.get("content-type"), "application/json; charset=utf-8");
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.equal(response.headers.get("referrer-policy"), "no-referrer");
  assert.match(response.headers.get("content-security-policy") ?? "", /frame-ancestors 'none'/);
  assert.deepEqual(await response.json(), { ok: true });
});

test("BFF passes through 204 responses without a body", async () => {
  const response = await withFetch(
    async () => new Response(null, { status: 204 }),
    () =>
      call(PUT, ["rooms", ROOM_ID, "me", "keys"], {
        method: "PUT",
        body: JSON.stringify({ publicKeyJwk: {}, wrappedPrivateKey: {} }),
      }),
  );
  assert.equal(response.status, 204);
  assert.equal(await response.text(), "");
  assert.equal(response.headers.get("cache-control"), "no-store");
});

test("BFF rejects unknown routes, missing auth, and non-JSON request bodies", async () => {
  await withFetch(
    async () => {
      throw new Error("fetch must not be called for rejected requests");
    },
    async () => {
      assert.equal((await call(GET, ["rooms", "short"])).status, 404);
      const unauthorized = await GET(
        new Request("http://localhost/api/rooms", { headers: { authorization: "Basic nope" } }),
        { params: Promise.resolve({ path: ["rooms", ROOM_ID] }) },
      );
      assert.equal(unauthorized.status, 401);
      const wrongType = await call(POST, ["rooms"], {
        method: "POST",
        headers: { "content-type": "text/plain" },
        body: "{}",
      });
      assert.equal(wrongType.status, 415);
      const tooLarge = await call(POST, ["rooms"], {
        method: "POST",
        body: JSON.stringify({ padding: "x".repeat(40 * 1024) }),
      });
      assert.equal(tooLarge.status, 413);
    },
  );
});

test("BFF rejects non-JSON or invalid JSON upstream responses with 502", async () => {
  const wrongType = await withFetch(
    async () =>
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "content-type": "text/plain; x=application/json" },
      }),
    () => call(GET, ["rooms", ROOM_ID], { method: "GET" }),
  );
  assert.equal(wrongType.status, 502);
  assert.equal((await wrongType.json()).code, "bad_upstream_response");

  const invalidJson = await withFetch(
    async () =>
      new Response("{not json", {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    () => call(GET, ["rooms", ROOM_ID], { method: "GET" }),
  );
  assert.equal(invalidJson.status, 502);
  assert.equal((await invalidJson.json()).code, "bad_upstream_response");
});

test("BFF rejects oversized upstream responses before or during streaming", async () => {
  const declared = await withFetch(
    async () =>
      new Response("{}", {
        status: 200,
        headers: {
          "content-type": "application/json",
          "content-length": String(300 * 1024),
        },
      }),
    () => call(GET, ["rooms", ROOM_ID], { method: "GET" }),
  );
  assert.equal(declared.status, 502);
  assert.equal((await declared.json()).code, "bad_upstream_response");

  let pulls = 0;
  let cancelled = false;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      pulls += 1;
      if (pulls > 40) {
        controller.close();
        return;
      }
      controller.enqueue(new Uint8Array(16 * 1024).fill(32));
    },
    cancel() {
      cancelled = true;
    },
  });
  const streamed = await withFetch(
    async () =>
      new Response(stream, {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    () => call(GET, ["rooms", ROOM_ID], { method: "GET" }),
  );
  assert.equal(streamed.status, 502);
  assert.equal((await streamed.json()).code, "bad_upstream_response");
  assert.equal(cancelled, true);
  assert.ok(pulls <= 20, `read too many chunks: ${pulls}`);
});

test("BFF returns 502 when the upstream fetch fails", async () => {
  const response = await withFetch(
    async () => {
      throw new Error("connection refused");
    },
    () => call(GET, ["rooms", ROOM_ID], { method: "GET" }),
  );
  assert.equal(response.status, 502);
  assert.equal((await response.json()).code, "upstream_unavailable");
});

test("BFF allows plain HTTP only for loopback upstream origins", async () => {
  let seenUrl = "";
  const ok = await withFetch(
    async (input) => {
      seenUrl = String(input);
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    },
    () => call(GET, ["rooms", ROOM_ID], { method: "GET" }),
    "http://[::1]:3000",
  );
  assert.equal(ok.status, 200);
  assert.equal(seenUrl, `http://[::1]:3000/rooms/${ROOM_ID}`);

  const rejected = await withFetch(
    async () => {
      throw new Error("fetch must not be called for rejected config");
    },
    () => call(GET, ["rooms", ROOM_ID], { method: "GET" }),
    "http://api.example.test",
  );
  assert.equal(rejected.status, 503);
  assert.equal((await rejected.json()).code, "config_error");
});

test("BFF allowlists account and unlock routes", async () => {
  const seen: Array<{ url: string; method: string; body: string }> = [];
  await withFetch(
    async (input, init) => {
      const rawBody = init?.body;
      seen.push({
        url: String(input),
        method: init?.method ?? "GET",
        body:
          typeof rawBody === "string"
            ? rawBody
            : rawBody instanceof Uint8Array
              ? new TextDecoder().decode(rawBody)
              : "",
      });
      if (String(input).endsWith("/me/unlock")) {
        return new Response(null, { status: 204 });
      }
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    },
    async () => {
      const account = await call(GET, ["me", "account"], { method: "GET" });
      assert.equal(account.status, 200);
      const unlock = await call(POST, ["rooms", ROOM_ID, "me", "unlock"], {
        method: "POST",
        body: JSON.stringify({ version: 1 }),
      });
      assert.equal(unlock.status, 204);
    },
  );
  assert.deepEqual(seen, [
    { url: `${API_URL}/me/account`, method: "GET", body: "" },
    {
      url: `${API_URL}/rooms/${ROOM_ID}/me/unlock`,
      method: "POST",
      body: JSON.stringify({ version: 1 }),
    },
  ]);
});
