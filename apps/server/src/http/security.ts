/**
 * The app listens on this PC only, but a web page in the user's browser can still send requests
 * here. Host stops DNS rebinding and Origin stops other sites, including other local ones.
 */
import type { MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";

export const MAX_BODY_BYTES = 1_000_000;

export interface Allowed {
  port(): number;
  /** An extra page address, for the development server only. */
  devOrigin?: string;
}

const hosts = (port: number): string[] => [`127.0.0.1:${port}`, `localhost:${port}`];

const HEADERS: [string, string][] = [
  [
    "Content-Security-Policy",
    "default-src 'self'; script-src 'self'; style-src 'self'; " +
      // Quasar's own stylesheet draws a few small images from data: addresses.
      "img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; " +
      "base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  ],
  ["X-Content-Type-Options", "nosniff"],
  ["X-Frame-Options", "DENY"],
  ["Referrer-Policy", "same-origin"],
  ["Cross-Origin-Opener-Policy", "same-origin"],
  ["Cross-Origin-Resource-Policy", "same-origin"],
];

export const safeHeaders: MiddlewareHandler = async (c, next) => {
  await next();
  for (const [name, value] of HEADERS) c.res.headers.set(name, value);
  if (c.req.path.startsWith("/api/") || c.req.path.startsWith("/mcp")) {
    c.res.headers.set("Cache-Control", "no-store");
  }
};

export function sameSiteOnly({ port, devOrigin }: Allowed): MiddlewareHandler {
  return async (c, next) => {
    const allowed = hosts(port());
    const host = c.req.header("host") ?? new URL(c.req.url).host;
    if (!allowed.includes(host.toLowerCase())) {
      return c.json({ error: { message: "This address is not allowed." } }, 403);
    }
    const origin = c.req.header("origin");
    if (
      origin !== undefined &&
      origin !== devOrigin &&
      !allowed.some((h) => origin === `http://${h}`)
    ) {
      return c.json({ error: { message: "Requests from other web pages are not allowed." } }, 403);
    }
    return next();
  };
}

export const limitBody = bodyLimit({
  maxSize: MAX_BODY_BYTES,
  onError: (c) => c.json({ error: { message: "The request is too large." } }, 413),
});
