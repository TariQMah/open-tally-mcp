import type { ApiError } from "@otm/shared";
import { TallyError } from "@otm/tally";
import type { Context } from "hono";
import type { z } from "zod";

import { PinError } from "../auth.ts";
import { ChangeError } from "../changes/service.ts";
import { NoteError } from "../notes/service.ts";

export class RequestError extends Error {
  constructor(
    readonly status: 400 | 401 | 404,
    message: string,
    readonly details: string[] = [],
  ) {
    super(message);
    this.name = "RequestError";
  }
}

const body = (message: string, details: string[] = []): ApiError => ({
  error: { message, ...(details.length > 0 ? { details } : {}) },
});

export function errorResponse(failure: Error, c: Context, note?: (m: string) => void): Response {
  if (failure instanceof RequestError || failure instanceof ChangeError) {
    return c.json(body(failure.message, failure.details), failure.status);
  }
  if (failure instanceof PinError || failure instanceof NoteError) {
    return c.json(body(failure.message), failure.status);
  }
  if (failure instanceof TallyError) return c.json(body(failure.message), 503);
  // The name only: messages can hold business data.
  note?.(`Unexpected ${failure.name} on ${c.req.method} ${c.req.path}.`);
  return c.json(body("Something went wrong in Open Tally MCP. Try again."), 500);
}

/** Outside input through its schema, with the first problem as the message. */
export function parse<T extends z.ZodType>(schema: T, value: unknown): z.output<T> {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const details = result.error.issues.map((i) => i.message);
  throw new RequestError(400, details[0] ?? "Check the request.", details);
}

export async function parseBody<T extends z.ZodType>(c: Context, schema: T): Promise<z.output<T>> {
  let value: unknown;
  try {
    value = await c.req.json();
  } catch {
    throw new RequestError(400, "The request could not be read.");
  }
  return parse(schema, value);
}
