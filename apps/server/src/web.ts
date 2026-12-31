/** Serves the built web page. The file list is read once, so a request cannot reach other files. */
import { existsSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";

export type WebFiles = ReadonlyMap<string, string>;

export function loadWebFiles(dir: string): WebFiles {
  const files = new Map<string, string>();
  if (!existsSync(dir)) return files;
  const pending = [dir];
  for (let current = pending.pop(); current !== undefined; current = pending.pop()) {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const path = join(current, entry.name);
      if (entry.isDirectory()) pending.push(path);
      else files.set(`/${relative(dir, path).split(sep).join("/")}`, path);
    }
  }
  return files;
}

export function serveWebFile(files: WebFiles, pathname: string): Response | null {
  // Page addresses such as /approvals have no file of their own; the web app handles them.
  const isPage = !pathname.slice(pathname.lastIndexOf("/")).includes(".");
  const path = files.get(pathname) ?? (isPage ? files.get("/index.html") : undefined);
  return path === undefined ? null : new Response(Bun.file(path));
}
