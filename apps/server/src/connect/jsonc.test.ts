import { expect, test } from "bun:test";

import { parseJsonc, removeProperty, setProperty } from "./jsonc.ts";

const ours = { command: "C:\\Users\\अ b\\open-tally-mcp.exe", args: ["mcp"] };
const path = ["mcpServers", "open-tally"];

const DOCUMENTS = {
  plain: '{\n  "mcpServers": {\n    "other": { "command": "x" }\n  },\n  "theme": "dark"\n}\n',
  crlf: '{\r\n\t"mcpServers": {\r\n\t\t"other": {}\r\n\t}\r\n}\r\n',
  comments:
    '// Mine\n{\n  "mcpServers": {\n    // keep this\n    "other": {}, // and this\n  },\n  /* last */\n}\n',
  commentAfterLast: '{\n  "mcpServers": {\n    "other": {} // note\n  }\n}\n',
  oneLine: '{"mcpServers":{"other":{}},"a":[1,{"b":null}]}',
  emptyGroup: '{\n  "mcpServers": {}\n}\n',
  commentOnly: '{\n  "mcpServers": {\n    // nothing yet\n  }\n}\n',
};

test.each(Object.entries(DOCUMENTS))(
  "%s: adding then removing leaves the file as it was",
  (name, before) => {
    const added = setProperty(before, path, ours);
    const parsed = parseJsonc(added).value as { mcpServers: Record<string, unknown> };
    expect(parsed.mcpServers["open-tally"]).toEqual(ours);
    const old = parseJsonc(before).value as { mcpServers: Record<string, unknown> };
    expect(Object.keys(parsed.mcpServers)).toEqual([...Object.keys(old.mcpServers), "open-tally"]);
    for (const comment of before.match(/\/\/.*|\/\*.*?\*\//g) ?? []) {
      expect(added).toContain(comment);
    }
    if (name === "crlf") expect(added.replaceAll("\r\n", "")).not.toContain("\n");
    expect(removeProperty(added, path)).toBe(before);
  },
);

test("missing groups are added, and a missing property is not an error", () => {
  const added = setProperty('{\n  "a": 1\n}\n', ["mcp", "servers", "open-tally"], ours);
  expect(parseJsonc(added).value).toEqual({ a: 1, mcp: { servers: { "open-tally": ours } } });
  expect(removeProperty('{"a":1}', path)).toBe('{"a":1}');
});

test("changing one value keeps what is around it", () => {
  const before = '{\n  "x": {\n    "command": "old", // why\n    "env": {}\n  }\n}\n';
  expect(setProperty(before, ["x", "command"], "new")).toBe(before.replace('"old"', '"new"'));
});

test("removing the first, middle, last and only property", () => {
  const before = '{\n  "a": 1,\n  "b": 2,\n  "c": 3\n}\n';
  expect(removeProperty(before, ["a"])).toBe('{\n  "b": 2,\n  "c": 3\n}\n');
  expect(removeProperty(before, ["b"])).toBe('{\n  "a": 1,\n  "c": 3\n}\n');
  expect(removeProperty(before, ["c"])).toBe('{\n  "a": 1,\n  "b": 2\n}\n');
  expect(removeProperty('{\n  "a": 1\n}\n', ["a"])).toBe("{}\n");
});

test("every copy of a repeated name is removed", () => {
  expect(parseJsonc(removeProperty('{"a":1,"b":2,"a":3}', ["a"])).value).toEqual({ b: 2 });
});

test.each(["", "{", '{"a":}', '{"a":1} x', "{'a':1}", '{"a":1 "b":2}', "{,}", "/* open"])(
  "refuses %p",
  (text) => {
    expect(() => parseJsonc(text)).toThrow();
  },
);

test("will not replace something that is not a group", () => {
  expect(() => setProperty('{"mcpServers": []}', path, ours)).toThrow();
});
