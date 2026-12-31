/**
 * Just enough JSON-with-comments to change one property of someone else's settings file. Only the
 * characters of that property are touched: comments, spacing, key order and line endings stay.
 */

export type ObjectNode = { type: "object"; start: number; end: number; props: Prop[] };
export type Node = ObjectNode | { type: "other"; start: number; end: number };

export interface Prop {
  key: string;
  keyStart: number;
  value: Node;
  /** Where the comma after this property is, or -1. */
  comma: number;
}

export interface Parsed {
  root: Node;
  value: unknown;
}

export class JsoncError extends Error {}

/** Past space and comments from `at`. */
function skip(text: string, at: number): number {
  for (;;) {
    const c = text[at];
    if (c === " " || c === "\t" || c === "\r" || c === "\n") at++;
    else if (c === "/" && text[at + 1] === "/") {
      while (at < text.length && text[at] !== "\n") at++;
    } else if (c === "/" && text[at + 1] === "*") {
      const end = text.indexOf("*/", at + 2);
      if (end < 0) throw new JsoncError("A comment is not closed.");
      at = end + 2;
    } else return at;
  }
}

const TOKEN = /"(?:[^"\\\n]|\\.)*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null/y;

function token(text: string, at: number): { end: number; value: unknown } {
  TOKEN.lastIndex = at;
  const found = TOKEN.exec(text);
  if (!found) throw new JsoncError(`Unexpected text at position ${at}.`);
  try {
    return { end: TOKEN.lastIndex, value: JSON.parse(found[0]) };
  } catch {
    throw new JsoncError(`Unexpected text at position ${at}.`);
  }
}

