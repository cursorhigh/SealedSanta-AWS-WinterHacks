import { jsonResponse } from "../../../backend/http";
import type { App } from "../../../backend/app";
import type { Handler, HttpEvent, HttpResponse } from "../../../backend/types";
import { verifyLocalToken } from "./local-auth";
import { getLocalStore } from "./store";

interface LocalRoute {
  handler: Handler;
  routeKey: string;
  pathParameters: Record<string, string>;
}

function matchRoute(app: App, method: string, segments: string[]): LocalRoute | null {
  const [first, second, third, fourth, fifth] = segments;
  if (first === "me" && second === "account" && method === "GET" && segments.length === 2) {
    return { handler: app.getAccount, routeKey: "GET /me/account", pathParameters: {} };
  }
  if (first !== "rooms") {
    return null;
  }
  if (method === "POST" && segments.length === 1) {
    return { handler: app.createRoom, routeKey: "POST /rooms", pathParameters: {} };
  }
  if (second === undefined) {
    return null;
  }
  if (method === "GET" && segments.length === 2) {
    return { handler: app.getRoom, routeKey: "GET /rooms/{id}", pathParameters: { id: second } };
  }
  if (method === "POST" && segments.length === 3 && third === "join") {
    return { handler: app.joinRoom, routeKey: "POST /rooms/{id}/join", pathParameters: { id: second } };
  }
  if (method === "POST" && segments.length === 3 && third === "draw") {
    return { handler: app.draw, routeKey: "POST /rooms/{id}/draw", pathParameters: { id: second } };
  }
  if (method === "GET" && segments.length === 4 && third === "me" && fourth === "result") {
    return { handler: app.getResult, routeKey: "GET /rooms/{id}/me/result", pathParameters: { id: second } };
  }
  if (method === "POST" && segments.length === 4 && third === "me" && fourth === "unlock") {
    return {
      handler: app.recordUnlock,
      routeKey: "POST /rooms/{id}/me/unlock",
      pathParameters: { id: second },
    };
  }
  if (method === "PUT" && segments.length === 4 && third === "me" && fourth === "keys") {
    return { handler: app.putKeys, routeKey: "PUT /rooms/{id}/me/keys", pathParameters: { id: second } };
  }
  if (method === "PUT" && segments.length === 4 && third === "me" && fourth === "preferences") {
    return {
      handler: app.putPreferences,
      routeKey: "PUT /rooms/{id}/me/preferences",
      pathParameters: { id: second },
    };
  }
  if (method === "POST" && segments.length === 5 && third === "members" && fifth === "drop") {
    if (fourth === undefined) {
      return null;
    }
    return {
      handler: app.dropMember,
      routeKey: "POST /rooms/{id}/members/{sub}/drop",
      pathParameters: { id: second, sub: fourth },
    };
  }
  return null;
}

export async function handleLocalApiRequest(input: {
  method: string;
  segments: string[];
  token: string;
  body: string | null;
}): Promise<HttpResponse> {
  const claims = verifyLocalToken(input.token);
  if (claims === null) {
    return jsonResponse(401, { code: "unauthorized", message: "A valid local session token is required" });
  }
  const route = matchRoute(getLocalStore().app, input.method, input.segments);
  if (route === null) {
    return jsonResponse(404, { code: "not_found", message: "Not found" });
  }
  const event: HttpEvent = {
    routeKey: route.routeKey,
    pathParameters: route.pathParameters,
    body: input.body,
    isBase64Encoded: false,
    requestContext: {
      authorizer: { jwt: { claims: { sub: claims.sub, email: claims.email } } },
    },
  };
  return route.handler(event);
}
