/** The only place that talks to the background process. Every answer is checked before use. */
import { ApiErrorSchema, SessionResponseSchema } from "@otm/shared";
import type { z } from "zod";

export type Fetch = (path: string, init: RequestInit) => Promise<Response>;

let send: Fetch = (path, init) => fetch(path, init);
let signedOut: () => void = () => {};

export function setTransport(transport: Fetch): void {
  send = transport;
}
export function onSignedOut(listener: () => void): void {
  signedOut = listener;
}

export class ApiFailure extends Error {
  /** HTTP status; 0 when there was no usable answer at all. */
  readonly status: number;
  readonly details: readonly string[];

  constructor(status: number, message: string, details: readonly string[] = []) {
    super(message);
    this.name = "ApiFailure";
    this.status = status;
    this.details = details;
  }
}

export const NOT_ANSWERING =
  "Open Tally MCP is not answering. Check that it is still running on this computer.";

async function exchange(method: string, path: string, body?: unknown): Promise<Response> {
  const init: RequestInit = { method, credentials: "same-origin", cache: "no-store" };
  if (body !== undefined) {
    init.headers = { "Content-Type": "application/json" };
    init.body = JSON.stringify(body);
  }
  try {
    return await send(path, init);
  } catch {
    throw new ApiFailure(0, NOT_ANSWERING);
  }
}

/** A 401 can also mean something else, such as a wrong PIN, so ask before signing out. */
async function checkStillSignedIn(): Promise<void> {
  const response = await exchange("GET", "/api/session");
  const session = SessionResponseSchema.safeParse(await response.json().catch(() => null));
  if (session.success && !session.data.signedIn) signedOut();
}

export async function request<T>(
  method: "GET" | "POST" | "PUT" | "DELETE",
  path: string,
  schema: z.ZodType<T>,
  body?: unknown,
): Promise<T> {
  const response = await exchange(method, path, body);
  const json: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401 && path !== "/api/session") await checkStillSignedIn();
    const failure = ApiErrorSchema.safeParse(json);
    if (failure.success) {
      const { message, details } = failure.data.error;
      throw new ApiFailure(response.status, message, details);
    }
    throw new ApiFailure(response.status, "Something went wrong. Please try again.");
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    throw new ApiFailure(0, "This page could not read the answer. Reload the page and try again.");
  }
  return parsed.data;
}

export function query(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : "";
}

export function messageOf(error: unknown): string {
  // The first detail is often the message again.
  if (error instanceof ApiFailure) return [...new Set([error.message, ...error.details])].join(" ");
  return "Something went wrong. Please try again.";
}
