import { createApp } from '../app';
import { jsonResponse } from '../http';
import { createRuntime } from '../runtime';
import type { Handler, HttpEvent, HttpResponse } from '../types';

const app = createApp(createRuntime());

const ROUTES: Record<string, Handler | undefined> = {
  'POST /rooms': app.createRoom,
  'POST /rooms/{id}/join': app.joinRoom,
  'GET /rooms/{id}': app.getRoom,
};

export async function handler(event: HttpEvent): Promise<HttpResponse> {
  const route = event.routeKey;
  const routeHandler = route === undefined ? undefined : ROUTES[route];
  if (!routeHandler) {
    return jsonResponse(404, { code: 'not_found', message: 'Unknown route' });
  }
  return routeHandler(event);
}
