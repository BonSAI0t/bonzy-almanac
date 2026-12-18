// web/src/core/rules.ts must give what parser/rules.py gives, for every recipe (DATA.md, Research rule).
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { build } from "esbuild";

const PY = `
import json, sys
sys.path.insert(0, "parser")
import rules
core = json.load(open("data/core.json", encoding="utf-8"))
print(json.dumps({i: [rules.research_level(r), rules.research_level(r, True), rules.auto_learn(r, True)] for i, r in core["recipes"].items()}))
`;

test("the research level and Inventive auto-learn levels match the parser's for every recipe", async () => {
  const expected = JSON.parse(execFileSync("python", ["-c", PY], { encoding: "utf8", maxBuffer: 1 << 26 }));
  const out = await build({ entryPoints: ["web/src/core/rules.ts"], bundle: true, format: "esm", write: false });
  const rules = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString("base64")}`);
  const core = JSON.parse(readFileSync("data/core.json", "utf8"));
  const ids = Object.keys(core.recipes);
  assert.ok(ids.length > 1000);
  for (const id of ids) {
    const r = core.recipes[id];
    assert.deepEqual([rules.researchLevel(r), rules.researchLevel(r, true), rules.autoLearn(r, true)], expected[id], id);
  }
});

test("the game's research quirks: AutoLearnAll alone, CanAlwaysBeResearched, recipes nobody has to learn", async () => {
  const out = await build({ entryPoints: ["web/src/core/rules.ts"], bundle: true, format: "esm", write: false });
  const rules = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString("base64")}`);
  const core = JSON.parse(readFileSync("data/core.json", "utf8"));
  const level = (id) => rules.researchLevel(core.recipes[id]);
  assert.equal(level("Forge_Spoons"), 0); // only AutoLearnAll = Blacksmith:2, which getHighestSkillRequirement skips
  assert.equal(core.recipes.MakeBodyMagazineArmor.research.mode, "always");
  assert.equal(level("MakeBodyMagazineArmor"), 0);
  assert.equal(core.recipes.MakeForearmMagazineArmor.learn, false);
  assert.equal(level("MakeForearmMagazineArmor"), null);
});
