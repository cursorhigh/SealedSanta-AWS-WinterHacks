import { createApp } from '../app';
import { jsonResponse } from '../http';
import { createRuntime } from '../runtime';
import type { Handler, HttpEvent, HttpResponse } from '../types';

const app = createApp(createRuntime());

const ROUTES: Record<string, Handler | undefined> = {
  'GET /me/account': app.getAccount,
  'POST /rooms/{id}/me/unlock': app.recordUnlock,
};

export async function handler(event: HttpEvent): Promise<HttpResponse> {
  const route = event.routeKey;
  const routeHandler = route === undefined ? undefined : ROUTES[route];
  if (!routeHandler) {
    return jsonResponse(404, { code: 'not_found', message: 'Unknown route' });
  }
  return routeHandler(event);
}
