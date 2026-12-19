import { createApp } from '../app';
import { createRuntime } from '../runtime';
import type { HttpEvent, HttpResponse } from '../types';

const app = createApp(createRuntime());

export async function handler(event: HttpEvent): Promise<HttpResponse> {
  return app.putPreferences(event);
}
