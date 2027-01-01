/** Picks a picture out of an .ico file. */
export interface IcoImage {
  size: number;
  bytes: Uint8Array;
}

/** The smallest picture that is at least `size` pixels wide, or else the largest. */
export function icoImage(ico: Uint8Array, size: number): IcoImage {
  const view = new DataView(ico.buffer, ico.byteOffset, ico.byteLength);
  const images = Array.from({ length: view.getUint16(4, true) }, (_, i) => {
    const at = 6 + 16 * i;
    const start = view.getUint32(at + 12, true);
    return {
      size: view.getUint8(at) || 256,
      bytes: ico.slice(start, start + view.getUint32(at + 8, true)),
    };
  }).toSorted((a, b) => a.size - b.size);
  const found = images.find((image) => image.size >= size) ?? images.at(-1);
  if (!found) throw new Error("The icon file holds no picture.");
  return found;
}
