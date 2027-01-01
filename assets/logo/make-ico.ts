/**
 * Draws the SVGs in this folder with headless Chrome and packs the pictures into the .ico files.
 * Run `bun assets/logo/make-ico.ts`; set CHROME if the browser is not called `google-chrome`.
 * The .ico files are committed, so building the program needs neither this nor Chrome.
 */
import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const APP_SIZES = [16, 20, 24, 32, 40, 48, 64, 256];
const TRAY_SIZES = [16, 20, 24, 32, 40, 48];
/** Up to this size the simpler drawing on the 16 pixel grid is used. */
const LARGEST_SMALL = 24;

const icons = [
  { name: "app", art: "logo", sizes: APP_SIZES },
  { name: "tray", art: "logo", sizes: TRAY_SIZES },
  { name: "tray-waiting", art: "logo-waiting", sizes: TRAY_SIZES },
];

async function dataUrl(file: string): Promise<string> {
  const bytes = await Bun.file(join(import.meta.dir, file)).bytes();
  return `data:image/svg+xml;base64,${bytes.toBase64()}`;
}

/**
 * One Chrome run: the page draws every picture on a canvas and writes out its pixels (RGBA), or a
 * PNG file for the 256 pixel one, which is how Windows icons store it.
 */
async function draw(jobs: { size: number; url: string }[]): Promise<Buffer[]> {
  const page = join(tmpdir(), `otm-logo-${process.pid}.html`);
  await Bun.write(
    page,
    `<!doctype html><pre id="out"></pre><script>
Promise.all(${JSON.stringify(jobs)}.map(async ({ size, url }) => {
  const image = new Image(size, size);
  image.src = url;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const context = canvas.getContext("2d");
  context.drawImage(image, 0, 0, size, size);
  if (size === 256) return canvas.toDataURL("image/png").split(",")[1];
  return btoa(String.fromCharCode(...context.getImageData(0, 0, size, size).data));
})).then((all) => { document.getElementById("out").textContent = "ART:" + all.join("|") + ":END"; });
</script>`,
  );
  const chrome = Bun.spawnSync(
    [
      process.env["CHROME"] ?? "google-chrome",
      "--headless=new",
      "--disable-gpu",
      "--virtual-time-budget=3000",
      "--dump-dom",
      Bun.pathToFileURL(page).href,
    ],
    { timeout: 45_000 },
  );
  rmSync(page);
  const found = /ART:(.*?):END/.exec(chrome.stdout.toString())?.[1];
  if (!found) throw new Error("Chrome did not draw the pictures");
  return found.split("|").map((text) => Buffer.from(text, "base64"));
}

/**
 * The bitmap form of a picture inside an .ico: a header, the rows bottom up as BGRA, then a one bit
 * mask of the empty pixels. Windows and .NET do not read PNG reliably at these sizes.
 */
function bitmap(size: number, rgba: Buffer): Buffer {
  const header = Buffer.alloc(40);
  header.writeUInt32LE(40, 0);
  header.writeInt32LE(size, 4);
  header.writeInt32LE(size * 2, 8); // the picture and its mask
  header.writeUInt16LE(1, 12);
  header.writeUInt16LE(32, 14);
  const pixels = Buffer.alloc(size * size * 4);
  const maskRow = Math.ceil(size / 32) * 4;
  const mask = Buffer.alloc(maskRow * size);
  for (let y = 0; y < size; y++) {
    const row = size - 1 - y;
    for (let x = 0; x < size; x++) {
      const from = (y * size + x) * 4;
      const to = (row * size + x) * 4;
      pixels[to] = rgba.readUInt8(from + 2);
      pixels[to + 1] = rgba.readUInt8(from + 1);
      pixels[to + 2] = rgba.readUInt8(from);
      pixels[to + 3] = rgba.readUInt8(from + 3);
      if (rgba.readUInt8(from + 3) === 0) {
        const at = row * maskRow + (x >> 3);
        mask.writeUInt8(mask.readUInt8(at) | (0x80 >> (x & 7)), at);
      }
    }
  }
  return Buffer.concat([header, pixels, mask]);
}

/** An .ico file is a short table of contents followed by the pictures themselves. */
function pack(pictures: { size: number; data: Buffer }[]): Buffer {
  const table = Buffer.alloc(6 + 16 * pictures.length);
  table.writeUInt16LE(1, 2);
  table.writeUInt16LE(pictures.length, 4);
  let offset = table.length;
  pictures.forEach(({ size, data }, index) => {
    const at = 6 + 16 * index;
    table.writeUInt8(size % 256, at); // 0 means 256
    table.writeUInt8(size % 256, at + 1);
    table.writeUInt16LE(1, at + 4);
    table.writeUInt16LE(32, at + 6);
    table.writeUInt32LE(data.length, at + 8);
    table.writeUInt32LE(offset, at + 12);
    offset += data.length;
  });
  return Buffer.concat([table, ...pictures.map((picture) => picture.data)]);
}

for (const { name, art, sizes } of icons) {
  const jobs = await Promise.all(
    sizes.map(async (size) => ({
      size,
      url: await dataUrl(size <= LARGEST_SMALL ? `${art}-small.svg` : `${art}.svg`),
    })),
  );
  const drawn = await draw(jobs);
  const pictures = sizes.map((size, index) => {
    const art = drawn[index] ?? Buffer.alloc(0);
    return { size, data: size === 256 ? art : bitmap(size, art) };
  });
  await Bun.write(join(import.meta.dir, `${name}.ico`), pack(pictures));
  console.log(`${name}.ico: ${sizes.join(", ")} px`);
}
