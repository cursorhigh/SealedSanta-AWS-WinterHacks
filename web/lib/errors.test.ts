import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { AppError, errorMessage, hasErrorCopy } from "./errors";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));

function sourceFiles(): string[] {
  const handlerDir = join(ROOT, "backend", "handlers");
  return [
    join(ROOT, "backend", "http.ts"),
    join(ROOT, "backend", "validation.ts"),
    ...readdirSync(handlerDir)
      .filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts"))
      .map((name) => join(handlerDir, name)),
    join(ROOT, "web", "app", "api", "[...path]", "route.ts"),
    join(ROOT, "web", "lib", "local", "local-auth.ts"),
    join(ROOT, "web", "lib", "auth.ts"),
    join(ROOT, "web", "lib", "room-types.ts"),
    join(ROOT, "web", "components", "AuthProvider.tsx"),
  ];
}

function extractEmittedCodes(source: string): string[] {
  const codes: string[] = [];
  const patterns = [
    /new\s+(?:HttpError|AppError|AuthError)\(\s*(?:\d+\s*,\s*)?["']([A-Za-z0-9_]+)["']/g,
    /jsonError\(\s*\d+\s*,\s*["']([A-Za-z0-9_]+)["']/g,
  ];
  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) {
      const code = match[1];
      if (code !== undefined) {
        codes.push(code);
      }
    }
  }
  return codes;
}

test("every static error code emitted by the app has consumer-facing copy", () => {
  const codes = new Set<string>();
  for (const file of sourceFiles()) {
    for (const code of extractEmittedCodes(readFileSync(file, "utf8"))) {
      codes.add(code);
    }
  }
  assert.ok(codes.size > 20, "expected to discover emitted error codes");
  const missing = [...codes].filter((code) => !hasErrorCopy(code)).sort();
  assert.deepEqual(missing, []);
  for (const code of codes) {
    const message = errorMessage(new AppError(code, "raw technical message"));
    assert.notEqual(message, "raw technical message");
    assert.ok(message.length > 0);
  }
});

test("errorMessage maps newly added transient and BFF failures", () => {
  assert.match(errorMessage(new AppError("no_valid_draw", "raw")), /skip requests/i);
  assert.match(errorMessage(new AppError("conflict", "raw")), /changed this exchange/i);
  assert.match(errorMessage(new AppError("upstream_unavailable", "raw")), /unavailable/i);
  assert.match(errorMessage(new AppError("bad_upstream_response", "raw")), /unexpected response/i);
  assert.match(errorMessage(new AppError("config_error", "raw")), /isn't connected/i);
  assert.match(errorMessage(new AppError("unsupported_media_type", "raw")), /sending/i);
  assert.match(errorMessage(new AppError("STORAGE", "raw")), /browser storage/i);
  assert.match(errorMessage(new AppError("CONFIRMATION_NOT_NEEDED", "raw")), /confirmed automatically/i);
});