function parseAt(text: string, at: number, depth: number): { node: Node; value: unknown } {
  if (depth > 100) throw new JsoncError("The file is nested too deeply.");
  const open = text[at];
  if (open !== "{" && open !== "[") {
    const { end, value } = token(text, at);
    return { node: { type: "other", start: at, end }, value };
  }
  const close = open === "{" ? "}" : "]";
  const props: Prop[] = [];
  const object: Record<string, unknown> = {};
  const array: unknown[] = [];
  let next = skip(text, at + 1);
  while (text[next] !== close) {
    const keyStart = next;
    let key = "";
    if (open === "{") {
      const name = token(text, next);
      if (typeof name.value !== "string") throw new JsoncError("A name must be in quotes.");
      key = name.value;
      next = skip(text, name.end);
      if (text[next] !== ":") throw new JsoncError(`A colon is missing at position ${next}.`);
      next = skip(text, next + 1);
    }
    const item = parseAt(text, next, depth + 1);
    next = skip(text, item.node.end);
    const comma = text[next] === "," ? next : -1;
    if (open === "{") {
      props.push({ key, keyStart, value: item.node, comma });
      // Not plain assignment: a key called __proto__ must stay an ordinary key.
      Object.defineProperty(object, key, {
        value: item.value,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    } else array.push(item.value);
    if (comma >= 0) next = skip(text, comma + 1);
    else if (text[next] !== close) throw new JsoncError(`A comma is missing at position ${next}.`);
  }
  const end = next + 1;
  return open === "{"
    ? { node: { type: "object", start: at, end, props }, value: object }
    : { node: { type: "other", start: at, end }, value: array };
}

/** Comments and trailing commas are allowed. A leading byte order mark must already be gone. */
export function parseJsonc(text: string): Parsed {
  const { node, value } = parseAt(text, skip(text, 0), 0);
  if (skip(text, node.end) !== text.length) throw new JsoncError("There is text after the end.");
  return { root: node, value };
}

interface Style {
  eol: string;
  unit: string;
}

const styleOf = (text: string): Style => ({
  eol: text.includes("\r\n") ? "\r\n" : "\n",
  unit: /^([ \t]+)\S/m.exec(text)?.[1] ?? "  ",
});

const lineStart = (text: string, at: number): number => text.lastIndexOf("\n", at - 1) + 1;
const indentAt = (text: string, at: number): string =>
  /^[ \t]*/.exec(text.slice(lineStart(text, at)))![0];
const startsLine = (text: string, at: number): boolean =>
  text.slice(lineStart(text, at), at).trim() === "";

const format = (value: unknown, indent: string, { eol, unit }: Style): string =>
  JSON.stringify(value, null, unit).split("\n").join(`${eol}${indent}`);

const splice = (text: string, from: number, to: number, put: string): string =>
  text.slice(0, from) + put + text.slice(to);

/** Past spaces and a comment that belong to the rest of this line. */
function lineTail(text: string, at: number): number {
  return at + /^(?:[ \t]*\/\*[^\n]*?\*\/)*(?:[ \t]*\/\/[^\r\n]*)?/.exec(text.slice(at))![0].length;
}

function insert(text: string, object: ObjectNode, key: string, value: unknown): string {
  const style = styleOf(text);
  const { eol, unit } = style;
  const inner = text.slice(object.start + 1, object.end - 1);
  const last = object.props.at(-1);
  const name = `${JSON.stringify(key)}: `;

  if (!last) {
    const base = indentAt(text, object.start);
    const prop = `${base}${unit}${name}${format(value, base + unit, style)}`;
    if (inner.trim() === "") {
      return splice(text, object.start + 1, object.end - 1, `${eol}${prop}${eol}${base}`);
    }
    // Only comments inside: keep them, and add the property after them.
    const close = object.end - 1;
    return startsLine(text, close)
      ? splice(text, lineStart(text, close), close, `${prop}${eol}${base}`)
      : splice(text, close, close, `${eol}${prop}${eol}${base}`);
  }

  const own = startsLine(text, last.keyStart);
  const after = last.comma >= 0 ? last.comma + 1 : last.value.end;
  if (!own && !inner.includes("\n")) {
    const put = ` ${name}${JSON.stringify(value)}`;
    return splice(text, after, after, last.comma >= 0 ? `${put},` : `,${put}`);
  }
  const indent = own ? indentAt(text, last.keyStart) : indentAt(text, object.start) + unit;
  const tail = lineTail(text, after);
  const prop = `${eol}${indent}${name}${format(value, indent, style)}${last.comma >= 0 ? "," : ""}`;
  const added = splice(text, tail, tail, prop);
  return last.comma >= 0 ? added : splice(added, last.value.end, last.value.end, ",");
}

/**
 * Sets the property at `path`, adding the objects on the way that are missing. Throws when
 * something on the way is not an object, since replacing it would lose what is there.
 */
export function setProperty(text: string, path: readonly string[], value: unknown): string {
  let node = parseJsonc(text).root;
  for (let depth = 0; depth < path.length; depth++) {
    if (node.type !== "object") throw new JsoncError("A setting on the way is not a group.");
    const found: Prop | undefined = node.props.findLast((p) => p.key === path[depth]);
    if (!found) {
      let nested = value;
      for (let i = path.length - 1; i > depth; i--) nested = { [path[i]!]: nested };
      return insert(text, node, path[depth]!, nested);
    }
    if (depth === path.length - 1) {
      const put = format(value, indentAt(text, found.keyStart), styleOf(text));
      return splice(text, found.value.start, found.value.end, put);
    }
    node = found.value;
  }
  throw new JsoncError("Nothing to set.");
}

/** Removes every property at `path`. Returns the text unchanged when there is none. */
export function removeProperty(text: string, path: readonly string[]): string {
  for (;;) {
    let node = parseJsonc(text).root;
    for (const key of path.slice(0, -1)) {
      const found: Prop | undefined =
        node.type === "object" ? node.props.findLast((p) => p.key === key) : undefined;
      if (!found) return text;
      node = found.value;
    }
    if (node.type !== "object") return text;
    const index = node.props.findLastIndex((p) => p.key === path.at(-1));
    if (index < 0) return text;
    text = cut(text, node, index);
  }
}

function cut(text: string, object: ObjectNode, index: number): string {
  const prop = object.props[index]!;
  const previous = object.props[index - 1];
  let from = prop.keyStart;
  let to = prop.comma >= 0 ? prop.comma + 1 : prop.value.end;
  const own = startsLine(text, from);
  const rest = /^[ \t]*\r?\n/.exec(text.slice(to));
  if (own && rest) {
    from = lineStart(text, from);
    to += rest[0].length;
  } else if (own) {
    // Something else follows on this line, such as a comment or the closing brace.
    to += /^[ \t]*/.exec(text.slice(to))![0].length;
  } else {
    // On a shared line: take the spaces before it too.
    while (text[from - 1] === " " || text[from - 1] === "\t") from--;
  }
  let out = splice(text, from, to, "");
  // The last property without a trailing comma leaves the one before it with a comma too many.
  if (previous && previous.comma >= 0 && prop.comma < 0 && index === object.props.length - 1) {
    out = splice(out, previous.comma, previous.comma + 1, "");
  }
  if (object.props.length === 1) {
    const end = object.end - (text.length - out.length);
    if (out.slice(object.start + 1, end - 1).trim() === "") {
      out = splice(out, object.start + 1, end - 1, "");
    }
  }
  return out;
}
