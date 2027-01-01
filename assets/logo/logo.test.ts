import { expect, test } from "bun:test";
import { join } from "node:path";

const here = (file: string) => Bun.file(join(import.meta.dir, file));

async function sizes(file: string): Promise<number[]> {
  const bytes = Buffer.from(await here(file).bytes());
  return Array.from(
    { length: bytes.readUInt16LE(4) },
    (_, index) => bytes.readUInt8(6 + 16 * index) || 256,
  );
}

test("each icon file has the sizes Windows asks for", async () => {
  expect(await sizes("app.ico")).toEqual([16, 20, 24, 32, 40, 48, 64, 256]);
  expect(await sizes("tray.ico")).toEqual([16, 20, 24, 32, 40, 48]);
  expect(await sizes("tray-waiting.ico")).toEqual([16, 20, 24, 32, 40, 48]);
});

test("the web page icon is the small logo", async () => {
  const favicon = await here("../../apps/web/public/favicon.svg").text();
  expect(favicon).toBe(await here("logo-small.svg").text());
});
