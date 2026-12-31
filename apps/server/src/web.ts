/** Serves the built web page. The file list is read once, so a request cannot reach other files. */
import { existsSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";

export type WebFiles = ReadonlyMap<string, Blob>;

export function loadWebFiles(dir: string): WebFiles {
  const files = new Map<string, Blob>();
  if (!existsSync(dir)) return files;
  const pending = [dir];
  for (let current = pending.pop(); current !== undefined; current = pending.pop()) {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const path = join(current, entry.name);
      if (entry.isDirectory()) pending.push(path);
      else files.set(`/${relative(dir, path).split(sep).join("/")}`, Bun.file(path));
    }
  }
  return files;
}

/**
 * The web page inside the EXE. Embedded files are matched by the part of their name after "dist/",
 * because the normal and AOT builds put them under different folders ("dist/" and "web/dist/").
 */
export function embeddedWebFiles(embedded: ReadonlyArray<Blob>): WebFiles {
  const files = new Map<string, Blob>();
  for (const blob of embedded) {
    if (!("name" in blob) || typeof blob.name !== "string") continue;
    const match = /(?:^|\/)dist(\/.+)$/.exec(blob.name);
    if (match?.[1] !== undefined) files.set(match[1], blob);
  }
  return files;
}

export function serveWebFile(files: WebFiles, pathname: string): Response | null {
  // Page addresses such as /approvals have no file of their own; the web app handles them.
  const isPage = !pathname.slice(pathname.lastIndexOf("/")).includes(".");
  const file = files.get(pathname) ?? (isPage ? files.get("/index.html") : undefined);
  return file === undefined ? null : new Response(file);
}
