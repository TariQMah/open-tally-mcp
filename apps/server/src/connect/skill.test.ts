import { afterEach, beforeEach, expect, test } from "bun:test";
import { existsSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";

import { SKILL_FILES } from "../mcp/skills.ts";
import { Connect } from "./service.ts";
import { RECORD } from "./skill.ts";
import { pc, type Pc } from "./testing.ts";

const DIR = ".pi/agent/skills/open-tally";
const OLD = { "SKILL.md": "old rules", "gone.md": "old topic" };
const NEW = { "SKILL.md": "new rules", "topic.md": "new topic" };

let machine: Pc;
beforeEach(() => {
  machine = pc();
  machine.write(".pi/agent/mcp.json", "{}\n");
});
afterEach(() => machine.remove());

const names = (): string[] => readdirSync(machine.path(DIR)).toSorted();
const skill = (files: Record<string, string>) => new Connect(machine.env, files);

test("every file of the skill is built in", () => {
  const folder = join(import.meta.dir, "../../../../skills/open-tally");
  expect(Object.keys(SKILL_FILES).toSorted()).toEqual(readdirSync(folder).toSorted());
});

test("connecting installs the skill, disconnecting removes it", async () => {
  const connect = new Connect(machine.env);
  await connect.connect("pi");
  expect(names()).toEqual([RECORD, ...Object.keys(SKILL_FILES)].toSorted());
  expect(machine.read(`${DIR}/SKILL.md`)).toBe(SKILL_FILES["SKILL.md"]!);
  await connect.disconnect("pi");
  expect(existsSync(machine.path(DIR))).toBe(false);
});

test("an untouched copy is brought up to date", async () => {
  await skill(OLD).connect("pi");
  skill(NEW).refreshSkills();
  expect(names()).toEqual([RECORD, "SKILL.md", "topic.md"]);
  expect(machine.read(`${DIR}/SKILL.md`)).toBe("new rules");
});

test("refreshing never adds a skill", () => {
  skill(NEW).refreshSkills();
  expect(existsSync(machine.path(DIR))).toBe(false);
});

test("a changed copy is neither refreshed nor removed", async () => {
  await skill(OLD).connect("pi");
  machine.write(`${DIR}/SKILL.md`, "my rules");
  skill(NEW).refreshSkills();
  expect((await skill(NEW).connect("pi")).message).toContain("left as it is");
  expect(machine.read(`${DIR}/SKILL.md`)).toBe("my rules");
  expect((await skill(NEW).disconnect("pi")).message).toContain("changed after it was installed");
  expect(names()).toEqual([RECORD, "SKILL.md", "gone.md"]);
});

test("a deleted file counts as a change", async () => {
  await skill(OLD).connect("pi");
  rmSync(machine.path(`${DIR}/gone.md`));
  skill(NEW).refreshSkills();
  expect(machine.read(`${DIR}/SKILL.md`)).toBe("old rules");
});

test("a skill of the user's own with our name is left alone", async () => {
  machine.write(`${DIR}/SKILL.md`, "my own skill");
  expect((await skill(NEW).connect("pi")).message).toContain("left as it is");
  await skill(NEW).disconnect("pi");
  expect(names()).toEqual(["SKILL.md"]);
  expect(machine.read(`${DIR}/SKILL.md`)).toBe("my own skill");
});

test("files the user added stay", async () => {
  await skill(NEW).connect("pi");
  machine.write(`${DIR}/mine.md`, "extra");
  await skill(NEW).disconnect("pi");
  expect(names()).toEqual(["mine.md"]);
});

test("a record naming files elsewhere removes nothing", async () => {
  machine.write(`${DIR}/${RECORD}`, JSON.stringify({ files: { "../../mcp.json": "x" } }));
  await skill(NEW).disconnect("pi");
  expect(names()).toEqual([RECORD]);
  expect(machine.read(".pi/agent/mcp.json")).toBe("{}\n");
});

test("a skills folder that cannot be made does not stop connecting", async () => {
  machine.write(".pi/agent/skills", "a file, not a folder");
  const done = await skill(NEW).connect("pi");
  expect(done.client.connected).toBe(true);
  expect(done.message).toContain("could not be saved");
});
